import { describe, expect, it } from 'vitest';
import {
  applyMove,
  autoMove,
  Card,
  createDeck,
  dealHands,
  GameState,
  IllegalMoveError,
  legalMoves,
  mulberry32,
  newGame,
  nextOrder,
  publicView,
  RANK_VALUES,
  titleForPosition,
  validateMove,
} from '../src';

let uid = 0;
const mk = (label: string): Card => ({
  id: `${label}-${uid++}`,
  rank: RANK_VALUES[label] as number,
  suit: 'S',
  deck: 0,
});

/** Monta um estado de jogo a partir de mãos escritas como rótulos (ex.: ['3','3','K']). */
function mkState(hands: string[][], over: Partial<GameState> = {}): GameState {
  const n = hands.length;
  return {
    players: hands.map((h, i) => ({ id: `p${i}`, hand: h.map(mk) })),
    phase: 'playing',
    turn: 0,
    pile: null,
    passed: new Array<boolean>(n).fill(false),
    mustSingle: false,
    finished: [],
    ranking: null,
    burned: [],
    exchange: [],
    ...over,
  };
}

/** Jogada com `count` cartas do valor `label` da mão de quem está na vez. */
function play(s: GameState, label: string, count = 1) {
  const hand = (s.players[s.turn] as { hand: Card[] }).hand;
  const ids = hand.filter((c) => c.rank === RANK_VALUES[label]).slice(0, count).map((c) => c.id);
  return applyMove(s, { type: 'play', cardIds: ids }).state;
}
const pass = (s: GameState) => applyMove(s, { type: 'pass' }).state;
const bad = (s: GameState, label: string, count = 1) => {
  const hand = (s.players[s.turn] as { hand: Card[] }).hand;
  const ids = hand.filter((c) => c.rank === RANK_VALUES[label]).slice(0, count).map((c) => c.id);
  return validateMove(s, { type: 'play', cardIds: ids });
};

const filler = (n: number) => Array.from({ length: n }, () => ['9', '9', '9', '9', '9']);

describe('valores das cartas', () => {
  it('Ás vale 0 e K vale 13', () => {
    expect(RANK_VALUES['A']).toBe(0);
    expect(RANK_VALUES['10']).toBe(10);
    expect(RANK_VALUES['J']).toBe(11);
    expect(RANK_VALUES['Q']).toBe(12);
    expect(RANK_VALUES['K']).toBe(13);
  });
});

describe('regras de jogada', () => {
  it('1. responder com quantidade diferente é inválido', () => {
    let s = mkState([['3', '3', '8'], ['5', '9', '9'], ['9', '9', '9']]);
    s = play(s, '3', 2);
    expect(bad(s, '5', 1)).not.toBeNull();
  });

  it('2. valor igual ao anterior é inválido; maior é válido', () => {
    let s = mkState([['5', '8'], ['5', '9'], ['9', '2']]);
    s = play(s, '5');
    expect(bad(s, '5')).not.toBeNull();
    expect(bad(s, '9')).toBeNull();
  });

  it('cartas de valores diferentes na mesma jogada são inválidas', () => {
    const s = mkState([['3', '4'], ['5'], ['6']]);
    const ids = (s.players[0] as { hand: Card[] }).hand.map((c) => c.id);
    expect(validateMove(s, { type: 'play', cardIds: ids })).not.toBeNull();
  });

  it('quem abre não pode passar', () => {
    const s = mkState([['3'], ['4'], ['5']]);
    expect(validateMove(s, { type: 'pass' })).not.toBeNull();
    expect(() => applyMove(s, { type: 'pass' })).toThrow(IllegalMoveError);
  });

  it('não é possível jogar mais de 4 cartas iguais', () => {
    const s = mkState([['3', '3', '3', '3', '3'], ['5'], ['6']]);
    expect(bad(s, '3', 5)).not.toBeNull();
    expect(bad(s, '3', 4)).toBeNull();
  });
});

