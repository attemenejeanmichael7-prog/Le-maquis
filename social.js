// Le Réseau : comptes, statuts, salons, messages privés, rencontres. Tout passe par Postgres.
const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);

const ROOMS = [
  { id: 'abidjan', name: 'Abidjan', emoji: '🏙️' }, { id: 'foot', name: 'Football', emoji: '⚽' },
  { id: 'musique', name: 'Musique et coupé-décalé', emoji: '🎶' }, { id: 'rencontres', name: 'Rencontres', emoji: '💘' },
  { id: 'humour', name: 'Humour et gbairai', emoji: '😂' }, { id: 'etudes', name: 'Études et boulot', emoji: '📚' },
];
const AVATARS = ['😎','😂','🥰','🤩','😇','🤠','🦁','🐘','🌴','🥭','🍍','⚽','🎶','🔥','👑','💃','🕺','🧢','🌙','☀️','🦋','🐆','🍀','💎'];
const RELS = { celibataire: 'Célibataire', couple: 'En couple', complique: "C'est compliqué", discret: 'Je ne dis rien' };
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N}_.\- ]{1,18}[\p{L}\p{N}]$/u;
const RESERVED = /admin|moderat|maquis|support/i;
const BAD_WORDS = []; // Ajoute ici les mots à masquer

const ok = (x = {}) => ({ ok: true, ...x });
const err = m => ({ ok: false, error: m });
const th = t => crypto.createHash('sha256').update(t).digest('hex');
const susp = u => u.suspended_until && new Date(u.suspended_until) > new Date();

