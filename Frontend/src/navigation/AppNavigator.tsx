import React, { useEffect, useState } from 'react';
import { View, StyleSheet, StatusBar, ActivityIndicator, Text } from 'react-native';
import { useAppDispatch, useAppSelector } from '../redux/hooks';
import { AuthNavigator } from './AuthNavigator';
import { MainNavigator } from './MainNavigator';
import { NearbyAlertModal } from '../components/NearbyAlertModal';
import { FallCountdownModal } from '../components/FallCountdownModal';
import { FallAlertLogo } from '../components/Icons';
import { useFallDetector } from '../hooks/useFallDetector';
import {
  initializeProximityNetwork,
  receiveIncomingNearbyAlert,
  setCurrentCoords,
} from '../redux/slices/nearbyAlertSlice';
import {
  addNotificationItem,
  fetchNotifications,
  registerFcmToken,
  setFcmToken,
} from '../redux/slices/notificationSlice';
import { clearAuth, setCredentials, fetchCurrentUser } from '../redux/slices/authSlice';
import {
  fetchDevices,
  generatePairCode,
  registerSelfDevice,
  resetDevices,
} from '../redux/slices/deviceSlice';
import { fetchAlerts, fetchEmergencyContacts, resetAlerts } from '../redux/slices/alertSlice';
import { fetchFallHistory, resetFalls, setSensitivity } from '../redux/slices/fallSlice';
import { setAuthToken, setUnauthorizedHandler } from '../services/api';
import authService from '../services/auth';
import notificationService from '../services/notifications';
import motionSensorService from '../services/motionSensor';
import nearbyAlertService from '../services/nearbyAlertService';
import { getClientDeviceId, initClientDeviceId } from '../services/deviceIdentity';
import { API_BASE_URL } from '../config/api.config';
import { NearbyAlert } from '../types/NearbyAlert';

