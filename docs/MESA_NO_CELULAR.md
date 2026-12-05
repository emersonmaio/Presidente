# Jogar em rede só com o roteador (sem internet)

Um celular Android fica como **anfitrião da mesa**. Os outros jogadores abrem o endereço dele no navegador do celular (Chrome). Tudo roda dentro da sua rede Wi‑Fi: depois de instalado, **não precisa de internet**.

## Parte 1 — Instalar a mesa no celular do anfitrião (uma vez só, com internet)

1. Instale o **Termux** pela loja **F-Droid** (a versão da Play Store está desatualizada e não funciona direito):
   abra o navegador e vá em `f-droid.org/packages/com.termux`, baixe e instale o APK.
2. Abra o Termux e cole estas duas linhas (uma de cada vez, apertando Enter):

   ```
   pkg update -y && pkg install -y nodejs curl
   ```
   ```
   curl -LO https://raw.githubusercontent.com/emersonmaio/Presidente/main/release/presidente-server.cjs
   ```

Pronto: o arquivo `presidente-server.cjs` ficou guardado no Termux.

## Parte 2 — Ligar a mesa (toda vez que for jogar)

1. Conecte o celular do anfitrião no Wi‑Fi do roteador.
2. No Termux:

   ```
   node presidente-server.cjs
   ```
3. A tela mostra "MESA DO PRESIDENTE LIGADA" e os endereços, por exemplo `http://192.168.0.15:3000`.
   - Se **não aparecer nenhum endereço**, veja o IP do anfitrião em *Configurações → Wi‑Fi → rede conectada → Endereço IP* e monte assim: `http://` + IP + `:3000`.
4. **Deixe o Termux aberto e o celular acordado.** Puxe a barra de notificações e toque em **Acquire wakelock** no aviso do Termux, para o Android não desligar a mesa.

## Parte 3 — Entrar na mesa

- **Anfitrião:** abra o Chrome em `http://localhost:3000`.
- **Os outros:** abram o Chrome (no Wi‑Fi do mesmo roteador) no endereço que apareceu, começando por `http://` (ex.: `http://192.168.0.15:3000`).
- Todos digitam o nome e tocam em **🌐 Jogar na rede (roteador)**.
- O primeiro a entrar é o anfitrião (👑): ele escolhe quantos jogadores terá a mesa (7 a 12) e o nível dos bots, e toca em **Começar partida**. Os bots completam as vagas que faltarem.
- Cada jogada tem 20 segundos. Se estourar, o jogo joga a carta automática (abrindo: a menor carta; respondendo: passa).
- Quem perder a conexão ou recarregar a página volta para o mesmo lugar sozinho.
- Quem chegar com a partida em andamento precisa esperar ela acabar para entrar.

## Sem roteador? Use o "ponto de acesso" do anfitrião

Ligue o **ponto de acesso / hotspot** do celular do anfitrião, conecte os outros celulares nele e use o IP do anfitrião (geralmente `192.168.43.1` ou o que aparecer nas configurações do ponto de acesso).

## Se alguém não conseguir entrar

- Confira se **todos estão no mesmo Wi‑Fi** (não use a rede de visitantes/convidados, ela costuma isolar os aparelhos).
- Alguns roteadores têm "isolamento de clientes/AP isolation" ligado: desligue nas configurações do roteador.
- Digite o endereço com `http://` no começo e o `:3000` no fim.
- Porta ocupada? Use outra: `PORT=3001 node presidente-server.cjs`.

## Atualizar a mesa

Quando eu publicar melhorias, repita só o `curl -LO ...` da Parte 1 (precisa de internet) e ligue a mesa de novo.

## No computador (opcional)

Com Node.js instalado: `node release/presidente-server.cjs`. Para gerar o arquivo a partir do código: `npm install && npm run build:server`.

> Observação: o ranking é salvo no navegador de cada jogador (não na mesa).
