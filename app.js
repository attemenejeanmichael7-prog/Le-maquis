const $ = id => document.getElementById(id);
let token;
try { token = localStorage.getItem('maquis'); } catch {}
if (!token) {
  token = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  try { localStorage.setItem('maquis', token); } catch {}
}
const socket = io({ autoConnect: false, auth: { token } });
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const btn = (label, fn, cls) => { const b = el('button', label, cls); b.type = 'button'; b.onclick = fn; return b; };
const NAMES = { morpion: 'Morpion', pfc: 'Pierre-Feuille-Ciseaux', awale: 'Awalé', quiz: 'Quiz Nouchi' };
const HANDS = ['✊ Pierre', '✋ Feuille', '✌️ Ciseaux'];
let peerName = '', typingTimer;

function notice(t) { $('notice').textContent = t; clearTimeout(notice.t); if (t) notice.t = setTimeout(() => $('notice').textContent = '', 3500); }
function line(text, cls = 'sys') { const m = el('div', text, 'm ' + cls); $('log').append(m); $('log').scrollTop = 1e9; return m; }
function showRoom(on) {
  $('room').hidden = !on; $('lobby').hidden = on; $('menu').hidden = true;
  if (!on) { $('find').disabled = false; $('status').textContent = ''; }
}
function setOpen(open) {
  $('text').disabled = !open;
  $('send').querySelector('button').disabled = !open;
  $('gamebar').hidden = !open;
}

$('enter').onclick = () => { $('gate').hidden = true; socket.connect(); };
document.querySelectorAll('nav button').forEach(b => b.onclick = () => {
  document.querySelectorAll('nav button, .tab').forEach(x => x.classList.remove('active'));
  b.classList.add('active'); $(b.dataset.tab).classList.add('active');
});
$('rename').onclick = () => socket.emit('rename');
$('find').onclick = $('next').onclick = () => socket.emit('find');
$('more').onclick = () => $('menu').hidden = !$('menu').hidden;
$('quit').onclick = () => { socket.emit('leave'); showRoom(false); };
$('block').onclick = () => socket.emit('block');
$('report').onclick = () => { if (confirm('Signaler cette personne ?')) socket.emit('report'); };
document.querySelectorAll('#gamebar button').forEach(b => b.onclick = () => { socket.emit('invite', b.dataset.g); line(`Tu proposes : ${NAMES[b.dataset.g]}`); });
$('send').onsubmit = e => { e.preventDefault(); if ($('text').value.trim()) { socket.emit('msg', $('text').value); $('text').value = ''; } };
$('text').oninput = () => socket.emit('typing');
$('postform').onsubmit = e => { e.preventDefault(); if ($('posttext').value.trim()) { socket.emit('post', $('posttext').value); $('posttext').value = ''; } };

