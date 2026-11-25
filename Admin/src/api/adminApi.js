import apiClient from './client';

export async function loginAdmin(identifier, password) {
  const { data } = await apiClient.post('/auth/login', { identifier, password });
  return data.data;
}

export async function fetchMe() {
  const { data } = await apiClient.get('/auth/me');
  return data.data;
}

export async function fetchOverview() {
  const { data } = await apiClient.get('/admin/overview');
  return data.data;
}

export async function fetchIncidents(params = {}) {
  const { data } = await apiClient.get('/admin/incidents', { params });
  return data;
}

export async function fetchIncidentDetail(id) {
  const { data } = await apiClient.get(`/admin/incidents/${id}`);
  return data.data;
}

export async function updateIncidentStatus(id, payload) {
  const { data } = await apiClient.patch(`/admin/incidents/${id}`, payload);
  return data.data;
}

export async function resendIncidentPush(id) {
  const { data } = await apiClient.post(`/admin/incidents/${id}/resend`);
  return data.data;
}

export async function fetchUsers(params = {}) {
  const { data } = await apiClient.get('/admin/users', { params });
  return data;
}

export async function updateAdminUser(id, payload) {
  const { data } = await apiClient.patch(`/admin/users/${id}`, payload);
  return data.data;
}

export async function fetchDevices(params = {}) {
  const { data } = await apiClient.get('/admin/devices', { params });
  return data;
}

export async function fetchPairings(includeInactive = false) {
  const { data } = await apiClient.get('/admin/pairings', {
    params: { includeInactive },
  });
  return data.data;
}

export async function revokePairing(id) {
  const { data } = await apiClient.delete(`/admin/pairings/${id}`);
  return data;
}

export async function fetchMeshSnapshot() {
  const { data } = await apiClient.get('/admin/nearby/mesh');
  return data.data;
}

export async function sendSystemBroadcast(payload) {
  const { data } = await apiClient.post('/admin/notifications/broadcast', payload);
  return data.data;
}

export async function fetchSystemHealth() {
  const { data } = await apiClient.get('/admin/system/health');
  return data.data;
}

export async function fetchAuditLogs(params = {}) {
  const { data } = await apiClient.get('/admin/audit-logs', { params });
  return data;
}
