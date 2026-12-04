import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card, rankLabel } from '@presidente/engine';
import { SUIT_SYMBOL, colors } from './theme';

interface Props {
  card: Card;
  selected?: boolean;
  dimmed?: boolean;
  small?: boolean;
  onPress?: () => void;
}

export function CardView({ card, selected, dimmed, small, onPress }: Props) {
  const red = card.suit === 'D' || card.suit === 'H';
  const color = red ? colors.red : colors.ink;
  const w = small ? 40 : 60;
  const h = small ? 58 : 88;
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[
        styles.card,
        { width: w, height: h },
        selected && styles.selected,
        dimmed && styles.dimmed,
      ]}
    >
      <Text style={[styles.label, { color, fontSize: small ? 15 : 22 }]}>{rankLabel(card.rank)}</Text>
      <Text style={[styles.suit, { color, fontSize: small ? 15 : 24 }]}>{SUIT_SYMBOL[card.suit]}</Text>
    </Pressable>
  );
}

export function CardBack() {
  return <View style={[styles.card, { width: 40, height: 58, backgroundColor: colors.cardBack }]} />;
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.card,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#cfcfc4',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  selected: { transform: [{ translateY: -18 }], borderColor: colors.gold, borderWidth: 3 },
  dimmed: { opacity: 0.4 },
  label: { fontWeight: '800' },
  suit: { marginTop: -2 },
});
