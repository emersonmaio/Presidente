import { shuffle } from './rng';
import { Card, DECKS, RANK_LABELS, RANK_VALUES, SUITS } from './types';

export function createDeck(decks: number = DECKS): Card[] {
  const cards: Card[] = [];
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (const label of RANK_LABELS) {
        cards.push({ id: `${label}${suit}${d}`, rank: RANK_VALUES[label] as number, suit, deck: d });
      }
    }
  }
  return cards;
}

export function compareCards(a: Card, b: Card): number {
  return a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

export function sortHand(hand: Card[]): Card[] {
  return hand.slice().sort(compareCards);
}

/**
 * Distribui igualmente: floor(total / jogadores) cartas para cada um.
 * As sobras são descartadas (viradas para baixo) antes da distribuição.
 */
export function dealHands(
  playerCount: number,
  rnd: () => number,
  decks: number = DECKS,
): { hands: Card[][]; burned: Card[] } {
  const deck = shuffle(createDeck(decks), rnd);
  const perPlayer = Math.floor(deck.length / playerCount);
  const hands: Card[][] = [];
  for (let i = 0; i < playerCount; i++) {
    hands.push(sortHand(deck.slice(i * perPlayer, (i + 1) * perPlayer)));
  }
  return { hands, burned: deck.slice(perPlayer * playerCount) };
}

const SUIT_ORDER: Record<string, number> = { C: 0, D: 1, H: 2, S: 3 };

/** 1ª partida: cada jogador revela 1 carta; ordem do maior para o menor (desempate por naipe e baralho). */
export function drawInitialOrder(
  playerIds: readonly string[],
  rnd: () => number,
): { order: string[]; revealed: Record<string, Card> } {
  const deck = shuffle(createDeck(), rnd);
  const revealed: Record<string, Card> = {};
  playerIds.forEach((id, i) => {
    revealed[id] = deck[i] as Card;
  });
  const order = playerIds.slice().sort((x, y) => {
    const a = revealed[x] as Card;
    const b = revealed[y] as Card;
    return (
      b.rank - a.rank ||
      (SUIT_ORDER[b.suit] as number) - (SUIT_ORDER[a.suit] as number) ||
      b.deck - a.deck
    );
  });
  return { order, revealed };
}
