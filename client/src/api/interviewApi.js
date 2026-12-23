const API_BASE = '/api/interview';

async function handleResponse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('resumeiq:auth-expired'));
    const error = new Error(data.error || `Request failed with status ${res.status}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

export async function generateInterviewQuestions({
  file,
  resumeText,
  fileName,
  jobRole,
  categories,
  difficulty,
  count,
  existingQuestions,
  provider,
  model,
  apiKey,
  recordingConsent = false,
}) {
  const formData = new FormData();
  if (file) formData.append('resume', file);
  if (resumeText) formData.append('resumeText', resumeText);
  if (fileName) formData.append('fileName', fileName);
  formData.append('jobRole', jobRole);
  formData.append('categories', JSON.stringify(categories));
  formData.append('difficulty', difficulty);
  formData.append('count', String(count));
  if (existingQuestions?.length) {
    formData.append('existingQuestions', JSON.stringify(existingQuestions));
  }
  formData.append('provider', provider);
  if (model) formData.append('model', model);
  if (apiKey) formData.append('apiKey', apiKey);
  if (recordingConsent) formData.append('recordingConsent', 'true');

  const res = await fetch(`${API_BASE}/generate`, {
    method: 'POST',
    body: formData,
  });
  return handleResponse(res);
}

export async function uploadInterviewRecording({ sessionId, recording }) {
  const formData = new FormData();
  const extension = recording.type.includes('mp4') ? 'mp4' : 'webm';
  formData.append('consent', 'true');
  formData.append('recording', recording, `interview-recording.${extension}`);

  const res = await fetch(`${API_BASE}/${encodeURIComponent(sessionId)}/recording`, {
    method: 'POST',
    body: formData,
  });
  return handleResponse(res);
}

export async function regenerateInterviewQuestion({
  resumeText,
  jobRole,
  category,
  difficulty,
  existingQuestions,
  targetQuestion,
  provider,
  model,
  apiKey,
}) {
  const res = await fetch(`${API_BASE}/regenerate-question`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      resumeText,
      jobRole,
      category,
      difficulty,
      existingQuestions,
      targetQuestion,
      provider,
      model,
      apiKey: apiKey || undefined,
    }),
  });
  return handleResponse(res);
}

export async function evaluateInterview({
  sessionId,
  jobRole,
  questions,
  provider,
  model,
  apiKey,
}) {
  const res = await fetch(`${API_BASE}/evaluate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      sessionId,
      jobRole,
      questions,
      provider,
      model,
      apiKey: apiKey || undefined,
    }),
  });
  return handleResponse(res);
}
