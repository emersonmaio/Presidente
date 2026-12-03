import { compareCards, dealHands, drawInitialOrder, sortHand } from './deck';
import { mulberry32 } from './rng';
import {
  Card,
  ExchangeRecord,
  GameEvent,
  GameState,
  IllegalMoveError,
  KILL_RANK,
  MAX_GROUP,
  MAX_PLAYERS,
  Move,
  Play,
} from './types';

export interface NewGameOptions {
  seed: number;
  /**
   * Hierarquia da partida anterior (ids do Presidente ao Lixeiro).
   * Se informada, a partida usa essa ordem e faz a troca de cartas.
   * Se omitida (1ª partida), a ordem sai de uma carta revelada por jogador e não há troca.
   */
  previousOrder?: string[];
}

export function newGame(playerIds: string[], options: NewGameOptions): GameState {
  const n = playerIds.length;
  if (n < 3 || n > MAX_PLAYERS) throw new Error(`Número de jogadores inválido: ${n}`);
  if (new Set(playerIds).size !== n) throw new Error('Ids de jogadores repetidos');

  const rnd = mulberry32(options.seed);
  let order: string[];
  if (options.previousOrder) {
    const prev = options.previousOrder;
    if (prev.length !== n || !playerIds.every((id) => prev.includes(id))) {
      throw new Error('previousOrder precisa conter exatamente os mesmos jogadores');
    }
    order = prev.slice();
  } else {
    order = drawInitialOrder(playerIds, rnd).order;
  }

  const { hands, burned } = dealHands(n, rnd);
  const players = order.map((id, seat) => ({ id, hand: hands[seat] as Card[] }));

  const exchange: ExchangeRecord[] = options.previousOrder && n >= 4 ? doExchange(players) : [];

  return {
    players,
    phase: 'playing',
    turn: 0,
    pile: null,
    passed: new Array<boolean>(n).fill(false),
    mustSingle: true,
    finished: [],
    ranking: null,
    burned,
    exchange,
  };
}

/** Maiores primeiro; desempate pelo id (determinístico). */
function bestCards(hand: Card[], k: number): Card[] {
  return hand.slice().sort((a, b) => compareCards(b, a)).slice(0, k);
}

function worstCards(hand: Card[], k: number): Card[] {
  return hand.slice().sort(compareCards).slice(0, k);
}

/**
 * Troca única, logo após a distribuição:
 *  - Lixeiro dá as 2 melhores ao Presidente e recebe as 2 piores dele;
 *  - Vice-lixeiro dá a 1 melhor ao Vice-presidente e recebe a 1 pior dele.
 * Todas as escolhas são feitas sobre as mãos originais.
 */
function doExchange(players: { id: string; hand: Card[] }[]): ExchangeRecord[] {
  const n = players.length;
  const plan = [
    { from: n - 1, to: 0, k: 2, pick: bestCards },
    { from: 0, to: n - 1, k: 2, pick: worstCards },
    { from: n - 2, to: 1, k: 1, pick: bestCards },
    { from: 1, to: n - 2, k: 1, pick: worstCards },
  ];
  const records: ExchangeRecord[] = plan.map((p) => ({
    from: p.from,
    to: p.to,
    cards: p.pick((players[p.from] as { hand: Card[] }).hand, p.k),
  }));
  for (const r of records) {
    const giver = players[r.from] as { hand: Card[] };
    const ids = new Set(r.cards.map((c) => c.id));
    giver.hand = giver.hand.filter((c) => !ids.has(c.id));
  }
  for (const r of records) {
    const taker = players[r.to] as { hand: Card[] };
    taker.hand = sortHand([...taker.hand, ...r.cards]);
  }
  return records;
}

// ---------------------------------------------------------------------------
// Jogadas legais
// ---------------------------------------------------------------------------

function groupByRank(hand: readonly Card[]): Map<number, Card[]> {
  const groups = new Map<number, Card[]>();
  for (const c of hand) {
    const g = groups.get(c.rank);
    if (g) g.push(c);
    else groups.set(c.rank, [c]);
  }
  return groups;
}

/**
 * Todas as jogadas legais para uma mão (usa só informação pública + a própria mão).
 * Ao abrir: 1 a 4 cartas iguais (só 1 se `mustSingle`); não pode passar.
 * Ao responder: exatamente a mesma quantidade, de valor estritamente maior; pode passar.
 */
