import {
  Card,
  KILL_RANK,
  Move,
  PublicView,
  legalMovesFromHand,
} from '@presidente/engine';

export type BotLevel = 'easy' | 'medium' | 'hard';

interface PlayOption {
  move: Move;
  rank: number;
  count: number;
}

function toOptions(view: PublicView, moves: Move[]): { plays: PlayOption[]; canPass: boolean } {
  const byId = new Map<string, Card>(view.myHand.map((c) => [c.id, c]));
  const plays: PlayOption[] = [];
  let canPass = false;
  for (const m of moves) {
    if (m.type === 'pass') {
      canPass = true;
      continue;
    }
    const first = byId.get(m.cardIds[0] as string) as Card;
    plays.push({ move: m, rank: first.rank, count: m.cardIds.length });
  }
  return { plays, canPass };
}

/** Menor número de cartas entre os oponentes que ainda estão no jogo. */
function smallestOpponentHand(view: PublicView): number {
  let min = Infinity;
  view.handCounts.forEach((n, seat) => {
    if (seat !== view.mySeat && n > 0 && n < min) min = n;
  });
  return min;
}

/**
 * Escolhe a jogada de um bot. Só usa informação pública + a própria mão (a mesma que um humano vê).
 * Sempre devolve uma jogada legal.
 */
export function chooseMove(view: PublicView, level: BotLevel, rnd: () => number): Move {
  const moves = legalMovesFromHand(view.myHand, view.pile, view.mustSingle);
  const { plays, canPass } = toOptions(view, moves);

  if (level === 'easy') return chooseEasy(plays, canPass, rnd);
  return chooseSmart(view, plays, canPass, level, rnd);
}

function chooseEasy(plays: PlayOption[], canPass: boolean, rnd: () => number): Move {
  if (canPass && (plays.length === 0 || rnd() < 0.25)) return { type: 'pass' };
  const pick = plays[Math.floor(rnd() * plays.length)] as PlayOption;
  return pick.move;
}

function chooseSmart(
  view: PublicView,
  plays: PlayOption[],
  canPass: boolean,
  level: BotLevel,
  rnd: () => number,
): Move {
  const threat = smallestOpponentHand(view); // oponente perto de sair?
  const handSize = view.myHand.length;
  const opening = view.pile === null;

  if (opening) {
    // Abre com o menor valor possível, jogando o máximo de cartas iguais desse valor.
    // K só abre se não houver outra opção (ele é guardado para matar jogadas).
    const nonK = plays.filter((p) => p.rank !== KILL_RANK);
    const pool = nonK.length > 0 ? nonK : plays;
    const lowest = Math.min(...pool.map((p) => p.rank));
    let atLowest = pool.filter((p) => p.rank === lowest);
    if (level === 'hard' && threat <= 2 && atLowest.length > 0) {
      // oponente quase saindo: abre com grupo grande para forçá-lo a ter o mesmo tamanho
      const maxCount = Math.max(...pool.map((p) => p.count));
      atLowest = pool.filter((p) => p.count === maxCount);
      const lo = Math.min(...atLowest.map((p) => p.rank));
      atLowest = atLowest.filter((p) => p.rank === lo);
    }
    const maxCount = Math.max(...atLowest.map((p) => p.count));
    return (atLowest.find((p) => p.count === maxCount) as PlayOption).move;
  }

  // Respondendo.
  const nonK = plays.filter((p) => p.rank !== KILL_RANK);
  const kills = plays.filter((p) => p.rank === KILL_RANK);

  if (nonK.length > 0) {
    nonK.sort((a, b) => a.rank - b.rank);
    const cheapest = nonK[0] as PlayOption;
    // Evita gastar carta muito alta à toa quando ninguém está ameaçando sair.
    const highCost = cheapest.rank >= 12 && handSize > 6 && threat > 3;
    if (!(highCost && canPass)) return cheapest.move;
  }

  if (kills.length > 0) {
    const killMove = (kills[0] as PlayOption).move;
    const lastCards = handSize <= kills[0]!.count + 2;
    const urgent = threat <= 2;
    const worthIt = level === 'hard' ? view.pile!.count >= 2 || urgent || lastCards : urgent || lastCards;
    if (worthIt || !canPass) return killMove;
    if (rnd() < 0.1) return killMove;
  }

  if (canPass) return { type: 'pass' };
  return (plays[0] as PlayOption).move;
}

/** A turma da mesa: sempre têm prioridade (mesa fixa). Máximo de bots por partida = 11. */
export const FAMILY_NAMES: readonly string[] = [
  'Edjane', 'Bedoria', 'Isadora', 'Isabela', 'Be', 'Melissa', 'Amanda',
  'Evandro', 'Karen', 'Clarinha', 'Tião', 'Emerson', 'Dedinho',
];

/** Reserva: só entram se a turma não bastar (hoje nunca, pois são 13 nomes para no máximo 11 bots). */
const EXTRA_NAMES: readonly string[] = [
  'Seu Zé', 'Dona Neide', 'Tio Beto', 'Vovó Lia', 'Zeca', 'Dona Cota',
  'Tia Nena', 'Seu Tonho', 'Mano Léo', 'Cacá', 'Biscoito', 'Dona Zefa',
  'Marcão', 'Juju', 'Careca', 'Prof. Dida', 'Mestre Cuca', 'Tia Gigi',
  'Bebeto', 'Dona Rita', 'Seu Nando', 'Nina', 'Chico',
];

export const BOT_NAMES: readonly string[] = [...FAMILY_NAMES, ...EXTRA_NAMES];

function shuffled(items: readonly string[], rnd: () => number): string[] {
  const pool = items.slice();
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [pool[i], pool[j]] = [pool[j] as string, pool[i] as string];
  }
  return pool;
}

/** Sorteia `count` nomes diferentes: primeiro da turma, e só depois da reserva. `exclude` = nomes já usados (ex.: o do jogador). */
export function pickBotNames(
  count: number,
  rnd: () => number = Math.random,
  exclude: readonly string[] = [],
): string[] {
  const skip = new Set(exclude.map((n) => n.trim().toLowerCase()));
  const ok = (n: string) => !skip.has(n.toLowerCase());
  return [
    ...shuffled(FAMILY_NAMES.filter(ok), rnd),
    ...shuffled(EXTRA_NAMES.filter(ok), rnd),
  ].slice(0, count);
}
