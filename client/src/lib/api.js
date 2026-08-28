const BASE = import.meta.env.VITE_API_URL || '';

let token = localStorage.getItem('ac_token') || '';

export function setToken(t) {
  token = t || '';
  if (t) localStorage.setItem('ac_token', t);
  else localStorage.removeItem('ac_token');
}

export function getToken() { return token; }

async function request(path, { method = 'GET', body, signal } = {}) {
  const res = await fetch(`${BASE}/api/admin${path}`, {
    method,
    signal,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });

  if (res.status === 401) {
    setToken('');
    window.location.hash = '#/login';
    throw new Error('Your session expired. Sign in again.');
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const api = {
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  me: () => request('/auth/me'),
  stats: () => request('/stats'),

  bookings: (params = {}) => {
    const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v != null));
    return request(`/bookings?${qs}`);
  },
  booking: (id) => request(`/bookings/${id}`),
  setStatus: (id, status, note) => request(`/bookings/${id}/status`, { method: 'PATCH', body: { status, note } }),
  setDriver: (id, driver) => request(`/bookings/${id}/driver`, { method: 'PATCH', body: driver }),
  cancelBooking: (id, body) => request(`/bookings/${id}/cancel`, { method: 'POST', body }),
  messageBooking: (id, text) => request(`/bookings/${id}/message`, { method: 'POST', body: { text } }),

  conversations: (handoff) => request(`/conversations${handoff ? '?handoff=true' : ''}`),
  messages: (waId) => request(`/conversations/${waId}/messages`),
  reply: (waId, text) => request(`/conversations/${waId}/message`, { method: 'POST', body: { text } }),
  releaseChat: (waId) => request(`/conversations/${waId}/release`, { method: 'POST' }),

  vehicles: () => request('/vehicles'),
  createVehicle: (body) => request('/vehicles', { method: 'POST', body }),
  updateVehicle: (id, body) => request(`/vehicles/${id}`, { method: 'PATCH', body })
};
