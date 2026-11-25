import { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Activity, Database, Flame, Send } from 'lucide-react';
import { fetchSystemHealth, sendSystemBroadcast } from '../api/adminApi';

export default function PushHealthPage() {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [severity, setSeverity] = useState('Medium');
  const [userId, setUserId] = useState('');
  const [broadcastResult, setBroadcastResult] = useState(null);

  const { data: health, isLoading } = useQuery({
    queryKey: ['systemHealth'],
    queryFn: fetchSystemHealth,
    refetchInterval: 30000,
  });

  const broadcastMutation = useMutation({
    mutationFn: () =>
      sendSystemBroadcast({
        title,
        message,
        severity,
        ...(userId.trim() ? { userId: userId.trim() } : {}),
      }),
    onSuccess: (res) => {
      setBroadcastResult(res);
      setTitle('');
      setMessage('');
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900">Push Diagnostics & System Health</h2>
        <p className="text-xs text-slate-500">
          Monitor Firebase Cloud Messaging (FCM), MongoDB status, and send system-wide announcements
        </p>
      </div>

      {isLoading ? (
        <p className="text-sm text-slate-500">Checking backend health...</p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500">
              <Database className="w-4 h-4 text-emerald-600" /> MongoDB Status
            </div>
            <p className="mt-2 text-xl font-bold capitalize text-slate-900">
              {health?.database || 'unknown'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Uptime: {health?.uptimeSeconds ?? 0}s • RSS: {health?.memoryMb?.rss ?? 0} MB
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500">
              <Flame className="w-4 h-4 text-orange-500" /> Firebase Admin FCM
            </div>
            <p className="mt-2 text-xl font-bold text-slate-900">
              {health?.firebaseConfigured ? 'Connected' : 'Not Configured'}
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {health?.firebaseConfigured
                ? 'Ready for FALL_ALERT & NEARBY_SOS'
                : 'Add FIREBASE_* vars to Backend/.env'}
            </p>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-slate-500">
              <Activity className="w-4 h-4 text-indigo-600" /> TTL & Offline Policy
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-800">
              Device Offline: {health?.config?.deviceOfflineMinutes}m
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Mesh TTL: {health?.config?.nearbyTtlMinutes}m • Pair Code: {health?.config?.pairCodeTtlMinutes}m
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <h3 className="text-base font-semibold text-slate-900">Send System Broadcast</h3>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              broadcastMutation.mutate();
            }}
            className="space-y-3"
          >
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Broadcast title (e.g., Scheduled Maintenance)"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <textarea
              rows={3}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Message sent via FCM & stored as system Alert..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="grid grid-cols-2 gap-3">
              <select
                value={severity}
                onChange={(e) => setSeverity(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
                <option value="Critical">Critical</option>
              </select>
              <input
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="Optional User ID (blank = all online)"
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={broadcastMutation.isPending}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              {broadcastMutation.isPending ? 'Dispatching...' : 'Dispatch System Push'}
            </button>
          </form>

          {broadcastResult && (
            <p className="text-xs text-emerald-700 font-medium">
              Broadcast queued: {broadcastResult.sentCount} sent / {broadcastResult.recipientCount} targeted ({broadcastResult.failedCount} failed).
            </p>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200">
            <h3 className="text-base font-semibold text-slate-900">Recent Failed FCM Deliveries</h3>
          </div>
          <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
            {!health?.recentFailures?.length ? (
              <p className="p-5 text-xs text-slate-500">No failed FCM deliveries recorded.</p>
            ) : (
              health.recentFailures.map((f) => (
                <div key={f.alertId} className="px-5 py-3 text-xs space-y-1">
                  <div className="flex justify-between font-medium text-slate-800">
                    <span>{f.title}</span>
                    <span className="text-slate-400">
                      {new Date(f.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-rose-600">
                    Failed devices:{' '}
                    {f.failedDeliveries.map((d) => d.deviceName).join(', ')}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
