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
  PublicView,
  rankLabel,
  titleForPosition,
  TURN_SECONDS,
  validateMove,
} from '@presidente/engine';
import { BotLevel, chooseMove, pickBotNames } from '@presidente/bots';

let ME = 'Você'; // nome do jogador (escolhido na tela inicial)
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
  /** Resultado já foi gravado no ranking. */
  recorded: boolean;
  /** Partida em rede: quem manda é o servidor da mesa. */
  online?: boolean;
  /** Sou o anfitrião da mesa (só ele começa a próxima partida). */
  leader?: boolean;
  /** Número do último lance recebido do servidor (evita repetir animações). */
  seq?: number;
}

let match: Match | null = null;
let botTimer: number | undefined;
let clock: number | undefined;

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const cardsText = (cards: Card[]) => cards.map((c) => rankLabel(c.rank)).join(' ');
const mySeat = (m: Match) => m.state.players.findIndex((p) => p.id === ME);
const myHand = (m: Match) => (m.state.players[mySeat(m)] as { hand: Card[] }).hand;
const isMyTurn = (m: Match) => m.started && m.state.phase === 'playing' && m.state.turn === mySeat(m);
/** Já esvaziei a mão: não jogo mais nesta partida, só assisto os outros terminarem. */
const humanOut = (m: Match) => m.state.phase === 'playing' && m.state.finished.includes(mySeat(m));

function startMatch(playerIds: string[], matchNo: number, previousOrder?: string[]): void {
  closeFx();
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
    recorded: false,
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
  if (m.online) {
    // em rede o servidor valida e confere os 20 s; aqui só enviamos a jogada
    sendNet({ t: 'move', move });
    m.selected = [];
    render();
    return;
  }
  const { state, events } = applyMove(m.state, move);
  m.log = [...describeEvents(events, m.state), ...m.log].slice(0, 4);
  m.state = state;
  m.selected = [];
  m.deadline = Date.now() + TURN_SECONDS * 1000; // novo turno = novos 20 s (abrindo ou respondendo)
  recordResult(m);
  render();
  checkFx(m, events);
}

// ---------------------------------------------------------------------------
// Animações: Presidente (saiu em 1º) e Lixeiro (ficou em último)
// ---------------------------------------------------------------------------
let fxTimer: number | undefined;

function closeFx(): void {
  window.clearTimeout(fxTimer);
  document.getElementById('fx')?.remove();
}

function confettiHtml(): string {
  const colors = ['#f5c542', '#fbfaf5', '#43c06c', '#e5484d', '#5aa9ff'];
  return `<div class="conf" aria-hidden="true">${Array.from({ length: 40 }, (_, i) => {
    const left = Math.round((i * 97) % 100);
    const delay = ((i * 37) % 20) / 10;
    const dur = 2.2 + ((i * 13) % 15) / 10;
    return `<i style="left:${left}%;animation-delay:${delay}s;animation-duration:${dur}s;background:${colors[i % colors.length]}"></i>`;
  }).join('')}</div>`;
}

function showFx(kind: 'president' | 'trash', m: Match): void {
  closeFx();
  const el = document.createElement('div');
  el.id = 'fx';
  el.className = `fx ${kind}`;
  el.setAttribute('role', 'dialog');
  if (kind === 'president') {
    el.innerHTML = `<div class="rays" aria-hidden="true"></div>${confettiHtml()}
      <div class="crown" aria-hidden="true">👑</div>
      <div class="word">PRESIDENTE!</div>
      <div class="fxsub">Você saiu em 1º lugar</div>
      <div class="tap">toque para continuar</div>`;
  } else {
    const left = myHand(m).slice(0, 6);
    el.innerHTML = `<div class="stage" aria-hidden="true">
        ${left.map((c, i) => `<div class="drop" style="--dx:${(i - 2.5) * 34}px;--rot:${(i % 2 ? 1 : -1) * (20 + i * 12)}deg;animation-delay:${0.2 + i * 0.28}s">${cardHtml(c, { sm: true })}</div>`).join('')}
        <div class="bin">🗑️</div>
      </div>
      <div class="word">LIXEIRO!</div>
      <div class="fxsub">Você ficou em último lugar</div>
      <div class="tap">toque para continuar</div>`;
  }
  el.addEventListener('click', closeFx);
  document.body.appendChild(el);
  fxTimer = window.setTimeout(closeFx, kind === 'president' ? 4200 : 5200);
}

