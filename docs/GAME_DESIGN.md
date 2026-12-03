# Presidente — Documento de Design

Jogo de cartas para celular · 7 a 12 jogadores · online e offline · **máximo de 20 segundos por jogada**

---

## 1. Visão geral

Cada jogador tenta esvaziar a mão antes dos outros. A ordem de saída define o cargo na partida seguinte (Presidente, Vice-presidente, intermediários, Vice-lixeiro, Lixeiro). O jogo é rápido, social e cada jogador usa o próprio celular.

**Pilares de design**
1. **Rápido**: toda decisão cabe em 20 s; partida de 7–12 jogadores tem ~170–240 jogadas/passes (medido em simulação com bots), ou seja, ~10–20 min conforme o ritmo dos jogadores.
2. **Claro**: o app só deixa jogar o que é legal e destaca as cartas jogáveis.
3. **Justo**: servidor decide tudo no online; o motor de regras é o mesmo no offline.
4. **Social**: títulos visíveis, troca de cartas entre cargos, reações rápidas.

---

## 2. Regras fechadas (com decisões para as lacunas)

### 2.1 Cartas e valores
| Carta | Valor |
|---|---|
| Ás | 0 (a menor) |
| 2 a 10 | valor da face |
| J / Q / K | 11 / 12 / 13 |

Naipes não têm valor. Cartas de mesmo valor são equivalentes.

### 2.2 ⚠️ Baralho e distribuição (conflito nas regras originais)
As regras pedem "baralho completo, distribuído igualmente, nenhuma carta sobra". Com **um** baralho (52) isso é impossível para 7, 8, 9, 10, 11 ou 12 jogadores (52 não divide por nenhum deles) e, com 12 jogadores, cada um teria só 4 cartas.

**Decisão (confirmada):** usar **2 baralhos (104 cartas)** e distribuir `floor(104 / N)` para cada jogador; as cartas que sobram são **descartadas aleatoriamente e viradas para baixo** antes da distribuição (ninguém vê quais são).

| Jogadores | Cartas por jogador | Descartadas |
|---|---|---|
| 7 | 14 | 6 |
| 8 | 13 | 0 |
| 9 | 11 | 5 |
| 10 | 10 | 4 |
| 11 | 9 | 5 |
| 12 | 8 | 8 |

Alternativa: as sobras vão para os jogadores de menor cargo (compensação). Fica configurável.

### 2.3 Cargos iniciais
Na 1ª partida cada jogador recebe 1 carta reveal; ordem do maior para o menor (empate: desempate automático por sorteio de naipe). Cargos: **1º Presidente · 2º Vice-presidente · penúltimo Vice-lixeiro · último Lixeiro · demais intermediários.**
A ordem de turnos segue a ordem dos cargos (Presidente = assento 1), sentido horário.

### 2.4 Jogadas
- **Jogada = 1 a 4 cartas do mesmo valor.** (Com 2 baralhos há até 8 iguais; o limite de 4 mantém as regras originais.)
- Quem **abre** uma sequência define a quantidade; os demais devem jogar **exatamente essa quantidade**, com **valor estritamente maior**.
- **Abertura (confirmado):**
  - A **primeira jogada da partida** é de **1 carta apenas**, feita pelo Presidente.
  - Depois que essa primeira sequência termina, **quem a vence pode abrir a próxima com 1 a 4 cartas iguais**.
  - **Quando um jogador sai (termina a mão), o jogo recomeça**: a próxima abertura volta a ser de **1 carta apenas**, feita pelo próximo jogador em ordem que ainda tem cartas. Depois dessa sequência, o vencedor volta a poder abrir com várias cartas.

### 2.5 K mata a jogada
- O K (13) é a maior carta; jogado com **a mesma quantidade** da jogada atual, **encerra a sequência imediatamente**.
- Quem jogou o K **vence a sequência e abre a próxima** (pode abrir com 1–4 cartas iguais, salvo a regra de abertura obrigatória de 1 carta).
- Abrir uma sequência **com K** é permitido: ela se encerra na hora e o jogador abre de novo (é um jeito de se livrar de Ks).
- K em quantidade diferente da exigida **não é jogada válida**.