describe('K mata a jogada', () => {
  it('3. K com a quantidade correta encerra a sequência e quem jogou abre de novo', () => {
    let s = mkState([['5', '9'], ['K', '2'], ['7', '8']]);
    s = play(s, '5');
    s = play(s, 'K');
    expect(s.pile).toBeNull();
    expect(s.turn).toBe(1); // quem matou abre a próxima
    expect(s.passed.every((p) => !p)).toBe(true);
  });

  it('4. K com quantidade errada é inválido; dois K matam uma dupla', () => {
    let s = mkState([['5', '5', '9'], ['K', '2', '2'], ['K', 'K', '8', '8']]);
    s = play(s, '5', 2);
    expect(bad(s, 'K', 1)).not.toBeNull();
    s = pass(s); // p1 passa
    expect(bad(s, 'K', 2)).toBeNull();
    s = play(s, 'K', 2);
    expect(s.turn).toBe(2);
    expect(s.pile).toBeNull();
  });

  it('abrir com K encerra a sequência na hora e o jogador abre de novo', () => {
    let s = mkState([['K', '4'], ['5'], ['6']]);
    s = play(s, 'K');
    expect(s.pile).toBeNull();
    expect(s.turn).toBe(0);
  });
});

describe('passar a vez', () => {
  it('5. quem passa fica fora até a sequência acabar; o último a jogar vence', () => {
    let s = mkState([['3', 'Q'], ['5', 'J'], ['6', '10'], ['4', '9']]);
    s = play(s, '3'); // p0
    s = play(s, '5'); // p1
    s = pass(s); // p2 passa e fica fora da sequência
    expect(s.passed[2]).toBe(true);
    s = play(s, '9'); // p3
    expect(s.turn).toBe(0); // p0 ainda está na sequência
    s = play(s, 'Q'); // p0
    expect(s.turn).toBe(1); // p1; p2 (que passou) nunca volta nesta sequência
    s = pass(s); // p1
    expect(s.turn).toBe(3); // pula p2
  });

  it('todos passam: o último a jogar vence e abre a próxima sequência', () => {
    let s = mkState([['3', 'Q'], ['5', 'J'], ['6', '10']]);
    s = play(s, '3');
    s = play(s, '5');
    s = pass(s); // p2
    s = pass(s); // p0
    expect(s.pile).toBeNull();
    expect(s.turn).toBe(1); // p1 foi o último a jogar
  });

  it('quem abre uma sequência não é pulado de volta para responder a si mesmo', () => {
    let s = mkState([['3', 'Q'], ['5', 'J'], ['6', '10']]);
    s = play(s, '3');
    s = pass(s); // p1
    s = pass(s); // p2
    expect(s.turn).toBe(0);
    expect(s.pile).toBeNull();
  });
});

