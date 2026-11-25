import { MapContainer, TileLayer, CircleMarker, Circle, Popup } from 'react-leaflet';
import { MapPin } from 'lucide-react';

export default function MeshMap({ nodes = [], incidents = [], height = '420px' }) {
  const firstPoint =
    incidents[0]?.coords
      ? [incidents[0].coords.lat, incidents[0].coords.lng]
      : nodes[0]
      ? [nodes[0].lat, nodes[0].lng]
      : null;

  if (!firstPoint) {
    return (
      <div
        style={{ height }}
        className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 flex flex-col items-center justify-center text-center px-4"
      >
        <MapPin className="w-7 h-7 text-slate-400 mb-2" />
        <p className="text-sm font-medium text-slate-700">No live location data in database</p>
        <p className="text-xs text-slate-500 mt-1">
          Map will display real bystander nodes and GPS alerts once devices sync location.
        </p>
      </div>
    );
  }

  return (
    <div style={{ height }} className="w-full rounded-xl overflow-hidden border border-slate-200">
      <MapContainer center={firstPoint} zoom={13} className="w-full h-full">
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        {nodes.map((node) => (
          <CircleMarker
            key={node.id}
            center={[node.lat, node.lng]}
            radius={7}
            pathOptions={{ color: '#2563eb', fillColor: '#3b82f6', fillOpacity: 0.75 }}
          >
            <Popup>
              <div className="text-xs space-y-1">
                <p className="font-semibold">Bystander Node</p>
                <p>{node.user?.name || 'Anonymous Mesh Node'}</p>
                <p className="text-slate-500">
                  Radius: {node.radiusPreferenceMeters || 3000}m
                </p>
              </div>
            </Popup>
          </CircleMarker>
        ))}

        {incidents.map((inc) => (
          <div key={inc.id}>
            <Circle
              center={[inc.coords.lat, inc.coords.lng]}
              radius={3000}
              pathOptions={{ color: '#e11d48', fillColor: '#fb7185', fillOpacity: 0.12 }}
            />
            <CircleMarker
              center={[inc.coords.lat, inc.coords.lng]}
              radius={9}
              pathOptions={{ color: '#9f1239', fillColor: '#e11d48', fillOpacity: 0.95 }}
            >
              <Popup>
                <div className="text-xs space-y-1">
                  <p className="font-semibold text-rose-700">{inc.title}</p>
                  <p>
                    {inc.ownerName} • {inc.deviceName}
                  </p>
                  <p>
                    Severity: <strong>{inc.severity}</strong> ({inc.status})
                  </p>
                </div>
              </Popup>
            </CircleMarker>
          </div>
        ))}
      </MapContainer>
    </div>
  );
}
