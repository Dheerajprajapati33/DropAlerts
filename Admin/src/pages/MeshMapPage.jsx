import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { fetchMeshSnapshot } from '../api/adminApi';
import MeshMap from '../components/map/MeshMap';
import { SeverityBadge, StatusBadge } from '../components/ui/Badges';

export default function MeshMapPage() {
  const { data, isLoading, refetch, isFetching } = useQuery({
    queryKey: ['mesh'],
    queryFn: fetchMeshSnapshot,
    refetchInterval: 20000,
  });

  const nodes = data?.nodes || [];
  const incidents = data?.incidents || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900">3km Bystander Mesh Live Map</h2>
          <p className="text-xs text-slate-500">
            Real-time GeoJSON 2dsphere presence nodes (blue) and geo-located alerts with 3km broadcast rings (red)
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
          Refresh Mesh
        </button>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm">
        {isLoading ? (
          <div className="h-[480px] flex items-center justify-center text-sm text-slate-500">
            Loading mesh coordinates...
          </div>
        ) : (
          <MeshMap nodes={nodes} incidents={incidents} height="480px" />
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            Active Bystander Nodes ({nodes.length})
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {nodes.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">No active presence nodes synced.</p>
            ) : (
              nodes.map((n) => (
                <div key={n.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium text-slate-800">{n.user?.name || 'Guest Node'}</p>
                    <p className="text-slate-500 font-mono">
                      {n.lat.toFixed(4)}, {n.lng.toFixed(4)}
                    </p>
                  </div>
                  <span className="text-slate-500">
                    {new Date(n.lastSyncedAt).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 font-semibold text-sm text-slate-900">
            Geo-Located Incidents (Last 24h: {incidents.length})
          </div>
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {incidents.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">No geo-located incidents in the last 24h.</p>
            ) : (
              incidents.map((inc) => (
                <div key={inc.id} className="px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div>
                    <p className="font-medium text-slate-800">{inc.title}</p>
                    <p className="text-slate-500">
                      {inc.ownerName} • {inc.coords.lat.toFixed(4)}, {inc.coords.lng.toFixed(4)}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <SeverityBadge severity={inc.severity} />
                    <StatusBadge status={inc.status} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
