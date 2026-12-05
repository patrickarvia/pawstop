const NATIVE_ORIGINS = new Set(['capacitor://localhost', 'http://localhost']);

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
  let body;
  try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; }
  catch { return res.status(400).end(); }
  const ids = body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 30
    || !ids.every(id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,300}$/.test(id))) return res.status(400).end();

  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) return res.status(502).end();
  const signal = AbortSignal.timeout(7000);
  const uniqueIds = [...new Set(ids)];
  const places = [];
  for (let start = 0; start < uniqueIds.length && !signal.aborted; start += 6) {
    const results = await Promise.allSettled(uniqueIds.slice(start, start + 6).map(async id => {
      const response = await fetch(`https://places.googleapis.com/v1/places/${encodeURIComponent(id)}`, {
        headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'displayName,formattedAddress' }, signal
      });
      if (!response.ok) return null;
      const place = await response.json();
      return place.displayName?.text
        ? { id, name: place.displayName.text, address: place.formattedAddress || '' } : null;
    }));
    for (const result of results) {
      if (result.status === 'fulfilled' && result.value) places.push(result.value);
    }
  }
  return res.status(200).json({ places });
};
