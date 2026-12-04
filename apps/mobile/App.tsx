import React, { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { BotLevel } from '@presidente/bots';
import { GameScreen } from './src/GameScreen';
import { HomeScreen } from './src/HomeScreen';
import { makePlayerIds } from './src/useMatch';

interface Session {
  playerIds: string[];
  level: BotLevel;
  matchNo: number;
  previousOrder?: string[];
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);

  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      {session ? (
        <GameScreen
          key={session.matchNo}
          playerIds={session.playerIds}
          level={session.level}
          seed={Math.floor(Math.random() * 2 ** 31)}
          matchNo={session.matchNo}
          previousOrder={session.previousOrder}
          onNext={(order) => setSession({ ...session, matchNo: session.matchNo + 1, previousOrder: order })}
          onExit={() => setSession(null)}
        />
      ) : (
        <HomeScreen onPlay={(players, level) => setSession({ playerIds: makePlayerIds(players), level, matchNo: 1 })} />
      )}
    </SafeAreaProvider>
  );
}
