const API_BASE = '/api/auth';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    credentials: 'same-origin',
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || `Request failed with status ${res.status}`);
    error.status = res.status;
    error.requiresVerification = Boolean(data.requiresVerification);
    throw error;
  }
  return data;
}

function post(path, body) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export const registerAccount = (details) => post('/register', details);
export const login = (credentials) => post('/login', credentials);
export const logout = () => post('/logout', {});
export const verifyEmail = (email, code) => post('/verify-email', { email, code });
export const resendVerification = (email) => post('/resend-verification', { email });
export const requestPasswordReset = (email) => post('/forgot-password', { email });
export const resetPassword = (token, password) => post('/reset-password', { token, password });
export const deleteAccount = (password) => request('/me', {
  method: 'DELETE',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ password }),
});

export const fetchCurrentUser = () => request('/me');
export const updateProfile = (name) => request('/me', {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ name }),
});
export const fetchAdminUsers = () => request('/admin/users');
export const updateUserRole = (id, role) => request(`/admin/users/${encodeURIComponent(id)}/role`, {
  method: 'PATCH',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ role }),
});
