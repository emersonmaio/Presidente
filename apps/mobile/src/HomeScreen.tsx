import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MAX_PLAYERS, MIN_PLAYERS, TURN_SECONDS } from '@presidente/engine';
import { BotLevel } from '@presidente/bots';
import { colors } from './theme';

const LEVELS: { id: BotLevel; label: string }[] = [
  { id: 'easy', label: 'Fácil' },
  { id: 'medium', label: 'Médio' },
  { id: 'hard', label: 'Difícil' },
];

interface Props {
  onPlay: (players: number, level: BotLevel) => void;
}

export function HomeScreen({ onPlay }: Props) {
  const [players, setPlayers] = useState(8);
  const [level, setLevel] = useState<BotLevel>('medium');

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.center}>
        <Text style={styles.crown}>👑</Text>
        <Text style={styles.title}>Presidente</Text>
        <Text style={styles.subtitle}>
          Esvazie a mão primeiro. Cada jogada: no máximo {TURN_SECONDS} segundos.
        </Text>

        <Text style={styles.label}>Jogadores (você + bots)</Text>
        <View style={styles.stepper}>
          <Pressable
            style={styles.stepBtn}
            onPress={() => setPlayers((p) => Math.max(MIN_PLAYERS, p - 1))}
          >
            <Text style={styles.stepText}>−</Text>
          </Pressable>
          <Text style={styles.count}>{players}</Text>
          <Pressable
            style={styles.stepBtn}
            onPress={() => setPlayers((p) => Math.min(MAX_PLAYERS, p + 1))}
          >
            <Text style={styles.stepText}>+</Text>
          </Pressable>
        </View>

        <Text style={styles.label}>Nível dos bots</Text>
        <View style={styles.levels}>
          {LEVELS.map((l) => (
            <Pressable
              key={l.id}
              onPress={() => setLevel(l.id)}
              style={[styles.levelBtn, level === l.id && styles.levelOn]}
            >
              <Text style={[styles.levelText, level === l.id && { color: '#1b1b1b' }]}>{l.label}</Text>
            </Pressable>
          ))}
        </View>

        <Pressable style={styles.play} onPress={() => onPlay(players, level)}>
          <Text style={styles.playText}>Jogar contra bots</Text>
        </Pressable>
        <Text style={styles.soon}>Jogo online com amigos: em breve</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.felt },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  crown: { fontSize: 56 },
  title: { color: colors.gold, fontSize: 40, fontWeight: '900', letterSpacing: 1 },
  subtitle: { color: colors.muted, textAlign: 'center', marginTop: 6, marginBottom: 28, fontSize: 15 },
  label: { color: colors.text, fontWeight: '700', marginTop: 14, marginBottom: 8 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 22 },
  stepBtn: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.panel, alignItems: 'center', justifyContent: 'center' },
  stepText: { color: colors.text, fontSize: 28, fontWeight: '700' },
  count: { color: colors.text, fontSize: 36, fontWeight: '800', minWidth: 54, textAlign: 'center' },
  levels: { flexDirection: 'row', gap: 8 },
  levelBtn: { paddingHorizontal: 18, paddingVertical: 12, borderRadius: 12, backgroundColor: colors.panel },
  levelOn: { backgroundColor: colors.gold },
  levelText: { color: colors.text, fontWeight: '800' },
  play: { marginTop: 32, backgroundColor: colors.gold, borderRadius: 14, paddingVertical: 16, paddingHorizontal: 34 },
  playText: { color: '#1b1b1b', fontWeight: '900', fontSize: 18 },
  soon: { color: colors.muted, marginTop: 16, fontSize: 13 },
});