function checkFx(m: Match, events: GameEvent[]): void {
  const me = mySeat(m);
  if (events.some((e) => e.type === 'out' && e.seat === me && e.position === 1)) showFx('president', m);
  else if (m.state.phase === 'finished' && m.state.ranking && m.state.ranking[m.state.ranking.length - 1] === me) showFx('trash', m);
}

function scheduleBot(): void {
  window.clearTimeout(botTimer);
  const m = match;
  if (!m || m.online || !m.started || m.state.phase !== 'playing' || m.state.turn === mySeat(m)) return;
  const seat = m.state.turn;
  botTimer = window.setTimeout(() => {
    const cur = match;
    if (!cur || cur.state.phase !== 'playing' || cur.state.turn !== seat) return;
    act(chooseMove(publicView(cur.state, seat), level, cur.rnd));
  }, humanOut(m) ? 180 + m.rnd() * 140 : 650 + m.rnd() * 900); // quem já saiu assiste mais rápido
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
// Jogo em rede: a mesa roda no celular do anfitrião e todos jogam só pelo roteador
// ---------------------------------------------------------------------------
interface LobbyMsg {
  phase: string;
  you: string;
  leader: boolean;
  seats: number;
  level: BotLevel;
  players: { name: string; online: boolean; leader: boolean }[];
}

const TOKEN_KEY = 'presidente.v1.token';
const net = {
  ws: null as WebSocket | null,
  token: '',
  active: false, // já entrou na mesa
  joinedConn: false, // esta conexão já foi aceita
  connecting: false,
  reconnecting: false,
  retry: undefined as number | undefined,
  error: '',
  toast: '',
  lobby: null as LobbyMsg | null,
};
try { net.token = localStorage.getItem(TOKEN_KEY) ?? ''; } catch { /* ignora */ }

/** O jogo em rede só existe quando a página é aberta pelo endereço da mesa (http://IP:porta). */
const netAvailable = () => location.protocol === 'http:' && !!location.host;
const netUrl = () => `ws://${location.host}/ws`;
function sendNet(o: object): void {
  if (net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify(o));
}

function connectNet(silent = false): void {
  window.clearTimeout(net.retry);
  net.connecting = true;
  net.joinedConn = false;
  net.error = '';
  let ws: WebSocket;
  try {
    ws = new WebSocket(netUrl());
  } catch {
    net.connecting = false;
    net.error = 'Não consegui abrir a conexão com a mesa.';
    render();
    return;
  }
  net.ws = ws;
  ws.onopen = () => {
    net.connecting = false;
    ws.send(JSON.stringify(silent ? { t: 'resume', token: net.token } : { t: 'join', name: cleanName(playerName), token: net.token }));
  };
  ws.onmessage = (ev) => {
    try { handleNet(JSON.parse(String(ev.data))); } catch { /* ignora mensagem estranha */ }
  };
  ws.onclose = () => {
    if (net.ws !== ws) return;
    net.ws = null;
    net.connecting = false;
    if (net.active) {
      net.reconnecting = true; // caiu no meio do jogo: tenta voltar sozinho
      render();
      net.retry = window.setTimeout(() => connectNet(), 2000);
    } else if (silent) {
      render(); // retomada silenciosa não achou a mesa: fica na tela inicial
    } else {
      if (!net.error) net.error = 'Não encontrei a mesa. Confira se o anfitrião ligou a mesa e se você está no mesmo Wi-Fi.';
      render();
    }
  };
  ws.onerror = () => { /* o onclose cuida */ };
  render();
}

function leaveNet(): void {
  window.clearTimeout(net.retry);
  sendNet({ t: 'leave' });
  const ws = net.ws;
  net.ws = null;
  net.active = false;
  net.reconnecting = false;
  net.connecting = false;
  net.lobby = null;
  net.error = '';
  try { ws?.close(); } catch { /* ignora */ }
  closeFx();
  match = null;
  screen = 'home';
  render();
}

/** Monta um GameState a partir do que o servidor mostra ao jogador: só a própria mão; das outras, a contagem. */
function viewToState(v: PublicView): GameState {
  const hidden = (i: number): Card => ({ id: `?${i}`, rank: -1, suit: 'S', deck: 0 });
  return {
    players: v.playerIds.map((id, seat) => ({
      id,
      hand: seat === v.mySeat ? v.myHand : Array.from({ length: v.handCounts[seat] ?? 0 }, (_, i) => hidden(i)),
    })),
    phase: v.phase,
    turn: v.turn,
    pile: v.pile,
    passed: v.passed,
    mustSingle: v.mustSingle,
    finished: v.finished,
    ranking: v.ranking,
    burned: [],
    exchange: v.myExchange,
  };
}

interface GameMsg {
  phase: 'intro' | 'playing' | 'finished';
  matchNo: number;
  seq: number;
  leader: boolean;
  now: number;
  deadline: number;
  view: PublicView;
  lines: string[];
  events: GameEvent[];
}

function applyGame(msg: GameMsg): void {
  const state = viewToState(msg.view);
  let m = match;
  const isNew = !m || !m.online || m.matchNo !== msg.matchNo;
  if (isNew || !m) {
    closeFx();
    m = match = {
      playerIds: msg.view.playerIds,
      matchNo: msg.matchNo,
      state,
      started: false,
      deadline: 0,
      selected: [],
      log: [],
      rnd: Math.random,
      recorded: false,
      online: true,
      leader: msg.leader,
      seq: -1,
    };
  }
  m.state = state;
  m.leader = msg.leader;
  m.started = msg.phase !== 'intro';
  m.deadline = msg.deadline ? msg.deadline - (msg.now - Date.now()) : 0; // relógio do servidor -> deste aparelho
  const fresh = msg.seq !== m.seq;
  if (fresh) {
    m.seq = msg.seq;
    m.log = [...msg.lines, ...m.log].slice(0, 4);
  }
  if (!isMyTurn(m) || fresh) m.selected = [];
  recordResult(m);
  render();
  if (fresh) checkFx(m, msg.events);
}

function handleNet(msg: { t: string; [k: string]: unknown }): void {
  switch (msg.t) {
    case 'joined':
      net.active = true;
      net.joinedConn = true;
      net.reconnecting = false;
      net.token = String(msg.token);
      try { localStorage.setItem(TOKEN_KEY, net.token); } catch { /* ignora */ }
      ME = String(msg.name);
      if (!match) screen = 'lobby';
      return render();
    case 'lobby':
      net.lobby = msg as unknown as LobbyMsg;
      if (net.lobby.phase === 'lobby') {
        closeFx();
        match = null; // a mesa voltou ao começo
        screen = 'lobby';
      }
      return render();
    case 'noresume': {
      // a mesa não guardou meu lugar (ex.: servidor reiniciado): volta ao início sem alarde
      const ws = net.ws;
      net.ws = null;
      net.active = false;
      try { ws?.close(); } catch { /* ignora */ }
      return render();
    }
    case 'game':
      return applyGame(msg as unknown as GameMsg);
    case 'error':
      if (!net.joinedConn) {
        // recusado ao entrar (nome repetido, partida em andamento...)
        net.error = String(msg.message);
        net.active = false;
        const ws = net.ws;
        net.ws = null;
        try { ws?.close(); } catch { /* ignora */ }
        match = null;
        screen = 'lobby';
        return render();
      }
      net.toast = String(msg.message);
      render();
      window.setTimeout(() => { net.toast = ''; render(); }, 2500);
      return;
  }
}

function lobbyHtml(): string {
  const L = net.lobby;
  if (!net.active || !L) {
    return `<div class="home">
      <h1 style="font-size:30px">Mesa na rede</h1>
      <p class="sub">${net.error ? esc(net.error) : 'Entrando na mesa…'}</p>
      <button class="go" data-act="netback">Voltar</button>
    </div>`;
  }
  const waiting = L.phase === 'finished';
  const controls =
    L.leader && !waiting
      ? `<div class="lab">Jogadores na mesa (os bots completam)</div>
         <div class="stepper">
           <button data-act="netminus" aria-label="Menos jogadores">−</button>
           <output>${L.seats}</output>
           <button data-act="netplus" aria-label="Mais jogadores">+</button>
         </div>
         <div class="lab">Nível dos bots</div>
         <div class="levels">${LEVELS.map((l) => `<button data-netlevel="${l.id}" aria-pressed="${l.id === L.level}">${l.label}</button>`).join('')}</div>
         <button class="go" data-act="netstart">Começar partida</button>`
      : `<p class="sub" style="margin-top:18px">${waiting ? 'A partida terminou. Aguarde o anfitrião começar a próxima.' : 'Aguardando o anfitrião começar a partida…'}</p>`;
  return `<div class="home lobby">
    <h1 style="font-size:30px">Mesa na rede</h1>
    <div class="note" style="margin:0 0 8px">Endereço da mesa: ${esc(location.host)}</div>
    <div class="lab">Na mesa (${L.players.length})</div>
    <ul class="plist">${L.players.map((p) => `<li class="${p.name === ME ? 'me' : ''}">${p.leader ? '👑 ' : ''}${esc(p.name)}${p.online ? '' : ' <small>(sem conexão)</small>'}</li>`).join('')}</ul>
    ${controls}
    <button class="linkbtn" data-act="netback">Sair da mesa</button>
  </div>`;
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

// ---------------------------------------------------------------------------
// Nome do jogador e ranking (salvos neste aparelho/navegador)
// ---------------------------------------------------------------------------
interface Score { pts: number; games: number; pres: number; lix: number }
interface HistoryItem { t: number; n: number; pos: number; title: string; name: string }
interface Saved { scores: Record<string, Score>; history: HistoryItem[] }

const STORE_KEY = 'presidente.v1';
const NAME_KEY = 'presidente.v1.name';

function loadSaved(): Saved {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const o = JSON.parse(raw) as Saved;
      if (o && typeof o.scores === 'object' && Array.isArray(o.history)) return o;
    }
  } catch { /* sem armazenamento: o ranking vale só até fechar a página */ }
  return { scores: {}, history: [] };
}
function persist(): void {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch { /* ignora */ }
}

