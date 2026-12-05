const NATIVE_ORIGINS = new Set(['capacitor://localhost', 'http://localhost']);
const TYPES = ['park', 'dog_park', 'national_park', 'state_park', 'rest_stop'];
const PARKING_LABELS = {
  freeParkingLot: 'Free parking lot', paidParkingLot: 'Paid parking lot',
  freeStreetParking: 'Free street parking', paidStreetParking: 'Paid street parking',
  freeGarageParking: 'Free parking garage', paidGarageParking: 'Paid parking garage',
  valetParking: 'Valet parking'
};
const FIELDS = ['id', 'displayName', 'formattedAddress', 'businessStatus',
  'currentOpeningHours.openNow', 'dogsAllowed', 'parkingOptions'];

function validCoordinates(point) {
  return Number.isFinite(point?.latitude) && Math.abs(point.latitude) <= 90
    && Number.isFinite(point?.longitude) && Math.abs(point.longitude) <= 180;
}

async function geocode(address, key, signal) {
  const url = new URL('https://maps.googleapis.com/maps/api/geocode/json');
  url.searchParams.set('address', address);
  url.searchParams.set('key', key);
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error('Geocoding failed');
  const data = await response.json();
  if (data.status === 'ZERO_RESULTS') return null;
  if (data.status !== 'OK') throw new Error('Geocoding failed');
  const match = data.results?.[0];
  const location = match?.geometry?.location;
  const center = { latitude: location?.lat, longitude: location?.lng };
  return validCoordinates(center) ? { center, area: match.formatted_address } : null;
}

async function nearby(center, radius, key, signal, avoid) {
  const response = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST', signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': FIELDS.map(field => `places.${field}`).join(',')
    },
    body: JSON.stringify({
      includedTypes: TYPES, maxResultCount: 15, rankPreference: 'DISTANCE',
      locationRestriction: { circle: { center, radius } }
    })
  });
  if (!response.ok) throw new Error('Nearby search failed');
  const { places = [] } = await response.json();
  return places.filter(place => place.id && !avoid.includes(place.id) && place.displayName?.text
    && (!place.businessStatus || place.businessStatus === 'OPERATIONAL')
    && place.currentOpeningHours?.openNow !== false && place.dogsAllowed !== false)
    .slice(0, 8)
    .map(place => ({
      id: place.id, name: place.displayName.text, address: place.formattedAddress || '',
      dogsAllowed: place.dogsAllowed === true,
      openNow: place.currentOpeningHours?.openNow === true,
      parking: Object.entries(PARKING_LABELS).filter(([key]) => place.parkingOptions?.[key] === true).map(([, label]) => label)
    }));
}

async function rankByDriveTime(center, stops, key, signal) {
  if (!stops.length) return [];
  const response = await fetch('https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix', {
    method: 'POST', signal,
    headers: {
      'Content-Type': 'application/json', 'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': 'destinationIndex,status,condition,duration'
    },
    body: JSON.stringify({
      origins: [{ waypoint: { location: { latLng: center } } }],
      destinations: stops.map(stop => ({ waypoint: { placeId: stop.id } })),
      travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE'
    })
  });
  if (!response.ok) throw new Error('Driving estimates unavailable');
  const routes = await response.json();
  if (!Array.isArray(routes)) throw new Error('Invalid driving estimates');
  return routes.flatMap(route => {
    const stop = stops[route.destinationIndex ?? 0];
    if (!stop || route.status?.code || route.condition !== 'ROUTE_EXISTS'
      || !/^\d+(?:\.\d+)?s$/.test(route.duration)) return [];
    return [{ ...stop, driveSeconds: Number(route.duration.slice(0, -1)) }];
  }).sort((a, b) => a.driveSeconds - b.driveSeconds).slice(0, 2);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const origin = req.headers?.origin;
  if (NATIVE_ORIGINS.has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') return res.status(NATIVE_ORIGINS.has(origin) ? 204 : 403).end();
  if (req.method !== 'POST') return res.status(405).end();
  if (!/^application\/json(?:\s*;|$)/i.test(req.headers?.['content-type'] || '')) return res.status(400).end();

  let input;
  try { input = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; }
  catch { return res.status(400).end(); }
  const address = typeof input?.address === 'string' ? input.address.trim() : '';
  const hasCoordinates = validCoordinates(input);
  if (!hasCoordinates && (!address || address.length > 300)) return res.status(400).end();

  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return res.status(502).end();
  try {
    const signal = AbortSignal.timeout(15000);
    const location = hasCoordinates
      ? { center: { latitude: input.latitude, longitude: input.longitude }, area: null }
      : await geocode(address, key, signal);
    if (!location) return res.status(422).end();
    const avoid = Array.isArray(input.avoidPlaceIds) ? input.avoidPlaceIds.slice(0, 50) : [];
    let stops = await rankByDriveTime(location.center, await nearby(location.center, 5000, key, signal, avoid), key, signal);
    if (stops.length < 2) {
      const wider = await nearby(location.center, 30000, key, signal, [...avoid, ...stops.map(stop => stop.id)]);
      const backups = await rankByDriveTime(location.center, wider, key, signal);
      stops = [...stops, ...backups].sort((a, b) => a.driveSeconds - b.driveSeconds).slice(0, 2);
    }
    return res.status(200).json({ stops, area: location.area });
  } catch {
    return res.status(502).end();
  }
};
