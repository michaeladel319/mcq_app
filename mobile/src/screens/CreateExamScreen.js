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
import { createExam } from '../services/api';
import { loadAnswerKeys, MAX_QUESTIONS, VALID_OPTIONS } from '../storage/answerKeysStorage';

export default function CreateExamScreen({ navigation }) {
  const [examName, setExamName] = useState('');
  const [questionCountInput, setQuestionCountInput] = useState('20');
  const [activeModel, setActiveModel] = useState('A');
  const [modelsMap, setModelsMap] = useState({ A: {} });
  const [showMissing, setShowMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  const parsedCount = useMemo(() => {
    const n = parseInt(questionCountInput, 10);
    if (Number.isNaN(n)) return 0;
    return Math.min(Math.max(n, 0), MAX_QUESTIONS);
  }, [questionCountInput]);

  const activeAnswers = modelsMap[activeModel] || {};

  const configuredModels = useMemo(() => Object.keys(modelsMap), [modelsMap]);

  const handleToggleModelTab = (modelOpt) => {
    setModelsMap((prev) => {
      if (prev[modelOpt]) return prev;
      return { ...prev, [modelOpt]: {} };
    });
    setActiveModel(modelOpt);
  };

  const handleRemoveModel = (modelOpt) => {
    const keys = Object.keys(modelsMap);
    if (keys.length <= 1) {
      Alert.alert('Required', 'An exam needs at least one model answer key.');
      return;
    }
    const next = { ...modelsMap };
    delete next[modelOpt];
    setModelsMap(next);
    if (activeModel === modelOpt) {
      setActiveModel(Object.keys(next)[0]);
    }
  };

  const handleSelectOption = (questionNumber, opt) => {
    setModelsMap((prev) => ({
      ...prev,
      [activeModel]: {
        ...(prev[activeModel] || {}),
        [String(questionNumber)]: opt,
      },
    }));
  };

  const handleImportLegacy = async () => {
    const legacy = await loadAnswerKeys();
    const compatible = legacy.filter(
      (k) => VALID_OPTIONS.includes(k.model_number.trim().toUpperCase())
    );
    if (compatible.length === 0) {
      Alert.alert('No Compatible Keys', 'No legacy A–D keys found in local storage.');
      return;
    }
    const imported = {};
    compatible.forEach((k) => {
      imported[k.model_number.trim().toUpperCase()] = k.answers;
    });
    setQuestionCountInput(String(compatible[0].question_count));
    setModelsMap(imported);
    setActiveModel(Object.keys(imported)[0]);
    Alert.alert('Imported', `Loaded ${compatible.length} local model key(s).`);
  };

  const handleCreateExam = async () => {
    setShowMissing(true);
    const trimmedName = examName.trim();
    if (!trimmedName) {
      Alert.alert('Validation Error', 'Please enter an exam name.');
      return;
    }
    if (parsedCount < 1 || parsedCount > MAX_QUESTIONS) {
      Alert.alert('Validation Error', `Question count must be between 1 and ${MAX_QUESTIONS}.`);
      return;
    }

    const modelsPayload = [];
    for (const modelKey of configuredModels) {
      const ans = modelsMap[modelKey] || {};
      const cleanAnswers = {};
      const missing = [];
      for (let q = 1; q <= parsedCount; q += 1) {
        const val = ans[String(q)];
        if (!VALID_OPTIONS.includes(val)) {
          missing.push(q);
        } else {
          cleanAnswers[String(q)] = val;
        }
      }
      if (missing.length > 0) {
        setActiveModel(modelKey);
        Alert.alert(
          `Incomplete Model ${modelKey}`,
          `Select answers for all ${parsedCount} questions in Model ${modelKey} (missing Q${missing.slice(0, 4).join(', ')}).`
        );
        return;
      }
      modelsPayload.push({ model_number: modelKey, answers: cleanAnswers });
    }

    setSaving(true);
    try {
      const created = await createExam({
        name: trimmedName,
        total_questions: parsedCount,
        models: modelsPayload,
      });
      navigation.replace('ExamWorkspace', { examId: created.id });
    } catch (err) {
      Alert.alert('Create Exam Failed', err.message);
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
        <View style={styles.card}>
          <Text style={styles.label}>Exam Name</Text>
          <TextInput
            style={styles.input}
            value={examName}
            onChangeText={setExamName}
            placeholder="e.g. Mathematics Final Exam"
          />

          <Text style={[styles.label, { marginTop: 12 }]}>
            Total Questions (1 – {MAX_QUESTIONS})
          </Text>
          <TextInput
            style={styles.input}
            value={questionCountInput}
            onChangeText={(t) => setQuestionCountInput(t.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            maxLength={2}
          />

          <View style={styles.modelsHeader}>
            <Text style={styles.label}>Exam Models (Tap to Add/Edit)</Text>
            <TouchableOpacity onPress={handleImportLegacy}>
              <Text style={styles.importLink}>Import Saved Keys</Text>
            </TouchableOpacity>
          </View>

          <View style={styles.modelTabsRow}>
            {VALID_OPTIONS.map((opt) => {
              const exists = Boolean(modelsMap[opt]);
              const isCurrent = activeModel === opt;
              return (
                <TouchableOpacity
                  key={opt}
                  style={[
                    styles.modelTab,
                    exists && styles.modelTabConfigured,
                    isCurrent && styles.modelTabActive,
                  ]}
                  onPress={() => handleToggleModelTab(opt)}
                  onLongPress={() => exists && handleRemoveModel(opt)}
                >
                  <Text
                    style={[
                      styles.modelTabText,
                      isCurrent && styles.modelTabTextActive,
                    ]}
                  >
                    {exists ? `Model ${opt}` : `+ ${opt}`}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <Text style={styles.tipText}>
            Editing Model {activeModel} • Long-press an added model tab to remove it.
          </Text>
        </View>

        {parsedCount < 1 ? (
          <Text style={styles.warnText}>Enter a valid question count (1–{MAX_QUESTIONS}).</Text>
        ) : (
          questionNumbers.map((qNum) => (
            <QuestionRow
              key={`${activeModel}-${qNum}`}
              questionNumber={qNum}
              selectedOption={activeAnswers[String(qNum)]}
              onSelect={handleSelectOption}
              highlightMissing={showMissing}
            />
          ))
        )}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity
          style={[styles.createBtn, saving && { opacity: 0.6 }]}
          onPress={handleCreateExam}
          disabled={saving}
        >
          <Text style={styles.createBtnText}>
            {saving ? 'Creating Exam...' : `Create Exam (${configuredModels.length} Model${configuredModels.length > 1 ? 's' : ''})`}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F1F5F9' },
  scrollContent: { padding: 16, paddingBottom: 96 },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  modelsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
  },
  importLink: {
    fontSize: 12,
    color: '#2563EB',
    fontWeight: '700',
    marginBottom: 6,
  },
  modelTabsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modelTab: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
    alignItems: 'center',
  },
  modelTabConfigured: {
    borderColor: '#93C5FD',
    backgroundColor: '#EFF6FF',
  },
  modelTabActive: {
    backgroundColor: '#2563EB',
    borderColor: '#1D4ED8',
  },
  modelTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
  },
  modelTabTextActive: {
    color: '#FFFFFF',
  },
  tipText: {
    fontSize: 11,
    color: '#64748B',
    marginTop: 8,
  },
  warnText: {
    textAlign: 'center',
    color: '#B91C1C',
    fontWeight: '600',
    marginTop: 14,
  },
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
  createBtn: {
    backgroundColor: '#16A34A',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  createBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
});
