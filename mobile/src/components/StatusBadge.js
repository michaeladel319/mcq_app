import React from 'react';
import { StyleSheet, Text, View } from 'react-native';

const BADGE_STYLES = {
  correct: { bg: '#DCFCE7', text: '#166534', label: 'Correct' },
  wrong: { bg: '#FEE2E2', text: '#991B1B', label: 'Wrong' },
  unanswered: { bg: '#F1F5F9', text: '#475569', label: 'Unanswered' },
  multiple_answers: { bg: '#FEF3C7', text: '#92400E', label: 'Multiple - Review' },
  uncertain: { bg: '#FEF3C7', text: '#92400E', label: 'Uncertain - Review' },
};

export default function StatusBadge({ status, isCorrect }) {
  let key = status;
  if (status === 'valid') {
    key = isCorrect ? 'correct' : 'wrong';
  }
  const style = BADGE_STYLES[key] || BADGE_STYLES.uncertain;

  return (
    <View style={[styles.badge, { backgroundColor: style.bg }]}>
      <Text style={[styles.label, { color: style.text }]}>{style.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: 'flex-start',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
  },
});
