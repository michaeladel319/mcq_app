import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import EditableQuestionRow from '../components/EditableQuestionRow';
import { confirmStudentResult } from '../services/api';

export default function StudentReviewScreen({ navigation, route }) {
  const { examId, examName, totalQuestions, scanResult, imageUri } = route.params;
  const { detected_model, warnings } = scanResult;

  const [studentName, setStudentName] = useState(scanResult.student_info.name || '');
  const [studentId, setStudentId] = useState(scanResult.student_info.student_id || '');
  const [questions, setQuestions] = useState(scanResult.questions || []);
  const [saving, setSaving] = useState(false);
  const [confirmedRecord, setConfirmedRecord] = useState(null);

  const liveSummary = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let unanswered = 0;
    let review = 0;
    questions.forEach((q) => {
      if (q.status === 'valid' && q.detected_answer) {
        if (q.detected_answer === q.correct_answer) correct += 1;
        else wrong += 1;
      } else if (q.status === 'unanswered') {
        unanswered += 1;
      } else {
        review += 1;
      }
    });
    const total = questions.length;
    const pct = total > 0 ? Math.round((correct / total) * 10000) / 100 : 0;
    return { total, correct, wrong, unanswered, review, finalScore: correct, percentage: pct };
  }, [questions]);

  const handleAnswerChange = (qNum, newOption) => {
    setQuestions((prev) =>
      prev.map((q) => {
        if (q.question !== qNum) return q;
        if (!newOption) {
          return {
            ...q,
            detected_answer: null,
            status: 'unanswered',
            is_correct: false,
            requires_review: false,
          };
        }
        return {
          ...q,
          detected_answer: newOption,
          status: 'valid',
          is_correct: newOption === q.correct_answer,
          requires_review: false,
        };
      })
    );
  };

  const submitConfirm = async (replaceExisting = false) => {
    const trimmedName = studentName.trim();
    if (!trimmedName) {
      Alert.alert('Validation Error', 'Student name is required before confirming.');
      return;
    }

    setSaving(true);
    try {
      const saved = await confirmStudentResult(examId, {
        student_name: trimmedName,
        student_identifier: studentId.trim() || null,
        model_number: detected_model.model_number,
        answers: questions.map((q) => ({
          question: q.question,
          detected_answer: q.detected_answer,
          status: q.status,
          fill_ratios: q.fill_ratios,
        })),
        image_reference: imageUri || null,
        replace_existing: replaceExisting,
      });
      setConfirmedRecord(saved);
    } catch (err) {
      if (err.code === 'DUPLICATE_STUDENT_ID') {
        const existing = err.details?.existing_student;
        const existingInfo = existing
          ? `${existing.student_name} (${existing.grading.final_score}/${existing.grading.total_questions})`
          : 'an existing record';
        Alert.alert(
          'Duplicate Student ID',
          `Student ID "${studentId.trim()}" already exists in this exam for ${existingInfo}.`,
          [
            { text: 'Cancel', style: 'cancel' },
            existing
              ? {
                  text: 'View Existing',
                  onPress: () =>
                    navigation.navigate('StudentDetails', {
                      examId,
                      studentId: existing.id,
                    }),
                }
              : null,
            {
              text: 'Update Existing',
              style: 'destructive',
              onPress: () => submitConfirm(true),
            },
          ].filter(Boolean)
        );
      } else {
        Alert.alert('Save Failed', err.message);
      }
    } finally {
      setSaving(false);
    }
  };

  if (confirmedRecord) {
    return (
      <View style={styles.confirmedContainer}>
        <View style={styles.confirmedCard}>
          <Text style={styles.confirmedBadge}>CONFIRMED & SAVED</Text>
          <Text style={styles.confirmedName}>{confirmedRecord.student_name}</Text>
          <Text style={styles.confirmedMeta}>
            ID: {confirmedRecord.student_identifier || '—'} • Model {confirmedRecord.model_number}
          </Text>
          <Text style={styles.confirmedScore}>
            {confirmedRecord.grading.final_score} / {confirmedRecord.grading.total_questions} (
            {confirmedRecord.grading.percentage}%)
          </Text>
        </View>

        <TouchableOpacity
          style={styles.nextStudentBtn}
          onPress={() =>
            navigation.replace('ScanExam', {
              examId,
              examName,
              totalQuestions,
            })
          }
          activeOpacity={0.85}
        >
          <Text style={styles.nextStudentText}>Next Student →</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.backWorkspaceBtn}
          onPress={() => navigation.navigate('ExamWorkspace', { examId })}
        >
          <Text style={styles.backWorkspaceText}>Back to Exam Workspace</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.unconfirmedBanner}>
          <Text style={styles.unconfirmedText}>
            Review before saving — unconfirmed scans are not added to exam results.
          </Text>
        </View>

        {/* Editable Student Info */}
        <View style={styles.card}>
          <Text style={styles.label}>Student Name</Text>
          <TextInput
            style={styles.input}
            value={studentName}
            onChangeText={setStudentName}
            placeholder="Student Name"
          />

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.label, { marginTop: 10 }]}>Student ID (Optional)</Text>
              <TextInput
                style={styles.input}
                value={studentId}
                onChangeText={setStudentId}
                placeholder="e.g. 104829"
              />
            </View>
            <View style={{ width: 110 }}>
              <Text style={[styles.label, { marginTop: 10 }]}>Model</Text>
              <View style={styles.modelPill}>
                <Text style={styles.modelPillText}>Model {detected_model.model_number}</Text>
              </View>
            </View>
          </View>
        </View>

        {/* Live Score Card */}
        <View style={styles.scoreCard}>
          <View style={styles.scoreHero}>
            <Text style={styles.scoreBig}>
              {liveSummary.finalScore} / {liveSummary.total}
            </Text>
            <Text style={styles.pctBig}>{liveSummary.percentage}%</Text>
          </View>
          <View style={styles.statsRow}>
            <View style={[styles.chip, { backgroundColor: '#DCFCE7' }]}>
              <Text style={[styles.chipNum, { color: '#166534' }]}>{liveSummary.correct}</Text>
              <Text style={styles.chipLabel}>Correct</Text>
            </View>
            <View style={[styles.chip, { backgroundColor: '#FEE2E2' }]}>
              <Text style={[styles.chipNum, { color: '#991B1B' }]}>{liveSummary.wrong}</Text>
              <Text style={styles.chipLabel}>Wrong</Text>
            </View>
            <View style={[styles.chip, { backgroundColor: '#F1F5F9' }]}>
              <Text style={[styles.chipNum, { color: '#475569' }]}>{liveSummary.unanswered}</Text>
              <Text style={styles.chipLabel}>Blank</Text>
            </View>
            <View style={[styles.chip, { backgroundColor: '#FEF3C7' }]}>
              <Text style={[styles.chipNum, { color: '#92400E' }]}>{liveSummary.review}</Text>
              <Text style={styles.chipLabel}>Review</Text>
            </View>
          </View>
        </View>

        {warnings && warnings.length > 0 ? (
          <View style={styles.warningCard}>
            <Text style={styles.warningTitle}>Warnings</Text>
            {warnings.map((w, idx) => (
              <Text key={`${w.code}-${idx}`} style={styles.warningBody}>
                • {w.message}
              </Text>
            ))}
          </View>
        ) : null}

        <Text style={styles.sectionTitle}>Detected Answers (Tap to Correct)</Text>
        {questions.map((q) => (
          <EditableQuestionRow
            key={q.question}
            question={q.question}
            correctAnswer={q.correct_answer}
            detectedAnswer={q.detected_answer}
            status={q.status}
            isCorrect={q.is_correct}
            requiresReview={q.requires_review}
            onChangeAnswer={handleAnswerChange}
          />
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.cancelBtn}
          onPress={() => navigation.navigate('ExamWorkspace', { examId })}
          disabled={saving}
        >
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.retakeBtn}
          onPress={() =>
            navigation.replace('ScanExam', {
              examId,
              examName,
              totalQuestions,
            })
          }
          disabled={saving}
        >
          <Text style={styles.retakeText}>Retake</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.confirmBtn, saving && { opacity: 0.6 }]}
          onPress={() => submitConfirm(false)}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.confirmText}>Confirm Result</Text>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  scrollContent: { padding: 14, paddingBottom: 92 },
  unconfirmedBanner: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 10,
    padding: 10,
    marginBottom: 12,
  },
  unconfirmedText: { color: '#1E40AF', fontSize: 12, fontWeight: '700', textAlign: 'center' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  label: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 15,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  twoCol: { flexDirection: 'row', gap: 10, alignItems: 'flex-end' },
  modelPill: {
    backgroundColor: '#0F172A',
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  modelPillText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  scoreCard: {
    backgroundColor: '#0F172A',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
  },
  scoreHero: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginBottom: 12,
  },
  scoreBig: { fontSize: 28, fontWeight: '800', color: '#FFFFFF' },
  pctBig: { fontSize: 24, fontWeight: '800', color: '#38BDF8' },
  statsRow: { flexDirection: 'row', gap: 8 },
  chip: { flex: 1, borderRadius: 8, paddingVertical: 6, alignItems: 'center' },
  chipNum: { fontSize: 16, fontWeight: '800' },
  chipLabel: { fontSize: 10, fontWeight: '700', color: '#334155' },
  warningCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  warningTitle: { fontSize: 13, fontWeight: '800', color: '#92400E', marginBottom: 4 },
  warningBody: { fontSize: 12, color: '#78350F', lineHeight: 17 },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: '#1E293B', marginBottom: 8 },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  cancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  cancelText: { color: '#475569', fontWeight: '700', fontSize: 14 },
  retakeBtn: {
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: '#334155',
    alignItems: 'center',
  },
  retakeText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  confirmBtn: {
    flex: 1,
    paddingVertical: 13,
    borderRadius: 10,
    backgroundColor: '#16A34A',
    alignItems: 'center',
  },
  confirmText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  confirmedContainer: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    padding: 20,
    justifyContent: 'center',
  },
  confirmedCard: {
    backgroundColor: '#0F172A',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    marginBottom: 24,
  },
  confirmedBadge: {
    color: '#4ADE80',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
    marginBottom: 8,
  },
  confirmedName: { fontSize: 22, fontWeight: '800', color: '#FFFFFF', marginBottom: 4 },
  confirmedMeta: { fontSize: 14, color: '#94A3B8', marginBottom: 14 },
  confirmedScore: { fontSize: 30, fontWeight: '800', color: '#38BDF8' },
  nextStudentBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 18,
    borderRadius: 14,
    alignItems: 'center',
    marginBottom: 12,
  },
  nextStudentText: { color: '#FFFFFF', fontSize: 18, fontWeight: '800' },
  backWorkspaceBtn: {
    backgroundColor: '#E2E8F0',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  backWorkspaceText: { color: '#1E293B', fontSize: 15, fontWeight: '700' },
});
