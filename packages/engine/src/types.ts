export type Suit = 'C' | 'D' | 'H' | 'S';

export const SUITS: readonly Suit[] = ['C', 'D', 'H', 'S'];

/** Rótulo -> valor. Ás vale 0 (a menor), K vale 13 (a maior e "mata a jogada"). */
export const RANK_VALUES: Readonly<Record<string, number>> = {
  A: 0,
  '2': 2,
  '3': 3,
  '4': 4,
  '5': 5,
  '6': 6,
  '7': 7,
  '8': 8,
  '9': 9,
  '10': 10,
  J: 11,
  Q: 12,
  K: 13,
};

export const RANK_LABELS: readonly string[] = Object.keys(RANK_VALUES);

/** Valor numérico -> rótulo da carta (0 -> "A", 11 -> "J", 13 -> "K"...). */
export function rankLabel(rank: number): string {
  return RANK_LABELS.find((l) => RANK_VALUES[l] === rank) ?? String(rank);
}

export const KILL_RANK = 13;
/** Máximo de cartas iguais em uma jogada. */
export const MAX_GROUP = 4;
/** Tempo máximo de cada jogada, em segundos (aplicado pelo servidor/app). */
export const TURN_SECONDS = 20;
export const MIN_PLAYERS = 7;
export const MAX_PLAYERS = 12;
export const DECKS = 2;

export interface Card {
  /** Ex.: "KH0" = Rei de Copas do baralho 0. Único no jogo. */
  id: string;
  rank: number;
  suit: Suit;
  deck: number;
}

export type Move = { type: 'play'; cardIds: string[] } | { type: 'pass' };

export interface Play {
  seat: number;
  cards: Card[];
  rank: number;
  count: number;
}

export interface PlayerState {
  id: string;
  hand: Card[];
}

export interface ExchangeRecord {
  from: number;
  to: number;
  cards: Card[];
}

export type GameEvent =
  | { type: 'play'; seat: number; cards: Card[]; kill: boolean }
  | { type: 'pass'; seat: number }
  | { type: 'out'; seat: number; position: number }
  | { type: 'sequenceEnd'; winner: number; byK: boolean }
  | { type: 'gameEnd'; ranking: number[] };

export interface GameState {
  /** Índice = assento. Assento 0 = Presidente, 1 = Vice-presidente, ..., último = Lixeiro. */
  players: PlayerState[];
  phase: 'playing' | 'finished';
  /** Assento da vez; -1 quando a partida terminou. */
  turn: number;
  /** Última jogada da sequência atual; null quando alguém vai abrir. */
  pile: Play | null;
  /** passed[seat] = true se o jogador passou na sequência atual. */
  passed: boolean[];
  /** Se true, a próxima abertura é obrigatoriamente de 1 carta. */
  mustSingle: boolean;
  /** Assentos na ordem em que terminaram a mão. */
  finished: number[];
  /** Classificação final (assentos do 1º ao último); null durante a partida. */
  ranking: number[] | null;
  /** Cartas descartadas na distribuição (viradas para baixo). */
  burned: Card[];
  /** Troca de cartas feita no início da partida (vazio na 1ª partida). */
  exchange: ExchangeRecord[];
}

export class IllegalMoveError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IllegalMoveError';
  }
}