let saved: Saved = loadSaved();
let playerName = '';
try { playerName = localStorage.getItem(NAME_KEY) ?? ''; } catch { /* ignora */ }
let screen: 'home' | 'ranking' | 'lobby' = 'home';
let confirmReset = false;

const cleanName = (raw: string) => raw.replace(/\s+/g, ' ').trim().slice(0, 12);

/** Pontos de uma partida: 1º ganha (jogadores − 1), o último ganha 0. */
function recordResult(m: Match): void {
  const s = m.state;
  if (m.recorded || s.phase !== 'finished' || !s.ranking) return;
  m.recorded = true;
  const n = s.players.length;
  s.ranking.forEach((seat, pos) => {
    const id = (s.players[seat] as { id: string }).id;
    const e = saved.scores[id] ?? (saved.scores[id] = { pts: 0, games: 0, pres: 0, lix: 0 });
    e.pts += n - (pos + 1);
    e.games += 1;
    if (pos === 0) e.pres += 1;
    if (pos === n - 1) e.lix += 1;
  });
  const myPos = s.ranking.findIndex((seat) => (s.players[seat] as { id: string }).id === ME);
  saved.history = [
    { t: Date.now(), n, pos: myPos + 1, title: titleForPosition(myPos, n), name: ME },
    ...saved.history,
  ].slice(0, 50);
  persist();
}

