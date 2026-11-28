import React, { useCallback, useState } from 'react';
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
import { useFocusEffect } from '@react-navigation/native';
import EditableQuestionRow from '../components/EditableQuestionRow';
import {
  deleteStudentResult,
  getExamStudent,
  updateStudentResult,
} from '../services/api';

export default function StudentDetailsScreen({ navigation, route }) {
  const { examId, studentId } = route.params;
  const [student, setStudent] = useState(null);
  const [studentName, setStudentName] = useState('');
  const [studentIdentifier, setStudentIdentifier] = useState('');
  const [questions, setQuestions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const loadRecord = useCallback(async () => {
    setLoading(true);
    try {
      const rec = await getExamStudent(examId, studentId);
      setStudent(rec);
      setStudentName(rec.student_name);
      setStudentIdentifier(rec.student_identifier || '');
      setQuestions(rec.questions || []);
    } catch (err) {
      Alert.alert('Load Error', err.message);
      navigation.goBack();
    } finally {
      setLoading(false);
    }
  }, [examId, navigation, studentId]);

  useFocusEffect(
    useCallback(() => {
      loadRecord();
    }, [loadRecord])
  );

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

  const handleSave = async () => {
    const trimmedName = studentName.trim();
    if (!trimmedName) {
      Alert.alert('Validation Error', 'Student name cannot be blank.');
      return;
    }
    setSaving(true);
    try {
      const updated = await updateStudentResult(examId, studentId, {
        student_name: trimmedName,
        student_identifier: studentIdentifier.trim(),
        answers: questions.map((q) => ({
          question: q.question,
          detected_answer: q.detected_answer,
          status: q.status,
          fill_ratios: q.fill_ratios,
        })),
      });
      setStudent(updated);
      setQuestions(updated.questions || []);
      Alert.alert(
        'Updated',
        `Score recalculated: ${updated.grading.final_score}/${updated.grading.total_questions} (${updated.grading.percentage}%)`
      );
    } catch (err) {
      Alert.alert('Update Failed', err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = () => {
    Alert.alert('Delete Student', 'Remove this student record from the exam?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await deleteStudentResult(examId, studentId);
            navigation.goBack();
          } catch (err) {
            Alert.alert('Delete Failed', err.message);
          }
        },
      },
    ]);
  };

  if (loading || !student) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.scoreCard}>
          <Text style={styles.scoreLabel}>
            Model {student.model_number} • Confirmed Score
          </Text>
          <View style={styles.scoreHero}>
            <Text style={styles.scoreBig}>
              {student.grading.final_score} / {student.grading.total_questions}
            </Text>
            <Text style={styles.pctBig}>{student.grading.percentage}%</Text>
          </View>
          <Text style={styles.countsLine}>
            Correct: {student.grading.correct_count}  •  Wrong: {student.grading.wrong_count}  •  Blank:{' '}
            {student.grading.unanswered_count}
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Student Name</Text>
          <TextInput
            style={styles.input}
            value={studentName}
            onChangeText={setStudentName}
          />
          <Text style={[styles.label, { marginTop: 10 }]}>Student ID</Text>
          <TextInput
            style={styles.input}
            value={studentIdentifier}
            onChangeText={setStudentIdentifier}
            placeholder="Optional 6-digit ID"
          />
        </View>

        <Text style={styles.sectionTitle}>Question Breakdown (Tap to Edit & Recalculate)</Text>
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
        <TouchableOpacity style={styles.deleteBtn} onPress={handleDelete} disabled={saving}>
          <Text style={styles.deleteText}>Delete</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.saveBtn, saving && { opacity: 0.6 }]}
          onPress={handleSave}
          disabled={saving}
        >
          <Text style={styles.saveText}>
            {saving ? 'Saving...' : 'Save Changes'}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  scrollContent: { padding: 14, paddingBottom: 92 },
  scoreCard: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 18,
    marginBottom: 12,
  },
  scoreLabel: { color: '#94A3B8', fontSize: 12, fontWeight: '700' },
  scoreHero: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 6,
    marginBottom: 6,
  },
  scoreBig: { fontSize: 30, fontWeight: '800', color: '#FFFFFF' },
  pctBig: { fontSize: 24, fontWeight: '800', color: '#38BDF8' },
  countsLine: { color: '#CBD5E1', fontSize: 12, fontWeight: '600' },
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
  sectionTitle: { fontSize: 14, fontWeight: '800', color: '#1E293B', marginBottom: 8 },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  deleteBtn: {
    flex: 1,
    backgroundColor: '#FEE2E2',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  deleteText: { color: '#991B1B', fontWeight: '700', fontSize: 15 },
  saveBtn: {
    flex: 2,
    backgroundColor: '#16A34A',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
  },
  saveText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
});
