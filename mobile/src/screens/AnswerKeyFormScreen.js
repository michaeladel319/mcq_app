import React, { useMemo, useState } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import QuestionRow from '../components/QuestionRow';
import { upsertExamModel } from '../services/api';
import { MAX_QUESTIONS, VALID_OPTIONS, saveAnswerKey } from '../storage/answerKeysStorage';

export default function AnswerKeyFormScreen({ navigation, route }) {
  const existingKey = route.params?.existingKey || null;
  const examId = route.params?.examId || null;
  const lockedQuestionCount = route.params?.lockedQuestionCount || null;
  const isEditing = Boolean(existingKey);

  const initialModel = VALID_OPTIONS.includes(existingKey?.model_number)
    ? existingKey.model_number
    : 'A';
  const [modelNumber, setModelNumber] = useState(initialModel);
  const [questionCountInput, setQuestionCountInput] = useState(
    String(lockedQuestionCount || existingKey?.question_count || 20)
  );
  const [answers, setAnswers] = useState(existingKey?.answers || {});
  const [showMissing, setShowMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  const parsedCount = useMemo(() => {
    const n = parseInt(questionCountInput, 10);
    if (Number.isNaN(n)) return 0;
    return Math.min(Math.max(n, 0), MAX_QUESTIONS);
  }, [questionCountInput]);

  const answeredCount = useMemo(() => {
    let count = 0;
    for (let q = 1; q <= parsedCount; q += 1) {
      if (answers[String(q)]) count += 1;
    }
    return count;
  }, [answers, parsedCount]);

  const handleSelectOption = (questionNumber, opt) => {
    setAnswers((prev) => ({
      ...prev,
      [String(questionNumber)]: opt,
    }));
  };

  const handleQuestionCountChange = (text) => {
    if (lockedQuestionCount) return;
    const digitsOnly = text.replace(/[^0-9]/g, '');
    setQuestionCountInput(digitsOnly);
  };

  const handleSave = async () => {
    setShowMissing(true);
    setSaving(true);
    try {
      if (examId) {
        const cleanAnswers = {};
        for (let q = 1; q <= parsedCount; q += 1) {
          const val = answers[String(q)];
          if (!VALID_OPTIONS.includes(val)) {
            throw new Error(`Please select an answer (A-D) for Q${q}.`);
          }
          cleanAnswers[String(q)] = val;
        }
        await upsertExamModel(examId, {
          modelNumber,
          answers: cleanAnswers,
          originalModelNumber: existingKey?.model_number || null,
        });
      } else {
        await saveAnswerKey(
          {
            modelNumber,
            questionCount: parseInt(questionCountInput, 10),
            answers,
          },
          existingKey?.model_number || null
        );
      }
      navigation.goBack();
    } catch (err) {
      Alert.alert('Validation Error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const questionNumbers = useMemo(
    () => Array.from({ length: parsedCount }, (_, idx) => idx + 1),
    [parsedCount]
  );

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.formCard}>
          <Text style={styles.label}>Exam Model (Matches Sheet Bubble A–D)</Text>
          <View style={styles.modelRow}>
            {VALID_OPTIONS.map((opt) => {
              const selected = modelNumber === opt;
              return (
                <TouchableOpacity
                  key={opt}
                  style={[styles.modelBtn, selected && styles.modelBtnSelected]}
                  onPress={() => setModelNumber(opt)}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modelBtnText, selected && styles.modelBtnTextSelected]}>
                    Model {opt}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Text style={[styles.label, { marginTop: 12 }]}>
            Total Questions {lockedQuestionCount ? '(Fixed by Exam)' : `(1 – ${MAX_QUESTIONS})`}
          </Text>
          <TextInput
            style={[styles.input, lockedQuestionCount && styles.inputLocked]}
            value={questionCountInput}
            onChangeText={handleQuestionCountChange}
            editable={!lockedQuestionCount}
            placeholder="20"
            keyboardType="number-pad"
            maxLength={2}
          />

          <View style={styles.progressRow}>
            <Text style={styles.progressText}>
              Answered: {answeredCount} / {parsedCount}
            </Text>
            <Text style={styles.hintText}>Select 1 answer per question</Text>
          </View>
        </View>

        {parsedCount < 1 ? (
          <Text style={styles.warnText}>
            Enter a valid question count between 1 and {MAX_QUESTIONS}.
          </Text>
        ) : (
          questionNumbers.map((qNum) => (
            <QuestionRow
              key={qNum}
              questionNumber={qNum}
              selectedOption={answers[String(qNum)]}
              onSelect={handleSelectOption}
              highlightMissing={showMissing}
            />
          ))
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.saveBtn, saving && styles.saveBtnDisabled]}
          onPress={handleSave}
          disabled={saving}
        >
          <Text style={styles.saveBtnText}>
            {isEditing ? 'Update Answer Key' : 'Save Answer Key'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  scrollContent: { padding: 16, paddingBottom: 96 },
  formCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  label: { fontSize: 13, fontWeight: '700', color: '#334155', marginBottom: 6 },
  modelRow: { flexDirection: 'row', gap: 8 },
  modelBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  modelBtnSelected: { backgroundColor: '#2563EB', borderColor: '#1D4ED8' },
  modelBtnText: { fontSize: 14, fontWeight: '700', color: '#334155' },
  modelBtnTextSelected: { color: '#FFFFFF' },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  inputLocked: {
    backgroundColor: '#E2E8F0',
    color: '#475569',
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  progressText: { fontSize: 14, fontWeight: '700', color: '#2563EB' },
  hintText: { fontSize: 12, color: '#64748B' },
  warnText: { textAlign: 'center', color: '#B91C1C', marginTop: 16, fontWeight: '600' },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  saveBtn: {
    backgroundColor: '#16A34A',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveBtnDisabled: { opacity: 0.6 },
  saveBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
