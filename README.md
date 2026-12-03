# Presidente

Jogo de cartas **Presidente** para celular — 7 a 12 jogadores, online (cada um no seu celular) ou offline contra bots, com **no máximo 20 segundos por jogada**.

📄 Regras e design completos: [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md)

## Estrutura

```
packages/
  engine/   # motor de regras (TypeScript puro, sem tela nem rede)
  bots/     # bots fácil / médio / difícil
scripts/
  simulate.ts   # simula partidas só com bots (duração e equilíbrio)
docs/
  GAME_DESIGN.md
```

Próximos passos: `apps/server` (salas online com timer de 20 s) e `apps/mobile` (app React Native + Expo).

## Como rodar

Requer Node.js 20+.

```bash
npm install
npm test            # testes do motor e dos bots
npm run typecheck   # checagem de tipos
npm run simulate    # partidas simuladas com 7 a 12 bots
```

## Resumo das regras implementadas

- 2 baralhos (104 cartas); cada jogador recebe `floor(104 / jogadores)`, as sobras são descartadas.
- Valores: Ás = 0, 2–10, J = 11, Q = 12, K = 13. **K mata a jogada** (precisa da mesma quantidade de cartas).
- Jogada de 1 a 4 cartas iguais; quem responde joga a mesma quantidade, de valor estritamente maior, ou passa (e fica fora da sequência).
- 1ª abertura da partida e a abertura seguinte a **cada saída** de jogador: apenas 1 carta. Nas demais, o vencedor da sequência abre com 1 a 4 cartas iguais.
- Troca de cartas no início (a partir da 2ª partida): Lixeiro dá as 2 melhores ao Presidente e recebe as 2 piores; Vice-lixeiro dá a melhor ao Vice-presidente e recebe a pior.
- Tempo esgotado: abrindo, joga a menor carta; respondendo, passa.
