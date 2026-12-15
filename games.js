// Toutes les règles sont vérifiées côté serveur : impossible de tricher depuis le téléphone.
const QUIZ = [
  ["Un « gbaka », c'est quoi ?", ["Un minibus", "Un plat", "Une danse"], 0],
  ["« S'enjailler » veut dire…", ["Se fâcher", "S'amuser", "Dormir"], 1],
  ["Un « kpakpato », c'est quelqu'un qui…", ["Aime les commérages", "Cuisine bien", "Court vite"], 0],
  ["« Daba » en nouchi, c'est…", ["Chanter", "Manger", "Voyager"], 1],
  ["Le garba, c'est de l'attiéké avec…", ["Du thon frit", "Du poulet braisé", "De la sauce graine"], 0],
  ["L'alloco est fait avec…", ["De l'igname", "De la banane plantain", "Du manioc"], 1],
  ["La capitale politique de la Côte d'Ivoire ?", ["Abidjan", "Bouaké", "Yamoussoukro"], 2],
  ["Une « go », c'est…", ["Une fille", "Une voiture", "Une maison"], 0],
  ["« C'est le gbê » veut dire…", ["C'est faux", "C'est la vérité", "C'est cher"], 1],
  ["Le wôrô-wôrô est…", ["Un taxi collectif", "Un instrument", "Un marché"], 0],
  ["Un « gaou », c'est quelqu'un de…", ["Riche", "Naïf", "Grand"], 1],
  ["Quand on dit « Yako », on exprime…", ["La compassion", "La colère", "La joie d'avoir gagné"], 0],
  ["Le gnamakoudji est un jus de…", ["Bissap", "Gingembre", "Ananas"], 1],
  ["Le bangui, c'est…", ["Du vin de palme", "Une sauce", "Un pagne"], 0],
  ["L'attiéké est fait à base de…", ["Maïs", "Riz", "Manioc"], 2],
  ["La sauce graine est faite avec…", ["Des noix de palme", "Des arachides", "Des graines de courge"], 0],
  ["En quelle année la Côte d'Ivoire est-elle devenue indépendante ?", ["1958", "1960", "1962"], 1],
  ["Le premier président de la Côte d'Ivoire ?", ["Félix Houphouët-Boigny", "Henri Konan Bédié", "Robert Guéï"], 0],
  ["Quel est le surnom de l'équipe nationale de football ?", ["Les Lions", "Les Aigles", "Les Éléphants"], 2],
  ["Combien de CAN de football (hommes) la Côte d'Ivoire avait-elle gagnées à la fin 2024 ?", ["Une", "Deux", "Trois"], 2],
  ["Les couleurs du drapeau ivoirien, à partir du mât ?", ["Orange, blanc, vert", "Vert, blanc, orange", "Vert, jaune, rouge"], 0],
  ["La Basilique Notre-Dame de la Paix se trouve à…", ["Grand-Bassam", "Yamoussoukro", "Korhogo"], 1],
  ["Quel groupe a chanté « Premier Gaou » ?", ["Magic System", "Espoir 2000", "Les Garagistes"], 0],
  ["La Côte d'Ivoire est le premier producteur mondial de…", ["Café", "Coton", "Cacao"], 2],
  ["La première capitale de la colonie ivoirienne ?", ["Grand-Bassam", "Man", "Daloa"], 0],
  ["Le Zaouli est une danse masquée du peuple…", ["Gouro", "Ébrié", "Lobi"], 0],
  ["La ville aux « 18 montagnes » est associée à…", ["Bondoukou", "Man", "Gagnoa"], 1],
  ["Le deuxième grand port du pays est à…", ["San-Pédro", "Sassandra", "Aboisso"], 0],
];
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const LINES = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];

const own = p => p === 0 ? [0,1,2,3,4,5] : [6,7,8,9,10,11];
function sow(board, pit) {
  const b = [...board]; let n = b[pit], i = pit; b[pit] = 0;
  while (n > 0) { i = (i + 1) % 12; if (i === pit) continue; b[i]++; n--; }
  return { b, last: i };
}
// Awalé : si l'adversaire n'a plus de graines, il faut le « nourrir ».
function awaleMoves(board, p) {
  let m = own(p).filter(i => board[i] > 0);
  if (own(1 - p).every(i => board[i] === 0)) m = m.filter(i => own(1 - p).some(j => sow(board, i).b[j] > 0));
  return m;
}
function finish(s) {
  s.over = true;
  s.winner = s.score[0] === s.score[1] ? -1 : s.score[0] > s.score[1] ? 0 : 1;
}

