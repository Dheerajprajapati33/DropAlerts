import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Battery, Link2Off, Search, Wifi, WifiOff } from 'lucide-react';
import { fetchDevices, fetchPairings, revokePairing } from '../api/adminApi';
import { Pagination } from '../components/ui/Badges';

export default function DevicesPairingsPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState('devices');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [onlineFilter, setOnlineFilter] = useState('');

  const { data: devicesRes, isLoading: loadingDevices } = useQuery({
    queryKey: ['devices', { page, search, onlineFilter }],
    queryFn: () =>
      fetchDevices({
        page,
        limit: 20,
        ...(search ? { search } : {}),
        ...(onlineFilter ? { isOnline: onlineFilter } : {}),
      }),
    enabled: tab === 'devices',
  });

  const { data: pairingsRes, isLoading: loadingPairings } = useQuery({
    queryKey: ['pairings'],
    queryFn: () => fetchPairings(false),
    enabled: tab === 'pairings',
  });

  const revokeMutation = useMutation({
    mutationFn: (id) => revokePairing(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pairings'] });
    },
  });

  const devices = devicesRes?.data || [];
  const pairings = pairingsRes?.pairings || [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Devices & Pairings Monitor</h2>
          <p className="text-xs text-slate-500">
            Track Android sensors, battery health, fall-detection sensitivity, and QR/code pairings
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-200/70 p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('devices')}
            className={`px-3.5 py-1.5 rounded-md transition-colors ${
              tab === 'devices' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Devices Fleet
          </button>
          <button
            type="button"
            onClick={() => setTab('pairings')}
            className={`px-3.5 py-1.5 rounded-md transition-colors ${
              tab === 'pairings' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
            }`}
          >
            Active Pairings
          </button>
        </div>
      </div>

      {tab === 'devices' ? (
        <>
          <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search device name, deviceId, or model..."
                className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <select
              value={onlineFilter}
              onChange={(e) => {
                setOnlineFilter(e.target.value);
                setPage(1);
              }}
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
            >
              <option value="">All States</option>
              <option value="true">Online Only</option>
              <option value="false">Offline Only</option>
            </select>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3 font-medium">Device</th>
                    <th className="px-4 py-3 font-medium">Owner</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Battery</th>
                    <th className="px-4 py-3 font-medium">Sensitivity</th>
                    <th className="px-4 py-3 font-medium">FCM Token</th>
                    <th className="px-4 py-3 font-medium">Last Seen</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loadingDevices ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500 text-xs">
                        Loading devices...
                      </td>
                    </tr>
                  ) : devices.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-slate-500 text-xs">
                        No devices registered yet.
                      </td>
                    </tr>
                  ) : (
                    devices.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-900">{d.name}</p>
                          <p className="text-xs text-slate-500 font-mono">
                            {d.type} • {d.deviceId}
                          </p>
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-medium text-slate-800">{d.owner?.name || 'Unknown'}</p>
                          <p className="text-slate-500">{d.owner?.email}</p>
                        </td>
                        <td className="px-4 py-3">
                          {d.isOnline ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700">
                              <Wifi className="w-3 h-3" /> Online
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-600">
                              <WifiOff className="w-3 h-3" /> Offline
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-slate-700">
                          <span className="inline-flex items-center gap-1">
                            <Battery className="w-3.5 h-3.5 text-slate-400" />
                            {d.batteryLevel !== undefined && d.batteryLevel !== null
                              ? `${d.batteryLevel}%`
                              : '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs capitalize text-slate-700">
                          {d.settings?.sensitivity || 'medium'}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {d.hasFcmToken ? (
                            <span className="text-emerald-600 font-medium">Registered</span>
                          ) : (
                            <span className="text-amber-600 font-medium">Missing</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-500">
                          {d.lastSeenAt ? new Date(d.lastSeenAt).toLocaleString() : d.lastActive}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
            <Pagination pagination={devicesRes?.pagination} onPageChange={setPage} />
          </div>
        </>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between text-xs text-slate-600">
            <span>Active Pairings: <strong>{pairings.length}</strong></span>
            <span>Pending Pair Codes: <strong>{pairingsRes?.activePairCodes ?? 0}</strong></span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Device A</th>
                  <th className="px-4 py-3 font-medium">Device B</th>
                  <th className="px-4 py-3 font-medium">Paired At</th>
                  <th className="px-4 py-3 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loadingPairings ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500 text-xs">
                      Loading pairings...
                    </td>
                  </tr>
                ) : pairings.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-500 text-xs">
                      No active pairings found.
                    </td>
                  </tr>
                ) : (
                  pairings.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 text-xs">
                        <p className="font-semibold text-slate-900">{p.deviceA?.name || 'Deleted'}</p>
                        <p className="text-slate-500">{p.deviceA?.owner?.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p className="font-semibold text-slate-900">{p.deviceB?.name || 'Deleted'}</p>
                        <p className="text-slate-500">{p.deviceB?.owner?.email}</p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {new Date(p.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={revokeMutation.isPending}
                          onClick={() => revokeMutation.mutate(p.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 hover:bg-rose-100 text-xs font-medium"
                        >
                          <Link2Off className="w-3.5 h-3.5" /> Revoke
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