function rankRows(limit: number): string {
  const rows = Object.entries(saved.scores)
    .sort((a, b) => b[1].pts - a[1].pts || b[1].pres - a[1].pres || a[0].localeCompare(b[0]))
    .slice(0, limit);
  if (!rows.length) return '<p class="empty">Ainda sem partidas. Termine uma partida para entrar no ranking.</p>';
  return (
    `<div class="rk head"><span>#</span><span>Jogador</span><span>Jogos</span><span>Pontos</span></div>` +
    rows
      .map(
        ([name, e], i) =>
          `<div class="rk ${name === ME ? 'me' : ''}"><span>${i + 1}</span><span class="nm">${esc(name)}<small>${e.pres ? ` 👑${e.pres}` : ''}${e.lix ? ` 🗑️${e.lix}` : ''}</small></span><span>${e.games}</span><span><b>${e.pts}</b></span></div>`,
      )
      .join('')
  );
}

function rankingHtml(): string {
  const hist = saved.history.slice(0, 10);
  return `<div class="rank">
    <div class="top"><button data-act="back">‹ Voltar</button><span>Ranking</span><span style="width:72px"></span></div>
    <div class="rank-body">
      <p class="empty" style="margin-top:0">Pontos por partida: 1º lugar ganha (jogadores − 1) e o último ganha 0.</p>
      ${rankRows(30)}
      <h3 class="sec">Últimas partidas</h3>
      ${hist.length ? hist.map((h) => `<div class="hist"><span>${new Date(h.t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} · ${esc(h.name)}</span><span>${h.pos}º de ${h.n} · ${ICON[h.title] ?? ''} ${h.title}</span></div>`).join('') : '<p class="empty">Nenhuma partida salva ainda.</p>'}
      <button class="btn danger" data-act="reset">${confirmReset ? 'Toque de novo para apagar tudo' : 'Zerar ranking'}</button>
    </div>
  </div>`;
}

function homeHtml(): string {
  return `<div class="home">
    <div style="font-size:56px" aria-hidden="true">👑</div>
    <h1>Presidente</h1>
    <p class="sub">Esvazie a mão primeiro. Cada jogada: no máximo ${TURN_SECONDS} segundos.</p>
    <label class="lab" for="nameInput">Seu nome</label>
    <input id="nameInput" class="name" maxlength="12" autocomplete="nickname" placeholder="Você" value="${esc(playerName)}">
    <div class="lab">Jogadores (você + bots)</div>
    <div class="stepper">
      <button data-act="minus" aria-label="Menos jogadores">−</button>
      <output>${players}</output>
      <button data-act="plus" aria-label="Mais jogadores">+</button>
    </div>
    <div class="lab">Nível dos bots</div>
    <div class="levels">${LEVELS.map((l) => `<button data-level="${l.id}" aria-pressed="${l.id === level}">${l.label}</button>`).join('')}</div>
    <button class="go" data-act="play">Jogar contra bots</button>
    ${netAvailable()
      ? `<button class="go alt" data-act="netjoin">🌐 Jogar na rede (roteador)</button>${net.error ? `<div class="note warn">${esc(net.error)}</div>` : ''}`
      : '<div class="note">Para jogar em rede com os amigos, abra o endereço da mesa do anfitrião.</div>'}
    <button class="linkbtn" data-act="ranking">🏆 Ver ranking</button>
  </div>`;
}

function statusText(m: Match): string {
  const s = m.state;
  if (s.phase === 'finished') return 'Fim da partida';
  if (!m.started) return '';
  if (humanOut(m)) return `Você saiu em ${s.finished.indexOf(mySeat(m)) + 1}º lugar e não joga mais nesta partida. Aguarde os outros terminarem.`;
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

  const actions = humanOut(m) && !done
    ? m.online
      ? `<div class="actions"><p class="empty" style="margin:0 auto">Aguarde os outros terminarem…</p></div>`
      : `<div class="actions"><button class="btn primary" data-act="skip">Ver o resultado agora</button></div>`
    : `<div class="actions">
      <button class="btn" data-act="pass" ${canPass ? '' : 'disabled'}>Passar</button>
      <button class="btn" data-act="lowest" ${my ? '' : 'disabled'}>Menor jogável</button>
      <button class="btn primary" data-act="playcards" ${canPlay ? '' : 'disabled'}>Jogar${m.selected.length ? ` (${m.selected.length})` : ''}</button>
    </div>`;
  const myExchange = s.exchange.filter((r) => r.from === me || r.to === me);
  const start = !m.started && !done
    ? `<div class="overlay"><div class="modal">
        <h2>Cargos da partida ${m.matchNo}</h2>
        <ol>${s.players.map((p, seat) => `<li class="${p.id === ME ? 'me' : ''}">${seat + 1}º ${ICON[titleForPosition(seat, n)]} ${titleForPosition(seat, n)}: ${esc(p.id)}</li>`).join('')}</ol>
        ${myExchange.length ? `<h3>Troca de cartas</h3>${myExchange.map((r) => `<div>${r.from === me ? 'Você deu' : 'Você recebeu'}: ${cardsText(r.cards)}</div>`).join('')}` : ''}
        <p class="hint">Cada jogada tem no máximo ${TURN_SECONDS} segundos.</p>
        ${m.online ? '<p class="hint">A partida começa em instantes…</p>' : '<button class="btn primary" data-act="start">Começar</button>'}
      </div></div>`
    : '';

  const end = done && s.ranking
    ? `<div class="overlay"><div class="modal">
        <h2>Resultado</h2>
        <ol>${s.ranking.map((seat, pos) => { const id = (s.players[seat] as { id: string }).id; return `<li class="${id === ME ? 'me' : ''}">${pos + 1}º ${ICON[titleForPosition(pos, n)]} ${titleForPosition(pos, n)}: ${esc(id)}</li>`; }).join('')}</ol>
        <h3>Ranking geral</h3>${rankRows(5)}
        ${m.online && !m.leader ? '<p class="hint">Aguardando o anfitrião começar a próxima partida…</p>' : '<button class="btn primary" data-act="next">Próxima partida</button>'}
        <button class="btn" data-act="exit">${m.online ? 'Sair da mesa' : 'Voltar ao início'}</button>
      </div></div>`
    : '';

  return `<div class="game">
    <div class="top"><span>Partida ${m.matchNo}${net.reconnecting ? ' · reconectando…' : ''}</span><button data-act="exit">Sair</button></div>
    <div class="chips">${chips}</div>
    <div class="table">
      <div class="pile">${pile}</div>
      <div class="by">${by}</div>
      <div class="status" aria-live="polite">${net.toast ? esc(net.toast) : statusText(m)}</div>
      <div class="log">${m.log.slice(0, 3).map((l) => `<div>${esc(l)}</div>`).join('')}</div>
    </div>
    <div class="timer"><div class="track"><div class="fill" id="fill"></div></div><div class="secs" id="secs"></div></div>
    ${actions}
    <div class="handhead"><span>${ICON[myTitle]} ${ME}: ${myTitle}</span><span>${s.finished.includes(me) ? `saiu ${s.finished.indexOf(me) + 1}º` : `${myHand(m).length} cartas`}</span></div>
    <div class="hand" id="hand">${hand}</div>
    ${start}${end}
  </div>`;
}

function render(): void {
  if (!match) {
    window.clearInterval(clock);
    window.clearTimeout(botTimer);
    app.innerHTML = screen === 'ranking' ? rankingHtml() : screen === 'lobby' ? lobbyHtml() : homeHtml();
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
  // Os 20 s são do jogador da vez: a barra só conta na sua vez (abrindo ou respondendo).
  if (!isMyTurn(m)) {
    fill.style.width = '100%';
    fill.style.opacity = '.3';
    fill.style.background = 'var(--muted)';
    secs.style.color = 'var(--muted)';
    secs.style.fontSize = '12px';
    secs.textContent = humanOut(m) ? '' : 'aguarde';
    return;
  }
  fill.style.opacity = '1';
  secs.style.fontSize = '';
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
  if (m.online) return updateTimer(); // em rede o servidor confere o tempo e joga por quem estourar
  if (Date.now() >= m.deadline) act(autoMove(m.state)); // tempo esgotado: abrindo = menor carta; respondendo = passa
  else updateTimer();
}

// ---------------------------------------------------------------------------
// Eventos
// ---------------------------------------------------------------------------
app.addEventListener('click', (ev) => {
  const t = (ev.target as HTMLElement).closest('[data-act],[data-level],[data-netlevel],[data-card]') as HTMLElement | null;
  if (!t) return;
  if (t.dataset.card) return tapCard(t.dataset.card);
  if (t.dataset.level) {
    level = t.dataset.level as BotLevel;
    return render();
  }
  if (t.dataset.netlevel) {
    sendNet({ t: 'config', seats: net.lobby?.seats, level: t.dataset.netlevel });
    return;
  }
  const m = match;
  switch (t.dataset.act) {
    case 'minus': players = Math.max(MIN_PLAYERS, players - 1); return render();
    case 'plus': players = Math.min(MAX_PLAYERS, players + 1); return render();
    case 'play':
      ME = cleanName(playerName) || 'Você';
      startMatch([ME, ...pickBotNames(players - 1, Math.random, [ME])], 1);
      return;
    case 'netjoin':
      if (!cleanName(playerName)) { net.error = 'Digite seu nome antes de entrar na mesa.'; return render(); }
      screen = 'lobby';
      return connectNet();
    case 'netback':
      return leaveNet();
    case 'netminus':
      return sendNet({ t: 'config', seats: (net.lobby?.seats ?? 8) - 1, level: net.lobby?.level });
    case 'netplus':
      return sendNet({ t: 'config', seats: (net.lobby?.seats ?? 8) + 1, level: net.lobby?.level });
    case 'netstart':
      return sendNet({ t: 'start' });
    case 'ranking':
      screen = 'ranking';
      confirmReset = false;
      return render();
    case 'back':
      screen = 'home';
      confirmReset = false;
      return render();
    case 'reset':
      if (!confirmReset) { confirmReset = true; return render(); }
      saved = { scores: {}, history: [] };
      persist();
      confirmReset = false;
      return render();
    case 'start':
      if (m) { m.started = true; m.deadline = Date.now() + TURN_SECONDS * 1000; render(); }
      return;
    case 'next':
      if (m?.online) return sendNet({ t: 'next' });
      if (m) startMatch(m.playerIds, m.matchNo + 1, nextOrder(m.state));
      return;
    case 'exit':
      if (m?.online) return leaveNet();
      closeFx();
      match = null;
      return render();
    case 'skip':
      if (m && humanOut(m)) {
        // quem saiu pode pular: os bots terminam a partida na hora
        let st = m.state;
        let guard = 0;
        while (st.phase === 'playing' && guard++ < 5000) {
          st = applyMove(st, chooseMove(publicView(st, st.turn), level, m.rnd)).state;
        }
        m.state = st;
        m.log = [];
        recordResult(m);
        render();
        checkFx(m, []);
      }
      return;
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

app.addEventListener('input', (ev) => {
  const t = ev.target as HTMLInputElement;
  if (t.id !== 'nameInput') return;
  playerName = t.value;
  try { localStorage.setItem(NAME_KEY, playerName); } catch { /* ignora */ }
});

try {
  const fonts = document.createElement('link');
  fonts.rel = 'stylesheet';
  fonts.href = 'https://fonts.googleapis.com/css2?family=Alfa+Slab+One&family=Nunito:wght@600;700;800&family=Roboto+Slab:wght@800&display=swap';
  document.head.appendChild(fonts);
} catch { /* sem fontes extras */ }

clock = window.setInterval(tick, 250);
render();
if (netAvailable() && net.token) connectNet(true); // recarregou a página no meio da partida? volta para o seu lugar
