import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BellRing, Smartphone, Radio, Send, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { fetchMeshSnapshot, fetchOverview } from '../api/adminApi';
import { KpiCard, SeverityBadge, StatusBadge } from '../components/ui/Badges';
import MeshMap from '../components/map/MeshMap';
import IncidentDrawer from '../components/incidents/IncidentDrawer';

export default function DashboardPage() {
  const [selectedIncidentId, setSelectedIncidentId] = useState(null);

  const { data: overview, isLoading } = useQuery({
    queryKey: ['overview'],
    queryFn: fetchOverview,
    refetchInterval: 30000,
  });

  const { data: mesh } = useQuery({
    queryKey: ['mesh'],
    queryFn: fetchMeshSnapshot,
    refetchInterval: 30000,
  });

  if (isLoading) {
    return <div className="text-sm text-slate-500">Loading DropAlert command center...</div>;
  }

  const kpis = overview?.kpis || {};
  const trends = overview?.trends || [];
  const recent = overview?.recentIncidents || [];
  const hasTrendActivity = trends.some(
    (d) => (d.falls || 0) + (d.emergencies || 0) + (d.cancelled || 0) > 0
  );

  return (
    <div className="space-y-6">
      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          icon={BellRing}
          accent="rose"
          label="Active Fall / SOS Alerts"
          value={`${kpis.activeAlerts ?? 0} Active`}
          sublabel={`${kpis.totalFalls ?? 0} total falls`}
        />
        <KpiCard
          icon={Smartphone}
          accent="emerald"
          label="Online Devices"
          value={`${kpis.onlineDevices ?? 0} / ${kpis.totalDevices ?? 0}`}
          sublabel={`${kpis.totalUsers ?? 0} users`}
        />
        <KpiCard
          icon={Radio}
          accent="blue"
          label="3km Mesh Nodes"
          value={`${kpis.activeMeshNodes ?? 0} Active`}
          sublabel="2dsphere geo mesh"
        />
        <KpiCard
          icon={Send}
          accent="indigo"
          label="FCM Delivery Rate"
          value={
            kpis.fcmDeliveryRate !== null && kpis.fcmDeliveryRate !== undefined
              ? `${kpis.fcmDeliveryRate}%`
              : '—'
          }
          sublabel={
            kpis.firebaseConfigured
              ? `${kpis.fcmCounts?.sent ?? 0} sent • ${kpis.fcmCounts?.failed ?? 0} failed`
              : 'FCM Disabled'
          }
        />
      </div>

      {/* Middle Row: Live Incident Feed + 3km Mesh Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200/80 shadow-sm overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Live Incident & Fall Feed</h2>
              <p className="text-xs text-slate-500">Click any row to inspect sensor telemetry & resolve</p>
            </div>
            <Link
              to="/incidents"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              View all <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <div className="overflow-x-auto flex-1">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">User / Device</th>
                  <th className="px-4 py-3 font-medium">Severity</th>
                  <th className="px-4 py-3 font-medium">Impact</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recent.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-8 text-center text-slate-500 text-xs">
                      No incidents recorded yet.
                    </td>
                  </tr>
                ) : (
                  recent.map((inc) => (
                    <tr
                      key={inc.id}
                      onClick={() => setSelectedIncidentId(inc.id)}
                      className="hover:bg-slate-50 cursor-pointer transition-colors"
                    >
                      <td className="px-4 py-3">
                        <p className="font-medium text-slate-900">{inc.owner?.name || 'User'}</p>
                        <p className="text-xs text-slate-500">{inc.deviceName}</p>
                      </td>
                      <td className="px-4 py-3">
                        <SeverityBadge severity={inc.severity} />
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-700">
                        {inc.impactG !== null ? `${inc.impactG}G` : '-'}
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={inc.status} />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedIncidentId(inc.id);
                          }}
                          className="px-2.5 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200/80 shadow-sm p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">3km Bystander Mesh Map</h2>
              <p className="text-xs text-slate-500">
                {mesh?.activeCount ?? 0} active nodes • {mesh?.incidents?.length ?? 0} geo incidents (24h)
              </p>
            </div>
            <Link
              to="/mesh"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Expand <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
          <MeshMap
            nodes={mesh?.nodes || []}
            incidents={mesh?.incidents || []}
            height="320px"
          />
        </div>
      </div>

      {/* Bottom Row: 7-Day Alert Trend Chart */}
      <div className="bg-white rounded-xl border border-slate-200/80 shadow-sm p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">7-Day Incident & False Alarm Trends</h2>
            <p className="text-xs text-slate-500">Daily falls, emergency SOS broadcasts, and cancelled alerts</p>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-indigo-500" /> Falls
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Emergency SOS
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-slate-400" /> Cancelled
            </span>
          </div>
        </div>

        <div className="h-64 w-full">
          {!hasTrendActivity ? (
            <div className="h-full rounded-lg border border-dashed border-slate-200 bg-slate-50 flex items-center justify-center text-xs text-slate-500">
              No fall or SOS events recorded in the last 7 days.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trends}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 12 }} stroke="#94a3b8" />
                <YAxis allowDecimals={false} tick={{ fontSize: 12 }} stroke="#94a3b8" />
                <Tooltip />
                <Area type="monotone" dataKey="falls" stroke="#6366f1" fill="#e0e7ff" strokeWidth={2} />
                <Area type="monotone" dataKey="emergencies" stroke="#e11d48" fill="#ffe4e6" strokeWidth={2} />
                <Area type="monotone" dataKey="cancelled" stroke="#94a3b8" fill="#f1f5f9" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </div>

      <IncidentDrawer
        incidentId={selectedIncidentId}
        onClose={() => setSelectedIncidentId(null)}
      />
    </div>
  );
}
