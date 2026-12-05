/**
 * Mesa do Presidente na rede local.
 *
 * Um aparelho (o anfitrião) roda este servidor; os outros jogadores abrem o endereço dele no navegador
 * do celular. Funciona só com o roteador, sem internet. O servidor é quem manda: valida as jogadas,
 * conta os 20 s de cada vez, joga pelos bots e por quem estourar o tempo.
 */
import http from 'node:http';
import { WebSocket, WebSocketServer } from 'ws';
import {
  applyMove,
  autoMove,
  GameEvent,
  GameState,
  MAX_PLAYERS,
  MIN_PLAYERS,
  Move,
  mulberry32,
  newGame,
  nextOrder,
  publicView,
  rankLabel,
  TURN_SECONDS,
  validateMove,
} from '@presidente/engine';
import { BotLevel, chooseMove, pickBotNames } from '@presidente/bots';

/** Página do jogo (HTML único). Injetada na hora de empacotar; nos testes vem pelas opções. */
declare const __PAGE__: string;

export interface ServerOptions {
  port?: number;
  host?: string;
  page?: string;
  /** Sem esperas (introdução e atrasos dos bots): só para testes. */
  fast?: boolean;
}

type Phase = 'lobby' | 'intro' | 'playing' | 'finished';

interface Human {
  token: string;
  name: string;
  ws: WebSocket | null;
}

const LEVELS: BotLevel[] = ['easy', 'medium', 'hard'];
const INTRO_MS = 7000;

const cleanName = (raw: unknown): string =>
  String(raw ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 12);

const sameName = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

