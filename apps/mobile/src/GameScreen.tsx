import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Card,
  nextOrder,
  rankLabel,
  titleForPosition,
  TURN_SECONDS,
} from '@presidente/engine';
import { BotLevel } from '@presidente/bots';
import { CardBack, CardView } from './CardView';
import { TITLE_ICON, colors } from './theme';
import { ME, useMatch } from './useMatch';

interface Props {
  playerIds: string[];
  level: BotLevel;
  seed: number;
  matchNo: number;
  previousOrder?: string[];
  onNext: (order: string[]) => void;
  onExit: () => void;
}

const cardsText = (cards: Card[]) => cards.map((c) => rankLabel(c.rank)).join(' ');

export function GameScreen({ playerIds, level, seed, matchNo, previousOrder, onNext, onExit }: Props) {
  const m = useMatch({ playerIds, level, seed, previousOrder });
  const { state, mySeat } = m;
  const n = state.players.length;
  const finished = state.phase === 'finished';

  const timerColor = m.secondsLeft > 10 ? colors.ok : m.secondsLeft > 5 ? colors.warn : colors.danger;
  const turnName = state.turn >= 0 ? (state.players[state.turn] as { id: string }).id : '';
  const lastPlayerName = state.pile ? (state.players[state.pile.seat] as { id: string }).id : '';

  const status = finished
    ? 'Fim da partida'
    : !m.started
      ? ''
      : m.isMyTurn
        ? state.pile
          ? `Sua vez — jogue ${state.pile.count} carta(s) maior(es) ou passe`
          : state.mustSingle
            ? 'Sua vez — abra com 1 carta'
            : 'Sua vez — abra com 1 a 4 cartas iguais'
        : `Vez de ${turnName}`;

  const myExchange = state.exchange.filter((r) => r.from === mySeat || r.to === mySeat);

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.topBar}>
        <Text style={styles.topText}>Partida {matchNo}</Text>
        <Pressable onPress={onExit}>
          <Text style={styles.topLink}>Sair</Text>
        </Pressable>
      </View>

      {/* oponentes */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chipsScroll} contentContainerStyle={styles.chips}>
        {state.players.map((p, seat) => {
          if (seat === mySeat) return null;
          const out = state.finished.includes(seat);
          const title = titleForPosition(seat, n);
          const isTurn = !finished && state.turn === seat;
          return (
            <View key={p.id} style={[styles.chip, isTurn && styles.chipTurn, (out || state.passed[seat]) && styles.chipFaded]}>
              <Text style={styles.chipName} numberOfLines={1}>
                {TITLE_ICON[title]} {p.id}
              </Text>
              <Text style={styles.chipInfo}>
                {out ? `saiu ${state.finished.indexOf(seat) + 1}º` : state.passed[seat] ? 'passou' : `${p.hand.length} cartas`}
              </Text>
            </View>
          );
        })}
      </ScrollView>

      {/* mesa */}
      <View style={styles.table}>
        {state.pile ? (
          <>
            <View style={styles.pileRow}>
              {state.pile.cards.map((c) => (
                <CardView key={c.id} card={c} small />
              ))}
            </View>
            <Text style={styles.pileBy}>{lastPlayerName}</Text>
          </>
        ) : (
          <View style={styles.pileRow}>
            <CardBack />
          </View>
        )}
        <Text style={styles.status}>{status}</Text>
        <View style={styles.logBox}>
          {m.log.slice(0, 3).map((l, i) => (
            <Text key={`${i}-${l}`} style={[styles.logLine, { opacity: 1 - i * 0.3 }]}>
              {l}
            </Text>
          ))}
        </View>
      </View>

      {/* relógio */}
      <View style={styles.timerWrap}>
        <View style={styles.timerTrack}>
          <View
            style={[
              styles.timerFill,
              { width: `${(m.secondsLeft / TURN_SECONDS) * 100}%`, backgroundColor: timerColor },
            ]}
          />
        </View>
        <Text style={[styles.timerText, { color: timerColor }]}>
          {m.started && !finished ? `${m.secondsLeft}s` : ' '}
        </Text>
      </View>

      {/* ações */}
      <View style={styles.actions}>
        <Pressable style={[styles.btn, styles.btnSecondary, !m.canPass && styles.btnOff]} onPress={m.pass} disabled={!m.canPass}>
          <Text style={styles.btnText}>Passar</Text>
        </Pressable>
        <Pressable style={[styles.btn, styles.btnSecondary, !m.isMyTurn && styles.btnOff]} onPress={m.selectLowest} disabled={!m.isMyTurn}>
          <Text style={styles.btnText}>Menor jogável</Text>
        </Pressable>
        <Pressable style={[styles.btn, styles.btnPrimary, !m.canPlay && styles.btnOff]} onPress={m.play} disabled={!m.canPlay}>
          <Text style={[styles.btnText, { color: '#1b1b1b' }]}>Jogar{m.selected.length > 0 ? ` (${m.selected.length})` : ''}</Text>
        </Pressable>
      </View>

      {/* minha mão */}
      <View style={styles.handHeader}>
        <Text style={styles.handTitle}>
          {TITLE_ICON[titleForPosition(mySeat, n)]} {ME} — {titleForPosition(mySeat, n)}
        </Text>
        <Text style={styles.handTitle}>
          {state.finished.includes(mySeat) ? `saiu ${state.finished.indexOf(mySeat) + 1}º` : `${m.myHand.length} cartas`}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hand} style={styles.handScroll}>
        {m.myHand.map((c) => {
          const dim = m.isMyTurn && !m.legalRanks.has(c.rank);
          return (
            <View key={c.id} style={styles.handCard}>
              <CardView card={c} selected={m.selected.includes(c.id)} dimmed={dim} onPress={() => m.tapCard(c)} />
            </View>
          );
        })}
      </ScrollView>

      {/* início: cargos e troca de cartas */}
      {!m.started && !finished && (
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Cargos da partida {matchNo}</Text>
            <ScrollView style={{ maxHeight: 260 }}>
              {state.players.map((p, seat) => {
                const title = titleForPosition(seat, n);
                return (
                  <Text key={p.id} style={[styles.modalLine, p.id === ME && { color: colors.gold, fontWeight: '800' }]}>
                    {seat + 1}º {TITLE_ICON[title]} {title} — {p.id}
                  </Text>
                );
              })}
            </ScrollView>
            {myExchange.length > 0 && (
              <View style={{ marginTop: 10 }}>
                <Text style={styles.modalSub}>Troca de cartas</Text>
                {myExchange.map((r, i) => (
                  <Text key={i} style={styles.modalLine}>
                    {r.from === mySeat
                      ? `Você deu: ${cardsText(r.cards)}`
                      : `Você recebeu: ${cardsText(r.cards)}`}
                  </Text>
                ))}
              </View>
            )}
            <Text style={styles.modalHint}>Cada jogada tem no máximo {TURN_SECONDS} segundos.</Text>
            <Pressable style={[styles.btn, styles.btnPrimary, { marginTop: 12 }]} onPress={m.start}>
              <Text style={[styles.btnText, { color: '#1b1b1b' }]}>Começar</Text>
            </Pressable>
          </View>
        </View>
      )}

      {/* fim da partida */}
      {finished && state.ranking && (
        <View style={styles.overlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Resultado</Text>
            <ScrollView style={{ maxHeight: 300 }}>
              {state.ranking.map((seat, pos) => {
                const id = (state.players[seat] as { id: string }).id;
                const title = titleForPosition(pos, n);
                return (
                  <Text key={id} style={[styles.modalLine, id === ME && { color: colors.gold, fontWeight: '800' }]}>
                    {pos + 1}º {TITLE_ICON[title]} {title} — {id}
                  </Text>
                );
              })}
            </ScrollView>
            <Pressable style={[styles.btn, styles.btnPrimary, { marginTop: 12 }]} onPress={() => onNext(nextOrder(state))}>
              <Text style={[styles.btnText, { color: '#1b1b1b' }]}>Próxima partida</Text>
            </Pressable>
            <Pressable style={[styles.btn, styles.btnSecondary, { marginTop: 8 }]} onPress={onExit}>
              <Text style={styles.btnText}>Voltar ao início</Text>
            </Pressable>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.felt },
  topBar: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 6 },
  topText: { color: colors.muted, fontSize: 14, fontWeight: '600' },
  topLink: { color: colors.muted, fontSize: 14, textDecorationLine: 'underline' },
  chipsScroll: { flexGrow: 0, maxHeight: 64 },
  chips: { paddingHorizontal: 10, gap: 8, alignItems: 'center' },
  chip: {
    backgroundColor: colors.panel,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 96,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  chipTurn: { borderColor: colors.gold },
  chipFaded: { opacity: 0.5 },
  chipName: { color: colors.text, fontWeight: '700', fontSize: 13 },
  chipInfo: { color: colors.muted, fontSize: 12, marginTop: 2 },
  table: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  pileRow: { flexDirection: 'row', gap: 6, minHeight: 58 },
  pileBy: { color: colors.muted, marginTop: 4, fontSize: 13 },
  status: { color: colors.text, fontSize: 16, fontWeight: '700', marginTop: 12, textAlign: 'center' },
  logBox: { marginTop: 8, alignItems: 'center', minHeight: 60 },
  logLine: { color: colors.muted, fontSize: 13 },
  timerWrap: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, gap: 10 },
  timerTrack: { flex: 1, height: 10, borderRadius: 5, backgroundColor: colors.feltDark, overflow: 'hidden' },
  timerFill: { height: 10, borderRadius: 5 },
  timerText: { width: 40, textAlign: 'right', fontWeight: '800', fontSize: 16 },
  actions: { flexDirection: 'row', gap: 8, paddingHorizontal: 12, paddingVertical: 10 },
  btn: { flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  btnPrimary: { backgroundColor: colors.gold },
  btnSecondary: { backgroundColor: colors.panel },
  btnOff: { opacity: 0.35 },
  btnText: { color: colors.text, fontWeight: '800', fontSize: 15 },
  handHeader: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16 },
  handTitle: { color: colors.text, fontWeight: '700', fontSize: 13 },
  handScroll: { flexGrow: 0 },
  hand: { paddingHorizontal: 14, paddingTop: 26, paddingBottom: 14 },
  handCard: { marginRight: -12 },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  modal: { backgroundColor: colors.feltDark, borderRadius: 16, padding: 18, width: '100%', maxWidth: 420 },
  modalTitle: { color: colors.gold, fontSize: 20, fontWeight: '800', marginBottom: 10 },
  modalSub: { color: colors.gold, fontSize: 15, fontWeight: '700', marginBottom: 4 },
  modalLine: { color: colors.text, fontSize: 15, paddingVertical: 3 },
  modalHint: { color: colors.muted, fontSize: 13, marginTop: 10 },
});
