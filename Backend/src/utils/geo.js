/**
 * Extracts validated latitude/longitude from a free-form location string
 * (e.g., "28.61390, 77.20900 (Impact force: 3.8G)").
 */
export function parseCoordsFromLocation(location) {
  if (typeof location !== 'string') return null;
  const match = location.match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (
    !Number.isFinite(lat) ||
    lat < -90 ||
    lat > 90 ||
    !Number.isFinite(lng) ||
    lng < -180 ||
    lng > 180
  ) {
    return null;
  }
  return { lat, lng };
}
