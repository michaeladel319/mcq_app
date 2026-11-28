import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { VALID_OPTIONS } from '../storage/answerKeysStorage';
import StatusBadge from './StatusBadge';

export default function EditableQuestionRow({
  question,
  correctAnswer,
  detectedAnswer,
  status,
  isCorrect,
  requiresReview,
  editable = true,
  onChangeAnswer,
}) {
  return (
    <View style={[styles.row, requiresReview && styles.rowReview]}>
      <View style={styles.topLine}>
        <Text style={styles.qNum}>Q{question}</Text>
        <Text style={styles.keyText}>Key: {correctAnswer}</Text>
        <StatusBadge status={status} isCorrect={isCorrect} />
      </View>

      {editable ? (
        <View style={styles.btnRow}>
          {VALID_OPTIONS.map((opt) => {
            const active = detectedAnswer === opt;
            return (
              <TouchableOpacity
                key={opt}
                style={[styles.optBtn, active && styles.optBtnActive]}
                onPress={() => onChangeAnswer(question, opt)}
                activeOpacity={0.75}
              >
                <Text style={[styles.optText, active && styles.optTextActive]}>{opt}</Text>
              </TouchableOpacity>
            );
          })}
          <TouchableOpacity
            style={[styles.blankBtn, !detectedAnswer && styles.blankBtnActive]}
            onPress={() => onChangeAnswer(question, null)}
            activeOpacity={0.75}
          >
            <Text style={[styles.blankText, !detectedAnswer && styles.blankTextActive]}>
              Blank
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <Text style={styles.readOnlyDetected}>
          Detected: <Text style={{ fontWeight: '800' }}>{detectedAnswer || '—'}</Text>
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 8,
  },
  rowReview: {
    borderColor: '#F59E0B',
    backgroundColor: '#FFFBEB',
  },
  topLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  qNum: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    width: 46,
  },
  keyText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
    flex: 1,
  },
  btnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  optBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  optBtnActive: {
    backgroundColor: '#2563EB',
    borderColor: '#1D4ED8',
  },
  optText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#334155',
  },
  optTextActive: {
    color: '#FFFFFF',
  },
  blankBtn: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  blankBtnActive: {
    backgroundColor: '#475569',
    borderColor: '#334155',
  },
  blankText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
  },
  blankTextActive: {
    color: '#FFFFFF',
  },
  readOnlyDetected: {
    fontSize: 13,
    color: '#334155',
  },
});
