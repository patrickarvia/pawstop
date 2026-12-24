// Places routing summaries can choose a different cross-country path from the
// baseline Routes API call. Verify a small, geographically spread set using
// that same Routes API rather than subtracting an assumed systematic offset.
const VERIFY_LIMIT = 4;
const VERIFY_FIELD_MASK = 'routes.duration,routes.legs.duration';
const seconds = value => typeof value === 'string' && /^\d+(?:\.\d{1,9})?s$/.test(value) ? Number(value.slice(0,-1)) : NaN;

function selectVerificationCandidates(pools) {
  if (!pools.length) return [];
  const selected = [], used = new Set();
  for (let region = 0; region < VERIFY_LIMIT; region++) {
    const begin = Math.floor(region * pools.length / VERIFY_LIMIT), end = Math.floor((region + 1) * pools.length / VERIFY_LIMIT);
    const options = pools.slice(begin, end).flatMap(pool => pool.matches).filter(match => !used.has(match.candidate.id));
    options.sort((a,b) => a.candidate.route.detourMinutes - b.candidate.route.detourMinutes
      || Math.abs(a.deltaMinutes) - Math.abs(b.deltaMinutes) || a.candidate.id.localeCompare(b.candidate.id));
    if (options.length) { selected.push(options[0].candidate); used.add(options[0].candidate.id); }
  }
  return selected;
}

async function verifyDetours(pools, originalRouteInputs, baselineMinutes, { key, signal }) {
  const selected = selectVerificationCandidates(pools);
  const results = await Promise.all(selected.map(async candidate => {
    try {
      const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST', headers: {'Content-Type':'application/json','X-Goog-Api-Key':key,'X-Goog-FieldMask':VERIFY_FIELD_MASK},
        body: JSON.stringify({ ...originalRouteInputs, intermediates:[{placeId:candidate.provenance.placeId}] }), signal
      });
      if (!response.ok) return { status: response.status===429?'limited':'failed' };
      const data = await response.json();
      if (!Array.isArray(data?.routes)) return {status:'failed'};
      for (const route of data.routes) {
        if (!Array.isArray(route?.legs) || route.legs.length!==2) continue;
        const first = seconds(route.legs[0]?.duration), second = seconds(route.legs[1]?.duration), total = seconds(route.duration);
        // Reject inconsistent durations; never clamp large negative detours or
        // reinterpret an alternate route's times as the original route's times.
        if (![first,second,total].every(n=>Number.isFinite(n)&&n>0) || Math.abs(first+second-total)>60) continue;
        const detourMinutes = total/60-baselineMinutes;
        if (detourMinutes < 0 || first/60 >= baselineMinutes) continue;
        return {status:'verified', candidate:{...candidate,route:{tripMinutes:first/60,detourMinutes}}};
      }
      return {status:'unusable'};
    } catch { return {status:'failed'}; }
  }));
  return { candidates: results.filter(r=>r.status==='verified').map(r=>r.candidate),
    diagnostics: { requested:selected.length, verified:results.filter(r=>r.status==='verified').length,
      failed:results.filter(r=>r.status==='failed').length, limited:results.filter(r=>r.status==='limited').length,
      unusable:results.filter(r=>r.status==='unusable').length } };
}

module.exports = {verifyDetours, selectVerificationCandidates, VERIFY_LIMIT};
