import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { deleteStudentResult, listExamStudents } from '../services/api';

export default function StudentsListScreen({ navigation, route }) {
  const { examId, examName, totalQuestions } = route.params;
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadStudents = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listExamStudents(examId);
      setStudents(rows || []);
      navigation.setOptions({ title: `Students (${(rows || []).length})` });
    } catch (err) {
      Alert.alert('Load Error', err.message);
    } finally {
      setLoading(false);
    }
  }, [examId, navigation]);

  useFocusEffect(
    useCallback(() => {
      loadStudents();
    }, [loadStudents])
  );

  const handleDelete = (student) => {
    Alert.alert(
      'Delete Student Record',
      `Remove ${student.student_name} (${student.student_identifier || 'No ID'}) from this exam?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteStudentResult(examId, student.id);
              setStudents((prev) => prev.filter((s) => s.id !== student.id));
            } catch (err) {
              Alert.alert('Delete Failed', err.message);
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.85}
      onPress={() =>
        navigation.navigate('StudentDetails', {
          examId,
          studentId: item.id,
        })
      }
    >
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={styles.name}>{item.student_name}</Text>
        <Text style={styles.meta}>
          ID: {item.student_identifier || '—'} • Model {item.model_number}
        </Text>
      </View>

      <View style={styles.rightCol}>
        <Text style={styles.score}>
          {item.grading.final_score}/{item.grading.total_questions} ({item.grading.percentage}%)
        </Text>
        <TouchableOpacity
          style={styles.deleteBtn}
          onPress={() => handleDelete(item)}
        >
          <Text style={styles.deleteText}>Delete</Text>
        </TouchableOpacity>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.addBtn}
        onPress={() =>
          navigation.navigate('ScanExam', { examId, examName, totalQuestions })
        }
        activeOpacity={0.85}
      >
        <Text style={styles.addBtnText}>+ Scan Another Student</Text>
      </TouchableOpacity>

      {loading ? (
        <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 30 }} />
      ) : students.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No Confirmed Students Yet</Text>
          <Text style={styles.emptyDesc}>
            Scan and confirm student answer sheets to see them listed here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={students}
          keyExtractor={(item) => item.id}
          renderItem={renderItem}
          contentContainerStyle={{ paddingBottom: 24 }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9', padding: 16 },
  addBtn: {
    backgroundColor: '#2563EB',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 14,
  },
  addBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '700' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  name: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  meta: { fontSize: 13, color: '#64748B', marginTop: 3 },
  rightCol: { alignItems: 'flex-end', gap: 6 },
  score: { fontSize: 14, fontWeight: '800', color: '#1D4ED8' },
  deleteBtn: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  deleteText: { color: '#B91C1C', fontSize: 12, fontWeight: '700' },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    marginTop: 20,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A', marginBottom: 6 },
  emptyDesc: { fontSize: 14, color: '#64748B', textAlign: 'center' },
});