// Ludo à 2 : un pion vaut -1 à la base, 0 à 50 sur le circuit, 51 à 55 dans le couloir, 56 arrivé.
const SAFE = [0, 8, 13, 21, 26, 34, 39, 47];
const cell = (p, pos) => (pos + p * 26) % 52;
const ludoMoves = (s, p, die) => [0, 1, 2, 3].filter(i => { const x = s.tokens[p][i]; return x < 0 ? die === 6 : x + die <= 56; });
const dice = () => 1 + Math.floor(Math.random() * 6);
function ludo(s, p, m, roll) {
  if (s.turn !== p) return false;
  if (m === 'roll') {
    if (s.die !== null) return false;
    const die = roll();
    s.rolled = { p, die };
    const moves = ludoMoves(s, p, die);
    if (moves.length) { s.die = die; s.moves = moves; }
    else if (die !== 6) s.turn = 1 - p;
    return true;
  }
  if (s.die === null || !s.moves.includes(m)) return false;
  const pos = s.tokens[p][m] < 0 ? 0 : s.tokens[p][m] + s.die;
  s.tokens[p][m] = pos;
  if (pos <= 50 && !SAFE.includes(cell(p, pos))) {
    s.tokens[1 - p].forEach((x, i) => { if (x >= 0 && x <= 50 && cell(1 - p, x) === cell(p, pos)) s.tokens[1 - p][i] = -1; });
  }
  if (s.tokens[p].every(x => x === 56)) { s.over = true; s.winner = p; }
  else if (s.die !== 6) s.turn = 1 - p;
  s.die = null; s.moves = [];
  return true;
}

// Action ou Vérité : rien de sexuel, rien qui fasse donner son nom, sa photo ou ses contacts.
const VERITES = [
  "Ton plat ivoirien préféré, et pourquoi ?", "La honte la plus drôle que tu as eue à l'école ?", "Quel mot de nouchi tu utilises trop ?",
  "Ton dernier gros fou rire, c'était pour quoi ?", "Tu as déjà fait semblant de dormir pour ne pas faire une commission ?",
  "Quelle chanson tu chantes mal mais avec confiance ?", "Si tu gagnais 10 millions, tu achètes quoi en premier ?",
  "Ton plus gros mensonge quand tu étais petit ?", "Quel talent bizarre tu as ?", "Qu'est-ce qui t'énerve dans le gbaka ?",
  "Tu as déjà envoyé un message à la mauvaise personne ? Raconte sans citer de nom.", "Quel métier tu voulais faire étant enfant ?",
];
const ACTIONS = [
  "Écris une déclaration d'amour à un plat d'alloco.", "Raconte ta journée en utilisant seulement des emojis.",
  "Invente un slogan pour vendre du garba.", "Écris une phrase avec au moins 3 mots de nouchi.",
  "Fais un petit zouglou de 2 lignes sur ton adversaire (gentil !).", "Commente comme un match de foot : quelqu'un qui cherche la monnaie dans le wôrô-wôrô.",
  "Écris ta prochaine phrase à l'envers.", "Fais 3 compliments à ton adversaire sur sa façon d'écrire.",
  "Invente un proverbe et explique-le comme un vieux sage.", "Vends un parapluie cassé à ton adversaire.",
  "Donne un titre de film à ta semaine.", "Imite par écrit une tantie qui marchande au marché.",
];
// Tour : le joueur « turn » choisit Vérité ou Action, l'AUTRE écrit la question (ou tire au hasard), puis turn répond.
const cleanText = t => String(t).trim().slice(0, 200)
  .replace(/(?:\+?\d[\s.\-]*){8,}/g, '[numéro masqué] ')
  .replace(/(https?:\/\/|www\.)\S+/gi, '[lien masqué]');
function verite(s, p, m) {
  if (s.prompt === null && s.kind === null) {            // 1. choix du type
    if (s.turn !== p || (m !== 'v' && m !== 'a')) return false;
    s.kind = m; return true;
  }
  if (s.prompt === null) {                                // 2. l'autre pose la question
    if (s.turn === p) return false;
    let text;
    if (m === 'random') {
      const list = s.kind === 'v' ? VERITES : ACTIONS;
      let left = list.filter(x => !s.used.includes(x));
      if (!left.length) left = list;
      text = left[Math.floor(Math.random() * left.length)]; s.used.push(text);
    } else if (typeof m?.text === 'string') {
      text = cleanText(m.text);
      if (text.length < 3) return 'Écris une vraie question ou un vrai défi.';
    } else return false;
    s.prompt = text; return true;
  }
  if (s.turn !== p) return false;                         // 3. on répond puis on change de tour
  if (m !== 'ok' && m !== 'skip') return false;
  s.prompt = null; s.kind = null; s.turn = 1 - p;
  return true;
}

