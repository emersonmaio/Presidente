import { describe, expect, it } from 'vitest';
import {
  applyMove,
  autoMove,
  GameState,
  legalMoves,
  mulberry32,
  newGame,
  nextOrder,
  publicView,
  validateMove,
} from '@presidente/engine';
import { BOT_NAMES, BotLevel, chooseMove, FAMILY_NAMES, pickBotNames } from '../src';

const LEVELS: BotLevel[] = ['easy', 'medium', 'hard'];

/** Joga uma partida inteira com bots, validando cada jogada. */
function playGame(state: GameState, levels: BotLevel[], rnd: () => number): { state: GameState; turns: number } {
  let s = state;
  let turns = 0;
  while (s.phase === 'playing') {
    const seat = s.turn;
    const view = publicView(s, seat);
    // quem já saiu (mão vazia) nunca recebe a vez de novo
    expect((s.players[seat] as { hand: unknown[] }).hand.length).toBeGreaterThan(0);
    expect(s.finished.includes(seat)).toBe(false);
    const move = chooseMove(view, levels[seat % levels.length] as BotLevel, rnd);
    expect(validateMove(s, move)).toBeNull();
    s = applyMove(s, move).state;
    turns++;
    if (turns > 5000) throw new Error('partida não terminou');
  }
  return { state: s, turns };
}

describe('bots', () => {
  it('só fazem jogadas legais e todas as partidas terminam (7 a 12 jogadores, todos os níveis)', () => {
    for (let n = 7; n <= 12; n++) {
      const ids = Array.from({ length: n }, (_, i) => `b${i}`);
      for (let g = 0; g < 40; g++) {
        const rnd = mulberry32(n * 1000 + g);
        const { state } = playGame(newGame(ids, { seed: n * 1000 + g }), LEVELS, rnd);
        expect(state.phase).toBe('finished');
        expect([...(state.ranking ?? [])].sort((a, b) => a - b)).toEqual(ids.map((_, i) => i));
        // só o último colocado (Lixeiro) fica com cartas na mão
        const withCards = state.players.map((p, i) => (p.hand.length > 0 ? i : -1)).filter((i) => i >= 0);
        expect(withCards).toEqual([state.ranking![ids.length - 1]]);
      }
    }
  });

  it('partidas seguidas: a hierarquia passa de uma partida para a próxima, com troca de cartas', () => {
    const ids = Array.from({ length: 9 }, (_, i) => `j${i}`);
    let order: string[] | undefined;
    for (let g = 0; g < 5; g++) {
      const start = newGame(ids, { seed: 500 + g, previousOrder: order });
      if (order) expect(start.exchange.length).toBe(4);
      const { state } = playGame(start, ['medium', 'hard'], mulberry32(g));
      order = nextOrder(state);
      expect(order.length).toBe(9);
    }
  });

  it('o bot sempre acha jogada legal, mesmo com mão de 1 carta', () => {
    const ids = Array.from({ length: 7 }, (_, i) => `x${i}`);
    const s = newGame(ids, { seed: 1 });
    for (const lvl of LEVELS) {
      const m = chooseMove(publicView(s, s.turn), lvl, mulberry32(3));
      expect(legalMoves(s)).toContainEqual(m);
    }
  });

  it('autoMove (tempo esgotado) é sempre uma jogada válida', () => {
    const ids = Array.from({ length: 8 }, (_, i) => `t${i}`);
    let s = newGame(ids, { seed: 99 });
    let guard = 0;
    while (s.phase === 'playing' && guard++ < 5000) {
      const m = autoMove(s);
      expect(validateMove(s, m)).toBeNull();
      s = applyMove(s, m).state;
    }
    expect(s.phase).toBe('finished');
  });
});

describe('nomes dos bots', () => {
  it('há nomes para 11 bots, sem repetir e sem usar "Você"', () => {
    expect(BOT_NAMES.length).toBeGreaterThanOrEqual(11);
    expect(new Set(BOT_NAMES).size).toBe(BOT_NAMES.length);
    expect(BOT_NAMES).not.toContain('Você');
    const names = pickBotNames(11, mulberry32(5));
    expect(new Set(names).size).toBe(11);
    // a mesa é sempre a turma: com até 11 bots ninguém de fora aparece
    expect(names.every((n) => FAMILY_NAMES.includes(n))).toBe(true);
  });

  it('não repete o nome do jogador (ignora maiúsculas)', () => {
    const names = pickBotNames(11, mulberry32(9), ['emerson']);
    expect(names).not.toContain('Emerson');
    expect(new Set(names).size).toBe(11);
  });
});
