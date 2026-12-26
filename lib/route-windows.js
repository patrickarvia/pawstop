// Long trips use sections from the original Google route steps, never new
// waypoints or guessed times. Local search changes neither route nor baseline.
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
  return points.length ? points : null;
}

function distance(a,b) {
  const rad=Math.PI/180;
  const h=Math.sin((b.latitude-a.latitude)*rad/2)**2+Math.cos(a.latitude*rad)*Math.cos(b.latitude*rad)*Math.sin((b.longitude-a.longitude)*rad/2)**2;
  return 2*Math.asin(Math.sqrt(Math.min(1,Math.max(0,h))))*6371000;
}
const seconds=value=>typeof value==='string'&&/^\d+(?:\.\d{1,9})?s$/.test(value)?Number(value.slice(0,-1)):NaN;
function encodePolyline(points){
  let lat=0,lng=0;
  const encode=delta=>{let n=delta<0?-delta*2-1:delta*2,out='';while(n>=32){out+=String.fromCharCode((n%32|32)+63);n=Math.floor(n/32);}return out+String.fromCharCode(n+63);};
  return points.map(p=>{const nextLat=Math.round(p.latitude*1e5),nextLng=Math.round(p.longitude*1e5);const out=encode(nextLat-lat)+encode(nextLng-lng);lat=nextLat;lng=nextLng;return out;}).join('');
}

function routeSections(raw,route,targetCount){
  if (!(route.durationMinutes>=LONG_TRIP_MINUTES && targetCount>=MIN_BREAK_TARGETS)) return [];
  if(!Array.isArray(raw?.legs)||!raw.legs.length||raw.legs.some(leg=>!Array.isArray(leg?.steps)))return [];
  const steps=[];
  let total=0,last;
  for(const step of raw.legs.flatMap(leg=>leg.steps)){
    const durationMinutes=seconds(step?.staticDuration)/60;
    if(!Number.isFinite(durationMinutes)||durationMinutes<0)return [];
    const points=decodePolyline(step?.polyline?.encodedPolyline);
    if(!points){if(!durationMinutes&&step?.distanceMeters===0)continue;return [];}
    if(points.length<2&&durationMinutes>0)return [];
    if(last&&distance(last,points[0])>100)return [];
    last=points.at(-1);
    total+=durationMinutes;
    steps.push({durationMinutes,points,end:total});
  }
  if(steps.length<SEGMENT_COUNT||Math.abs(total-route.durationMinutes)>1)return [];
  // Use the closest actual step boundary to each cumulative target. A long
  // individual step may span multiple target times; no off-road interpolation.
  let start=0,offsetMinutes=0;
  const sections=[];
  for(let i=1;i<=SEGMENT_COUNT;i++){
    const target=total*i/SEGMENT_COUNT;
    let end=steps.length-1;
    if(i<SEGMENT_COUNT){
      const maxEnd=steps.length-1-(SEGMENT_COUNT-i);
      end=start;
      for(let j=start+1;j<=maxEnd;j++){
        if(Math.abs(steps[j].end-target)<Math.abs(steps[end].end-target))end=j;
      }
    }
    const piece=steps.slice(start,end+1);
    const durationMinutes=piece.reduce((sum,step)=>sum+step.durationMinutes,0);
    if(durationMinutes<=0)return [];
    const points=[];
    for(const step of piece)for(const p of step.points){const previous=points.at(-1);if(!previous||previous.latitude!==p.latitude||previous.longitude!==p.longitude)points.push(p);}
    if(points.length<2)return [];
    sections.push({encodedPolyline:encodePolyline(points),durationMinutes,offsetMinutes});
    offsetMinutes+=durationMinutes;start=end+1;
  }
  return sections;
}
module.exports={decodePolyline,encodePolyline,routeSections};
