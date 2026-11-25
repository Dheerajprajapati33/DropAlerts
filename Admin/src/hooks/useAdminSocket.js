import { useEffect, useState, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { useQueryClient } from '@tanstack/react-query';
import { SOCKET_URL, getStoredToken } from '../api/client';

function playAlertTone() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(980, ctx.currentTime + 0.18);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore autoplay restriction errors
  }
}

export function useAdminSocket(enabled, soundEnabled) {
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);
  const [toasts, setToasts] = useState([]);
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback((toast) => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ id, ...toast }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 6000);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const token = getStoredToken();
    if (!token) return;

    const socket = io(SOCKET_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
    });

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));

    socket.on('fall:reported', (payload) => {
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      queryClient.invalidateQueries({ queryKey: ['mesh'] });
      if (soundRef.current) playAlertTone();
      pushToast({
        tone: 'danger',
        title: `Fall Detected (${payload?.severity || 'High'})`,
        message: `${payload?.deviceName || 'Device'}${
          payload?.impactForce ? ` • ${payload.impactForce}G` : ''
        }`,
      });
    });

    socket.on('alert:triggered', (payload) => {
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      if (soundRef.current && payload?.type !== 'system') playAlertTone();
      pushToast({
        tone: payload?.type === 'system' ? 'info' : 'danger',
        title: payload?.title || 'Emergency Alert',
        message: `Severity: ${payload?.severity || 'Critical'}`,
      });
    });

    socket.on('alert:updated', () => {
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
    });

    socket.on('nearby:broadcast', (payload) => {
      queryClient.invalidateQueries({ queryKey: ['mesh'] });
      pushToast({
        tone: 'info',
        title: '3km Bystander Mesh Broadcast',
        message: `Notified ${payload?.devicesNotified ?? 0} nearby device(s)`,
      });
    });

    socket.on('admin:audit', () => {
      queryClient.invalidateQueries({ queryKey: ['auditLogs'] });
    });

    return () => {
      socket.disconnect();
      setConnected(false);
    };
  }, [enabled, queryClient, pushToast]);

  return { connected, toasts, dismissToast };
}