describe('abertura de 1 carta e reinício a cada saída', () => {
  it('6. 1ª abertura = 1 carta; depois da 1ª sequência o vencedor pode abrir com várias', () => {
    let s = mkState([['3', '3', 'Q'], ['5', '5', 'J'], ['6', '6', '10']], { mustSingle: true });
    expect(bad(s, '3', 2)).not.toBeNull();
    expect(bad(s, '3', 1)).toBeNull();
    s = play(s, '3');
    s = play(s, '5');
    s = play(s, '6');
    s = pass(s); // p0
    s = pass(s); // p1 -> p2 vence
    expect(s.pile).toBeNull();
    expect(s.turn).toBe(2);
    expect(s.mustSingle).toBe(false);
    expect(bad(s, '6', 1)).toBeNull(); // sobrou um 6 apenas
  });

  it('abertura com várias cartas é permitida quando não há reinício', () => {
    const s = mkState([['3', '3', 'Q'], ['5'], ['6']]);
    expect(bad(s, '3', 2)).toBeNull();
  });

  it('7. quando alguém sai, o próximo com cartas abre com 1 carta (inclusive saindo com K)', () => {
    let s = mkState([['5'], ['K', '4', '4'], ['7', '7', '9']]);
    s = play(s, '5'); // p0 sai? não: p0 tinha só 5 -> sai
    expect(s.finished).toEqual([0]);
    expect(s.mustSingle).toBe(true);
    s = pass(s); // p1 passa? pile existe; p1 pode passar
    s = pass(s); // p2 passa -> ninguém contesta; p0 já saiu: vencedor = p0, abre o próximo ativo
    expect(s.pile).toBeNull();
    expect(s.turn).toBe(1);
    expect(s.mustSingle).toBe(true);
    expect(bad(s, '4', 2)).not.toBeNull();
    expect(bad(s, '4', 1)).toBeNull();
  });

  it('saindo com K: o jogador sai e o próximo com cartas abre com 1 carta', () => {
    let s = mkState([['5', '5'], ['K'], ['7', '7', '9']]);
    s = play(s, '5', 2);
    expect(bad(s, 'K', 1)).not.toBeNull(); // quantidade errada
    s = mkState([['5'], ['K'], ['7', '7', '9']]);
    s = play(s, '5');
    s = play(s, 'K'); // p1 sai com K
    expect(s.phase).toBe('finished'); // só restou p2 (último colocado, com cartas na mão)
    expect(s.finished).toEqual([0, 1, 2]);
    expect(s.ranking).toEqual([0, 1, 2]);
  });

  it('o reinício vale a cada saída, não só na primeira', () => {
    let s = mkState([['3'], ['4'], ['5', '5'], ['6', '6'], ['7', '8']], { mustSingle: true });
    s = play(s, '3'); // p0 sai
    s = play(s, '4'); // p1 sai
    expect(s.finished).toEqual([0, 1]);
    s = pass(s); // p2
    s = pass(s); // p3
    s = pass(s); // p4 -> sequência acaba
    expect(s.mustSingle).toBe(true);
    expect(s.pile).toBeNull();
    expect(bad(s, '5', 2)).not.toBeNull();
  });
});

describe('distribuição', () => {
  it('8. mãos + descartadas = 104 e todas as mãos têm o mesmo tamanho (7 a 12 jogadores)', () => {
    for (let n = 7; n <= 12; n++) {
      const { hands, burned } = dealHands(n, mulberry32(n));
      const per = Math.floor(104 / n);
      expect(hands.every((h) => h.length === per)).toBe(true);
      const all = [...hands.flat(), ...burned];
      expect(all.length).toBe(104);
      expect(new Set(all.map((c) => c.id)).size).toBe(104);
      expect(burned.length).toBe(104 - per * n);
    }
  });

  it('o baralho tem 2 x 52 cartas, com 8 reis', () => {
    const d = createDeck();
    expect(d.length).toBe(104);
    expect(d.filter((c) => c.rank === 13).length).toBe(8);
    expect(d.filter((c) => c.rank === 0).length).toBe(8);
  });

  it('mesma semente = mesma partida', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const a = newGame(ids, { seed: 42 });
    const b = newGame(ids, { seed: 42 });
    expect(a.players.map((p) => p.id)).toEqual(b.players.map((p) => p.id));
    expect(a.players[3]?.hand.map((c) => c.id)).toEqual(b.players[3]?.hand.map((c) => c.id));
  });
});

