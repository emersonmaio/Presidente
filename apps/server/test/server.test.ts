import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { WebSocket } from 'ws';
import { PublicView } from '@presidente/engine';
import { chooseMove } from '@presidente/bots';
import { startServer } from '../src/server';

let port = 0;
let close: () => Promise<void>;

beforeAll(async () => {
  const s = await startServer({ port: 0, host: '127.0.0.1', page: '<h1>mesa</h1>', fast: true });
  port = s.port;
  close = s.close;
});
afterAll(async () => {
  await close();
});

interface Client {
  ws: WebSocket;
  msgs: any[];
  send: (m: object) => void;
  waitFor: (pred: (m: any) => boolean, ms?: number) => Promise<any>;
}

function connect(): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const msgs: any[] = [];
    const waiters: { pred: (m: any) => boolean; ok: (m: any) => void }[] = [];
    ws.on('message', (raw) => {
      const m = JSON.parse(String(raw));
      msgs.push(m);
      for (let i = waiters.length - 1; i >= 0; i--) {
        if ((waiters[i] as any).pred(m)) {
          (waiters[i] as any).ok(m);
          waiters.splice(i, 1);
        }
      }
    });
    ws.on('error', reject);
    ws.on('open', () =>
      resolve({
        ws,
        msgs,
        send: (m) => ws.send(JSON.stringify(m)),
        waitFor: (pred, ms = 10000) =>
          new Promise((ok, no) => {
            const hit = msgs.find(pred);
            if (hit) return ok(hit);
            waiters.push({ pred, ok });
            setTimeout(() => no(new Error('tempo esgotado esperando mensagem')), ms);
          }),
      }),
    );
  });
}

describe('mesa na rede local', () => {
  it('serve a página e responde /health', async () => {
    const r = await fetch(`http://127.0.0.1:${port}/`);
    expect(await r.text()).toContain('mesa');
    const h = await fetch(`http://127.0.0.1:${port}/health`);
    expect(await h.text()).toBe('ok');
  });

  it('2 humanos + bots jogam uma partida inteira e a 2ª partida mantém a hierarquia', async () => {
    const a = await connect();
    a.send({ t: 'join', name: 'Ana' });
    await a.waitFor((m) => m.t === 'joined');
    const b = await connect();
    b.send({ t: 'join', name: 'Beto' });
    await b.waitFor((m) => m.t === 'joined');

    // nome repetido é recusado
    const dup = await connect();
    dup.send({ t: 'join', name: 'ana' });
    expect((await dup.waitFor((m) => m.t === 'error')).message).toContain('nome');
    dup.ws.close();

    // só o anfitrião (Ana) configura e começa
    b.send({ t: 'start' });
    a.send({ t: 'config', seats: 9, level: 'hard' });
    await a.waitFor((m) => m.t === 'lobby' && m.seats === 9 && m.level === 'hard');
    a.send({ t: 'start' });

    const players: Client[] = [a, b];
    const done = (c: Client) =>
      new Promise<any>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('partida não terminou a tempo')), 20000);
        c.ws.on('message', (raw) => {
          const m = JSON.parse(String(raw));
          if (m.t !== 'game') return;
          const v: PublicView = m.view;
          if (m.phase === 'finished') {
            clearTimeout(timer);
            resolve(m);
          } else if (m.phase === 'playing' && v.turn === v.mySeat) {
            c.send({ t: 'move', move: chooseMove(v, 'medium', Math.random) });
          }
        });
      });
    const results = await Promise.all(players.map(done));
    const end = results[0];
    expect(end.view.ranking.length).toBe(9);
    expect(new Set(end.view.playerIds).size).toBe(9);
    expect(end.view.playerIds).toContain('Ana');
    expect(end.view.playerIds).toContain('Beto');
    expect(a.msgs.some((m) => m.t === 'error')).toBe(false);

    // quem entra com partida valendo é recusado; na 2ª partida a hierarquia é mantida
    const order: string[] = end.view.ranking.map((s: number) => end.view.playerIds[s]);
    b.send({ t: 'next' }); // não é o anfitrião: nada acontece
    a.send({ t: 'next' });
    const second = await a.waitFor((m) => m.t === 'game' && m.matchNo === 2);
    expect(second.view.playerIds).toEqual(order);
    expect(second.view.handCounts.length).toBe(9);
    a.ws.close();
    b.ws.close();
  }, 30000);

  it('quem tenta entrar no meio da partida é recusado', async () => {
    await new Promise((r) => setTimeout(r, 600)); // deixa a mesa anterior esvaziar
    const a = await connect();
    a.send({ t: 'join', name: 'Cris' });
    await a.waitFor((m) => m.t === 'joined');
    await new Promise((r) => setTimeout(r, 50));
    a.send({ t: 'start' });
    await a.waitFor((m) => m.t === 'game');
    const late = await connect();
    late.send({ t: 'join', name: 'Atrasado' });
    expect((await late.waitFor((m) => m.t === 'error')).message).toContain('andamento');
    late.ws.close();
    a.ws.close();
  });
});
