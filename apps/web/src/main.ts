/**
 * Versão web do Presidente: mesma regra e mesmos bots do app, rodando no navegador.
 * UI em DOM puro; todo o estado do jogo vem do motor (@presidente/engine).
 */
import {
  applyMove,
  autoMove,
  Card,
  GameEvent,
  GameState,
  legalMoves,
  MAX_PLAYERS,
  MIN_PLAYERS,
  Move,
  mulberry32,
  newGame,
  nextOrder,
  publicView,
  rankLabel,
  titleForPosition,
  TURN_SECONDS,
  validateMove,
} from '@presidente/engine';
import { BotLevel, chooseMove } from '@presidente/bots';

const ME = 'Você';
const SUIT: Record<string, string> = { C: '♣', D: '♦', H: '♥', S: '♠' };
const ICON: Record<string, string> = {
  Presidente: '👑',
  'Vice-presidente': '🥈',
  Intermediário: '',
  'Vice-lixeiro': '🥄',
  Lixeiro: '🗑️',
};
const LEVELS: { id: BotLevel; label: string }[] = [
  { id: 'easy', label: 'Fácil' },
  { id: 'medium', label: 'Médio' },
  { id: 'hard', label: 'Difícil' },
];

const app = document.getElementById('app') as HTMLElement;

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------
let players = 8;
let level: BotLevel = 'medium';

interface Match {
  playerIds: string[];
  matchNo: number;
  previousOrder?: string[];
  state: GameState;
  started: boolean;
  deadline: number;
  selected: string[];
  log: string[];
  rnd: () => number;
}

let match: Match | null = null;
let botTimer: number | undefined;
let clock: number | undefined;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const cardsText = (cards: Card[]) => cards.map((c) => rankLabel(c.rank)).join(' ');
const mySeat = (m: Match) => m.state.players.findIndex((p) => p.id === ME);
const myHand = (m: Match) => (m.state.players[mySeat(m)] as { hand: Card[] }).hand;
const isMyTurn = (m: Match) => m.started && m.state.phase === 'playing' && m.state.turn === mySeat(m);

function startMatch(playerIds: string[], matchNo: number, previousOrder?: string[]): void {
  const seed = Math.floor(Math.random() * 2 ** 31);
  match = {
    playerIds,
    matchNo,
    previousOrder,
    state: newGame(playerIds, { seed, previousOrder }),
    started: false,
    deadline: 0,
    selected: [],
    log: [],
    rnd: mulberry32(seed + 7919),
  };
  render();
}

function describeEvents(events: GameEvent[], before: GameState): string[] {
  const name = (seat: number) => (before.players[seat] as { id: string }).id;
  const lines: string[] = [];
  for (const e of events) {
    if (e.type === 'play') lines.push(`${name(e.seat)} jogou ${cardsText(e.cards)}${e.kill ? ' (K mata!)' : ''}`);
    else if (e.type === 'pass') lines.push(`${name(e.seat)} passou`);
    else if (e.type === 'out') lines.push(`${name(e.seat)} saiu em ${e.position}º lugar`);
  }
  return lines.reverse();
}

function act(move: Move): void {
  const m = match;
  if (!m || m.state.phase !== 'playing') return;
  const { state, events } = applyMove(m.state, move);
  m.log = [...describeEvents(events, m.state), ...m.log].slice(0, 4);
  m.state = state;
  m.selected = [];
  m.deadline = Date.now() + TURN_SECONDS * 1000;
  render();
}

function scheduleBot(): void {
  window.clearTimeout(botTimer);
  const m = match;
  if (!m || !m.started || m.state.phase !== 'playing' || m.state.turn === mySeat(m)) return;
  const seat = m.state.turn;
  botTimer = window.setTimeout(() => {
    const cur = match;
    if (!cur || cur.state.phase !== 'playing' || cur.state.turn !== seat) return;
    act(chooseMove(publicView(cur.state, seat), level, cur.rnd));
  }, 650 + m.rnd() * 900);
}

function tapCard(id: string): void {
  const m = match;
  if (!m || !isMyTurn(m)) return;
  const hand = myHand(m);
  const card = hand.find((c) => c.id === id);
  if (!card) return;
  const pile = m.state.pile;
  if (pile) {
    if (card.rank <= pile.rank) return;
    const group = hand.filter((c) => c.rank === card.rank);
    if (group.length < pile.count) return;
    m.selected = m.selected.includes(id) ? [] : group.slice(0, pile.count).map((c) => c.id);
  } else if (m.selected.includes(id)) {
    m.selected = m.selected.filter((x) => x !== id);
  } else {
    const first = hand.find((c) => c.id === m.selected[0]);
    m.selected =
      !m.state.mustSingle && first && first.rank === card.rank && m.selected.length < 4
        ? [...m.selected, id]
        : [id];
  }
  render();
}

