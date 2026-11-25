import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { X, Send, CheckCircle2, AlertTriangle, RefreshCw } from 'lucide-react';
import {
  fetchIncidentDetail,
  resendIncidentPush,
  updateIncidentStatus,
} from '../../api/adminApi';
import { SeverityBadge, StatusBadge } from '../ui/Badges';

export default function IncidentDrawer({ incidentId, onClose }) {
  const queryClient = useQueryClient();
  const [notes, setNotes] = useState('');
  const [feedback, setFeedback] = useState(null);

  const { data: incident, isLoading } = useQuery({
    queryKey: ['incident', incidentId],
    queryFn: () => fetchIncidentDetail(incidentId),
    enabled: Boolean(incidentId),
  });

  const statusMutation = useMutation({
    mutationFn: ({ status }) => updateIncidentStatus(incidentId, { status, notes }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['incident', incidentId] });
      queryClient.invalidateQueries({ queryKey: ['incidents'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
      setFeedback('Incident status updated.');
      setNotes('');
    },
  });

  const resendMutation = useMutation({
    mutationFn: () => resendIncidentPush(incidentId),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['incident', incidentId] });
      const sent = (res.delivery || []).filter((d) => d.status === 'sent').length;
      setFeedback(`Re-dispatched push to ${sent} device(s).`);
    },
  });

  if (!incidentId) return null;

  const sensor = incident?.fallEvent?.sensorData;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-900/40 backdrop-blur-[1px]">
      <div className="w-full max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">Incident Inspector</h2>
            <p className="text-xs text-slate-500">ID: {incidentId}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {isLoading ? (
            <p className="text-sm text-slate-500">Loading telemetry & delivery details...</p>
          ) : !incident ? (
            <p className="text-sm text-rose-600">Incident not found.</p>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <SeverityBadge severity={incident.severity} />
                <StatusBadge status={incident.status} />
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 uppercase font-medium">
                  {incident.type}
                </span>
                {incident.impactG !== null && (
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 font-semibold">
                    Impact: {incident.impactG}G
                  </span>
                )}
              </div>

              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2 text-sm">
                <p className="font-semibold text-slate-900">{incident.title}</p>
                <p className="text-slate-600">{incident.message || 'No message provided'}</p>
                <div className="grid grid-cols-2 gap-2 pt-2 text-xs text-slate-600">
                  <div>
                    <span className="text-slate-400 block">Owner</span>
                    <strong className="text-slate-800">{incident.owner?.name || 'User'}</strong>
                    <div className="truncate">{incident.owner?.email}</div>
                  </div>
                  <div>
                    <span className="text-slate-400 block">Device</span>
                    <strong className="text-slate-800">{incident.deviceName}</strong>
                    <div>{new Date(incident.timestamp).toLocaleString()}</div>
                  </div>
                </div>
                {incident.location && (
                  <p className="text-xs text-slate-600 pt-1">
                    <strong>Location:</strong> {incident.location}
                  </p>
                )}
              </div>

              {sensor && (
                <div className="space-y-3">
                  <h3 className="text-sm font-semibold text-slate-900">5-Stage Fall Sensor Telemetry</h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="p-3 rounded-lg border border-slate-200">
                      <p className="text-[11px] text-slate-500">Peak Impact</p>
                      <p className="text-base font-bold text-slate-900">
                        {sensor.peakImpactG ?? incident.fallEvent?.impactForce ?? '-'} G
                      </p>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200">
                      <p className="text-[11px] text-slate-500">Free Fall Duration</p>
                      <p className="text-base font-bold text-slate-900">
                        {sensor.freeFallDurationMs ?? '-'} ms
                      </p>
                    </div>
                    <div className="p-3 rounded-lg border border-slate-200">
                      <p className="text-[11px] text-slate-500">Post-Impact Stillness</p>
                      <p className="text-base font-bold text-slate-900">
                        {sensor.postImpactStillnessMs ?? '-'} ms
                      </p>
                    </div>
                    {sensor.accelerometer && (
                      <div className="p-3 rounded-lg border border-slate-200 col-span-2 sm:col-span-3">
                        <p className="text-[11px] text-slate-500 mb-1">Accelerometer Vector (Magnitude: {sensor.accelerometer.magnitude})</p>
                        <p className="text-xs font-mono text-slate-700">
                          x: {sensor.accelerometer.x} | y: {sensor.accelerometer.y} | z: {sensor.accelerometer.z}
                        </p>
                      </div>
                    )}
                  </div>
                  {Array.isArray(sensor.stagesCompleted) && sensor.stagesCompleted.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {sensor.stagesCompleted.map((stage) => (
                        <span
                          key={stage}
                          className="text-[11px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-medium"
                        >
                          {stage}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-900">
                    FCM Delivery Log ({incident.delivery?.length || 0})
                  </h3>
                  <button
                    type="button"
                    disabled={resendMutation.isPending}
                    onClick={() => resendMutation.mutate()}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 hover:text-indigo-700"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${resendMutation.isPending ? 'animate-spin' : ''}`} />
                    Re-send Push
                  </button>
                </div>
                {incident.delivery?.length ? (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
                    {incident.delivery.map((d, idx) => (
                      <div key={idx} className="px-3.5 py-2.5 flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">
                          {d.device?.name || d.device?.id || 'Recipient Device'}
                        </span>
                        <StatusBadge status={d.status} />
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-slate-500">No paired device deliveries recorded.</p>
                )}
              </div>

              <div className="space-y-3 border-t border-slate-200 pt-4">
                <h3 className="text-sm font-semibold text-slate-900">Operator Triage Action</h3>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Optional operator notes (e.g., Called user, confirmed safe)..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={statusMutation.isPending}
                    onClick={() => statusMutation.mutate({ status: 'acknowledged' })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    Acknowledge
                  </button>
                  <button
                    type="button"
                    disabled={statusMutation.isPending}
                    onClick={() => statusMutation.mutate({ status: 'resolved' })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Resolve Incident
                  </button>
                  <button
                    type="button"
                    disabled={statusMutation.isPending}
                    onClick={() => statusMutation.mutate({ status: 'cancelled' })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    Mark False Alarm
                  </button>
                </div>
                {feedback && <p className="text-xs font-medium text-emerald-600">{feedback}</p>}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
