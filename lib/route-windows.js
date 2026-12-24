// Long trips use fixed anchor points on Google's original route geometry. These
// are search-section boundaries, not recommended stops or assumed ETAs.
const LONG_TRIP_MINUTES = 18 * 60;
const MIN_BREAK_TARGETS = 8;
const SEGMENT_COUNT = 4;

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
    points.push({latitude,longitude});
  }
  return points.length >= 2 ? points : null;
}

function distance(a,b) {
  const rad=Math.PI/180;
  const h=Math.sin((b.latitude-a.latitude)*rad/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((b.longitude-a.longitude)*rad/2)**2;
  return 2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))));
}

function routeAnchors(encoded,durationMinutes,targetCount) {
  if (!(durationMinutes>=LONG_TRIP_MINUTES && targetCount>=MIN_BREAK_TARGETS)) return [];
  const points=decodePolyline(encoded);
  if (!points || points.length<SEGMENT_COUNT+1) return [];
  const cumulative=[0];
  for(let i=1;i<points.length;i++) cumulative.push(cumulative[i-1]+distance(points[i-1],points[i]));
  const total=cumulative.at(-1);
  if(!Number.isFinite(total)||total<=0) return [];
  const anchors=[];
  let cursor=1;
  for(let i=1;i<SEGMENT_COUNT;i++){
    const target=total*i/SEGMENT_COUNT;
    while(cursor<points.length-2 && cumulative[cursor]<target) cursor++;
    const index=cursor>1 && Math.abs(cumulative[cursor-1]-target)<Math.abs(cumulative[cursor]-target)?cursor-1:cursor;
    if(index<=0||index>=points.length-1||anchors.some(a=>a.latitude===points[index].latitude&&a.longitude===points[index].longitude)) return [];
    anchors.push(points[index]);
  }
  // Anchors are existing vertices; never linearly interpolate an off-road point.
  return anchors;
}

const seconds=value=>typeof value==='string'&&/^\d+(?:\.\d{1,9})?s$/.test(value)?Number(value.slice(0,-1)):NaN;
function normalizeSegments(raw,originalRoute,normalizeRoute){
  const route=normalizeRoute(raw);
  if(!route||!Array.isArray(raw.legs)||raw.legs.length!==SEGMENT_COUNT) return null;
  // Do not silently replace the requested trip with a materially different route.
  if(Math.abs(route.durationMinutes-originalRoute.durationMinutes)>originalRoute.durationMinutes*.05
    ||Math.abs(route.distanceMeters-originalRoute.distanceMeters)>originalRoute.distanceMeters*.05) return null;
  let offset=0;
  const segments=[];
  for(const leg of raw.legs){
    const durationMinutes=seconds(leg?.duration)/60, encodedPolyline=leg?.polyline?.encodedPolyline;
    if(!Number.isFinite(durationMinutes)||durationMinutes<=0||!decodePolyline(encodedPolyline)) return null;
    segments.push({encodedPolyline,durationMinutes,offsetMinutes:offset}); offset+=durationMinutes;
  }
  if(Math.abs(offset-route.durationMinutes)>1) return null;
  return {route,segments};
}
module.exports={decodePolyline,routeAnchors,normalizeSegments};