// ---------------------------------------------------------------------------
// Desenho
// ---------------------------------------------------------------------------
function cardHtml(c: Card, o: { sel?: boolean; dim?: boolean; sm?: boolean; tap?: boolean } = {}): string {
  const red = c.suit === 'D' || c.suit === 'H';
  const cls = ['card', red ? 'red' : '', o.sel ? 'sel' : '', o.dim ? 'dim' : '', o.sm ? 'sm' : ''].join(' ');
  const inner = `<span class="r">${rankLabel(c.rank)}</span><span class="s">${SUIT[c.suit]}</span>`;
  return o.tap
    ? `<button class="${cls}" data-card="${c.id}" aria-label="${rankLabel(c.rank)} de ${SUIT[c.suit]}">${inner}</button>`
    : `<div class="${cls}">${inner}</div>`;
}

function homeHtml(): string {
  return `<div class="home">
    <div style="font-size:56px" aria-hidden="true">👑</div>
    <h1>Presidente</h1>
    <p class="sub">Esvazie a mão primeiro. Cada jogada: no máximo ${TURN_SECONDS} segundos.</p>
    <div class="lab">Jogadores (você + bots)</div>
    <div class="stepper">
      <button data-act="minus" aria-label="Menos jogadores">−</button>
      <output>${players}</output>
      <button data-act="plus" aria-label="Mais jogadores">+</button>
    </div>
    <div class="lab">Nível dos bots</div>
    <div class="levels">${LEVELS.map((l) => `<button data-level="${l.id}" aria-pressed="${l.id === level}">${l.label}</button>`).join('')}</div>
    <button class="go" data-act="play">Jogar contra bots</button>
    <div class="note">Jogo online com amigos: em breve</div>
  </div>`;
}

function statusText(m: Match): string {
  const s = m.state;
  if (s.phase === 'finished') return 'Fim da partida';
  if (!m.started) return '';
  if (isMyTurn(m)) {
    if (s.pile) return `Sua vez: jogue ${s.pile.count} carta(s) maior(es) ou passe`;
    return s.mustSingle ? 'Sua vez: abra com 1 carta' : 'Sua vez: abra com 1 a 4 cartas iguais';
  }
  return `Vez de ${(s.players[s.turn] as { id: string }).id}`;
}

function legalRanks(m: Match): Set<number> {
  const ranks = new Set<number>();
  if (!isMyTurn(m)) return ranks;
  const hand = myHand(m);
  for (const mv of legalMoves(m.state)) {
    if (mv.type !== 'play') continue;
    const c = hand.find((h) => h.id === mv.cardIds[0]);
    if (c) ranks.add(c.rank);
  }
  return ranks;
}

function gameHtml(m: Match): string {
  const s = m.state;
  const n = s.players.length;
  const me = mySeat(m);
  const done = s.phase === 'finished';
  const my = isMyTurn(m);
  const canPlay = my && m.selected.length > 0 && validateMove(s, { type: 'play', cardIds: m.selected }) === null;
  const canPass = my && s.pile !== null;
  const ranks = legalRanks(m);
  const myTitle = titleForPosition(me, n);

  const chips = s.players
    .map((p, seat) => {
      if (seat === me) return '';
      const out = s.finished.includes(seat);
      const t = titleForPosition(seat, n);
      const info = out ? `saiu ${s.finished.indexOf(seat) + 1}º` : s.passed[seat] ? 'passou' : `${p.hand.length} cartas`;
      return `<div class="chip ${!done && s.turn === seat ? 'turn' : ''} ${out || s.passed[seat] ? 'faded' : ''}"><b>${ICON[t]} ${esc(p.id)}</b><span>${info}</span></div>`;
    })
    .join('');

  const pile = s.pile
    ? s.pile.cards.map((c) => cardHtml(c, { sm: true })).join('')
    : `<div class="card sm back"></div>`;
  const by = s.pile ? esc((s.players[s.pile.seat] as { id: string }).id) : '';

  const hand = myHand(m)
    .map((c) => cardHtml(c, { sel: m.selected.includes(c.id), dim: my && !ranks.has(c.rank), tap: true }))
    .join('');

  const myExchange = s.exchange.filter((r) => r.from === me || r.to === me);
  const start = !m.started && !done
    ? `<div class="overlay"><div class="modal">
        <h2>Cargos da partida ${m.matchNo}</h2>
        <ol>${s.players.map((p, seat) => `<li class="${p.id === ME ? 'me' : ''}">${seat + 1}º ${ICON[titleForPosition(seat, n)]} ${titleForPosition(seat, n)}: ${esc(p.id)}</li>`).join('')}</ol>
        ${myExchange.length ? `<h3>Troca de cartas</h3>${myExchange.map((r) => `<div>${r.from === me ? 'Você deu' : 'Você recebeu'}: ${cardsText(r.cards)}</div>`).join('')}` : ''}
        <p class="hint">Cada jogada tem no máximo ${TURN_SECONDS} segundos.</p>
        <button class="btn primary" data-act="start">Começar</button>
      </div></div>`
    : '';

  const end = done && s.ranking
    ? `<div class="overlay"><div class="modal">
        <h2>Resultado</h2>
        <ol>${s.ranking.map((seat, pos) => { const id = (s.players[seat] as { id: string }).id; return `<li class="${id === ME ? 'me' : ''}">${pos + 1}º ${ICON[titleForPosition(pos, n)]} ${titleForPosition(pos, n)}: ${esc(id)}</li>`; }).join('')}</ol>
        <button class="btn primary" data-act="next">Próxima partida</button>
        <button class="btn" data-act="exit">Voltar ao início</button>
      </div></div>`
    : '';

  return `<div class="game">
    <div class="top"><span>Partida ${m.matchNo}</span><button data-act="exit">Sair</button></div>
    <div class="chips">${chips}</div>
    <div class="table">
      <div class="pile">${pile}</div>
      <div class="by">${by}</div>
      <div class="status" aria-live="polite">${statusText(m)}</div>
      <div class="log">${m.log.slice(0, 3).map((l) => `<div>${esc(l)}</div>`).join('')}</div>
    </div>
    <div class="timer"><div class="track"><div class="fill" id="fill"></div></div><div class="secs" id="secs"></div></div>
    <div class="actions">
      <button class="btn" data-act="pass" ${canPass ? '' : 'disabled'}>Passar</button>
      <button class="btn" data-act="lowest" ${my ? '' : 'disabled'}>Menor jogável</button>
      <button class="btn primary" data-act="playcards" ${canPlay ? '' : 'disabled'}>Jogar${m.selected.length ? ` (${m.selected.length})` : ''}</button>
    </div>
    <div class="handhead"><span>${ICON[myTitle]} ${ME}: ${myTitle}</span><span>${s.finished.includes(me) ? `saiu ${s.finished.indexOf(me) + 1}º` : `${myHand(m).length} cartas`}</span></div>
    <div class="hand" id="hand">${hand}</div>
    ${start}${end}
  </div>`;
}

