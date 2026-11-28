import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VALID_OPTIONS } from '../storage/answerKeysStorage';

export default function QuestionRow({ questionNumber, selectedOption, onSelect, highlightMissing }) {
  return (
    <View style={[styles.row, highlightMissing && !selectedOption && styles.rowMissing]}>
      <Text style={styles.qLabel}>Q{questionNumber}</Text>
      <View style={styles.optionsGroup}>
        {VALID_OPTIONS.map((opt) => {
          const isSelected = selectedOption === opt;
          return (
            <TouchableOpacity
              key={opt}
              style={[styles.optButton, isSelected && styles.optButtonSelected]}
              onPress={() => onSelect(questionNumber, opt)}
              activeOpacity={0.75}
            >
              <Text style={[styles.optText, isSelected && styles.optTextSelected]}>{opt}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  rowMissing: {
    borderColor: '#EF4444',
    backgroundColor: '#FEF2F2',
  },
  qLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
    width: 48,
  },
  optionsGroup: {
    flexDirection: 'row',
    gap: 10,
  },
  optButton: {
    width: 44,
    height: 38,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
  },
  optButtonSelected: {
    backgroundColor: '#2563EB',
    borderColor: '#1D4ED8',
  },
  optText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#334155',
  },
  optTextSelected: {
    color: '#FFFFFF',
  },
});
