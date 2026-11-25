import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import jwt from 'jsonwebtoken';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_secret_key_that_is_at_least_32_characters_long';

const { default: app } = await import('../src/app.js');
const { parseCoordsFromLocation } = await import('../src/controllers/adminController.js');
const User = (await import('../src/models/User.js')).default;
const Alert = (await import('../src/models/Alert.js')).default;

function startTestServer() {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

test('Admin endpoints reject unauthenticated requests with 401', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    for (const path of [
      '/api/v1/admin/overview',
      '/api/v1/admin/incidents',
      '/api/v1/admin/users',
      '/api/v1/admin/devices',
      '/api/v1/admin/system/health',
    ]) {
      const res = await fetch(`${baseUrl}${path}`);
      assert.equal(res.status, 401, `${path} should return 401 without token`);
    }
  } finally {
    server.close();
  }
});

test('Admin endpoints reject non-admin users with 403', async () => {
  const origFindById = User.findById;
  User.findById = () => ({
    select: async () => ({
      _id: '507f1f77bcf86cd799439011',
      name: 'Normal User',
      email: 'user@example.com',
      role: 'user',
      isActive: true,
    }),
  });

  const { server, baseUrl } = await startTestServer();
  try {
    const token = jwt.sign(
      { sub: '507f1f77bcf86cd799439011', role: 'user' },
      process.env.JWT_SECRET
    );
    const res = await fetch(`${baseUrl}/api/v1/admin/overview`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.match(body.error, /admin/i);
  } finally {
    User.findById = origFindById;
    server.close();
  }
});

test('Admin endpoints reject suspended admin accounts with 403', async () => {
  const origFindById = User.findById;
  User.findById = () => ({
    select: async () => ({
      _id: '507f1f77bcf86cd799439012',
      name: 'Suspended Admin',
      email: 'suspended@example.com',
      role: 'admin',
      isActive: false,
    }),
  });

  const { server, baseUrl } = await startTestServer();
  try {
    const token = jwt.sign(
      { sub: '507f1f77bcf86cd799439012', role: 'admin' },
      process.env.JWT_SECRET
    );
    const res = await fetch(`${baseUrl}/api/v1/admin/system/health`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 403);
    const body = await res.json();
    assert.match(body.error, /suspended/i);
  } finally {
    User.findById = origFindById;
    server.close();
  }
});

test('Admin system/health returns 200 for active admin user', async () => {
  const origFindById = User.findById;
  const origAlertFind = Alert.find;

  User.findById = () => ({
    select: async () => ({
      _id: '507f1f77bcf86cd799439013',
      name: 'Root Admin',
      email: 'admin@dropalert.local',
      role: 'admin',
      isActive: true,
    }),
  });

  Alert.find = () => ({
    sort: () => ({
      limit: () => ({
        select: () => ({
          populate: async () => [],
        }),
      }),
    }),
  });

  const { server, baseUrl } = await startTestServer();
  try {
    const token = jwt.sign(
      { sub: '507f1f77bcf86cd799439013', role: 'admin' },
      process.env.JWT_SECRET
    );
    const res = await fetch(`${baseUrl}/api/v1/admin/system/health`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.data.apiStatus, 'healthy');
    assert.equal(typeof body.data.firebaseConfigured, 'boolean');
  } finally {
    User.findById = origFindById;
    Alert.find = origAlertFind;
    server.close();
  }
});

test('parseCoordsFromLocation extracts valid lat/lng and rejects invalid coordinates', () => {
  assert.deepEqual(parseCoordsFromLocation('28.6139, 77.2090'), { lat: 28.6139, lng: 77.209 });
  assert.deepEqual(parseCoordsFromLocation('GPS: -33.8688, 151.2093 (Impact)'), {
    lat: -33.8688,
    lng: 151.2093,
  });
  assert.equal(parseCoordsFromLocation('Unknown hallway'), null);
  assert.equal(parseCoordsFromLocation('99.1234, 77.2090'), null);
});
