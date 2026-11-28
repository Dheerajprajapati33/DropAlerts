import { Alert, Linking, NativeModules, PermissionsAndroid, Platform, Vibration } from 'react-native';
import api from './api';
import { API_ENDPOINTS } from '../config/api.config';
import { getClientDeviceId } from './deviceIdentity';

export interface NotificationPayload {
  title: string;
  body: string;
  location?: string;
  latitude?: number | null;
  longitude?: number | null;
  data?: Record<string, any>;
}

export function parseCoordsFromText(
  text?: string | null
): { latitude: number; longitude: number } | null {
  if (typeof text !== 'string') return null;
  const match = text.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  if (!match) return null;
  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}

export function openLocationInMaps(
  latitude: number,
  longitude: number,
  label = 'Taavee Emergency Location'
): void {
  const encodedLabel = encodeURIComponent(label);
  const url =
    Platform.select({
      ios: `maps:0,0?q=${encodedLabel}@${latitude},${longitude}`,
      android: `geo:0,0?q=${latitude},${longitude}(${encodedLabel})`,
    }) || `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;

  Linking.openURL(url).catch(() => {
    Linking.openURL(
      `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`
    ).catch((err) => console.warn('Could not open map URL:', err));
  });
}

export interface InboxNotificationItem {
  id: string;
  title: string;
  body: string;
  alertId?: string;
  readAt?: string | null;
  timestamp: string;
}

function getFirebaseMessaging(): any | null {
  try {
    // Supports both Firebase modular SDK (v27+) and legacy React Native Firebase export styles
    const mod = require('@react-native-firebase/messaging');
    if (typeof mod?.getMessaging === 'function') {
      return mod.getMessaging();
    }
    if (typeof mod?.default === 'function') {
      return mod.default();
    }
    if (typeof mod === 'function') {
      return mod();
    }
    return null;
  } catch {
    return null;
  }
}

export const notificationService = {
  async requestNotificationPermission(): Promise<boolean> {
    try {
      if (
        Platform.OS === 'android' &&
        Platform.Version >= 33 &&
        (PermissionsAndroid.PERMISSIONS as any).POST_NOTIFICATIONS
      ) {
        const res = await PermissionsAndroid.request(
          (PermissionsAndroid.PERMISSIONS as any).POST_NOTIFICATIONS
        );
        if (res !== PermissionsAndroid.RESULTS.GRANTED) {
          return false;
        }
      }

      const msg = getFirebaseMessaging();
      if (msg && typeof msg.requestPermission === 'function') {
        await msg.requestPermission();
      }
      return true;
    } catch {
      return false;
    }
  },

  async getFcmToken(): Promise<string | null> {
    try {
      const msg = getFirebaseMessaging();
      if (!msg) return null;
      if (typeof msg.registerDeviceForRemoteMessages === 'function') {
        await msg.registerDeviceForRemoteMessages();
      }
      const token = await msg.getToken();
      return typeof token === 'string' && token.trim() ? token.trim() : null;
    } catch (err) {
      console.warn('Could not obtain FCM token:', err);
      return null;
    }
  },

  subscribeToForegroundMessages(
    onRemoteMessage: (remoteMessage: any) => void
  ): () => void {
    try {
      const msg = getFirebaseMessaging();
      if (msg && typeof msg.onMessage === 'function') {
        return msg.onMessage(onRemoteMessage);
      }
    } catch {
      // Ignore if Firebase messaging unavailable
    }
    return () => {};
  },

  subscribeToTokenRefresh(onToken: (token: string) => void): () => void {
    try {
      const msg = getFirebaseMessaging();
      if (msg && typeof msg.onTokenRefresh === 'function') {
        return msg.onTokenRefresh(onToken);
      }
    } catch {
      // Ignore
    }
    return () => {};
  },

  subscribeToNotificationOpened(
    onRemoteMessage: (remoteMessage: any) => void
  ): () => void {
    try {
      const msg = getFirebaseMessaging();
      if (!msg) return () => {};

      let unsub = () => {};
      if (typeof msg.onNotificationOpenedApp === 'function') {
        unsub = msg.onNotificationOpenedApp((rm: any) => {
          if (rm) onRemoteMessage(rm);
        });
      }
      if (typeof msg.getInitialNotification === 'function') {
        msg.getInitialNotification().then((rm: any) => {
          if (rm) onRemoteMessage(rm);
        }).catch(() => {});
      }
      return unsub;
    } catch {
      return () => {};
    }
  },

  async registerDeviceToken(token: string): Promise<boolean> {
    await api.post(API_ENDPOINTS.NOTIFICATIONS.TOKEN, {
      fcmToken: token,
      deviceId: getClientDeviceId(),
    });
    return true;
  },

  async getNotifications(limit = 30): Promise<InboxNotificationItem[]> {
    const response = await api.get<{
      success: boolean;
      data: InboxNotificationItem[];
    }>(API_ENDPOINTS.NOTIFICATIONS.BASE, { params: { limit } });
    return response.data.data;
  },

  async markAsRead(id: string): Promise<void> {
    await api.patch(API_ENDPOINTS.NOTIFICATIONS.READ(id));
  },

  async markAllAsRead(): Promise<void> {
    await api.patch(API_ENDPOINTS.NOTIFICATIONS.READ_ALL);
  },

  startAmbulanceSiren(loop = true): void {
    try {
      const mod = NativeModules?.MotionSensorModule;
      if (mod && typeof mod.playAmbulanceSiren === 'function') {
        mod.playAmbulanceSiren(loop).catch(() => {});
      }
    } catch {
      // Ignore if native audio module unavailable
    }
  },

  stopAmbulanceSiren(): void {
    try {
      const mod = NativeModules?.MotionSensorModule;
      if (mod && typeof mod.stopAmbulanceSiren === 'function') {
        mod.stopAmbulanceSiren().catch(() => {});
      }
    } catch {
      // Ignore
    }
  },

  displayEmergencyNotification(payload: NotificationPayload): void {
    const stopAll = () => {
      notificationService.stopAmbulanceSiren();
      try {
        Vibration.cancel();
      } catch {
        // Ignore
      }
    };

    notificationService.startAmbulanceSiren(true);
    try {
      Vibration.vibrate([0, 800, 400, 800, 400, 800], false);
    } catch {
      // Ignore
    }

    const directLat =
      typeof payload.latitude === 'number' && Number.isFinite(payload.latitude)
        ? payload.latitude
        : null;
    const directLng =
      typeof payload.longitude === 'number' && Number.isFinite(payload.longitude)
        ? payload.longitude
        : null;
    const coords =
      directLat !== null && directLng !== null
        ? { latitude: directLat, longitude: directLng }
        : parseCoordsFromText(payload.location || payload.body);

    const locationLine = payload.location
      ? `\nLocation: ${payload.location}`
      : coords
      ? `\nLocation: ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`
      : '';

    const buttons: Array<{ text: string; onPress?: () => void }> = [];
    if (coords) {
      buttons.push({
        text: 'Open Map',
        onPress: () => {
          stopAll();
          openLocationInMaps(
            coords.latitude,
            coords.longitude,
            `${payload.data?.deviceName || 'Taavee'} Fall Location`
          );
        },
      });
    }
    buttons.push({ text: 'OK (Stop Siren)', onPress: stopAll });

    Alert.alert(
      `🚨 ${payload.title}`,
      `${payload.body}${locationLine}\n\nCheck connected device status immediately.`,
      buttons,
      { cancelable: true, onDismiss: stopAll }
    );
  },
};

export default notificationService;
