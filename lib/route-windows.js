// Bounded geographic search windows, not ETA estimates. The full route and Google's
// two-leg routing summaries still determine timing/detour for every candidate.
const WINDOW_COUNT = 4;
const LONG_TRIP_MINUTES = 18 * 60;
const MIN_BREAK_TARGETS = 8;

function decodePolyline(encoded) {
  if (typeof encoded !== 'string' || !encoded.length) return null;
  const points = [];
  let index = 0, lat = 0, lng = 0;
  function readDelta() {
    let result = 0, shift = 0;
    while (index < encoded.length && shift <= 30) {
      const c = encoded.charCodeAt(index++) - 63;
      if (c < 0 || c > 63) return null;
      result += (c & 31) * 2 ** shift;
      if (c < 32) return result % 2 ? -(result + 1) / 2 : result / 2;
      shift += 5;
    }
    return null;
  }
  while (index < encoded.length) {
    const dLat = readDelta(), dLng = readDelta();
    if (dLat === null || dLng === null) return null;
    lat += dLat; lng += dLng;
    const latitude = lat / 1e5, longitude = lng / 1e5;
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
    points.push({ latitude, longitude });
  }
  return points.length >= 2 ? points : null;
}

function distance(a, b) {
  const radians = Math.PI / 180;
  const dLat = (b.latitude - a.latitude) * radians;
  const dLng = (b.longitude - a.longitude) * radians;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.latitude * radians) * Math.cos(b.latitude * radians) * Math.sin(dLng / 2) ** 2;
  return 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))));
}

function interpolate(a, b, fraction) {
  return { latitude: a.latitude + (b.latitude - a.latitude) * fraction, longitude: a.longitude + (b.longitude - a.longitude) * fraction };
}

function geographicWindows(encoded) {
  const points = decodePolyline(encoded);
  if (!points) return [];
  const cumulative = [0];
  for (let i = 1; i < points.length; i++) {
    // Avoid ambiguous rectangles across the international date line.
    if (Math.abs(points[i].longitude - points[i - 1].longitude) > 180) return [];
    cumulative.push(cumulative[i - 1] + distance(points[i - 1], points[i]));
  }
  const total = cumulative.at(-1);
  if (!Number.isFinite(total) || total <= 0) return [];
  let cursor = 1;
  const pointAt = value => {
    while (cursor < cumulative.length - 1 && cumulative[cursor] < value) cursor++;
    const span = cumulative[cursor] - cumulative[cursor - 1];
    return span ? interpolate(points[cursor - 1], points[cursor], Math.max(0, Math.min(1, (value - cumulative[cursor - 1]) / span))) : points[cursor];
  };
  const windows = [];
  let first = points[0], pointIndex = 1;
  for (let i = 0; i < WINDOW_COUNT; i++) {
    const end = total * (i + 1) / WINDOW_COUNT;
    const last = pointAt(end);
    let minLat = Math.min(first.latitude, last.latitude), maxLat = Math.max(first.latitude, last.latitude);
    let minLng = Math.min(first.longitude, last.longitude), maxLng = Math.max(first.longitude, last.longitude);
    while (pointIndex < points.length && cumulative[pointIndex] <= end) {
      const { latitude, longitude } = points[pointIndex++];
      minLat = Math.min(minLat, latitude); maxLat = Math.max(maxLat, latitude);
      minLng = Math.min(minLng, longitude); maxLng = Math.max(maxLng, longitude);
    }
    // A modest margin includes exits alongside the polyline. Routing-summary
    // checks still reject candidates that don't actually fit the trip.
    const low = { latitude: Math.max(-90, minLat - .25), longitude: Math.max(-180, minLng - .25) };
    const high = { latitude: Math.min(90, maxLat + .25), longitude: Math.min(180, maxLng + .25) };
    if (high.longitude - low.longitude > 180) return [];
    windows.push({ rectangle: { low, high } });
    first = last;
  }
  return windows;
}

function regionalQueries(encoded, durationMinutes, targetCount) {
  if (durationMinutes < LONG_TRIP_MINUTES || targetCount < MIN_BREAK_TARGETS) return [];
  // Four extra, not one query for each break. Alternate complementary categories
  // while the four original full-route categories remain in place.
  return geographicWindows(encoded).map((locationRestriction, i) => ({ textQuery: i % 2 ? 'park' : 'rest area', locationRestriction }));
}

module.exports = { regionalQueries, geographicWindows, decodePolyline };