describe('troca de cartas', () => {
  const ids = ['pres', 'vp', 'm1', 'm2', 'm3', 'vl', 'lix'];

  it('9. Lixeiro dá 2 melhores ao Presidente (recebe as 2 piores); VL dá 1 melhor ao VP (recebe a pior)', () => {
    const g = newGame(ids, { seed: 7, previousOrder: ids });
    const per = Math.floor(104 / 7);
    expect(g.exchange.length).toBe(4);
    expect(g.players.map((p) => p.hand.length).every((n) => n === per)).toBe(true);
    const [lixToPres, presToLix, vlToVp, vpToVl] = g.exchange;
    expect(lixToPres?.from).toBe(6);
    expect(lixToPres?.to).toBe(0);
    expect(lixToPres?.cards.length).toBe(2);
    expect(presToLix?.from).toBe(0);
    expect(presToLix?.to).toBe(6);
    expect(vlToVp?.cards.length).toBe(1);
    expect(vpToVl?.cards.length).toBe(1);
    // as cartas dadas pelo Presidente são menores ou iguais às que ele ficou
    const presHand = g.players[0]!.hand;
    const given = presToLix!.cards;
    const worstKept = Math.min(...presHand.filter((c) => !lixToPres!.cards.includes(c)).map((c) => c.rank));
    expect(Math.max(...given.map((c) => c.rank))).toBeLessThanOrEqual(worstKept);
    // as que o Presidente recebeu são as melhores do Lixeiro
    const lixHand = g.players[6]!.hand;
    expect(Math.min(...lixToPres!.cards.map((c) => c.rank))).toBeGreaterThanOrEqual(
      Math.max(...lixHand.map((c) => c.rank)),
    );
    // nenhuma carta se perde nem se duplica
    const all = [...g.players.flatMap((p) => p.hand), ...g.burned];
    expect(new Set(all.map((c) => c.id)).size).toBe(104);
  });

  it('1ª partida não tem troca', () => {
    const g = newGame(ids, { seed: 7 });
    expect(g.exchange).toEqual([]);
  });

  it('a hierarquia da partida anterior define os assentos', () => {
    const g = newGame(ids, { seed: 9, previousOrder: ids });
    expect(g.players.map((p) => p.id)).toEqual(ids);
    expect(g.turn).toBe(0);
    expect(g.mustSingle).toBe(true);
  });
});

describe('tempo esgotado (20 s)', () => {
  it('10. abrindo joga a menor carta; respondendo passa', () => {
    let s = mkState([['Q', '3', 'A'], ['5', '9'], ['6', '10']], { mustSingle: true });
    const m = autoMove(s);
    expect(m.type).toBe('play');
    if (m.type === 'play') {
      const card = (s.players[0] as { hand: Card[] }).hand.find((c) => c.id === m.cardIds[0])!;
      expect(card.rank).toBe(0); // Ás é a menor
      expect(m.cardIds.length).toBe(1);
    }
    s = applyMove(s, m).state;
    expect(autoMove(s)).toEqual({ type: 'pass' });
  });
});

describe('fim da partida e classificação', () => {
  it('a ordem de saída define a classificação e a hierarquia seguinte', () => {
    let s = mkState([['3'], ['4'], ['5'], ['6'], ['7']]);
    s = play(s, '3');
    s = play(s, '4');
    s = play(s, '5');
    s = play(s, '6');
    expect(s.phase).toBe('finished');
    expect(s.ranking).toEqual([0, 1, 2, 3, 4]);
    expect(nextOrder(s)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);
  });

  it('títulos por posição', () => {
    expect(titleForPosition(0, 8)).toBe('Presidente');
    expect(titleForPosition(1, 8)).toBe('Vice-presidente');
    expect(titleForPosition(3, 8)).toBe('Intermediário');
    expect(titleForPosition(6, 8)).toBe('Vice-lixeiro');
    expect(titleForPosition(7, 8)).toBe('Lixeiro');
  });

  it('jogadas após o fim são rejeitadas', () => {
    let s = mkState([['3'], ['4']]);
    s = play(s, '3');
    expect(s.phase).toBe('finished');
    expect(legalMoves(s)).toEqual([]);
    expect(() => applyMove(s, { type: 'pass' })).toThrow(IllegalMoveError);
  });
});

describe('visão pública (anti-trapaça)', () => {
  it('mostra só a própria mão e a contagem das outras', () => {
    const s = mkState([['3', '4'], ['5'], ['6', '7', '8']]);
    const v = publicView(s, 2);
    expect(v.myHand.length).toBe(3);
    expect(v.handCounts).toEqual([2, 1, 3]);
    expect(JSON.stringify(v)).not.toContain(s.players[0]!.hand[0]!.id);
  });
});
