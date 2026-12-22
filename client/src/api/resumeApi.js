const API_BASE = '/api';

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

export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/health`);
  return handleResponse(res);
}

export async function extractPdfPreview(file) {
  const formData = new FormData();
  formData.append('resume', file);
  const res = await fetch(`${API_BASE}/extract-preview`, {
    method: 'POST',
    body: formData,
  });
  return handleResponse(res);
}

export async function analyzeResume({
  file,
  jobTitle,
  jobDescription,
  provider,
  model,
  apiKey,
  enableRag,
}) {
  const formData = new FormData();
  formData.append('resume', file);
  formData.append('jobTitle', jobTitle || '');
  formData.append('jobDescription', jobDescription);
  formData.append('provider', provider);
  if (model) formData.append('model', model);
  if (apiKey) formData.append('apiKey', apiKey);
  formData.append('enableRag', String(enableRag));

  const res = await fetch(`${API_BASE}/analyze`, {
    method: 'POST',
    body: formData,
  });
  return handleResponse(res);
}

export async function fetchHistory(query = '') {
  const params = new URLSearchParams();
  if (query.trim()) params.set('q', query.trim());
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await fetch(`${API_BASE}/history${qs}`);
  return handleResponse(res);
}

export async function fetchHistoryItem(id) {
  const res = await fetch(`${API_BASE}/history/${encodeURIComponent(id)}`);
  return handleResponse(res);
}

export async function deleteHistoryItem(id) {
  const res = await fetch(`${API_BASE}/history/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return handleResponse(res);
}