function newToken(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function describe(events: GameEvent[], before: GameState): string[] {
  const name = (seat: number) => (before.players[seat] as { id: string }).id;
  const cards = (cs: { rank: number }[]) => cs.map((c) => rankLabel(c.rank)).join(' ');
  const lines: string[] = [];
  for (const e of events) {
    if (e.type === 'play') lines.push(`${name(e.seat)} jogou ${cards(e.cards)}${e.kill ? ' (K mata!)' : ''}`);
    else if (e.type === 'pass') lines.push(`${name(e.seat)} passou`);
    else if (e.type === 'out') lines.push(`${name(e.seat)} saiu em ${e.position}º lugar`);
  }
  return lines.reverse();
}

class Table {
  humans = new Map<string, Human>();
  leaderToken: string | null = null;
  phase: Phase = 'lobby';
  seats = 8;
  level: BotLevel = 'medium';
  game: GameState | null = null;
  matchHumans = new Set<string>();
  matchNo = 0;
  deadline = 0;
  startsAt = 0;
  seq = 0;
  lastLines: string[] = [];
  lastEvents: GameEvent[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private abandonTimer: ReturnType<typeof setTimeout> | undefined;
  private rnd: () => number = Math.random;

  constructor(private readonly fast: boolean) {}

  // ---- jogadores -----------------------------------------------------------
  private byName(name: string): Human | undefined {
    return [...this.humans.values()].find((h) => sameName(h.name, name));
  }

  join(ws: WebSocket, rawName: unknown, token: unknown): Human | string {
    const existing = typeof token === 'string' ? this.humans.get(token) : undefined;
    if (existing) {
      const old = existing.ws;
      existing.ws = ws;
      if (old && old !== ws) old.close();
      return existing;
    }
    const name = cleanName(rawName);
    if (!name) return 'Digite seu nome para entrar.';
    if (this.phase === 'intro' || this.phase === 'playing') return 'Já tem uma partida em andamento. Espere ela terminar.';
    if (this.byName(name)) return 'Já tem alguém com esse nome na mesa. Escolha outro.';
    if (this.humans.size >= MAX_PLAYERS) return 'A mesa está cheia (12 jogadores).';
    const h: Human = { token: newToken(), name, ws };
    this.humans.set(h.token, h);
    if (!this.leaderToken) this.leaderToken = h.token;
    return h;
  }

  /** Conexão caiu. Na sala de espera a pessoa sai da mesa; no meio da partida o lugar fica guardado. */
  disconnect(h: Human, ws: WebSocket): void {
    if (h.ws !== ws) return;
    h.ws = null;
    if (this.phase === 'lobby' || this.phase === 'finished') this.humans.delete(h.token);
    this.fixLeader();
    this.broadcast();
    if (this.phase === 'lobby' || this.phase === 'finished') this.resetIfEmpty();
    else this.watchAbandoned();
  }

  /** Todo mundo saiu no meio da partida: se ninguém voltar em 1 minuto, a mesa recomeça do zero. */
  private watchAbandoned(): void {
    if ([...this.humans.values()].some((h) => h.ws)) return;
    clearTimeout(this.abandonTimer);
    this.abandonTimer = setTimeout(() => {
      if (![...this.humans.values()].some((h) => h.ws)) {
        this.phase = 'finished';
        this.resetIfEmpty();
      }
    }, this.fast ? 100 : 60000);
  }

  leave(h: Human): void {
    h.ws = null;
    if (this.phase === 'lobby' || this.phase === 'finished') this.humans.delete(h.token);
    this.fixLeader();
    this.broadcast();
    if (this.phase === 'lobby' || this.phase === 'finished') this.resetIfEmpty();
    else this.watchAbandoned();
  }

  private fixLeader(): void {
    const cur = this.leaderToken ? this.humans.get(this.leaderToken) : undefined;
    if (cur?.ws) return;
    const next = [...this.humans.values()].find((h) => h.ws);
    this.leaderToken = next ? next.token : this.leaderToken && cur ? cur.token : null;
  }

  private resetIfEmpty(): void {
    if ([...this.humans.values()].some((h) => h.ws)) return;
    clearTimeout(this.timer);
    this.humans.clear();
    this.leaderToken = null;
    this.phase = 'lobby';
    this.game = null;
    this.matchNo = 0;
  }

  // ---- configuração e início -------------------------------------------------
  config(seats: unknown, level: unknown): void {
    if (this.phase !== 'lobby' && this.phase !== 'finished') return;
    if (typeof seats === 'number' && Number.isFinite(seats)) {
      this.seats = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, Math.round(seats)));
    }
    if (typeof level === 'string' && (LEVELS as string[]).includes(level)) this.level = level as BotLevel;
    this.broadcast();
  }

  start(): void {
    if (this.phase !== 'lobby') return;
    const names = [...this.humans.values()].map((h) => h.name);
    if (names.length === 0) return;
    const seats = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, this.seats, names.length));
    const bots = pickBotNames(seats - names.length, Math.random, names);
    this.begin([...names, ...bots], undefined);
  }

  next(): void {
    if (this.phase !== 'finished' || !this.game) return;
    const humanNames = new Set([...this.humans.values()].map((h) => h.name));
    const order = nextOrder(this.game);
    const used = new Set([...order, ...humanNames]);
    // quem saiu da mesa vira bot, no mesmo lugar da hierarquia
    order.forEach((n, i) => {
      if (this.matchHumans.has(n) && !humanNames.has(n)) {
        const nm = pickBotNames(1, Math.random, [...used])[0] ?? `Bot ${i + 1}`;
        used.add(nm);
        order[i] = nm;
      }
    });
    // quem chegou agora toma o lugar de um bot (o de mesmo nome ou o último colocado)
    for (const nm of humanNames) {
      if (order.includes(nm) && this.matchHumans.has(nm)) continue;
      let idx = order.findIndex((n) => sameName(n, nm));
      if (idx < 0) {
        for (let i = order.length - 1; i >= 0; i--) {
          if (!humanNames.has(order[i] as string)) {
            idx = i;
            break;
          }
        }
      }
      if (idx >= 0) order[idx] = nm;
    }
    this.begin(order, order);
  }

  private begin(ids: string[], previousOrder: string[] | undefined): void {
    clearTimeout(this.timer);
    const seed = Math.floor(Math.random() * 2 ** 31);
    this.game = newGame(ids, { seed, previousOrder });
    this.rnd = mulberry32(seed + 7919);
    this.matchHumans = new Set([...this.humans.values()].map((h) => h.name));
    this.matchNo += 1;
    this.phase = 'intro';
    this.startsAt = Date.now() + (this.fast ? 0 : INTRO_MS);
    this.lastLines = [];
    this.lastEvents = [];
    this.seq += 1;
    this.broadcast();
    this.timer = setTimeout(() => {
      this.phase = 'playing';
      this.startTurn();
      this.broadcast();
    }, this.fast ? 0 : INTRO_MS);
  }

  // ---- turnos ---------------------------------------------------------------
  private startTurn(): void {
    clearTimeout(this.timer);
    const g = this.game;
    if (!g || g.phase !== 'playing') return;
    const seat = g.turn;
    const id = (g.players[seat] as { id: string }).id;
    const human = this.matchHumans.has(id) ? this.byName(id) : undefined;
    this.deadline = Date.now() + TURN_SECONDS * 1000;

    let delay: number;
    let play: () => void;
    if (human) {
      // 20 s para jogar. Se estourar (ou a pessoa estiver sem conexão), o jogo joga a carta automática.
      delay = human.ws ? TURN_SECONDS * 1000 : this.fast ? 0 : 1500;
      play = () => this.apply(autoMove(g));
    } else {
      const someoneStillPlaying = g.players.some((p) => this.matchHumans.has(p.id) && p.hand.length > 0);
      delay = this.fast ? 0 : someoneStillPlaying ? 650 + Math.random() * 900 : 150 + Math.random() * 150;
      play = () => this.apply(chooseMove(publicView(g, seat), this.level, this.rnd));
    }
    this.timer = setTimeout(() => {
      if (this.game === g) play();
    }, delay);
  }

  move(h: Human, raw: unknown): string | null {
    const g = this.game;
    if (this.phase !== 'playing' || !g) return 'A partida ainda não está valendo.';
    const id = (g.players[g.turn] as { id: string }).id;
    if (id !== h.name || !this.matchHumans.has(h.name)) return 'Não é a sua vez.';
    const m = raw as { type?: unknown; cardIds?: unknown };
    let mv: Move;
    if (m && m.type === 'pass') mv = { type: 'pass' };
    else if (m && m.type === 'play' && Array.isArray(m.cardIds) && m.cardIds.every((x) => typeof x === 'string')) {
      mv = { type: 'play', cardIds: m.cardIds as string[] };
    } else return 'Jogada inválida.';
    const err = validateMove(g, mv);
    if (err) return err;
    this.apply(mv);
    return null;
  }

  private apply(move: Move): void {
    const before = this.game as GameState;
    const { state, events } = applyMove(before, move);
    this.game = state;
    this.seq += 1;
    this.lastEvents = events;
    this.lastLines = describe(events, before);
    if (state.phase === 'finished') {
      clearTimeout(this.timer);
      this.phase = 'finished';
      if (![...this.humans.values()].some((h) => h.ws)) {
        // ninguém ficou para ver o resultado: a mesa volta ao começo
        this.broadcast();
        this.resetIfEmpty();
        return;
      }
    } else {
      this.startTurn();
    }
    this.broadcast();
  }

  // ---- mensagens ------------------------------------------------------------
  private lobbyMessage(h: Human): object {
    return {
      t: 'lobby',
      phase: this.phase,
      you: h.name,
      leader: h.token === this.leaderToken,
      seats: Math.max(this.seats, MIN_PLAYERS),
      level: this.level,
      players: [...this.humans.values()].map((p) => ({ name: p.name, online: !!p.ws, leader: p.token === this.leaderToken })),
    };
  }

  private messageFor(h: Human): object {
    const g = this.game;
    if (this.phase === 'lobby' || !g) return this.lobbyMessage(h);
    const seat = g.players.findIndex((p) => p.id === h.name && this.matchHumans.has(h.name));
    if (seat < 0) return this.lobbyMessage(h);
    return {
      t: 'game',
      phase: this.phase,
      matchNo: this.matchNo,
      seq: this.seq,
      leader: h.token === this.leaderToken,
      now: Date.now(),
      deadline: this.phase === 'playing' ? this.deadline : 0,
      startsAt: this.startsAt,
      view: publicView(g, seat),
      lines: this.lastLines,
      events: this.lastEvents,
    };
  }

  broadcast(): void {
    for (const h of this.humans.values()) {
      if (h.ws && h.ws.readyState === WebSocket.OPEN) h.ws.send(JSON.stringify(this.messageFor(h)));
    }
  }

  sendTo(h: Human): void {
    if (h.ws && h.ws.readyState === WebSocket.OPEN) h.ws.send(JSON.stringify(this.messageFor(h)));
  }

  shutdown(): void {
    clearTimeout(this.timer);
    clearTimeout(this.abandonTimer);
  }
}

