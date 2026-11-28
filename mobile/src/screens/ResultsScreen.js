import React from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import StatusBadge from '../components/StatusBadge';

export default function ResultsScreen({ navigation, route }) {
  const { scanResult } = route.params;
  const { student_info, detected_model, grading, questions, warnings } = scanResult;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        {/* Student & Model Metadata */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={{ flex: 1 }}>
              <Text style={styles.metaLabel}>Student Name</Text>
              <Text style={styles.studentName}>{student_info.name}</Text>
            </View>
            {student_info.name_needs_review ? (
              <View style={styles.reviewPill}>
                <Text style={styles.reviewPillText}>Needs Review</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.metaGrid}>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>
                Student ID{student_info.student_id_needs_review ? ' (Review)' : ''}
              </Text>
              <Text
                style={[
                  styles.metaValue,
                  student_info.student_id_needs_review && { color: '#B45309' },
                ]}
              >
                {student_info.student_id || '—'}
              </Text>
            </View>
            <View style={styles.metaItem}>
              <Text style={styles.metaLabel}>Exam Model</Text>
              <Text style={styles.metaValue}>Model {detected_model.model_number}</Text>
            </View>
          </View>
        </View>

        {/* Score Summary */}
        <View style={styles.scoreCard}>
          <Text style={styles.scoreTitle}>Final Score</Text>
          <View style={styles.scoreHeroRow}>
            <Text style={styles.scoreBig}>
              {grading.final_score} / {grading.total_questions}
            </Text>
            <Text style={styles.percentageBig}>{grading.percentage}%</Text>
          </View>

          <View style={styles.statsRow}>
            <View style={[styles.statChip, { backgroundColor: '#DCFCE7' }]}>
              <Text style={[styles.statNum, { color: '#166534' }]}>{grading.correct_count}</Text>
              <Text style={styles.statLabel}>Correct</Text>
            </View>
            <View style={[styles.statChip, { backgroundColor: '#FEE2E2' }]}>
              <Text style={[styles.statNum, { color: '#991B1B' }]}>{grading.wrong_count}</Text>
              <Text style={styles.statLabel}>Wrong</Text>
            </View>
            <View style={[styles.statChip, { backgroundColor: '#F1F5F9' }]}>
              <Text style={[styles.statNum, { color: '#475569' }]}>{grading.unanswered_count}</Text>
              <Text style={styles.statLabel}>Blank</Text>
            </View>
            <View style={[styles.statChip, { backgroundColor: '#FEF3C7' }]}>
              <Text style={[styles.statNum, { color: '#92400E' }]}>{grading.review_count}</Text>
              <Text style={styles.statLabel}>Review</Text>
            </View>
          </View>
        </View>

        {/* Warnings */}
        {warnings && warnings.length > 0 ? (
          <View style={styles.warningCard}>
            <Text style={styles.warningHeading}>Review Notices</Text>
            {warnings.map((w, idx) => (
              <Text key={`${w.code}-${idx}`} style={styles.warningText}>
                • {w.message}
              </Text>
            ))}
          </View>
        ) : null}

        {/* Question-by-question breakdown */}
        <Text style={styles.sectionHeader}>Question Breakdown</Text>
        {questions.map((q) => (
          <View
            key={q.question}
            style={[styles.qRow, q.requires_review && styles.qRowHighlight]}
          >
            <Text style={styles.qNum}>Q{q.question}</Text>
            <View style={styles.qAnswers}>
              <Text style={styles.qSub}>
                Detected:{' '}
                <Text style={styles.qBold}>{q.detected_answer || '—'}</Text>
              </Text>
              <Text style={styles.qSub}>
                Key: <Text style={styles.qBold}>{q.correct_answer}</Text>
              </Text>
            </View>
            <StatusBadge status={q.status} isCorrect={q.is_correct} />
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.homeBtn}
          onPress={() => navigation.popToTop()}
        >
          <Text style={styles.homeBtnText}>Home</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.scanAgainBtn}
          onPress={() => navigation.replace('ScanExam')}
        >
          <Text style={styles.scanAgainText}>Scan Another Sheet</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 92,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 12,
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  metaLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  studentName: {
    fontSize: 19,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  reviewPill: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  reviewPillText: {
    color: '#92400E',
    fontWeight: '700',
    fontSize: 11,
  },
  metaGrid: {
    flexDirection: 'row',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  metaItem: {
    flex: 1,
  },
  metaValue: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1E293B',
    marginTop: 2,
  },
  scoreCard: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 18,
    marginBottom: 12,
  },
  scoreTitle: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  scoreHeroRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: 6,
    marginBottom: 16,
  },
  scoreBig: {
    fontSize: 34,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  percentageBig: {
    fontSize: 28,
    fontWeight: '800',
    color: '#38BDF8',
  },
  statsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  statChip: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  statNum: {
    fontSize: 17,
    fontWeight: '800',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#334155',
    marginTop: 2,
  },
  warningCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
  },
  warningHeading: {
    fontSize: 13,
    fontWeight: '800',
    color: '#92400E',
    marginBottom: 4,
  },
  warningText: {
    fontSize: 13,
    color: '#78350F',
    lineHeight: 18,
  },
  sectionHeader: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 10,
  },
  qRow: {
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  qRowHighlight: {
    borderColor: '#F59E0B',
    backgroundColor: '#FFFBEB',
  },
  qNum: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    width: 44,
  },
  qAnswers: {
    flex: 1,
    flexDirection: 'row',
    gap: 14,
  },
  qSub: {
    fontSize: 13,
    color: '#475569',
  },
  qBold: {
    fontWeight: '800',
    color: '#0F172A',
  },
  footer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
  },
  homeBtn: {
    flex: 1,
    backgroundColor: '#E2E8F0',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  homeBtnText: {
    color: '#1E293B',
    fontWeight: '700',
    fontSize: 15,
  },
  scanAgainBtn: {
    flex: 2,
    backgroundColor: '#2563EB',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  scanAgainText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
});