export function legalMovesFromHand(
  hand: readonly Card[],
  pile: Play | null,
  mustSingle: boolean,
): Move[] {
  const groups = groupByRank(hand);
  const ranks = [...groups.keys()].sort((a, b) => a - b);
  const moves: Move[] = [];

  if (pile === null) {
    for (const rank of ranks) {
      const cards = groups.get(rank) as Card[];
      const max = mustSingle ? 1 : Math.min(MAX_GROUP, cards.length);
      for (let count = 1; count <= max; count++) {
        moves.push({ type: 'play', cardIds: cards.slice(0, count).map((c) => c.id) });
      }
    }
    return moves;
  }

  for (const rank of ranks) {
    const cards = groups.get(rank) as Card[];
    if (rank > pile.rank && cards.length >= pile.count) {
      moves.push({ type: 'play', cardIds: cards.slice(0, pile.count).map((c) => c.id) });
    }
  }
  moves.push({ type: 'pass' });
  return moves;
}

export function legalMoves(state: GameState): Move[] {
  if (state.phase !== 'playing') return [];
  const p = state.players[state.turn] as { hand: Card[] };
  return legalMovesFromHand(p.hand, state.pile, state.mustSingle);
}

/** Retorna null se a jogada é válida, ou o motivo (em português) se não for. */
export function validateMove(state: GameState, move: Move): string | null {
  if (state.phase !== 'playing') return 'A partida já terminou.';
  const hand = (state.players[state.turn] as { hand: Card[] }).hand;

  if (move.type === 'pass') {
    return state.pile === null ? 'Quem abre a sequência não pode passar.' : null;
  }

  const ids = move.cardIds;
  if (ids.length < 1 || ids.length > MAX_GROUP) return 'Jogue de 1 a 4 cartas iguais.';
  if (new Set(ids).size !== ids.length) return 'Carta repetida na jogada.';
  const cards: Card[] = [];
  for (const id of ids) {
    const c = hand.find((h) => h.id === id);
    if (!c) return 'Você não tem essa carta.';
    cards.push(c);
  }
  const rank = (cards[0] as Card).rank;
  if (!cards.every((c) => c.rank === rank)) return 'As cartas da jogada precisam ter o mesmo valor.';

  if (state.pile === null) {
    if (state.mustSingle && cards.length !== 1) return 'Esta abertura deve ser de apenas 1 carta.';
    return null;
  }
  if (cards.length !== state.pile.count) {
    return `Jogue exatamente ${state.pile.count} carta(s).`;
  }
  if (rank <= state.pile.rank) return 'Jogue cartas de valor maior que o da jogada anterior.';
  return null;
}

// ---------------------------------------------------------------------------
// Aplicar jogadas
// ---------------------------------------------------------------------------

function cloneState(s: GameState): GameState {
  return {
    ...s,
    players: s.players.map((p) => ({ id: p.id, hand: p.hand.slice() })),
    passed: s.passed.slice(),
    finished: s.finished.slice(),
    ranking: s.ranking ? s.ranking.slice() : null,
  };
}

function activeCount(s: GameState): number {
  return s.players.filter((p) => p.hand.length > 0).length;
}

/** Próximo assento na ordem que ainda tem cartas, não passou e não é quem está na frente da pilha. */
function nextTurnSeat(s: GameState, from: number): number {
  const n = s.players.length;
  for (let i = 1; i <= n; i++) {
    const x = (from + i) % n;
    if ((s.players[x] as { hand: Card[] }).hand.length > 0 && !s.passed[x] && x !== s.pile?.seat) {
      return x;
    }
  }
  return -1;
}

function firstActiveFrom(s: GameState, from: number): number {
  const n = s.players.length;
  for (let i = 0; i < n; i++) {
    const x = (from + i) % n;
    if ((s.players[x] as { hand: Card[] }).hand.length > 0) return x;
  }
  return -1;
}

function endSequence(s: GameState, winner: number, byK: boolean, events: GameEvent[]): void {
  s.pile = null;
  s.passed.fill(false);
  s.turn = firstActiveFrom(s, winner);
  events.push({ type: 'sequenceEnd', winner, byK });
}

function hasContenders(s: GameState, excludeSeat: number): boolean {
  return s.players.some(
    (p, seat) => seat !== excludeSeat && p.hand.length > 0 && !s.passed[seat],
  );
}

function finishGame(s: GameState, events: GameEvent[]): void {
  const last = s.players.findIndex((p) => p.hand.length > 0);
  if (last >= 0) s.finished.push(last);
  s.ranking = s.finished.slice();
  s.phase = 'finished';
  s.turn = -1;
  s.pile = null;
  events.push({ type: 'gameEnd', ranking: s.ranking.slice() });
}

