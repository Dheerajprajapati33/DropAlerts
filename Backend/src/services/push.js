import { messaging } from '../config/firebase.js';
import Device from '../models/Device.js';
import NearbyPresence from '../models/NearbyPresence.js';

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
  'messaging/invalid-argument',
]);

async function cleanupInvalidToken(token) {
  try {
    await Promise.all([
      Device.updateMany({ fcmToken: token }, { $unset: { fcmToken: 1 } }),
      NearbyPresence.updateMany({ fcmToken: token }, { $set: { isActive: false } }),
    ]);
    console.log(`[PUSH] Cleaned up invalid token: ${token.slice(0, 15)}...`);
  } catch (cleanupErr) {
    console.error('Token cleanup error:', cleanupErr.message);
  }
}

export async function sendPush(token, title, body, data = {}) {
  if (!messaging || !token) return { status: 'skipped' };
  if (typeof token !== 'string' || token.startsWith('guest_') || token.length < 20) {
    return { status: 'skipped', reason: 'invalid_token_format' };
  }
  try {
    const payloadData = Object.fromEntries(
      Object.entries({ title, body, ...data })
        .filter(([, v]) => v !== undefined && v !== null)
        .map(([k, v]) => [k, String(v)])
    );
    await messaging.send({
      token,
      data: payloadData,
      android: {
        priority: 'high',
        ttl: 60 * 1000,
      },
    });
    console.log(`[PUSH] Emergency alert sent to recipient (token: ${token.slice(0, 10)}...)`);
    return { status: 'sent' };
  } catch (e) {
    const code = e.code || e.errorInfo?.code;
    console.error('FCM send error', code || e.message);
    if (INVALID_TOKEN_CODES.has(code)) {
      await cleanupInvalidToken(token);
    }
    return { status: 'failed', code };
  }
}
