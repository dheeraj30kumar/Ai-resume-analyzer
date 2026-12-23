const API_BASE = '/api/admin';

async function request(path) {
  const res = await fetch(`${API_BASE}${path}`, { credentials: 'same-origin' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('resumeiq:auth-expired'));
    const error = new Error(data.error || `Request failed with status ${res.status}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

function listPath({ query, page, limit }) {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (query.trim()) params.set('q', query.trim());
  return `?${params}`;
}

export const fetchAdminAnalyses = (options) =>
  request(`/analyses${listPath(options)}`);

export const fetchAdminAnalysis = (id) =>
  request(`/analyses/${encodeURIComponent(id)}`);

export const fetchAdminInterviews = (options) =>
  request(`/interviews${listPath(options)}`);

export const fetchAdminInterview = (id) =>
  request(`/interviews/${encodeURIComponent(id)}`);

export const getAdminInterviewRecordingUrl = (id) =>
  `${API_BASE}/interviews/${encodeURIComponent(id)}/recording`;
