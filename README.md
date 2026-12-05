# Presidente

Jogo de cartas **Presidente** para celular — 7 a 12 jogadores, online (cada um no seu celular) ou offline contra bots, com **no máximo 20 segundos por jogada**.

📄 Regras e design completos: [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md)

## Estrutura

```
apps/
  mobile/   # app do celular (React Native + Expo): jogo contra bots
packages/
  engine/   # motor de regras (TypeScript puro, sem tela nem rede)
  bots/     # bots fácil / médio / difícil
apps/web/   # versão para navegador (um único HTML, sem instalar nada)
apps/server/ # mesa em rede local (HTTP + WebSocket, 20 s por jogada no servidor)
release/    # presidente-server.cjs: arquivo único pronto para rodar no Android (Termux)
scripts/
  simulate.ts   # simula partidas só com bots (duração e equilíbrio)
docs/
  GAME_DESIGN.md
```

Próximo passo: `apps/server` (salas online com timer de 20 s).

## Como rodar

Requer Node.js 20+.

```bash
npm install
npm test            # testes do motor e dos bots
npm run typecheck   # checagem de tipos
npm run simulate    # partidas simuladas com 7 a 12 bots
```

## Jogar em rede só com o roteador

Um celular Android liga a mesa e os outros entram pelo navegador, sem internet. Passo a passo em [`docs/MESA_NO_CELULAR.md`](docs/MESA_NO_CELULAR.md).

## Jogar no navegador (sem instalar nada)

`npm run build:web` gera `apps/web/dist/presidente.html`: um único arquivo com motor, bots e tela. Abra no navegador do celular ou do computador.

## Testar o jogo no celular (app Expo)

1. Instale o app **Expo Go** (Android ou iPhone).
2. No computador: `npm install` e depois `npm run mobile`.
3. Leia o QR code que aparece no terminal com o Expo Go (celular e computador na mesma rede Wi‑Fi).

Você joga contra bots (7 a 12 jogadores, 3 níveis). Cada jogada tem 20 s; se o tempo acabar, o app joga por você (abrindo: menor carta; respondendo: passa).

## Resumo das regras implementadas

- 2 baralhos (104 cartas); cada jogador recebe `floor(104 / jogadores)`, as sobras são descartadas.
- Valores: Ás = 0, 2–10, J = 11, Q = 12, K = 13. **K mata a jogada** (precisa da mesma quantidade de cartas).
- Jogada de 1 a 4 cartas iguais; quem responde joga a mesma quantidade, de valor estritamente maior, ou passa (e fica fora da sequência).
- 1ª abertura da partida e a abertura seguinte a **cada saída** de jogador: apenas 1 carta. Nas demais, o vencedor da sequência abre com 1 a 4 cartas iguais.
- Troca de cartas no início (a partir da 2ª partida): Lixeiro dá as 2 melhores ao Presidente e recebe as 2 piores; Vice-lixeiro dá a melhor ao Vice-presidente e recebe a pior.
- Tempo esgotado: abrindo, joga a menor carta; respondendo, passa.
