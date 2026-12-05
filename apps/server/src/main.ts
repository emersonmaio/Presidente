import os from 'node:os';
import { startServer } from './server';

function lanAddresses(): string[] {
  try {
    const out: string[] = [];
    for (const list of Object.values(os.networkInterfaces())) {
      for (const i of list ?? []) {
        if (i.family === 'IPv4' && !i.internal) out.push(i.address);
      }
    }
    return out;
  } catch {
    // Alguns Androids (Termux) bloqueiam essa consulta: o anfitrião vê o IP nas configurações do Wi-Fi.
    return [];
  }
}

const port = Number(process.env.PORT ?? process.argv[2] ?? 3000);

startServer({ port, fast: process.env.PRESIDENTE_FAST === '1' })
  .then(({ port: p }) => {
    const ips = lanAddresses();
    console.log('');
    console.log('  👑  MESA DO PRESIDENTE LIGADA');
    console.log('');
    console.log(`  No celular do anfitrião, abra:   http://localhost:${p}`);
    if (ips.length) {
      console.log('  Os outros jogadores abrem (mesmo Wi-Fi):');
      for (const ip of ips) console.log(`      http://${ip}:${p}`);
    } else {
      console.log(`  Os outros jogadores abrem http://IP-DO-ANFITRIAO:${p}`);
      console.log('  (veja o IP do anfitrião em Configurações > Wi-Fi > rede conectada)');
    }
    console.log('');
    console.log('  Para desligar a mesa: Ctrl + C');
    console.log('');
  })
  .catch((e: NodeJS.ErrnoException) => {
    if (e.code === 'EADDRINUSE') console.error(`A porta ${port} já está em uso. Feche a outra mesa ou use outra porta: PORT=3001 node presidente-server.cjs`);
    else console.error('Não consegui ligar a mesa:', e.message);
    process.exit(1);
  });