// 8 américain : cartes de 0 à 51 ; couleur = c / 13, valeur = c % 13 (0 = As, 1 = 2, 7 = 8, 10 = Valet).
const suit = c => Math.floor(c / 13), rank = c => c % 13;
const cardOk = (s, c) => rank(c) === 7 || suit(c) === s.suit || rank(c) === rank(s.top);
function huit(first) {
  const deck = shuffle([...Array(52).keys()]);
  const hands = [deck.splice(0, 7), deck.splice(0, 7)];
  const top = deck.splice(deck.findIndex(c => ![1, 7, 10].includes(rank(c))), 1)[0];
  return { type: 'huit', deck, pile: [], hands, top, suit: suit(top), turn: first, drawn: false, info: '', over: false, winner: null };
}
function draw(s, p, n) {
  for (let i = 0; i < n; i++) {
    if (!s.deck.length) { s.deck = shuffle(s.pile); s.pile = []; }
    if (s.deck.length) s.hands[p].push(s.deck.pop());
  }
}
function playHuit(s, p, m) {
  if (s.turn !== p) return false;
  const next = () => { s.turn = 1 - p; s.drawn = false; };
  if (m === 'draw') {
    if (s.drawn) return false;
    draw(s, p, 1); s.drawn = true; s.info = 'Une carte piochée.';
    if (!s.hands[p].some(c => cardOk(s, c))) next();
    return true;
  }
  if (m === 'pass') { if (!s.drawn) return false; next(); return true; }
  const c = m?.c;
  if (!s.hands[p].includes(c) || !cardOk(s, c) || (rank(c) === 7 && ![0, 1, 2, 3].includes(m.s))) return false;
  s.hands[p] = s.hands[p].filter(x => x !== c);
  s.pile.push(s.top); s.top = c; s.suit = rank(c) === 7 ? m.s : suit(c); s.info = '';
  if (!s.hands[p].length) { s.over = true; s.winner = p; }
  else if (rank(c) === 1) { draw(s, 1 - p, 2); s.drawn = false; s.info = '+2 ! La main reste à celui qui a posé le 2.'; }
  else if (rank(c) === 10) { s.drawn = false; s.info = 'Valet : un tour sauté.'; }
  else next();
  return true;
}