export function applyMove(
  state: GameState,
  move: Move,
): { state: GameState; events: GameEvent[] } {
  const error = validateMove(state, move);
  if (error) throw new IllegalMoveError(error);

  const s = cloneState(state);
  const events: GameEvent[] = [];
  const seat = s.turn;
  const player = s.players[seat] as { id: string; hand: Card[] };

  if (move.type === 'pass') {
    s.passed[seat] = true;
    events.push({ type: 'pass', seat });
    const pile = s.pile as Play;
    if (!hasContenders(s, pile.seat)) {
      endSequence(s, pile.seat, false, events);
    } else {
      s.turn = nextTurnSeat(s, seat);
    }
    return { state: s, events };
  }

  // jogada de cartas
  const ids = new Set(move.cardIds);
  const cards = player.hand.filter((c) => ids.has(c.id));
  player.hand = player.hand.filter((c) => !ids.has(c.id));
  const rank = (cards[0] as Card).rank;
  const kill = rank === KILL_RANK;
  const wasOpening = s.pile === null;
  events.push({ type: 'play', seat, cards, kill });

  if (wasOpening) s.mustSingle = false;

  if (player.hand.length === 0) {
    s.finished.push(seat);
    events.push({ type: 'out', seat, position: s.finished.length });
    s.mustSingle = true; // quando alguém sai, o jogo "recomeça": próxima abertura = 1 carta
  }

  if (activeCount(s) <= 1) {
    finishGame(s, events);
    return { state: s, events };
  }

  if (kill) {
    endSequence(s, seat, true, events);
    return { state: s, events };
  }

  s.pile = { seat, cards, rank, count: cards.length };
  if (!hasContenders(s, seat)) {
    endSequence(s, seat, false, events);
  } else {
    s.turn = nextTurnSeat(s, seat);
  }
  return { state: s, events };
}

/** Jogada automática quando o tempo de 20 s estoura: abrindo = menor carta; respondendo = passa. */
export function autoMove(state: GameState): Move {
  if (state.phase !== 'playing') throw new IllegalMoveError('A partida já terminou.');
  if (state.pile !== null) return { type: 'pass' };
  const hand = (state.players[state.turn] as { hand: Card[] }).hand;
  const lowest = hand.slice().sort(compareCards)[0] as Card;
  return { type: 'play', cardIds: [lowest.id] };
}

// ---------------------------------------------------------------------------
// Cargos, ordem da próxima partida e visão pública
// ---------------------------------------------------------------------------

export type Title = 'Presidente' | 'Vice-presidente' | 'Intermediário' | 'Vice-lixeiro' | 'Lixeiro';

export function titleForPosition(position: number, playerCount: number): Title {
  if (position === 0) return 'Presidente';
  if (position === 1) return 'Vice-presidente';
  if (position === playerCount - 1) return 'Lixeiro';
  if (position === playerCount - 2) return 'Vice-lixeiro';
  return 'Intermediário';
}

/** Ids na ordem final (Presidente ao Lixeiro) para passar como `previousOrder` na próxima partida. */
export function nextOrder(state: GameState): string[] {
  if (!state.ranking) throw new Error('A partida ainda não terminou.');
  return state.ranking.map((seat) => (state.players[seat] as { id: string }).id);
}

export interface PublicView {
  phase: GameState['phase'];
  turn: number;
  mySeat: number;
  myHand: Card[];
  handCounts: number[];
  playerIds: string[];
  pile: Play | null;
  passed: boolean[];
  mustSingle: boolean;
  finished: number[];
  ranking: number[] | null;
  /** Só as trocas em que este jogador participou. */
  myExchange: ExchangeRecord[];
}

/** O que um jogador (ou bot) pode ver: só a própria mão; das outras, apenas a contagem. */
export function publicView(state: GameState, seat: number): PublicView {
  return {
    phase: state.phase,
    turn: state.turn,
    mySeat: seat,
    myHand: (state.players[seat] as { hand: Card[] }).hand.slice(),
    handCounts: state.players.map((p) => p.hand.length),
    playerIds: state.players.map((p) => p.id),
    pile: state.pile,
    passed: state.passed.slice(),
    mustSingle: state.mustSingle,
    finished: state.finished.slice(),
    ranking: state.ranking ? state.ranking.slice() : null,
    myExchange: state.exchange.filter((r) => r.from === seat || r.to === seat),
  };
}