export const AppNavigator: React.FC = () => {
  const dispatch = useAppDispatch();
  const isAuthenticated = useAppSelector((state) => state.auth.isAuthenticated);
  const user = useAppSelector((state) => state.auth.user);
  const authToken = useAppSelector((state) => state.auth.token);
  const fcmToken = useAppSelector((state) => state.notification.fcmToken);
  const hasLocationPermission = useAppSelector(
    (state) => state.nearbyAlert.hasLocationPermission
  );
  const [isRestoringSession, setIsRestoringSession] = useState(true);

  useFallDetector(isAuthenticated);

  useEffect(() => {
    let active = true;

    const safetyTimer = setTimeout(() => {
      if (active) {
        setIsRestoringSession(false);
      }
    }, 1200);

    const restoreSession = async () => {
      try {
        await initClientDeviceId();
        const savedSensitivity = await motionSensorService.getStoredSensitivity();
        if (active) {
          dispatch(setSensitivity(savedSensitivity));
        }
        const stored = await authService.getStoredSession();
        if (stored?.token && active) {
          setAuthToken(stored.token);
          if (stored.user) {
            dispatch(setCredentials({ user: stored.user, token: stored.token }));
          }
          dispatch(fetchCurrentUser());
        }
      } catch (err) {
        console.warn('Session restoration error:', err);
      } finally {
        if (active) {
          clearTimeout(safetyTimer);
          setIsRestoringSession(false);
        }
      }
    };

    restoreSession();

    return () => {
      active = false;
      clearTimeout(safetyTimer);
    };
  }, [dispatch]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      dispatch(clearAuth());
      dispatch(resetDevices());
      dispatch(resetAlerts());
      dispatch(resetFalls());
    });
    return () => setUnauthorizedHandler(null);
  }, [dispatch]);

  useEffect(() => {
    if (isRestoringSession) return;
    let active = true;

    const bootstrapMessagingAndProximity = async () => {
      try {
        await initClientDeviceId();
        await notificationService.requestNotificationPermission();
        const token = await notificationService.getFcmToken();
        if (!active) return;

        if (token) {
          dispatch(setFcmToken(token));
          dispatch(registerFcmToken(token));
        }
        await dispatch(initializeProximityNetwork(token));
      } catch (err) {
        console.warn('Bootstrap messaging/proximity warning:', err);
      }
    };

    bootstrapMessagingAndProximity();

    const handleIncomingPush = (remoteMessage: any, addToInbox: boolean) => {
      const data = remoteMessage?.data || {};
      const title =
        remoteMessage?.notification?.title || data.title || 'FallAlert Notification';
      const body =
        remoteMessage?.notification?.body || data.message || 'Emergency update received.';

      if (addToInbox) {
        dispatch(
          addNotificationItem({
            title,
            body,
            timestamp: 'Just now',
          })
        );
      }

      if (data.type === 'NEARBY_SOS') {
        const nearbyPayload: NearbyAlert = {
          id: String(data.id || `nearby_${Date.now()}`),
          incidentType: (data.incidentType as NearbyAlert['incidentType']) || 'fall',
          title,
          message: body,
          latitude: Number(data.latitude) || 28.6139,
          longitude: Number(data.longitude) || 77.209,
          distanceMeters: Number(data.distanceMeters) || 50,
          approxLocation: data.approxLocation || 'Within ~3km (Near your vicinity)',
          timestamp: data.timestamp || 'Just now',
          isPaired: false,
          ...(data.impactG ? { impactG: Number(data.impactG) } : {}),
        };
        dispatch(receiveIncomingNearbyAlert(nearbyPayload));
        return;
      }

      if (data.type === 'FALL_ALERT' || data.type === 'EMERGENCY_SOS') {
        dispatch(fetchAlerts());
        const latNum = data.latitude !== undefined ? Number(data.latitude) : NaN;
        const lngNum = data.longitude !== undefined ? Number(data.longitude) : NaN;
        notificationService.displayEmergencyNotification({
          title,
          body,
          location: data.location,
          latitude: Number.isFinite(latNum) ? latNum : null,
          longitude: Number.isFinite(lngNum) ? lngNum : null,
          data,
        });
      } else if (data.type === 'FALL_CANCELLED' || data.type === 'ALERT_CANCELLED') {
        notificationService.stopAmbulanceSiren();
        dispatch(fetchAlerts());
      }
    };

    const unsubscribeMessage = notificationService.subscribeToForegroundMessages(
      (remoteMessage) => handleIncomingPush(remoteMessage, true)
    );

    const unsubscribeOpened = notificationService.subscribeToNotificationOpened(
      (remoteMessage) => handleIncomingPush(remoteMessage, false)
    );

    const unsubscribeRefresh = notificationService.subscribeToTokenRefresh((newToken) => {
      dispatch(setFcmToken(newToken));
      dispatch(registerFcmToken(newToken));
    });

    return () => {
      active = false;
      unsubscribeMessage();
      unsubscribeOpened();
      unsubscribeRefresh();
    };
  }, [dispatch, isRestoringSession]);

  useEffect(() => {
    if (isRestoringSession || !hasLocationPermission) return;
    const stopLocationWatch = nearbyAlertService.watchLocation((coords) => {
      dispatch(setCurrentCoords(coords));
    });
    return () => {
      stopLocationWatch();
    };
  }, [dispatch, isRestoringSession, hasLocationPermission]);

  useEffect(() => {
    if (!isAuthenticated || !user) return;

    let cancelled = false;
    const deviceName = `${user.name || 'My'}'s Phone`;

    const bootstrapSession = async () => {
      await initClientDeviceId();
      const currentToken = fcmToken || (await notificationService.getFcmToken());
      if (currentToken && !fcmToken) {
        dispatch(setFcmToken(currentToken));
      }
      try {
        await dispatch(registerSelfDevice({ name: deviceName, fcmToken: currentToken })).unwrap();
      } catch {
        // Keep loading remaining session resources even if self registration retries later
      }
      if (cancelled) return;

      motionSensorService.syncNativeConfig({
        authToken,
        deviceId: getClientDeviceId(),
        deviceName,
        apiBaseUrl: API_BASE_URL,
      });

      if (currentToken) {
        dispatch(registerFcmToken(currentToken));
      }
      dispatch(generatePairCode(deviceName));
      dispatch(fetchDevices());
      dispatch(fetchAlerts());
      dispatch(fetchFallHistory());
      dispatch(fetchEmergencyContacts());
      dispatch(fetchNotifications());
    };

    bootstrapSession();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, user?.id, user?.name, authToken, fcmToken, dispatch]);

  if (isRestoringSession) {
    return (
      <View style={[styles.container, styles.splashContainer]}>
        <StatusBar barStyle="light-content" />
        <FallAlertLogo size={76} />
        <Text style={styles.splashTitle}>Taavee</Text>
        <Text style={styles.splashSubtitle}>Always-On Fall Protection</Text>
        <ActivityIndicator size="large" color="#3B82F6" style={styles.splashLoader} />
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" />
      {isAuthenticated ? <MainNavigator /> : <AuthNavigator />}
      <NearbyAlertModal />
      <FallCountdownModal />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#070B14',
  },
  splashContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  splashTitle: {
    fontSize: 32,
    fontWeight: '800',
    color: '#FFFFFF',
    marginTop: 18,
    letterSpacing: 0.5,
  },
  splashSubtitle: {
    fontSize: 14,
    color: '#94A3B8',
    marginTop: 6,
    letterSpacing: 0.2,
  },
  splashLoader: {
    marginTop: 28,
  },
});

export default AppNavigator;
