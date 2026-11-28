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
import { deleteExamModel, getExamDetail } from '../services/api';
import { deleteAnswerKey, loadAnswerKeys } from '../storage/answerKeysStorage';

export default function AnswerKeysScreen({ navigation, route }) {
  const examId = route.params?.examId || null;
  const examName = route.params?.examName || null;
  const totalQuestions = route.params?.totalQuestions || null;

  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(Boolean(examId));

  const refreshKeys = useCallback(async () => {
    if (examId) {
      setLoading(true);
      try {
        const detail = await getExamDetail(examId);
        setKeys(detail.models || []);
        navigation.setOptions({ title: `${examName || detail.name} Keys` });
      } catch (err) {
        Alert.alert('Load Error', err.message);
      } finally {
        setLoading(false);
      }
    } else {
      const loaded = await loadAnswerKeys();
      setKeys(loaded);
    }
  }, [examId, examName, navigation]);

  useFocusEffect(
    useCallback(() => {
      refreshKeys();
    }, [refreshKeys])
  );

  const handleDelete = (modelNumber) => {
    Alert.alert(
      'Delete Answer Key',
      `Are you sure you want to delete Exam Model ${modelNumber}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            if (examId) {
              try {
                await deleteExamModel(examId, modelNumber);
                setKeys((prev) => prev.filter((item) => item.model_number !== modelNumber));
              } catch (err) {
                Alert.alert('Cannot Delete', err.message);
              }
            } else {
              const updated = await deleteAnswerKey(modelNumber);
              setKeys(updated);
            }
          },
        },
      ]
    );
  };

  const renderItem = ({ item }) => (
    <View style={styles.card}>
      <View>
        <Text style={styles.modelTitle}>Exam Model {item.model_number}</Text>
        <Text style={styles.metaText}>{item.question_count} Questions (A-D)</Text>
      </View>
      <View style={styles.btnGroup}>
        <TouchableOpacity
          style={styles.editBtn}
          onPress={() =>
            navigation.navigate('AnswerKeyForm', {
              existingKey: item,
              examId,
              lockedQuestionCount: totalQuestions,
            })
          }
        >
          <Text style={styles.editText}>Edit</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.deleteBtn}
          onPress={() => handleDelete(item.model_number)}
        >
          <Text style={styles.deleteText}>Delete</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={styles.addBtn}
        onPress={() =>
          navigation.navigate('AnswerKeyForm', {
            existingKey: null,
            examId,
            lockedQuestionCount: totalQuestions,
          })
        }
        activeOpacity={0.85}
      >
        <Text style={styles.addBtnText}>+ Add New Answer Key</Text>
      </TouchableOpacity>

      {loading ? (
        <ActivityIndicator size="large" color="#2563EB" style={{ marginTop: 32 }} />
      ) : keys.length === 0 ? (
        <View style={styles.emptyBox}>
          <Text style={styles.emptyTitle}>No Answer Keys Saved</Text>
          <Text style={styles.emptyDesc}>
            Tap &quot;+ Add New Answer Key&quot; above to define an exam model (A–D) and its
            correct answers before scanning student sheets.
          </Text>
        </View>
      ) : (
        <FlatList
          data={keys}
          keyExtractor={(item) => item.model_number}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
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
    marginBottom: 16,
  },
  addBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  listContent: { paddingBottom: 24 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modelTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  metaText: { fontSize: 13, color: '#64748B', marginTop: 3 },
  btnGroup: { flexDirection: 'row', gap: 8 },
  editBtn: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  editText: { color: '#1D4ED8', fontWeight: '700', fontSize: 13 },
  deleteBtn: {
    backgroundColor: '#FEF2F2',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FECACA',
  },
  deleteText: { color: '#B91C1C', fontWeight: '700', fontSize: 13 },
  emptyBox: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    marginTop: 20,
  },
  emptyTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A', marginBottom: 8 },
  emptyDesc: { fontSize: 14, color: '#64748B', textAlign: 'center', lineHeight: 20 },
});