### 2.6 Passar a vez *(lacuna 1)*
- Pode passar a qualquer momento (botão **Passar**).
- Quem passa **fica fora da sequência atual** até ela acabar.
- A sequência acaba quando: (a) todos os outros passaram → o último a jogar vence; (b) alguém joga K válido.
- **Quem abre não pode passar** (precisa jogar).

### 2.7 Saída e fim da partida
- Quem esvazia a mão sai, garante a posição e não joga mais.
- Se o jogador saiu com a última jogada e todos passam, **o próximo jogador (em ordem) com cartas abre** a nova sequência (com 1 carta, pois alguém saiu).
- A partida termina quando resta 1 jogador (ele é o último/Lixeiro).

### 2.8 Troca de cartas (confirmado)
Logo depois da distribuição, **uma única vez por partida** (a partir da 2ª), antes da 1ª rodada:
| Quem | Entrega | Recebe |
|---|---|---|
| Lixeiro → Presidente | suas **2 melhores cartas** | as **2 piores** cartas do Presidente |
| Vice-lixeiro → Vice-presidente | sua **1 melhor carta** | a **1 pior** carta do Vice-presidente |

- A escolha é **automática** (melhores = maior valor; piores = menor valor), então a troca é instantânea e não gasta tempo de turno.
- Em empate de valor, o desempate é aleatório entre cartas iguais (não faz diferença no jogo).
- A tela de troca mostra o que saiu e o que chegou em cada mão.
- A troca **não se repete** durante a partida: vale só no início, antes da 1ª rodada.

### 2.9 Pontos para o ranking (opcional)
Presidente +N pontos … Lixeiro 0, para ranking de sala/temporada.

---

## 3. Dinâmica de turno (20 segundos)

```
INÍCIO DO TURNO ─► anel de tempo 20 s
   │ toca cartas ─► [Jogar]  ─► validado ─► próximo
   │ [Passar] ───────────────────────────► próximo
   └ estourou ─► AUTO:
         • se está abrindo: joga a menor carta (1 carta)
         • se está respondendo: passa
```
- **Anel + barra** de contagem; cor muda aos 10 s (amarelo) e 5 s (vermelho) com vibração leve.
- **Pré-seleção:** durante o turno dos outros o jogador já pode selecionar cartas; no seu turno só confirma (ganha tempo).
- **Atalhos:** toque duplo numa carta = seleciona todas as iguais (até 4); botão "**Menor jogável**".
- **Cartas jogáveis** ficam realçadas; as não jogáveis ficam escurecidas.
- **Penalidade por inatividade:** 3 estouros seguidos → um **bot assume** o lugar até o fim da partida (o jogador pode retomar na partida seguinte).
- **Desconexão:** o turno segue com o timer; ao estourar, o bot joga. Reconexão devolve o assento.

---

## 4. Design de telas (mobile, retrato)

### 4.1 Mesa de jogo
```
┌─────────────────────────────┐
│ 👑Ana(5) 🥈Bia(8) João(9) … │  ← fileira rolável: avatar, cargo, nº de cartas
│  [jogador da vez com brilho]│
│                             │
│        ┌───────────┐        │
│        │  7  7     │ ← pilha: última jogada + quem jogou
│        └───────────┘        │
│       ◔ 14s   "Sua vez"     │  ← anel de tempo
│                             │
│  [Passar]      [Jogar (2)]  │
│  ╭ ╮ ╭ ╮ ╭ ╮ ╭ ╮ ╭ ╮ ╭ ╮    │  ← mão em leque (rolável)
└─────────────────────────────┘
```
- Com até 12 jogadores, oponentes aparecem como **chips compactos** (avatar, cargo, nº de cartas), não ao redor de uma mesa redonda — cabe em qualquer tela.
- Animações curtas (≤300 ms): carta voa para a pilha; K dispara efeito de "corte"; saída de jogador mostra confete + posição.

### 4.2 Outras telas
Início · Criar sala (código de 4–6 letras) · Sala de espera (7–12, completar com bots) · Revelação de cargos · Troca de cartas · Resultado da partida · Ranking · Configurações (som, vibração, tema, daltonismo).

