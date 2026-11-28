import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  checkLocalEngineHealth,
  deleteExam,
  listExams,
  renameExam,
} from '../services/api';

export default function HomeScreen({ navigation }) {
  const [exams, setExams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [engineInfo, setEngineInfo] = useState(null);

  const [renameTarget, setRenameTarget] = useState(null);
  const [renameInput, setRenameInput] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [health, items] = await Promise.all([checkLocalEngineHealth(), listExams()]);
      setEngineInfo(health.ok ? health.data : null);
      setExams(items || []);
    } catch (err) {
      Alert.alert('Load Error', err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      loadAll();
    }, [loadAll])
  );

  const handleDeleteExam = (exam) => {
    Alert.alert(
      'Delete Exam',
      `Delete "${exam.name}"? This permanently removes all its answer keys and ${exam.confirmed_count} student record(s).`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteExam(exam.id);
              setExams((prev) => prev.filter((item) => item.id !== exam.id));
            } catch (err) {
              Alert.alert('Delete Failed', err.message);
            }
          },
        },
      ]
    );
  };

  const handleConfirmRename = async () => {
    if (!renameTarget) return;
    const trimmed = renameInput.trim();
    if (!trimmed) {
      Alert.alert('Validation Error', 'Exam name cannot be empty.');
      return;
    }
    try {
      const updated = await renameExam(renameTarget.id, trimmed);
      setExams((prev) => prev.map((e) => (e.id === updated.id ? updated : e)));
      setRenameTarget(null);
    } catch (err) {
      Alert.alert('Rename Failed', err.message);
    }
  };

  const renderExamCard = ({ item }) => {
    const isFinished = item.status === 'finished';
    return (
      <TouchableOpacity
        style={styles.examCard}
        activeOpacity={0.85}
        onPress={() => navigation.navigate('ExamWorkspace', { examId: item.id })}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.examTitle} numberOfLines={1}>
            {item.name}
          </Text>
          <View style={[styles.statusPill, isFinished ? styles.pillFinished : styles.pillActive]}>
            <Text style={[styles.pillText, isFinished ? styles.pillTextFinished : styles.pillTextActive]}>
              {isFinished ? 'Finished' : 'Active'}
            </Text>
          </View>
        </View>

        <View style={styles.metaRow}>
          <Text style={styles.metaText}>{item.total_questions} Questions</Text>
          <Text style={styles.metaDot}>•</Text>
          <Text style={styles.metaText}>{item.model_count} Model(s)</Text>
          <Text style={styles.metaDot}>•</Text>
          <Text style={styles.metaText}>{item.confirmed_count} Student(s)</Text>
        </View>

        {item.export_outdated ? (
          <Text style={styles.outdatedTag}>Export outdated — new changes available</Text>
        ) : item.last_exported_at ? (
          <Text style={styles.exportedTag}>
            Last exported: {item.last_exported_at.slice(0, 10)}
          </Text>
        ) : null}

        <View style={styles.cardActions}>
          <Text style={styles.dateText}>Created {item.created_at.slice(0, 10)}</Text>
          <View style={styles.actionBtns}>
            <TouchableOpacity
              style={styles.smallBtn}
              onPress={() => {
                setRenameTarget(item);
                setRenameInput(item.name);
              }}
            >
              <Text style={styles.smallBtnText}>Rename</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.smallDeleteBtn}
              onPress={() => handleDeleteExam(item)}
            >
              <Text style={styles.smallDeleteText}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBanner}>
        <View style={{ flex: 1 }}>
          <Text style={styles.badgeText}>OFFLINE OMR + OCR ENGINE</Text>
          <Text style={styles.bannerTitle}>Exam Sessions</Text>
        </View>
        <TouchableOpacity
          style={styles.newExamBtn}
          onPress={() => navigation.navigate('CreateExam')}
          activeOpacity={0.85}
        >
          <Text style={styles.newExamText}>+ New Exam</Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color="#2563EB" />
          <Text style={styles.helperText}>Initializing on-device Python engine...</Text>
        </View>
      ) : exams.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No Exam Sessions Yet</Text>
          <Text style={styles.emptyBody}>
            Tap &quot;+ New Exam&quot; to create an exam (e.g., Mathematics Final), configure its
            answer-key models, and start scanning students sequentially offline.
          </Text>
          <TouchableOpacity
            style={styles.emptyCta}
            onPress={() => navigation.navigate('CreateExam')}
          >
            <Text style={styles.emptyCtaText}>Create First Exam</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={exams}
          keyExtractor={(item) => item.id}
          renderItem={renderExamCard}
          contentContainerStyle={styles.listContent}
        />
      )}

      <View style={styles.bottomSection}>
        <View style={styles.legacyRow}>
          <TouchableOpacity onPress={() => navigation.navigate('ScanExam', {})}>
            <Text style={styles.legacyLink}>Quick Scan</Text>
          </TouchableOpacity>
          <Text style={styles.metaDot}>•</Text>
          <TouchableOpacity onPress={() => navigation.navigate('AnswerKeys', {})}>
            <Text style={styles.legacyLink}>Standalone Keys</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.engineBar}>
          <Text style={styles.engineLabel}>
            On-Device Python Engine • <Text style={styles.statusOk}>Offline Ready</Text>
          </Text>
          <Text style={styles.engineSub}>
            OpenCV {engineInfo?.opencv_version || '4.5'} + Tesseract + SQLite (Local)
          </Text>
        </View>
      </View>

      <Modal
        visible={Boolean(renameTarget)}
        transparent
        animationType="fade"
        onRequestClose={() => setRenameTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Rename Exam</Text>
            <TextInput
              style={styles.modalInput}
              value={renameInput}
              onChangeText={setRenameInput}
              placeholder="Exam name"
            />
            <View style={styles.modalFooter}>
              <TouchableOpacity style={styles.cancelModalBtn} onPress={() => setRenameTarget(null)}>
                <Text style={styles.cancelModalText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.saveModalBtn} onPress={handleConfirmRename}>
                <Text style={styles.saveModalText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F1F5F9',
    padding: 16,
    justifyContent: 'space-between',
  },
  topBanner: {
    backgroundColor: '#0F172A',
    borderRadius: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  badgeText: {
    color: '#4ADE80',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  bannerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 2,
  },
  newExamBtn: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
  },
  newExamText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  listContent: { paddingBottom: 12 },
  examCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  examTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    flex: 1,
    paddingRight: 8,
  },
  statusPill: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12 },
  pillActive: { backgroundColor: '#DCFCE7' },
  pillFinished: { backgroundColor: '#E0E7FF' },
  pillText: { fontSize: 11, fontWeight: '700' },
  pillTextActive: { color: '#166534' },
  pillTextFinished: { color: '#3730A3' },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  metaText: { fontSize: 13, color: '#475569', fontWeight: '600' },
  metaDot: { color: '#94A3B8', fontSize: 12 },
  outdatedTag: { fontSize: 12, color: '#B45309', fontWeight: '700', marginBottom: 6 },
  exportedTag: { fontSize: 12, color: '#15803D', fontWeight: '600', marginBottom: 6 },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  dateText: { fontSize: 12, color: '#94A3B8' },
  actionBtns: { flexDirection: 'row', gap: 8 },
  smallBtn: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  smallBtnText: { color: '#1D4ED8', fontSize: 12, fontWeight: '700' },
  smallDeleteBtn: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  smallDeleteText: { color: '#B91C1C', fontSize: 12, fontWeight: '700' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 10 },
  helperText: { color: '#64748B', fontSize: 14 },
  emptyCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
  },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A', marginBottom: 8 },
  emptyBody: { fontSize: 14, color: '#64748B', textAlign: 'center', lineHeight: 20, marginBottom: 16 },
  emptyCta: { backgroundColor: '#2563EB', paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
  emptyCtaText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
  bottomSection: { paddingTop: 8 },
  legacyRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
    marginBottom: 8,
  },
  legacyLink: { fontSize: 12, color: '#475569', fontWeight: '700' },
  engineBar: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  engineLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  statusOk: { color: '#16A34A' },
  engineSub: { fontSize: 13, fontWeight: '600', color: '#0F172A', marginTop: 2 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20 },
  modalTitle: { fontSize: 18, fontWeight: '700', color: '#0F172A', marginBottom: 12 },
  modalInput: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    backgroundColor: '#F8FAFC',
  },
  modalFooter: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 16 },
  cancelModalBtn: { padding: 10 },
  cancelModalText: { color: '#64748B', fontWeight: '600' },
  saveModalBtn: { backgroundColor: '#2563EB', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8 },
  saveModalText: { color: '#FFFFFF', fontWeight: '700' },
});