function render(): void {
  if (!match) {
    window.clearInterval(clock);
    window.clearTimeout(botTimer);
    app.innerHTML = homeHtml();
    return;
  }
  const prev = document.getElementById('hand');
  const scroll = prev ? prev.scrollLeft : 0;
  app.innerHTML = gameHtml(match);
  const h = document.getElementById('hand');
  if (h) h.scrollLeft = scroll;
  updateTimer();
  scheduleBot();
}

let lastBuzz = -1;
function updateTimer(): void {
  const m = match;
  const fill = document.getElementById('fill');
  const secs = document.getElementById('secs');
  if (!m || !fill || !secs) return;
  if (!m.started || m.state.phase !== 'playing') {
    fill.style.width = '100%';
    secs.textContent = '';
    return;
  }
  const left = Math.max(0, Math.ceil((m.deadline - Date.now()) / 1000));
  fill.style.width = `${(left / TURN_SECONDS) * 100}%`;
  fill.style.background = left > 10 ? 'var(--ok)' : left > 5 ? 'var(--warn)' : 'var(--danger)';
  secs.style.color = fill.style.background;
  secs.textContent = `${left}s`;
  if (isMyTurn(m) && left === 5 && lastBuzz !== m.deadline) {
    lastBuzz = m.deadline;
    try { navigator.vibrate?.(80); } catch { /* sem vibração */ }
  }
}

function tick(): void {
  const m = match;
  if (!m || !m.started || m.state.phase !== 'playing') return;
  if (Date.now() >= m.deadline) act(autoMove(m.state)); // tempo esgotado: abrindo = menor carta; respondendo = passa
  else updateTimer();
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
app.addEventListener('click', (ev) => {
  const t = (ev.target as HTMLElement).closest('[data-act],[data-level],[data-card]') as HTMLElement | null;
  if (!t) return;
  if (t.dataset.card) return tapCard(t.dataset.card);
  if (t.dataset.level) {
    level = t.dataset.level as BotLevel;
    return render();
  }
  const m = match;
  switch (t.dataset.act) {
    case 'minus': players = Math.max(MIN_PLAYERS, players - 1); return render();
    case 'plus': players = Math.min(MAX_PLAYERS, players + 1); return render();
    case 'play':
      startMatch([ME, ...Array.from({ length: players - 1 }, (_, i) => `Bot ${i + 1}`)], 1);
      return;
    case 'start':
      if (m) { m.started = true; m.deadline = Date.now() + TURN_SECONDS * 1000; render(); }
      return;
    case 'next':
      if (m) startMatch(m.playerIds, m.matchNo + 1, nextOrder(m.state));
      return;
    case 'exit':
      match = null;
      return render();
    case 'pass':
      if (m && isMyTurn(m) && m.state.pile) act({ type: 'pass' });
      return;
    case 'playcards':
      if (m && isMyTurn(m) && validateMove(m.state, { type: 'play', cardIds: m.selected }) === null) act({ type: 'play', cardIds: m.selected });
      return;
    case 'lowest':
      if (m && isMyTurn(m)) {
        const mv = legalMoves(m.state).find((x) => x.type === 'play');
        if (mv && mv.type === 'play') { m.selected = mv.cardIds; render(); }
      }
      return;
  }
});

clock = window.setInterval(tick, 250);
render();