export function startServer(opts: ServerOptions = {}): Promise<{ port: number; close: () => Promise<void> }> {
  const page = opts.page ?? (typeof __PAGE__ !== 'undefined' ? __PAGE__ : '<h1>Presidente</h1>');
  const table = new Table(!!opts.fast);

  const server = http.createServer((req, res) => {
    if (req.url === '/health') {
      res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('ok');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(page);
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });

  wss.on('connection', (ws) => {
    let me: Human | null = null;
    (ws as WebSocket & { alive?: boolean }).alive = true;
    ws.on('pong', () => {
      (ws as WebSocket & { alive?: boolean }).alive = true;
    });
    const fail = (message: string) => ws.send(JSON.stringify({ t: 'error', message }));

    ws.on('message', (raw) => {
      let msg: { t?: string; name?: unknown; token?: unknown; move?: unknown; seats?: unknown; level?: unknown };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }
      if (msg.t === 'resume') {
        // a pessoa recarregou a página ou perdeu o Wi-Fi: volta para o mesmo lugar, se ele ainda existir
        const known = typeof msg.token === 'string' ? table.humans.get(msg.token) : undefined;
        if (!known) return void ws.send(JSON.stringify({ t: 'noresume' }));
        const r = table.join(ws, '', msg.token);
        if (typeof r === 'string') return void ws.send(JSON.stringify({ t: 'noresume' }));
        me = r;
        ws.send(JSON.stringify({ t: 'joined', token: r.token, name: r.name }));
        table.broadcast();
        return;
      }
      if (msg.t === 'join') {
        const r = table.join(ws, msg.name, msg.token);
        if (typeof r === 'string') return fail(r);
        me = r;
        ws.send(JSON.stringify({ t: 'joined', token: r.token, name: r.name }));
        table.broadcast();
        return;
      }
      if (!me) return fail('Entre na mesa primeiro.');
      const isLeader = me.token === table.leaderToken;
      switch (msg.t) {
        case 'config':
          if (isLeader) table.config(msg.seats, msg.level);
          break;
        case 'start':
          if (isLeader) table.start();
          break;
        case 'next':
          if (isLeader) table.next();
          break;
        case 'move': {
          const err = table.move(me, msg.move);
          if (err) {
            fail(err);
            table.sendTo(me);
          }
          break;
        }
        case 'leave':
          table.leave(me);
          me = null;
          break;
      }
    });

    ws.on('close', () => {
      if (me) table.disconnect(me, ws);
    });
    ws.on('error', () => {});
  });

  // derruba conexões mortas (celular que saiu do Wi-Fi sem avisar)
  const heartbeat = setInterval(() => {
    for (const c of wss.clients) {
      const w = c as WebSocket & { alive?: boolean };
      if (w.alive === false) {
        c.terminate();
        continue;
      }
      w.alive = false;
      c.ping();
    }
  }, 15000);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(opts.port ?? 3000, opts.host ?? '0.0.0.0', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : (opts.port ?? 3000);
      resolve({
        port,
        close: () =>
          new Promise<void>((done) => {
            clearInterval(heartbeat);
            table.shutdown();
            for (const c of wss.clients) c.terminate();
            wss.close(() => server.close(() => done()));
          }),
      });
    });
  });
}
