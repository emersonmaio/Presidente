import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Vibration } from 'react-native';
import {
  applyMove,
  autoMove,
  Card,
  GameEvent,
  GameState,
  legalMoves,
  Move,
  mulberry32,
  newGame,
  publicView,
  rankLabel,
  TURN_SECONDS,
  validateMove,
} from '@presidente/engine';
import { BotLevel, chooseMove } from '@presidente/bots';

export const ME = 'Você';

export function makePlayerIds(count: number): string[] {
  return [ME, ...Array.from({ length: count - 1 }, (_, i) => `Bot ${i + 1}`)];
}

export interface MatchOptions {
  playerIds: string[];
  level: BotLevel;
  seed: number;
  previousOrder?: string[];
}

function cardsText(cards: Card[]): string {
  return cards.map((c) => rankLabel(c.rank)).join(' ');
}

function describe(events: GameEvent[], before: GameState): string[] {
  const name = (seat: number) => (before.players[seat] as { id: string }).id;
  const lines: string[] = [];
  for (const e of events) {
    if (e.type === 'play') {
      lines.push(`${name(e.seat)} jogou ${cardsText(e.cards)}${e.kill ? ' (K mata!)' : ''}`);
    } else if (e.type === 'pass') {
      lines.push(`${name(e.seat)} passou`);
    } else if (e.type === 'out') {
      lines.push(`${name(e.seat)} saiu em ${e.position}º lugar`);
    }
  }
  return lines.reverse();
}

export function useMatch(opts: MatchOptions) {
  const [state, setState] = useState<GameState>(() =>
    newGame(opts.playerIds, { seed: opts.seed, previousOrder: opts.previousOrder }),
  );
  const stateRef = useRef(state);
  const rndRef = useRef(mulberry32(opts.seed + 7919));
  const [started, setStarted] = useState(false);
  const [deadline, setDeadline] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [selected, setSelected] = useState<string[]>([]);
  const [log, setLog] = useState<string[]>([]);

  const mySeat = state.players.findIndex((p) => p.id === ME);
  const myHand = (state.players[mySeat] as { hand: Card[] }).hand;
  const isMyTurn = started && state.phase === 'playing' && state.turn === mySeat;

  const act = useCallback((move: Move) => {
    const cur = stateRef.current;
    if (cur.phase !== 'playing') return;
    const { state: next, events } = applyMove(cur, move);
    stateRef.current = next;
    setState(next);
    setSelected([]);
    setLog((l) => [...describe(events, cur), ...l].slice(0, 4));
    const t = Date.now();
    setNow(t);
    setDeadline(t + TURN_SECONDS * 1000);
  }, []);

  const start = useCallback(() => {
    const t = Date.now();
    setNow(t);
    setDeadline(t + TURN_SECONDS * 1000);
    setStarted(true);
  }, []);

  // relógio
  useEffect(() => {
    if (!started || state.phase !== 'playing') return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [started, state.phase]);

  // tempo esgotado (20 s): abrindo = menor carta; respondendo = passa
  useEffect(() => {
    if (started && state.phase === 'playing' && deadline > 0 && now >= deadline) {
      act(autoMove(stateRef.current));
    }
  }, [now, started, deadline, state.phase, act]);

  // vez dos bots
  useEffect(() => {
    if (!started || state.phase !== 'playing' || state.turn === mySeat) return;
    const seat = state.turn;
    const delay = 650 + rndRef.current() * 900;
    const id = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.phase !== 'playing' || cur.turn !== seat) return;
      act(chooseMove(publicView(cur, seat), opts.level, rndRef.current));
    }, delay);
    return () => clearTimeout(id);
  }, [state, started, mySeat, opts.level, act]);

  const secondsLeft = started && state.phase === 'playing' ? Math.max(0, Math.ceil((deadline - now) / 1000)) : TURN_SECONDS;

  // vibração leve aos 5 s
  useEffect(() => {
    if (isMyTurn && secondsLeft === 5) Vibration.vibrate(80);
  }, [isMyTurn, secondsLeft]);

  const legalRanks = useMemo(() => {
    const ranks = new Set<number>();
    if (!isMyTurn) return ranks;
    for (const m of legalMoves(state)) {
      if (m.type !== 'play') continue;
      const c = myHand.find((h) => h.id === m.cardIds[0]);
      if (c) ranks.add(c.rank);
    }
    return ranks;
  }, [state, isMyTurn, myHand]);

  const tapCard = useCallback(
    (card: Card) => {
      if (!isMyTurn) return;
      const cur = stateRef.current;
      const hand = (cur.players[mySeat] as { hand: Card[] }).hand;
      if (cur.pile) {
        if (card.rank <= cur.pile.rank) return;
        const group = hand.filter((c) => c.rank === card.rank);
        if (group.length < cur.pile.count) return;
        setSelected((sel) =>
          sel.includes(card.id) ? [] : group.slice(0, cur.pile!.count).map((c) => c.id),
        );
        return;
      }
      setSelected((sel) => {
        if (sel.includes(card.id)) return sel.filter((id) => id !== card.id);
        const first = hand.find((c) => c.id === sel[0]);
        if (!cur.mustSingle && first && first.rank === card.rank && sel.length < 4) {
          return [...sel, card.id];
        }
        return [card.id];
      });
    },
    [isMyTurn, mySeat],
  );

  const canPlay =
    isMyTurn && selected.length > 0 && validateMove(state, { type: 'play', cardIds: selected }) === null;
  const canPass = isMyTurn && state.pile !== null;

  const play = useCallback(() => {
    if (canPlay) act({ type: 'play', cardIds: selected });
  }, [canPlay, selected, act]);

  const pass = useCallback(() => {
    if (canPass) act({ type: 'pass' });
  }, [canPass, act]);

  const selectLowest = useCallback(() => {
    if (!isMyTurn) return;
    const m = legalMoves(stateRef.current).find((x) => x.type === 'play');
    if (m && m.type === 'play') setSelected(m.cardIds);
  }, [isMyTurn]);

  return {
    state,
    mySeat,
    myHand,
    started,
    start,
    isMyTurn,
    secondsLeft,
    selected,
    legalRanks,
    tapCard,
    canPlay,
    canPass,
    play,
    pass,
    selectLowest,
    log,
  };
}
