import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import {
  exportExamLocal,
  finishExam,
  getExamSummary,
} from '../services/api';

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export default function ExportSummaryScreen({ navigation, route }) {
  const { examId, markFinished } = route.params;
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [savedNotice, setSavedNotice] = useState(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const data = markFinished
        ? await finishExam(examId)
        : await getExamSummary(examId);
      setSummary(data);
    } catch (err) {
      Alert.alert('Load Error', err.message);
    } finally {
      setLoading(false);
    }
  }, [examId, markFinished]);

  useFocusEffect(
    useCallback(() => {
      loadSummary();
    }, [loadSummary])
  );

  const downloadWorkbook = async () => {
    const localRes = await exportExamLocal(examId);
    const fileUri = localRes.file_path.startsWith('file://')
      ? localRes.file_path
      : `file://${localRes.file_path}`;
    return { uri: fileUri, filename: localRes.filename };
  };

  const handleSaveToFolder = async () => {
    setExporting(true);
    setSavedNotice(null);
    try {
      const { uri, filename } = await downloadWorkbook();

      if (Platform.OS === 'android' && FileSystem.StorageAccessFramework) {
        const permissions =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permissions.granted) {
          setExporting(false);
          Alert.alert('Save Canceled', 'No destination folder was selected.');
          return;
        }

        const base64 = await FileSystem.readAsStringAsync(uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        const destUri = await FileSystem.StorageAccessFramework.createFileAsync(
          permissions.directoryUri,
          filename,
          XLSX_MIME
        );
        await FileSystem.StorageAccessFramework.writeAsStringAsync(destUri, base64, {
          encoding: FileSystem.EncodingType.Base64,
        });

        setSavedNotice(`Saved "${filename}" to your selected Android folder.`);
        await loadSummary();
        Alert.alert('Excel Export Saved', `Saved "${filename}" successfully.`);
      } else {
        await Sharing.shareAsync(uri, { mimeType: XLSX_MIME, dialogTitle: filename });
        setSavedNotice(`Exported "${filename}".`);
        await loadSummary();
      }
    } catch (err) {
      Alert.alert('Export Failed', err.message);
    } finally {
      setExporting(false);
    }
  };

  const handleShareExcel = async () => {
    setExporting(true);
    setSavedNotice(null);
    try {
      const available = await Sharing.isAvailableAsync();
      if (!available) {
        throw new Error('File sharing is not available on this device.');
      }
      const { uri, filename } = await downloadWorkbook();
      await Sharing.shareAsync(uri, {
        mimeType: XLSX_MIME,
        dialogTitle: `Share ${filename}`,
      });
      setSavedNotice(`Prepared "${filename}" for sharing.`);
      await loadSummary();
    } catch (err) {
      Alert.alert('Share Failed', err.message);
    } finally {
      setExporting(false);
    }
  };

  if (loading || !summary) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator size="large" color="#2563EB" />
      </View>
    );
  }

  const { exam } = summary;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.heroCard}>
        <Text style={styles.heroBadge}>
          {exam.status === 'finished' ? 'EXAM FINISHED (REOPENABLE)' : 'EXAM SUMMARY'}
        </Text>
        <Text style={styles.heroTitle}>{exam.name}</Text>
        <Text style={styles.heroSub}>
          {summary.total_confirmed_students} Confirmed Student(s) • {exam.total_questions} Questions
        </Text>

        <View style={styles.avgRow}>
          <View style={styles.avgBox}>
            <Text style={styles.avgNum}>{summary.average_score}</Text>
            <Text style={styles.avgLabel}>Avg Score</Text>
          </View>
          <View style={styles.avgBox}>
            <Text style={styles.avgNum}>{summary.average_percentage}%</Text>
            <Text style={styles.avgLabel}>Avg Percentage</Text>
          </View>
        </View>
      </View>

      <View style={styles.statsCard}>
        <View style={styles.statLine}>
          <Text style={styles.statKey}>Total Confirmed Students</Text>
          <Text style={styles.statVal}>{summary.total_confirmed_students}</Text>
        </View>
        <View style={styles.statLine}>
          <Text style={styles.statKey}>Total Correct Answers</Text>
          <Text style={[styles.statVal, { color: '#15803D' }]}>{summary.total_correct}</Text>
        </View>
        <View style={styles.statLine}>
          <Text style={styles.statKey}>Total Wrong Answers</Text>
          <Text style={[styles.statVal, { color: '#B91C1C' }]}>{summary.total_wrong}</Text>
        </View>
        <View style={styles.statLine}>
          <Text style={styles.statKey}>Total Unanswered</Text>
          <Text style={styles.statVal}>{summary.total_unanswered}</Text>
        </View>
        <View style={[styles.statLine, { borderBottomWidth: 0 }]}>
          <Text style={styles.statKey}>Results Requiring Review</Text>
          <Text style={[styles.statVal, summary.results_requiring_review > 0 && { color: '#B45309' }]}>
            {summary.results_requiring_review}
          </Text>
        </View>
      </View>

      {exam.export_outdated ? (
        <View style={styles.outdatedCard}>
          <Text style={styles.outdatedText}>
            Previous export ({exam.last_exported_filename}) is outdated. Export again to include
            recent edits or newly scanned students.
          </Text>
        </View>
      ) : summary.latest_export ? (
        <View style={styles.latestCard}>
          <Text style={styles.latestText}>
            Latest export: {summary.latest_export.filename}
          </Text>
        </View>
      ) : null}

      {savedNotice ? (
        <View style={styles.savedCard}>
          <Text style={styles.savedText}>{savedNotice}</Text>
        </View>
      ) : null}

      <TouchableOpacity
        style={[styles.exportBtn, exporting && { opacity: 0.6 }]}
        onPress={handleSaveToFolder}
        disabled={exporting}
      >
        {exporting ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Text style={styles.exportBtnText}>Export to Excel & Save to Folder (.xlsx)</Text>
        )}
      </TouchableOpacity>

      <TouchableOpacity
        style={[styles.shareBtn, exporting && { opacity: 0.6 }]}
        onPress={handleShareExcel}
        disabled={exporting}
      >
        <Text style={styles.shareBtnText}>Share / Open Excel File</Text>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.backBtn}
        onPress={() => navigation.navigate('ExamWorkspace', { examId })}
      >
        <Text style={styles.backBtnText}>Back to Exam Workspace</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: 16, paddingBottom: 32 },
  heroCard: {
    backgroundColor: '#0F172A',
    borderRadius: 18,
    padding: 20,
    marginBottom: 14,
  },
  heroBadge: { color: '#818CF8', fontSize: 11, fontWeight: '800', letterSpacing: 0.8 },
  heroTitle: { fontSize: 22, fontWeight: '800', color: '#FFFFFF', marginTop: 4 },
  heroSub: { fontSize: 13, color: '#94A3B8', marginTop: 4, marginBottom: 14 },
  avgRow: { flexDirection: 'row', gap: 10 },
  avgBox: {
    flex: 1,
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  avgNum: { fontSize: 22, fontWeight: '800', color: '#38BDF8' },
  avgLabel: { fontSize: 11, color: '#CBD5E1', fontWeight: '600', marginTop: 2 },
  statsCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  statLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  statKey: { fontSize: 14, color: '#334155', fontWeight: '600' },
  statVal: { fontSize: 15, color: '#0F172A', fontWeight: '800' },
  outdatedCard: {
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  outdatedText: { color: '#92400E', fontSize: 13, fontWeight: '600' },
  latestCard: {
    backgroundColor: '#EFF6FF',
    borderWidth: 1,
    borderColor: '#BFDBFE',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  latestText: { color: '#1E40AF', fontSize: 13, fontWeight: '600' },
  savedCard: {
    backgroundColor: '#DCFCE7',
    borderWidth: 1,
    borderColor: '#86EFAC',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  savedText: { color: '#166534', fontSize: 13, fontWeight: '700' },
  exportBtn: {
    backgroundColor: '#16A34A',
    paddingVertical: 15,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 10,
  },
  exportBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  shareBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 12,
  },
  shareBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  backBtn: {
    backgroundColor: '#E2E8F0',
    paddingVertical: 13,
    borderRadius: 12,
    alignItems: 'center',
  },
  backBtnText: { color: '#1E293B', fontSize: 14, fontWeight: '700' },
});
