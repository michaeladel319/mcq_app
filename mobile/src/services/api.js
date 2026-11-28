import { NativeModules } from 'react-native';

const nativePython = NativeModules?.PythonOmrModule || null;

async function callNativePython(action, payload = {}) {
  if (!nativePython || typeof nativePython.dispatch !== 'function') {
    throw new Error(
      'On-device Python engine (PythonOmrModule) is not available. Please run the compiled Android APK.'
    );
  }
  const raw = await nativePython.dispatch(action, JSON.stringify(payload));
  const parsed = JSON.parse(raw);
  if (!parsed.ok) {
    const errObj = parsed.error || {};
    const error = new Error(errObj.message || 'On-device Python error.');
    error.status = errObj.status || 500;
    error.code = errObj.code || 'PYTHON_ERROR';
    error.details = errObj.details || {};
    throw error;
  }
  return parsed.data;
}

export async function checkLocalEngineHealth() {
  try {
    const data = await callNativePython('health', {});
    return { ok: true, data };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

export function scanAnswerSheet({ imageUri, answerKeys, examId }) {
  const sanitizedKeys = answerKeys
    ? answerKeys.map((k) => ({
        model_number: k.model_number,
        question_count: k.question_count,
        answers: k.answers,
      }))
    : null;

  return callNativePython('scan', {
    image_uri: imageUri,
    exam_id: examId || null,
    answer_keys: sanitizedKeys,
  });
}

export function listExams() {
  return callNativePython('list_exams', {});
}

export function createExam(payload) {
  return callNativePython('create_exam', payload);
}

export function getExamDetail(examId) {
  return callNativePython('get_exam', { exam_id: examId });
}

export function renameExam(examId, name) {
  return callNativePython('rename_exam', { exam_id: examId, name });
}

export function deleteExam(examId) {
  return callNativePython('delete_exam', { exam_id: examId });
}

export function upsertExamModel(examId, { modelNumber, answers, originalModelNumber }) {
  return callNativePython('upsert_model', {
    exam_id: examId,
    model_number: modelNumber,
    answers,
    original_model_number: originalModelNumber || null,
  });
}

export function deleteExamModel(examId, modelNumber) {
  return callNativePython('delete_model', { exam_id: examId, model_number: modelNumber });
}

export function listExamStudents(examId) {
  return callNativePython('list_students', { exam_id: examId });
}

export function getExamStudent(examId, studentId) {
  return callNativePython('get_student', { exam_id: examId, student_id: studentId });
}

export function confirmStudentResult(examId, payload) {
  return callNativePython('confirm_student', { exam_id: examId, ...payload });
}

export function updateStudentResult(examId, studentId, payload) {
  return callNativePython('update_student', {
    exam_id: examId,
    student_id: studentId,
    ...payload,
  });
}

export function deleteStudentResult(examId, studentId) {
  return callNativePython('delete_student', { exam_id: examId, student_id: studentId });
}

export function finishExam(examId) {
  return callNativePython('finish_exam', { exam_id: examId });
}

export function reopenExam(examId) {
  return callNativePython('reopen_exam', { exam_id: examId });
}

export function getExamSummary(examId) {
  return callNativePython('get_summary', { exam_id: examId });
}

export function exportExamLocal(examId) {
  return callNativePython('export_excel', { exam_id: examId });
}
