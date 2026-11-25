import axios from 'axios';

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://localhost:7000/api/v1';

export const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL || 'http://localhost:7000';

const TOKEN_KEY = 'dropalert_admin_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
});

apiClient.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err?.response?.status;
    if (status === 401) {
      setStoredToken(null);
      window.dispatchEvent(new CustomEvent('admin:unauthorized'));
    }
    return Promise.reject(err);
  }
);

export default apiClient;
