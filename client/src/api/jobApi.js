const API_BASE = '/api/jobs';

async function handleResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401) window.dispatchEvent(new Event('resumeiq:auth-expired'));
    const error = new Error(data.error || `Request failed with status ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function fetchJobRecommendations({
  file,
  profile,
  profileOverrides,
  filters,
  settings,
}) {
  const formData = new FormData();
  if (file) formData.append('resume', file);
  if (profile) formData.append('profile', JSON.stringify(profile));
  if (profileOverrides) formData.append('profileOverrides', JSON.stringify(profileOverrides));
  formData.append('filters', JSON.stringify(filters));
  formData.append('provider', settings.provider);
  if (settings.model) formData.append('model', settings.model);
  if (settings.apiKey) formData.append('apiKey', settings.apiKey);

  const response = await fetch(`${API_BASE}/recommend`, {
    method: 'POST',
    body: formData,
  });
  return handleResponse(response);
}