// Les Mots du Maquis : jeu de lettres à nous (plateau 11 x 11, nos propres cases bonus et valeurs).
let dico;
const words = () => dico ||= new Set(require('an-array-of-french-words').map(w => w.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase()));
const N = 11, CENTER = 60;
const VALUES = { E:1, A:1, I:1, N:1, O:1, R:1, S:1, T:1, U:1, L:1, D:2, M:2, G:3, B:3, C:3, P:3, F:4, H:4, V:4, J:6, Q:6, K:8, W:8, X:8, Y:8, Z:8 };
const COUNTS = { E:13, A:9, I:8, N:6, O:6, R:6, S:6, T:6, U:6, L:5, D:3, M:3, G:2, B:2, C:2, P:2, F:2, H:2, V:2, J:1, Q:1, K:1, W:1, X:1, Y:1, Z:1 };
const bonusList = (cells, b) => cells.map(([r, c]) => [r * N + c, b]);
const BONUS = Object.fromEntries([
  ...bonusList([[0,2],[0,8],[2,0],[8,0],[2,10],[8,10],[10,2],[10,8]], 'M3'),
  ...bonusList([[2,2],[2,8],[8,2],[8,8],[0,5],[10,5],[5,0],[5,10]], 'M2'),
  ...bonusList([[1,4],[1,6],[9,4],[9,6],[4,1],[6,1],[4,9],[6,9]], 'L3'),
  ...bonusList([[3,5],[7,5],[5,3],[5,7],[4,4],[4,6],[6,4],[6,6]], 'L2'),
]);
function mots(first) {
  words();
  const bag = shuffle(Object.entries(COUNTS).flatMap(([l, n]) => Array(n).fill(l)));
  return { type: 'mots', board: Array(N * N).fill(null), racks: [bag.splice(0, 7), bag.splice(0, 7)], bag, score: [0, 0], turn: first, empty: 0, info: '', over: false, winner: null };
}
function playMots(s, p, m) {
  if (s.turn !== p) return false;
  if (m === 'pass' || m === 'swap') {
    if (m === 'swap') {
      if (s.bag.length < 7) return 'Plus assez de lettres pour échanger.';
      const old = s.racks[p];
      s.racks[p] = s.bag.splice(0, 7);
      s.bag = shuffle([...s.bag, ...old]);
    }
    s.info = m === 'swap' ? 'Lettres échangées.' : 'Tour passé.';
    s.turn = 1 - p;
    if (++s.empty >= 6) finish(s);
    return true;
  }
  const t = m?.tiles, rack = s.racks[p];
  if (!Array.isArray(t) || !t.length || t.length > rack.length) return false;
  if (!t.every(x => Number.isInteger(x?.r) && x.r >= 0 && x.r < rack.length && Number.isInteger(x.at) && x.at >= 0 && x.at < N * N && s.board[x.at] === null)) return false;
  if (new Set(t.map(x => x.r)).size !== t.length || new Set(t.map(x => x.at)).size !== t.length) return false;
  const b = [...s.board], fresh = new Set(t.map(x => x.at));
  t.forEach(x => b[x.at] = rack[x.r]);
  const row = i => Math.floor(i / N), col = i => i % N;
  const sameRow = t.every(x => row(x.at) === row(t[0].at)), sameCol = t.every(x => col(x.at) === col(t[0].at));
  if (!sameRow && !sameCol) return 'Pose tes lettres sur une seule ligne ou colonne.';
  const ats = t.map(x => x.at).sort((a, c) => a - c);
  for (let i = ats[0]; i <= ats.at(-1); i += sameRow ? 1 : N) if (!b[i]) return 'Il y a un trou dans ton mot.';
  const opening = s.board.every(x => x === null);
  if (opening && !fresh.has(CENTER)) return 'Le premier mot doit passer par la case du milieu ★.';
  const near = i => [i - N, i + N, col(i) ? i - 1 : -1, col(i) < N - 1 ? i + 1 : -1].filter(j => j >= 0 && j < N * N);
  if (!opening && !ats.some(i => near(i).some(j => s.board[j]))) return 'Ton mot doit toucher une lettre déjà posée.';
  const found = new Map();
  for (const at of ats) for (const step of [1, N]) {
    const ok = i => i >= 0 && i < N * N && b[i] && (step === N || row(i) === row(at));
    let i = at; while (ok(i - step)) i -= step;
    const cells = []; for (; ok(i); i += step) cells.push(i);
    if (cells.length > 1) found.set(step + ':' + cells[0], cells);
  }
  if (!found.size) return 'Il faut un mot d\'au moins 2 lettres.';
  let total = 0; const names = [];
  for (const cells of found.values()) {
    const w = cells.map(i => b[i]).join('');
    if (!words().has(w)) return `Mot inconnu : ${w}`;
    let sum = 0, mult = 1;
    for (const i of cells) {
      const bonus = fresh.has(i) ? BONUS[i] : null;
      sum += VALUES[b[i]] * (bonus === 'L2' ? 2 : bonus === 'L3' ? 3 : 1);
      if (bonus === 'M2') mult *= 2; if (bonus === 'M3') mult *= 3;
    }
    total += sum * mult; names.push(w);
  }
  if (t.length === 7) total += 20;
  s.board = b; s.score[p] += total; s.empty = 0; s.info = `${names.join(', ')} : +${total}`;
  const used = new Set(t.map(x => x.r));
  s.racks[p] = rack.filter((_, i) => !used.has(i));
  s.racks[p].push(...s.bag.splice(0, 7 - s.racks[p].length));
  s.turn = 1 - p;
  if (!s.racks[p].length) finish(s);
  return true;
}

