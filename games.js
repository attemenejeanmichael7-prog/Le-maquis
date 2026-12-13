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

function create(type, first) {
  if (type === 'morpion') return { type, board: Array(9).fill(null), turn: first, over: false, winner: null };
  if (type === 'pfc') return { type, picks: [null, null], last: null, score: [0, 0], over: false, winner: null };
  if (type === 'awale') { const s = { type, board: Array(12).fill(4), score: [0, 0], turn: first, plies: 0, over: false, winner: null }; s.moves = awaleMoves(s.board, first); return s; }
  if (type === 'quiz') return { type, qs: shuffle(QUIZ).slice(0, 5), i: 0, picks: [null, null], last: null, score: [0, 0], over: false, winner: null };
  return null;
}

function play(s, p, m) {
  if (s.over) return false;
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
  return v;
}
module.exports = { create, play, view };