socket.on('name', n => $('me').textContent = n);
socket.on('online', n => $('online').textContent = n);
socket.on('notice', notice);
socket.on('waiting', () => { showRoom(false); $('find').disabled = true; $('status').textContent = 'On cherche quelqu\'un… Invite tes gens pour aller plus vite !'; });
socket.on('matched', name => {
  showRoom(true); setOpen(true); clearTimeout(typingTimer);
  peerName = name; $('peer').textContent = name; $('log').replaceChildren(); $('game').hidden = true;
  line(`Tu causes avec ${name}. Dis « Y a quoi ? »`);
});
socket.on('msg', m => line(m.text, m.mine ? 'mine' : ''));
socket.on('typing', () => { $('peer').textContent = peerName + ' écrit…'; clearTimeout(typingTimer); typingTimer = setTimeout(() => $('peer').textContent = peerName, 1500); });
socket.on('left', () => { setOpen(false); $('game').hidden = true; $('menu').hidden = true; line('La causerie est finie. Appuie sur « Suivant ».'); });
socket.on('invite', type => {
  const m = line(`On te défie : ${NAMES[type]} `);
  m.append(btn('Accepter', () => { socket.emit('accept'); m.remove(); }, 'primary'));
});
socket.on('game', g => {
  const box = $('game'), me = g.you; box.hidden = false; box.replaceChildren();
  const move = m => socket.emit('move', m);
  const result = g.over ? (g.winner === -1 ? 'Match nul !' : g.winner === me ? 'Tu as gagné ! 🎉' : 'Tu as perdu, faut prendre ta revanche.') : null;
  box.append(el('b', `${NAMES[g.type]} · ${result || (g.turn === undefined ? (g.picked != null ? 'On attend l\'autre…' : 'À toi de choisir') : g.turn === me ? 'À toi de jouer' : 'À l\'autre de jouer')}`));
  if (g.score) box.append(el('div', `Toi ${g.score[me]} – ${g.score[1 - me]} L'autre`));
  if (g.type === 'morpion') {
    const grid = el('div', null, 'grid');
    g.board.forEach((c, i) => { const b = btn(c === null ? '' : c === me ? '✕' : '○', () => move(i)); b.disabled = g.over || g.turn !== me || c !== null; b.setAttribute('aria-label', 'Case ' + (i + 1)); grid.append(b); });
    box.append(grid);
  }
  if (g.type === 'pfc') {
    if (g.last) box.append(el('div', `Dernier tour : toi ${HANDS[g.last[me]]}, l'autre ${HANDS[g.last[1 - me]]}`));
    if (!g.over) { const c = el('div', null, 'choices'); HANDS.forEach((h, i) => { const b = btn(h, () => move(i)); b.disabled = g.picked !== null; c.append(b); }); box.append(c); }
  }
  if (g.type === 'quiz') {
    if (g.last) box.append(el('div', `${g.last.q} → ${g.last.answer}`));
    if (g.question) {
      box.append(el('p', `Question ${g.i + 1}/${g.total} : ${g.question.text}`));
      const c = el('div', null, 'choices'); g.question.choices.forEach((h, i) => { const b = btn(h, () => move(i)); b.disabled = g.picked !== null; c.append(b); }); box.append(c);
    }
  }
  if (g.type === 'awale') {
    const grid = el('div', null, 'awale');
    const mine = me === 0 ? [0,1,2,3,4,5] : [6,7,8,9,10,11];
    const theirs = (me === 0 ? [6,7,8,9,10,11] : [0,1,2,3,4,5]).reverse();
    [...theirs, ...mine].forEach(i => {
      const ok = !g.over && g.turn === me && mine.includes(i) && g.moves.includes(i);
      const b = btn(g.board[i], () => move(i), ok ? 'on' : ''); b.disabled = !ok; grid.append(b);
    });
    box.append(grid, el('small', 'Tes trous sont en bas. Fais 2 ou 3 graines chez l\'autre pour les ramasser. 25 pour gagner.'));
  }
});
socket.on('feed', posts => {
  $('feed').replaceChildren(...posts.map(p => {
    const d = el('article', null, 'post'), a = el('div');
    a.append(btn(`🔥 ${p.fire}`, () => socket.emit('fire', p.id)), p.mine ? btn('Supprimer', () => socket.emit('unpost', p.id)) : btn('Signaler', () => socket.emit('flag', p.id)));
    d.append(el('small', `${p.name} · ${new Date(p.at).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`), el('p', p.text), a);
    return d;
  }));
  if (!posts.length) $('feed').append(el('p', 'Aucun gbairai pour le moment. Lance le premier !'));
});
socket.on('disconnect', reason => {
  showRoom(false); notice('Connexion coupée…');
  if (reason === 'io server disconnect') notice('Tu es suspendu pour 24 h suite à des signalements.');
});
socket.on('connect_error', e => notice(e.message === 'suspendu' ? 'Accès suspendu pour 24 h.' : 'Réseau faible, on réessaie…'));
socket.on('connect', () => notice(''));
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