function create(type, first) {
  if (type === 'verite') return { type, turn: first, kind: null, prompt: null, used: [], over: false, winner: null };
  if (type === 'huit') return huit(first);
  if (type === 'mots') return mots(first);
  if (type === 'ludo') return { type, tokens: [[-1,-1,-1,-1], [-1,-1,-1,-1]], turn: first, die: null, moves: [], rolled: null, over: false, winner: null };
  if (type === 'morpion') return { type, board: Array(9).fill(null), turn: first, over: false, winner: null };
  if (type === 'pfc') return { type, picks: [null, null], last: null, score: [0, 0], over: false, winner: null };
  if (type === 'awale') { const s = { type, board: Array(12).fill(4), score: [0, 0], turn: first, plies: 0, over: false, winner: null }; s.moves = awaleMoves(s.board, first); return s; }
  if (type === 'quiz') return { type, qs: shuffle(QUIZ).slice(0, 7), i: 0, picks: [null, null], last: null, score: [0, 0], over: false, winner: null };
  return null;
}

function play(s, p, m, roll = dice) {
  if (s.over) return false;
  if (s.type === 'ludo') return ludo(s, p, m, roll);
  if (s.type === 'verite') return verite(s, p, m);
  if (s.type === 'huit') return playHuit(s, p, m);
  if (s.type === 'mots') return playMots(s, p, m);
  if (s.type === 'morpion') {
    if (s.turn !== p || !Number.isInteger(m) || m < 0 || m > 8 || s.board[m] !== null) return false;
    s.board[m] = p;
    if (LINES.some(l => l.every(i => s.board[i] === p))) { s.over = true; s.winner = p; }
    else if (s.board.every(c => c !== null)) { s.over = true; s.winner = -1; }
    else s.turn = 1 - p;
    return true;
  }
  if (s.type === 'pfc') {
    if (![0,1,2].includes(m) || s.picks[p] !== null) return false;
    s.picks[p] = m;
    if (s.picks[1 - p] === null) return true;
    const [a, b] = s.picks;
    if (a !== b) s.score[(a - b + 3) % 3 === 1 ? 0 : 1]++; // 0 pierre, 1 feuille, 2 ciseaux
    s.last = s.picks; s.picks = [null, null];
    const w = s.score.findIndex(x => x >= 3);
    if (w >= 0) { s.over = true; s.winner = w; }
    return true;
  }
  if (s.type === 'quiz') {
    if (![0,1,2].includes(m) || s.picks[p] !== null) return false;
    s.picks[p] = m;
    if (s.picks[1 - p] === null) return true;
    const q = s.qs[s.i];
    s.picks.forEach((x, k) => { if (x === q[2]) s.score[k]++; });
    s.last = { q: q[0], answer: q[1][q[2]], picks: s.picks };
    s.picks = [null, null]; s.i++;
    if (s.i >= s.qs.length) finish(s);
    return true;
  }
  if (s.type === 'awale') {
    if (s.turn !== p || !awaleMoves(s.board, p).includes(m)) return false;
    let { b, last } = sow(s.board, m);
    const opp = own(1 - p), taken = [];
    for (let i = last; opp.includes(i) && (b[i] === 2 || b[i] === 3); i--) taken.push(i);
    const left = opp.filter(i => !taken.includes(i)).reduce((t, i) => t + b[i], 0);
    if (left > 0) for (const i of taken) { s.score[p] += b[i]; b[i] = 0; } // pas de « grand chelem »
    s.board = b; s.turn = 1 - p; s.plies++;
    s.moves = awaleMoves(b, s.turn);
    if (s.score[p] >= 25 || !s.moves.length || s.plies >= 200) {
      if (s.score[p] < 25) for (let k = 0; k < 2; k++) s.score[k] += own(k).reduce((t, i) => t + b[i], 0);
      finish(s);
    }
    return true;
  }
  return false;
}

// Ce que voit le joueur p : jamais le choix secret de l'adversaire ni les réponses du quiz.
function view(s, p) {
  const v = { ...s, you: p };
  if (s.picks) { v.picked = s.picks[p]; delete v.picks; }
  if (s.type === 'quiz') { delete v.qs; v.total = s.qs.length; if (!s.over) v.question = { text: s.qs[s.i][0], choices: s.qs[s.i][1] }; }
  if (s.type === 'verite') delete v.used;
  if (s.type === 'huit') { v.hand = s.hands[p]; v.others = s.hands[1 - p].length; delete v.hands; delete v.deck; delete v.pile; }
  if (s.type === 'mots') { v.rack = s.racks[p]; v.left = s.bag.length; v.bonus = BONUS; v.values = VALUES; delete v.racks; delete v.bag; }
  return v;
}
const TYPES = ['ludo', 'morpion', 'pfc', 'awale', 'quiz', 'verite', 'huit', 'mots'];
module.exports = { create, play, view, words, TYPES };
