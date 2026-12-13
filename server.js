const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Server } = require('socket.io');
const games = require('./games');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e4 });
app.use(express.static(path.join(__dirname, 'public')));

const DATA = process.env.DATA_FILE || path.join(__dirname, 'data.json');
const BAN_MS = 24 * 3600 * 1000;
let posts = [];
try { posts = JSON.parse(fs.readFileSync(DATA, 'utf8')); } catch {}
const save = () => fs.writeFile(DATA, JSON.stringify(posts), () => {});

const A = ['Garba','Alloco','Attiéké','Choukouya','Kédjénou','Placali','Bissap','Gnamakoudji','Foutou','Claclo','Gbofloto','Kloklo'];
const B = ['Royal','Discret','Pimenté','Enjaillé','Choco','Kpata','du Plateau','de Yop','Sans Oignon','Bien Chaud','VIP','Tranquille'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const newName = () => `${pick(A)} ${pick(B)}`;

const reports = new Map(); // réseau signalé -> Set des réseaux signaleurs
const banned = new Map();  // réseau -> fin de suspension
const blocks = new Map();  // jeton -> Set des jetons bloqués
let waiting = [];

// Filtre : numéros de téléphone et liens (pour protéger les gens). Ajoutez vos mots interdits ici.
const BAD_WORDS = [];
function clean(t, max) {
  if (typeof t !== 'string') return '';
  t = t.trim().slice(0, max)
    .replace(/(?:\+?\d[\s.\-]*){8,}/g, '[numéro masqué] ')
    .replace(/(https?:\/\/|www\.)\S+/gi, '[lien masqué]');
  for (const w of BAD_WORDS) t = t.split(w).join('***');
  return t;
}
function limited(s, key, ms) {
  const now = Date.now();
  if (now - (s.data[key] || 0) < ms) return true;
  s.data[key] = now; return false;
}
const feed = token => posts.filter(p => p.reporters.length < 3 && !blocks.get(token)?.has(p.author))
  .slice(-50).reverse()
  .map(p => ({ id: p.id, name: p.name, text: p.text, at: p.at, fire: p.fire.length, mine: p.author === token }));
const pushFeed = () => { for (const s of io.sockets.sockets.values()) s.emit('feed', feed(s.data.token)); };
const online = () => io.emit('online', io.sockets.sockets.size);
const blockedPair = (a, b) => blocks.get(a.data.token)?.has(b.data.token) || blocks.get(b.data.token)?.has(a.data.token);

function leave(s) {
  waiting = waiting.filter(x => x !== s);
  const r = s.data.room;
  if (!r) return;
  for (const u of r.users) { u.data.room = null; if (u !== s) u.emit('left'); }
}
function match(s) {
  leave(s);
  const i = waiting.findIndex(o => o.connected && o.data.token !== s.data.token && !blockedPair(o, s));
  if (i < 0) { waiting.push(s); return s.emit('waiting'); }
  const o = waiting.splice(i, 1)[0];
  const room = { users: [o, s], game: null, offer: null };
  room.users.forEach((u, k) => { u.data.room = room; u.emit('matched', room.users[1 - k].data.name); });
}
const sendGame = r => r.users.forEach((u, k) => u.emit('game', games.view(r.game, k)));
const ipOf = s => {
  const ip = (s.handshake.headers['x-forwarded-for'] || '').split(',').pop().trim() || s.handshake.address;
  return crypto.createHash('sha256').update(ip).digest('hex').slice(0, 16);
};

io.use((s, next) => {
  const token = s.handshake.auth?.token;
  if (typeof token !== 'string' || token.length < 10 || token.length > 64) return next(new Error('jeton'));
  if ((banned.get(ipOf(s)) || 0) > Date.now()) return next(new Error('suspendu'));
  s.data = { token, net: ipOf(s), name: newName(), room: null };
  next();
});

io.on('connection', s => {
  const other = () => s.data.room?.users.find(u => u !== s);
  s.emit('name', s.data.name);
  s.emit('feed', feed(s.data.token));
  online();

  s.on('rename', () => { if (!s.data.room && !limited(s, 'tName', 500)) s.emit('name', s.data.name = newName()); });
  s.on('find', () => { if (!limited(s, 'tFind', 700)) match(s); });
  s.on('leave', () => leave(s));
  s.on('msg', t => {
    t = clean(t, 500);
    const o = other();
    if (!t || !o || limited(s, 'tMsg', 300)) return;
    o.emit('msg', { text: t, mine: false }); s.emit('msg', { text: t, mine: true });
  });
  s.on('typing', () => { if (!limited(s, 'tType', 1000)) other()?.emit('typing'); });
  s.on('block', () => {
    const o = other(); if (!o) return;
    if (!blocks.has(s.data.token)) blocks.set(s.data.token, new Set());
    blocks.get(s.data.token).add(o.data.token);
    leave(s); s.emit('left'); s.emit('feed', feed(s.data.token));
  });
  s.on('report', () => {
    const o = other(); if (!o) return;
    const set = reports.get(o.data.net) || new Set();
    reports.set(o.data.net, set.add(s.data.net));
    leave(s); s.emit('left');
    if (set.size >= 3) { banned.set(o.data.net, Date.now() + BAN_MS); reports.delete(o.data.net); o.disconnect(true); }
  });

  s.on('invite', type => {
    const r = s.data.room;
    if (!r || !games.create(type, 0) || limited(s, 'tInvite', 1500)) return;
    r.offer = { type, by: s };
    other().emit('invite', type);
  });
  s.on('accept', () => {
    const r = s.data.room;
    if (!r?.offer || r.offer.by === s) return;
    r.game = games.create(r.offer.type, r.users.indexOf(r.offer.by));
    r.offer = null; sendGame(r);
  });
  s.on('move', m => {
    const r = s.data.room;
    if (r?.game && games.play(r.game, r.users.indexOf(s), m)) sendGame(r);
  });

  s.on('post', t => {
    t = clean(t, 280);
    if (!t) return;
    if (limited(s, 'tPost', 15000)) return s.emit('notice', 'Doucement ! Un gbairai toutes les 15 secondes.');
    posts.push({ id: crypto.randomUUID(), author: s.data.token, name: s.data.name, text: t, at: Date.now(), fire: [], reporters: [] });
    posts = posts.slice(-200); save(); pushFeed();
  });
  s.on('fire', id => {
    const p = posts.find(x => x.id === id);
    if (!p || p.fire.includes(s.data.net) || limited(s, 'tFire', 300)) return;
    p.fire.push(s.data.net); save(); pushFeed();
  });
  s.on('flag', id => {
    const p = posts.find(x => x.id === id);
    if (!p || p.reporters.includes(s.data.net)) return;
    p.reporters.push(s.data.net); save(); pushFeed();
    s.emit('notice', 'Merci, gbairai signalé.');
  });
  s.on('unpost', id => { posts = posts.filter(p => !(p.id === id && p.author === s.data.token)); save(); pushFeed(); });
  s.on('disconnect', () => { leave(s); online(); });
});

// Modération : /admin/liste?cle=VOTRE_CLE puis /admin/supprimer?cle=VOTRE_CLE&id=ID
const admin = (req, res, next) => process.env.ADMIN_KEY && req.query.cle === process.env.ADMIN_KEY ? next() : res.sendStatus(403);
app.get('/admin/liste', admin, (req, res) => res.json(posts.map(p => ({ id: p.id, texte: p.text, signalements: p.reporters.length }))));
app.get('/admin/supprimer', admin, (req, res) => { posts = posts.filter(p => p.id !== req.query.id); save(); pushFeed(); res.send('OK'); });

server.listen(process.env.PORT || 3000, () => console.log('Le Maquis est ouvert sur le port ' + (process.env.PORT || 3000)));
