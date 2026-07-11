const API_BASE_URL = import.meta.env.VITE_NEXORA_API_URL || 'http://127.0.0.1:4880/api';

async function request(path, { method = 'GET', body, accessToken } = {}) {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  if (!response.ok) {
    throw new Error(`Nexora API request failed with ${response.status}`);
  }

  return response.json();
}

export const apiClient = {
  favorites: {
    list: (accessToken) => request('/favorites', { accessToken }),
    upsert: (body, accessToken) => request('/favorites', { method: 'POST', body, accessToken }),
  },
  history: {
    list: (accessToken) => request('/history', { accessToken }),
    upsert: (body, accessToken) => request('/history', { method: 'POST', body, accessToken }),
  },
  playlists: {
    list: (accessToken) => request('/playlists', { accessToken }),
    upsert: (body, accessToken) => request('/playlists', { method: 'POST', body, accessToken }),
  },
};