function clean(t, max, phones = true) {
  if (typeof t !== 'string') return '';
  t = t.replace(/\s+/g, ' ').trim().slice(0, max).replace(/(https?:\/\/|www\.)\S+/gi, '[lien masqué]');
  if (phones) t = t.replace(/(?:\+?\d[\s.\-]*){8,}/g, '[numéro masqué] ');
  for (const w of BAD_WORDS) t = t.split(w).join('***');
  return t;
}
function ageOf(b) {
  if (typeof b !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return null;
  const d = new Date(b + 'T00:00:00Z'), n = new Date();
  if (isNaN(d) || d.getUTCFullYear() < 1900 || d > n) return null;
  let a = n.getUTCFullYear() - d.getUTCFullYear();
  if (n.getUTCMonth() < d.getUTCMonth() || (n.getUTCMonth() === d.getUTCMonth() && n.getUTCDate() < d.getUTCDate())) a--;
  return a;
}
const blk = (me, other) => `EXISTS (SELECT 1 FROM blocks b WHERE (b.blocker=${me} AND b.blocked=${other}) OR (b.blocker=${other} AND b.blocked=${me}))`;
const ACTIVE = '(u.suspended_until IS NULL OR u.suspended_until < now())';

module.exports = function social({ io, app, db, ipOf }) {
  const online = new Map(); // id -> Set de sockets
  const push = (id, ev, d) => online.get(id)?.forEach(s => s.emit(ev, d));
  const tries = new Map();
  const hit = (key, max, ms) => { // true = limite dépassée
    const now = Date.now(), e = tries.get(key);
    if (!e || e[1] < now) { tries.set(key, [1, now + ms]); return false; }
    return ++e[0] > max;
  };

  async function init() {
    if (!db) return console.log('Réseau désactivé (pas de base de données).');
    await db.query(`
CREATE TABLE IF NOT EXISTS users(id serial PRIMARY KEY, name text NOT NULL, name_lower text NOT NULL UNIQUE, salt text NOT NULL, hash text NOT NULL,
  avatar text NOT NULL DEFAULT '😎', bio text NOT NULL DEFAULT '', city text NOT NULL DEFAULT '', rel text NOT NULL DEFAULT 'discret',
  looking boolean NOT NULL DEFAULT false, birth_year int NOT NULL, suspended_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(token_hash text PRIMARY KEY, user_id int NOT NULL REFERENCES users ON DELETE CASCADE, created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS statuses(id serial PRIMARY KEY, user_id int NOT NULL REFERENCES users ON DELETE CASCADE, text text NOT NULL, at timestamptz NOT NULL DEFAULT now(), hidden boolean NOT NULL DEFAULT false);
CREATE TABLE IF NOT EXISTS fires(status_id int NOT NULL REFERENCES statuses ON DELETE CASCADE, user_id int NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY(status_id, user_id));
CREATE TABLE IF NOT EXISTS comments(id serial PRIMARY KEY, status_id int NOT NULL REFERENCES statuses ON DELETE CASCADE, user_id int NOT NULL REFERENCES users ON DELETE CASCADE, text text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS room_msgs(id serial PRIMARY KEY, room text NOT NULL, user_id int NOT NULL REFERENCES users ON DELETE CASCADE, text text NOT NULL, at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS room_msgs_room ON room_msgs(room, id);
CREATE TABLE IF NOT EXISTS dms(id serial PRIMARY KEY, from_id int NOT NULL REFERENCES users ON DELETE CASCADE, to_id int NOT NULL REFERENCES users ON DELETE CASCADE, text text NOT NULL, at timestamptz NOT NULL DEFAULT now(), seen boolean NOT NULL DEFAULT false);
CREATE INDEX IF NOT EXISTS dms_to ON dms(to_id, from_id);
CREATE TABLE IF NOT EXISTS blocks(blocker int NOT NULL REFERENCES users ON DELETE CASCADE, blocked int NOT NULL REFERENCES users ON DELETE CASCADE, PRIMARY KEY(blocker, blocked));
CREATE TABLE IF NOT EXISTS flashes(from_id int NOT NULL REFERENCES users ON DELETE CASCADE, to_id int NOT NULL REFERENCES users ON DELETE CASCADE, at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(from_id, to_id));
CREATE TABLE IF NOT EXISTS reports(id serial PRIMARY KEY, reporter int REFERENCES users ON DELETE SET NULL, target int REFERENCES users ON DELETE CASCADE, status_id int REFERENCES statuses ON DELETE CASCADE, reason text NOT NULL DEFAULT '', at timestamptz NOT NULL DEFAULT now());`);
    const tidy = () => {
      db.query("DELETE FROM room_msgs WHERE at < now() - interval '7 days'").catch(() => {});
      db.query("DELETE FROM sessions WHERE created_at < now() - interval '90 days'").catch(() => {});
      for (const [k, e] of tries) if (e[1] < Date.now()) tries.delete(k);
    };
    tidy(); setInterval(tidy, 3600e3).unref();
    console.log('Réseau prêt.');
  }

  async function mePayload(u) {
    const { rows: [c] } = await db.query('SELECT count(*)::int n FROM dms WHERE to_id=$1 AND NOT seen', [u.id]);
    const { rows: b } = await db.query('SELECT blocked FROM blocks WHERE blocker=$1', [u.id]);
    return { id: u.id, name: u.name, avatar: u.avatar, bio: u.bio, city: u.city, rel: u.rel, looking: u.looking, unread: c.n, blocked: b.map(x => x.blocked) };
  }
  function detach(s) {
    const id = s.data.uid;
    if (id) { online.get(id)?.delete(s); if (!online.get(id)?.size) online.delete(id); }
    s.data.uid = null; s.leave('auth');
    for (const r of s.rooms) if (r.startsWith('room:')) s.leave(r);
  }
  async function start(s, u, token) {
    if (s.data.uid !== u.id) detach(s);
    s.data.uid = u.id; s.join('auth');
    if (!online.has(u.id)) online.set(u.id, new Set());
    online.get(u.id).add(s);
    db.query('UPDATE users SET last_seen=now() WHERE id=$1', [u.id]).catch(() => {});
    return ok({ token, me: await mePayload(u), cfg: { avatars: AVATARS, rooms: ROOMS, rels: RELS } });
  }
  async function reportCheck(target, statusId) {
    const q = id => `SELECT count(DISTINCT r.reporter)::int n FROM reports r JOIN users x ON x.id=r.reporter
      WHERE x.created_at < now() - interval '1 day' AND r.at > now() - interval '7 days' AND ${id}`;
    if (statusId) {
      const { rows: [c] } = await db.query(q('r.status_id=$1'), [statusId]);
      if (c.n >= 3) await db.query('UPDATE statuses SET hidden=true WHERE id=$1', [statusId]);
    }
    const { rows: [c] } = await db.query(q('r.target=$1'), [target]);
    if (c.n >= 3) {
      await db.query("UPDATE users SET suspended_until = now() + interval '24 hours' WHERE id=$1", [target]);
      push(target, 'suspended');
    }
  }
  const userCard = 'u.id, u.name, u.avatar';

  const PRE = ['register', 'login', 'resume'];
  const H = {
    async register(s, _, d) {
      if (hit('reg:' + ipOf(s), 5, 3600e3)) return err('Trop de comptes créés depuis ce réseau. Réessaie plus tard.');
      const name = String(d.name || '').trim().replace(/\s+/g, ' ');
      if (!NAME_RE.test(name) || RESERVED.test(name)) return err('Pseudo : 3 à 20 caractères (lettres, chiffres, _ . -), sans mot réservé.');
      const pw = String(d.password || '');
      if (pw.length < 6 || pw.length > 100) return err('Mot de passe : 6 caractères minimum.');
      if (!d.accept) return err('Confirme que tu as 18 ans ou plus.');
      const age = ageOf(d.birth);
      if (age === null) return err('Date de naissance invalide.');
      if (age < 18) return err('Le réseau est réservé aux 18 ans et plus.');
      const salt = crypto.randomBytes(16).toString('hex'), hash = (await scrypt(pw, salt, 32)).toString('hex');
      try {
        const { rows: [u] } = await db.query('INSERT INTO users(name, name_lower, salt, hash, birth_year) VALUES($1,$2,$3,$4,$5) RETURNING *',
          [name, name.toLowerCase(), salt, hash, Number(d.birth.slice(0, 4))]);
        const t = crypto.randomBytes(32).toString('hex');
        await db.query('INSERT INTO sessions(token_hash, user_id) VALUES($1,$2)', [th(t), u.id]);
        return start(s, u, t);
      } catch (e) { if (e.code === '23505') return err('Ce pseudo est déjà pris.'); throw e; }
    },
    async login(s, _, d) {
      const name = String(d.name || '').trim().replace(/\s+/g, ' ').toLowerCase(), pw = String(d.password || '').slice(0, 100);
      if (hit(`login:${ipOf(s)}:${name}`, 8, 900e3)) return err('Trop d\'essais. Attends 15 minutes.');
      const { rows: [u] } = await db.query('SELECT * FROM users WHERE name_lower=$1', [name]);
      const got = await scrypt(pw, u?.salt || 'x'.repeat(32), 32), want = Buffer.from(u?.hash || '0'.repeat(64), 'hex');
      if (!u || !crypto.timingSafeEqual(got, want)) return err('Pseudo ou mot de passe incorrect.');
      if (susp(u)) return err('Compte suspendu pour 24 h après des signalements.');
      const t = crypto.randomBytes(32).toString('hex');
      await db.query('INSERT INTO sessions(token_hash, user_id) VALUES($1,$2)', [th(t), u.id]);
      return start(s, u, t);
    },
    async resume(s, _, d) {
      if (typeof d.token !== 'string' || d.token.length !== 64) return { ...err('Reconnecte-toi.'), auth: true };
      const { rows: [u] } = await db.query("SELECT u.* FROM sessions x JOIN users u ON u.id=x.user_id WHERE x.token_hash=$1 AND x.created_at > now() - interval '90 days'", [th(d.token)]);
      if (!u) return { ...err('Session expirée.'), auth: true };
      if (susp(u)) return { ...err('Compte suspendu pour 24 h.'), auth: true };
      return start(s, u, d.token);
    },
    async logout(s, u, d) {
      if (typeof d.token === 'string') await db.query('DELETE FROM sessions WHERE token_hash=$1', [th(d.token)]);
      detach(s); return ok();
    },
    async update(s, u, d) {
      const avatar = AVATARS.includes(d.avatar) ? d.avatar : u.avatar, rel = RELS[d.rel] ? d.rel : u.rel;
      const bio = clean(d.bio, 140), city = clean(d.city, 30), looking = rel === 'celibataire' && !!d.looking;
      await db.query('UPDATE users SET avatar=$2, bio=$3, city=$4, rel=$5, looking=$6 WHERE id=$1', [u.id, avatar, bio, city, rel, looking]);
      return ok({ me: await mePayload({ ...u, avatar, bio, city, rel, looking }) });
    },
    async remove(s, u, d) {
      const got = await scrypt(String(d.password || '').slice(0, 100), u.salt, 32);
      if (!crypto.timingSafeEqual(got, Buffer.from(u.hash, 'hex'))) return err('Mot de passe incorrect.');
      push(u.id, 'deleted'); await db.query('DELETE FROM users WHERE id=$1', [u.id]); detach(s); return ok();
    },

    // --- Statuts
    async feed(s, u) {
      const { rows } = await db.query(`SELECT s.id AS sid, s.text, s.at, ${userCard}, u.rel,
          (SELECT count(*) FROM fires f WHERE f.status_id=s.id)::int fire,
          EXISTS(SELECT 1 FROM fires f WHERE f.status_id=s.id AND f.user_id=$1) fired,
          (SELECT count(*) FROM comments c WHERE c.status_id=s.id)::int comments
        FROM statuses s JOIN users u ON u.id=s.user_id
        WHERE NOT s.hidden AND ${ACTIVE} AND NOT ${blk('$1', 'u.id')} ORDER BY s.id DESC LIMIT 50`, [u.id]);
      return ok({ items: rows });
    },
    async post(s, u, d) {
      const text = clean(d.text, 280);
      if (!text) return err('Écris quelque chose.');
      if (hit('post:' + u.id, 1, 8000)) return err('Doucement : un statut toutes les 8 secondes.');
      if (hit('postday:' + u.id, 30, 86400e3)) return err('Limite de 30 statuts par jour atteinte.');
      await db.query('INSERT INTO statuses(user_id, text) VALUES($1,$2)', [u.id, text]);
      io.to('auth').emit('status:new'); return ok();
    },
    async fire(s, u, d) {
      const id = Number(d.id);
      if (!Number.isInteger(id) || hit('fire:' + u.id, 20, 10000)) return err('Doucement !');
      const del = await db.query('DELETE FROM fires WHERE status_id=$1 AND user_id=$2', [id, u.id]);
      if (!del.rowCount) await db.query('INSERT INTO fires(status_id, user_id) SELECT id, $2 FROM statuses WHERE id=$1 AND NOT hidden', [id, u.id]);
      return ok();
    },
    async comments(s, u, d) {
      const { rows } = await db.query(`SELECT c.id AS cid, c.text, c.at, ${userCard} FROM comments c JOIN users u ON u.id=c.user_id
        WHERE c.status_id=$2 AND ${ACTIVE} AND NOT ${blk('$1', 'u.id')} ORDER BY c.id LIMIT 100`, [u.id, Number(d.id) || 0]);
      return ok({ items: rows });
    },
    async comment(s, u, d) {
      const text = clean(d.text, 280), id = Number(d.id);
      if (!text || !Number.isInteger(id)) return err('Écris quelque chose.');
      if (hit('cm:' + u.id, 1, 3000)) return err('Doucement !');
      const { rows: [st] } = await db.query('SELECT user_id FROM statuses WHERE id=$1 AND NOT hidden', [id]);
      if (!st) return err('Statut introuvable.');
      const { rows: [b] } = await db.query(`SELECT ${blk('$1', '$2')} AS x`, [u.id, st.user_id]);
      if (b.x) return err('Impossible de commenter.');
      await db.query('INSERT INTO comments(status_id, user_id, text) VALUES($1,$2,$3)', [id, u.id, text]);
      if (st.user_id !== u.id) push(st.user_id, 'notif', { text: `💬 ${u.name} a commenté ton statut` });
      return ok();
    },
    async unpost(s, u, d) { await db.query('DELETE FROM statuses WHERE id=$1 AND user_id=$2', [Number(d.id) || 0, u.id]); return ok(); },
    async reportStatus(s, u, d) {
      const { rows: [st] } = await db.query('SELECT user_id FROM statuses WHERE id=$1', [Number(d.id) || 0]);
      if (!st || st.user_id === u.id) return err('Statut introuvable.');
      if (hit('rep:' + u.id, 10, 86400e3)) return err('Trop de signalements aujourd\'hui.');
      await db.query('INSERT INTO reports(reporter, target, status_id, reason) VALUES($1,$2,$3,$4)', [u.id, st.user_id, Number(d.id), clean(d.reason, 200)]);
      await reportCheck(st.user_id, Number(d.id)); return ok();
    },

    // --- Salons
    async rooms(s) { return ok({ items: ROOMS.map(r => ({ ...r, online: io.sockets.adapter.rooms.get('room:' + r.id)?.size || 0 })) }); },
    async join(s, u, d) {
      if (!ROOMS.some(r => r.id === d.room)) return err('Salon inconnu.');
      for (const r of s.rooms) if (r.startsWith('room:')) s.leave(r);
      s.join('room:' + d.room);
      const { rows } = await db.query(`SELECT m.id AS mid, m.text, m.at, u.id AS uid, u.name, u.avatar FROM room_msgs m JOIN users u ON u.id=m.user_id
        WHERE m.room=$2 AND NOT ${blk('$1', 'u.id')} ORDER BY m.id DESC LIMIT 50`, [u.id, d.room]);
      return ok({ items: rows.reverse() });
    },
    async leave(s) { for (const r of s.rooms) if (r.startsWith('room:')) s.leave(r); return ok(); },
    async say(s, u, d) {
      const text = clean(d.text, 400);
      if (!text || !s.rooms.has('room:' + d.room)) return err('Salon fermé.');
      if (hit('say:' + u.id, 1, 700)) return err('Doucement !');
      const { rows: [m] } = await db.query('INSERT INTO room_msgs(room, user_id, text) VALUES($1,$2,$3) RETURNING id, text, at', [d.room, u.id, text]);
      io.to('room:' + d.room).emit('room:msg', { room: d.room, msg: { ...m, uid: u.id, name: u.name, avatar: u.avatar } });
      return ok();
    },

    // --- Messages privés
    async convs(s, u) {
      const { rows } = await db.query(`SELECT p.partner AS id, u.name, u.avatar, m.text, m.at, m.from_id,
          (SELECT count(*) FROM dms x WHERE x.from_id=p.partner AND x.to_id=$1 AND NOT x.seen)::int unread
        FROM (SELECT DISTINCT CASE WHEN from_id=$1 THEN to_id ELSE from_id END AS partner FROM dms WHERE from_id=$1 OR to_id=$1) p
        JOIN users u ON u.id=p.partner
        JOIN LATERAL (SELECT * FROM dms WHERE (from_id=$1 AND to_id=p.partner) OR (from_id=p.partner AND to_id=$1) ORDER BY id DESC LIMIT 1) m ON true
        WHERE ${ACTIVE} AND NOT ${blk('$1', 'u.id')} ORDER BY m.id DESC LIMIT 50`, [u.id]);
      return ok({ items: rows });
    },
    async thread(s, u, d) {
      const w = Number(d.with);
      const { rows: [o] } = await db.query(`SELECT ${userCard}, ${blk('$1', 'u.id')} AS blocked FROM users u WHERE u.id=$2`, [u.id, w]);
      if (!o || o.blocked) return err('Conversation introuvable.');
      await db.query('UPDATE dms SET seen=true WHERE from_id=$1 AND to_id=$2 AND NOT seen', [w, u.id]);
      const { rows } = await db.query(`SELECT id, from_id, text, at FROM dms WHERE (from_id=$1 AND to_id=$2) OR (from_id=$2 AND to_id=$1) ORDER BY id DESC LIMIT 60`, [u.id, w]);
      return ok({ user: { id: o.id, name: o.name, avatar: o.avatar }, items: rows.reverse() });
    },
    async seen(s, u, d) { await db.query('UPDATE dms SET seen=true WHERE from_id=$1 AND to_id=$2 AND NOT seen', [Number(d.with) || 0, u.id]); return ok(); },
    async send(s, u, d) {
      const to = Number(d.to), text = clean(d.text, 1000, false);
      if (!text || !Number.isInteger(to) || to === u.id) return err('Message impossible.');
      if (hit('dm:' + u.id, 1, 500)) return err('Doucement !');
      const { rows: [t] } = await db.query(`SELECT u.*, ${blk('$1', 'u.id')} AS blocked FROM users u WHERE u.id=$2`, [u.id, to]);
      if (!t || t.blocked || susp(t)) return err('Impossible d\'écrire à cette personne.');
      const { rows: [c] } = await db.query("SELECT count(DISTINCT to_id)::int n, COALESCE(bool_or(to_id=$2), false) known FROM dms WHERE from_id=$1 AND at > now() - interval '1 day'", [u.id, to]);
      if (c.n >= 30 && !c.known) return err('Limite de 30 nouvelles personnes par jour atteinte.');
      const { rows: [m] } = await db.query('INSERT INTO dms(from_id, to_id, text) VALUES($1,$2,$3) RETURNING id, from_id, text, at', [u.id, to, text]);
      push(to, 'dm', { msg: m, from: { id: u.id, name: u.name, avatar: u.avatar } });
      return ok({ msg: m });
    },

    // --- Profils, blocage, signalement
    async profile(s, u, d) {
      const { rows: [p] } = await db.query(`SELECT u.id, u.name, u.avatar, u.bio, u.city, u.rel, u.looking, extract(year from now())::int - u.birth_year AS age,
          EXISTS(SELECT 1 FROM flashes f WHERE f.from_id=$1 AND f.to_id=u.id) flashed, ${blk('$1', 'u.id')} AS blocked
        FROM users u WHERE u.id=$2 AND ${ACTIVE}`, [u.id, Number(d.id) || 0]);
      if (!p || p.blocked) return err('Profil introuvable.');
      return ok({ profile: { ...p, canFlash: p.looking && p.rel === 'celibataire' && p.id !== u.id, online: online.has(p.id) } });
    },
    async block(s, u, d) {
      const id = Number(d.id); if (!Number.isInteger(id) || id === u.id) return err('Impossible.');
      await db.query('INSERT INTO blocks(blocker, blocked) SELECT $1, id FROM users WHERE id=$2 ON CONFLICT DO NOTHING', [u.id, id]); return ok();
    },
    async unblock(s, u, d) { await db.query('DELETE FROM blocks WHERE blocker=$1 AND blocked=$2', [u.id, Number(d.id) || 0]); return ok(); },
    async blocked(s, u) {
      const { rows } = await db.query('SELECT u.id, u.name, u.avatar FROM blocks b JOIN users u ON u.id=b.blocked WHERE b.blocker=$1', [u.id]);
      return ok({ items: rows });
    },
    async reportUser(s, u, d) {
      const id = Number(d.id);
      if (!Number.isInteger(id) || id === u.id) return err('Impossible.');
      if (hit('rep:' + u.id, 10, 86400e3)) return err('Trop de signalements aujourd\'hui.');
      const { rowCount } = await db.query('INSERT INTO reports(reporter, target, reason) SELECT $1, id, $3 FROM users WHERE id=$2', [u.id, id, clean(d.reason, 200)]);
      if (rowCount) await reportCheck(id, null);
      return ok();
    },

    // --- Rencontres
    async discover(s, u, d) {
      const city = clean(d.city || '', 30).replace(/[%_]/g, '');
      const { rows } = await db.query(`SELECT u.id, u.name, u.avatar, u.bio, u.city, extract(year from now())::int - u.birth_year AS age,
          EXISTS(SELECT 1 FROM flashes f WHERE f.from_id=$1 AND f.to_id=u.id) flashed
        FROM users u WHERE u.id<>$1 AND u.looking AND u.rel='celibataire' AND ${ACTIVE} AND NOT ${blk('$1', 'u.id')}
          AND ($2='' OR u.city ILIKE $2 || '%') ORDER BY u.last_seen DESC LIMIT 40`, [u.id, city]);
      return ok({ items: rows });
    },
    async flash(s, u, d) {
      const id = Number(d.id);
      if (!Number.isInteger(id) || id === u.id) return err('Impossible.');
      if (hit('flash:' + u.id, 30, 86400e3)) return err('Limite de 30 flashs par jour atteinte.');
      const { rows: [t] } = await db.query(`SELECT u.id, u.name FROM users u WHERE u.id=$2 AND u.looking AND u.rel='celibataire' AND ${ACTIVE} AND NOT ${blk('$1', 'u.id')}`, [u.id, id]);
      if (!t) return err('Cette personne n\'est pas disponible.');
      const ins = await db.query('INSERT INTO flashes(from_id, to_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [u.id, id]);
      const { rows: [back] } = await db.query('SELECT 1 AS x FROM flashes WHERE from_id=$1 AND to_id=$2', [id, u.id]);
      if (back && ins.rowCount) {
        push(id, 'notif', { text: `💘 C'est un match avec ${u.name} !` });
        return ok({ matched: true });
      }
      return ok({ matched: !!back });
    },
    async matches(s, u) {
      const { rows } = await db.query(`SELECT u.id, u.name, u.avatar, u.city FROM flashes a JOIN flashes b ON b.from_id=a.to_id AND b.to_id=a.from_id
        JOIN users u ON u.id=a.to_id WHERE a.from_id=$1 AND ${ACTIVE} AND NOT ${blk('$1', 'u.id')} ORDER BY a.at DESC LIMIT 50`, [u.id]);
      return ok({ items: rows });
    },
  };

  io.on('connection', s => {
    s.on('api', async (d, cb) => {
      if (typeof cb !== 'function') return;
      try {
        if (!db) return cb(err('Le réseau demande la base de données.'));
        if (!d || typeof d.a !== 'string' || !Object.hasOwn(H, d.a)) return cb(err('Action inconnue.'));
        if (hit('api:' + s.id, 40, 10000)) return cb(err('Doucement !'));
        let u = null;
        if (!PRE.includes(d.a)) {
          if (s.data.uid) u = (await db.query('SELECT * FROM users WHERE id=$1', [s.data.uid])).rows[0];
          if (!u) return cb({ ...err('Connecte-toi.'), auth: true });
          if (susp(u) && d.a !== 'logout') return cb(err('Compte suspendu pour 24 h après des signalements.'));
        }
        cb(await H[d.a](s, u, d));
      } catch (e) { console.error('Réseau :', e.message); cb(err('Erreur du serveur, réessaie.')); }
    });
    s.on('disconnect', () => detach(s));
  });

  // Modération : /admin/signalements?cle=CLE, /admin/suspendre?cle=CLE&id=ID&heures=24, /admin/statut-supprimer?cle=CLE&id=ID
  const admin = (req, res, next) => process.env.ADMIN_KEY && req.query.cle === process.env.ADMIN_KEY && db ? next() : res.sendStatus(403);
  app.get('/admin/signalements', admin, async (req, res) => {
    const { rows } = await db.query(`SELECT r.id, r.reason, r.at, t.id AS cible_id, t.name AS cible, s.text AS statut, s.id AS statut_id FROM reports r
      JOIN users t ON t.id=r.target LEFT JOIN statuses s ON s.id=r.status_id ORDER BY r.id DESC LIMIT 100`);
    res.json(rows);
  });
  app.get('/admin/suspendre', admin, async (req, res) => {
    await db.query("UPDATE users SET suspended_until = now() + ($2 || ' hours')::interval WHERE id=$1", [Number(req.query.id) || 0, String(Math.min(Number(req.query.heures) || 24, 24 * 365))]);
    push(Number(req.query.id), 'suspended'); res.send('OK');
  });
  app.get('/admin/statut-supprimer', admin, async (req, res) => { await db.query('DELETE FROM statuses WHERE id=$1', [Number(req.query.id) || 0]); io.to('auth').emit('status:new'); res.send('OK'); });

  return { init };
};
