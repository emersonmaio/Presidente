/**
 * Simula partidas só com bots para checar duração e equilíbrio dos níveis.
 * Uso: npm run simulate
 */
import { applyMove, mulberry32, newGame, publicView } from '@presidente/engine';
import { BotLevel, chooseMove } from '@presidente/bots';

const LEVELS: BotLevel[] = ['easy', 'medium', 'hard'];
const GAMES = 500;

for (let n = 7; n <= 12; n++) {
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  const positionSum: Record<BotLevel, number> = { easy: 0, medium: 0, hard: 0 };
  const seatsPerLevel: Record<BotLevel, number> = { easy: 0, medium: 0, hard: 0 };
  let totalTurns = 0;
  for (let g = 0; g < GAMES; g++) {
    const rnd = mulberry32(g * 31 + n);
    let s = newGame(ids, { seed: g * 31 + n });
    // o nível de cada jogador é sorteado pelo id, não pelo assento (evita viés de posição)
    const level = (id: string): BotLevel => LEVELS[Number(id.slice(1)) % 3] as BotLevel;
    while (s.phase === 'playing') {
      const move = chooseMove(publicView(s, s.turn), level((s.players[s.turn] as { id: string }).id), rnd);
      s = applyMove(s, move).state;
      totalTurns++;
    }
    (s.ranking as number[]).forEach((seat, pos) => {
      const lv = level((s.players[seat] as { id: string }).id);
      positionSum[lv] += pos + 1;
      seatsPerLevel[lv]++;
    });
  }
  const avg = (lv: BotLevel) => (positionSum[lv] / seatsPerLevel[lv]).toFixed(2);
  console.log(
    `${n} jogadores | jogadas/partida: ${(totalTurns / GAMES).toFixed(0)} | posição média (1 = melhor) → fácil ${avg('easy')} · médio ${avg('medium')} · difícil ${avg('hard')}`,
  );
}
