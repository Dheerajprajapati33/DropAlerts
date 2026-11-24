import { NativeModules, Platform } from 'react-native';

let cachedDeviceId: string | null = null;

/**
 * Initializes and persists a stable device identifier stored in Android SharedPreferences
 * so pairing and device sessions remain permanently linked across restarts and reboots.
 */
export async function initClientDeviceId(): Promise<string> {
  if (cachedDeviceId) return cachedDeviceId;
  try {
    const mod = NativeModules?.MotionSensorModule;
    if (mod && typeof mod.getOrCreateDeviceId === 'function') {
      const nativeId = await mod.getOrCreateDeviceId();
      if (nativeId && typeof nativeId === 'string' && nativeId.trim()) {
        cachedDeviceId = nativeId.trim();
        return cachedDeviceId;
      }
    }
  } catch {
    // Fallback if native module not ready
  }
  return getClientDeviceId();
}

/**
 * Returns the current cached installation identifier for this client.
 */
export function getClientDeviceId(): string {
  if (!cachedDeviceId) {
    const rand = Math.random().toString(36).slice(2, 10);
    cachedDeviceId = `${Platform.OS}-${Platform.Version}-${Date.now().toString(36)}-${rand}`;
  }
  return cachedDeviceId;
}

export function setClientDeviceId(id: string): void {
  if (id && id.trim()) {
    cachedDeviceId = id.trim();
  }
}
