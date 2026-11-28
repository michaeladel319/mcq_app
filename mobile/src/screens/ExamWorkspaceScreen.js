import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getExamDetail, reopenExam } from '../services/api';

export default function ExamWorkspaceScreen({ navigation, route }) {
  const { examId } = route.params;
  const [exam, setExam] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    try {
      const detail = await getExamDetail(examId);
      setExam(detail);
      navigation.setOptions({ title: detail.name });
    } catch (err) {
      Alert.alert('Load Error', err.message);
    } finally {
      setLoading(false);
    }
  }, [examId, navigation]);

  useFocusEffect(
    useCallback(() => {
      loadWorkspace();
    }, [loadWorkspace])
  );

  const handleScanStudent = () => {
    if (!exam) return;
    if (exam.model_count === 0) {
      Alert.alert(
        'No Answer Keys',
        'Add at least one answer-key model to this exam before scanning students.',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Manage Keys',
            onPress: () =>
              navigation.navigate('AnswerKeys', {
                examId: exam.id,
                examName: exam.name,
                totalQuestions: exam.total_questions,
              }),
          },
        ]
      );
      return;
    }
    navigation.navigate('ScanExam', {
      examId: exam.id,
      examName: exam.name,
      totalQuestions: exam.total_questions,
    });
  };

  const handleReopen = async () => {
    try {
      await reopenExam(examId);
      loadWorkspace();
    } catch (err) {
      Alert.alert('Error', err.message);
    }
  };

  if (loading || !exam) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    );
  }

  const isFinished = exam.status === 'finished';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerCard}>
        <View style={styles.headerTop}>
          <Text style={styles.examName}>{exam.name}</Text>
          <View style={[styles.badge, isFinished ? styles.badgeFinished : styles.badgeActive]}>
            <Text style={[styles.badgeText, isFinished ? styles.textFinished : styles.textActive]}>
              {isFinished ? 'Finished' : 'Active'}
            </Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statBox}>
            <Text style={styles.statNum}>{exam.total_questions}</Text>
            <Text style={styles.statLabel}>Questions</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statNum}>{exam.student_count}</Text>
            <Text style={styles.statLabel}>Students</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statNum}>{exam.confirmed_count}</Text>
            <Text style={styles.statLabel}>Confirmed</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statNum}>{exam.model_count}</Text>
            <Text style={styles.statLabel}>Models</Text>
          </View>
        </View>

        <Text style={styles.modelsListText}>
          Configured Models:{' '}
          {exam.models.length > 0
            ? exam.models.map((m) => m.model_number).join(', ')
            : 'None'}
        </Text>
      </View>

      {exam.export_outdated ? (
        <View style={styles.outdatedBanner}>
          <Text style={styles.outdatedText}>
            Results changed since last export ({exam.last_exported_filename}). Export again to
            include latest changes.
          </Text>
        </View>
      ) : null}

      {/* Primary Action: Sequential Scan Student */}
      <TouchableOpacity
        style={styles.scanCta}
        onPress={handleScanStudent}
        activeOpacity={0.85}
      >
        <View>
          <Text style={styles.scanTitle}>Scan Student</Text>
          <Text style={styles.scanSub}>
            Open camera to scan, review, and confirm student sheets sequentially
          </Text>
        </View>
        <Text style={styles.scanArrow}>→</Text>
      </TouchableOpacity>

      {/* Secondary Workspace Actions */}
      <View style={styles.actionsGrid}>
        <TouchableOpacity
          style={styles.actionCard}
          onPress={() =>
            navigation.navigate('StudentsList', {
              examId: exam.id,
              examName: exam.name,
              totalQuestions: exam.total_questions,
            })
          }
        >
          <Text style={styles.actionTitle}>View Students</Text>
          <Text style={styles.actionSub}>{exam.confirmed_count} confirmed record(s)</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionCard}
          onPress={() =>
            navigation.navigate('AnswerKeys', {
              examId: exam.id,
              examName: exam.name,
              totalQuestions: exam.total_questions,
            })
          }
        >
          <Text style={styles.actionTitle}>Manage Answer Keys</Text>
          <Text style={styles.actionSub}>
            {exam.model_count} model key(s) in this exam
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.actionCard}
          onPress={() =>
            navigation.navigate('ExportSummary', {
              examId: exam.id,
              markFinished: false,
            })
          }
        >
          <Text style={styles.actionTitle}>Export Results</Text>
          <Text style={styles.actionSub}>Download or share Excel (.xlsx) workbook</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.finishRow}>
        <TouchableOpacity
          style={styles.finishBtn}
          onPress={() =>
            navigation.navigate('ExportSummary', {
              examId: exam.id,
              markFinished: true,
            })
          }
        >
          <Text style={styles.finishText}>Finish Exam</Text>
        </TouchableOpacity>

        {isFinished ? (
          <TouchableOpacity style={styles.reopenBtn} onPress={handleReopen}>
            <Text style={styles.reopenText}>Mark Active</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  content: { padding: 16, paddingBottom: 32 },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  headerCard: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 18,
    marginBottom: 14,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  examName: {
    fontSize: 21,
    fontWeight: '800',
    color: '#FFFFFF',
    flex: 1,
    paddingRight: 10,
  },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeActive: { backgroundColor: '#16A34A' },
  badgeFinished: { backgroundColor: '#6366F1' },
  badgeText: { fontSize: 12, fontWeight: '700' },
  textActive: { color: '#FFFFFF' },
  textFinished: { color: '#FFFFFF' },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  statBox: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statNum: {
    fontSize: 19,
    fontWeight: '800',
    color: '#38BDF8',
  },
  statLabel: {
    fontSize: 11,
    color: '#CBD5E1',
    fontWeight: '600',
    marginTop: 2,
  },
  modelsListText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  outdatedBanner: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  outdatedText: {
    color: '#92400E',
    fontSize: 13,
    fontWeight: '600',
  },
  scanCta: {
    backgroundColor: '#2563EB',
    borderRadius: 16,
    padding: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  scanTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  scanSub: {
    fontSize: 13,
    color: '#DBEAFE',
    maxWidth: 260,
  },
  scanArrow: {
    fontSize: 24,
    color: '#FFFFFF',
    fontWeight: '700',
  },
  actionsGrid: {
    gap: 10,
    marginBottom: 16,
  },
  actionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  actionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 3,
  },
  actionSub: {
    fontSize: 13,
    color: '#64748B',
  },
  finishRow: {
    flexDirection: 'row',
    gap: 10,
  },
  finishBtn: {
    flex: 2,
    backgroundColor: '#0F172A',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  finishText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  reopenBtn: {
    flex: 1,
    backgroundColor: '#E2E8F0',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  reopenText: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 14,
  },
});
