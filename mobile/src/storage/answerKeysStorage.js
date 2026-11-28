import AsyncStorage from '@react-native-async-storage/async-storage';

const ANSWER_KEYS_STORAGE_KEY = '@mcq_grader/answer_keys_v1';
export const VALID_OPTIONS = ['A', 'B', 'C', 'D'];
export const MAX_QUESTIONS = 40;

export function validateAnswerKey({ modelNumber, questionCount, answers }, existingKeys = [], editingModelNumber = null) {
  const trimmedModel = String(modelNumber || '').trim();
  if (!trimmedModel) {
    return 'Exam model number is required.';
  }

  const duplicate = existingKeys.some(
    (item) =>
      item.model_number.trim().toUpperCase() === trimmedModel.toUpperCase() &&
      item.model_number.trim().toUpperCase() !== String(editingModelNumber || '').trim().toUpperCase()
  );
  if (duplicate) {
    return `Model "${trimmedModel}" already exists. Model numbers must be unique.`;
  }

  const count = Number(questionCount);
  if (!Number.isInteger(count) || count < 1 || count > MAX_QUESTIONS) {
    return `Question count must be a whole number between 1 and ${MAX_QUESTIONS}.`;
  }

  const missingQuestions = [];
  for (let q = 1; q <= count; q += 1) {
    const val = answers[String(q)];
    if (!VALID_OPTIONS.includes(val)) {
      missingQuestions.push(q);
    }
  }
  if (missingQuestions.length > 0) {
    const preview = missingQuestions.slice(0, 5).join(', ');
    const suffix = missingQuestions.length > 5 ? '...' : '';
    return `Please select an answer (A-D) for every question. Missing: Q${preview}${suffix}`;
  }

  return null;
}

export async function loadAnswerKeys() {
  try {
    const raw = await AsyncStorage.getItem(ANSWER_KEYS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn('Failed to load answer keys:', err);
    return [];
  }
}

export async function saveAnswerKey(newKeyInput, editingModelNumber = null) {
  const existing = await loadAnswerKeys();
  const validationError = validateAnswerKey(newKeyInput, existing, editingModelNumber);
  if (validationError) {
    throw new Error(validationError);
  }

  const count = Number(newKeyInput.questionCount);
  const cleanAnswers = {};
  for (let q = 1; q <= count; q += 1) {
    cleanAnswers[String(q)] = newKeyInput.answers[String(q)];
  }

  const record = {
    model_number: String(newKeyInput.modelNumber).trim(),
    question_count: count,
    answers: cleanAnswers,
    updated_at: new Date().toISOString(),
  };

  let updated;
  if (editingModelNumber) {
    updated = existing.map((item) =>
      item.model_number === editingModelNumber ? record : item
    );
  } else {
    updated = [...existing, record];
  }

  updated.sort((a, b) => a.model_number.localeCompare(b.model_number, undefined, { numeric: true }));
  await AsyncStorage.setItem(ANSWER_KEYS_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}

export async function deleteAnswerKey(modelNumber) {
  const existing = await loadAnswerKeys();
  const updated = existing.filter((item) => item.model_number !== modelNumber);
  await AsyncStorage.setItem(ANSWER_KEYS_STORAGE_KEY, JSON.stringify(updated));
  return updated;
}