### 4.3 Identidade visual (proposta)
- Feltro verde-escuro, cartas claras de alto contraste, naipes com **forma + cor** (acessível).
- Cargos com ícones: 👑 Presidente · 🥈 Vice-presidente · 🗑️ Lixeiro · 🥄 Vice-lixeiro (ícones próprios a definir).
- Tipografia grande para números; botões ≥ 48 px.

---

## 5. Online e offline

| Modo | Como funciona |
|---|---|
| **Online** | Servidor autoritativo (WebSocket). Salas por código. Cliente só envia intenção (`play`, `pass`); servidor valida e transmite estado. |
| **Offline solo** | Você + bots no próprio aparelho, usando o mesmo motor de regras. |
| ~~Offline local~~ | Fora do escopo: offline é **somente contra bots**. |

**Bots:** níveis fácil / médio / difícil (heurística: guardar Ks e cartas altas, abrir com grupos baixos, contar cartas dos oponentes).
**Anti-trapaça:** cada cliente recebe **apenas a própria mão**; contagem das mãos alheias é pública.

---

## 6. Arquitetura sugerida

```
presidente/
├─ packages/engine/    # regras puras (sem UI/rede): baralho, validação, turnos, K, passes, ranking, troca
├─ packages/bots/      # IA dos bots
├─ apps/server/        # salas + WebSocket + timers de 20 s
├─ apps/mobile/        # app (UI, animações, som)
└─ docs/GAME_DESIGN.md
```
- Motor de regras **determinístico** (semente aleatória) → testes automatizados e *replay*.
- Timer de 20 s é **do servidor** (cliente só exibe).
- **Stack escolhida: TypeScript em tudo.**
  - App de celular: **React Native + Expo** (Android e iPhone com o mesmo código; dá para testar no próprio celular escaneando um QR code).
  - Servidor online: **Node.js + Colyseus** (salas, WebSocket, timers de 20 s).
  - **Motor de regras e bots em TypeScript, compartilhados** entre o app (modo offline contra bots) e o servidor (online). Assim a regra é escrita uma vez só e o jogo se comporta igual nos dois modos.

### Eventos do protocolo (resumo)
`room.join` · `game.start` · `hand.deal` · `turn.begin {player, deadline}` · `move.play {cards}` · `move.pass` · `turn.timeout` · `sequence.end {winner, byK}` · `player.out {rank}` · `game.end {ranking}` · `exchange.begin/commit`

---

## 7. Casos de teste do motor (mínimo)
1. Responder com quantidade diferente → inválido.
2. Valor igual ao anterior → inválido (precisa ser maior).
3. K com quantidade correta encerra e dá a vez de abrir ao autor.
4. K com quantidade errada → inválido.
5. Quem passa não volta até a sequência acabar.
6. Primeira jogada da partida e após cada saída (reinício): só 1 carta; na sequência seguinte, o vencedor pode abrir com 1–4 cartas iguais.
7. Jogador sai com K: o próximo com cartas abre.
8. Distribuição: soma das mãos + descartadas = 104 para N de 7 a 12.
9. Troca de cartas entre Lixeiro/Presidente e VL/VP.
10. Timeout ao abrir joga a menor carta; timeout respondendo passa.

---

## 8. Roadmap
1. **MVP offline**: motor + bots + mesa de jogo (1 humano + bots).
2. **Online**: salas, timers de servidor, reconexão.
3. **Social**: ranking, amigos, reações, temas de carta.
4. **Polimento**: som, animações, acessibilidade, tutorial de 1 minuto.

---

## 9. Decisões em aberto
Todas as decisões abaixo estão confirmadas:
- [x] **2 baralhos** (104 cartas); sobras descartadas aleatoriamente.
- [x] **Troca de cartas** (uma vez por partida, após distribuir): Lixeiro dá as 2 melhores ao Presidente e recebe as 2 piores; Vice-lixeiro dá a 1 melhor ao Vice-presidente e recebe a 1 pior.
- [x] **Passar a vez**: o jogador fica fora da sequência até ela acabar.
- [x] **Offline = somente contra bots** (sem Wi‑Fi local entre celulares).
- [x] **Reinício a cada saída**: sempre que um jogador fica sem cartas, a próxima abertura volta a ser de 1 carta.
- [x] **Tecnologia**: React Native + Expo + Node/Colyseus, tudo em TypeScript.
