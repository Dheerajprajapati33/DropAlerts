/**
 * @format
 */

import '@react-native-firebase/app';
import { AppRegistry } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

try {
  const mod = require('@react-native-firebase/messaging');
  const getMessaging = mod?.getMessaging || mod?.default || (typeof mod === 'function' ? mod : null);
  const msg = typeof getMessaging === 'function' ? getMessaging() : null;
  if (msg && typeof msg.setBackgroundMessageHandler === 'function') {
    msg.setBackgroundMessageHandler(async (remoteMessage) => {
      console.log('Background FCM message received:', remoteMessage?.data?.type || remoteMessage?.messageId);
    });
  }
} catch {
  // Ignore if Firebase messaging native module is unavailable in test environment
}

AppRegistry.registerComponent(appName, () => App);
