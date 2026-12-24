const { test } = require('node:test');
const assert = require('node:assert/strict');
const handler = require('../api/plan-route');
const input = () => ({ origin:'Jersey City, NJ',destination:'Nashville, TN',dogName:'Conan',lifeStage:'puppy',breakCadenceMinutes:150,maxDetourMinutes:10,preferences:{largeGrass:true,lowDogTraffic:true,restrooms:true,minimalDetours:true,fencedSpace:false,goodLighting:false,avoidDedicatedReliefAreas:true} });
const route = seconds => ({duration:`${seconds}s`,distanceMeters:1200000,polyline:{encodedPolyline:'encoded-route'}});
const selectable = seconds => ({ placesBody: {
  places: [{ id: 'real-stop', displayName: { text: 'Real stop' }, location: { latitude: 40, longitude: -74 } }],
  routingSummaries: [{ legs: [{ duration: '9000s' }, { duration: `${seconds - 9000 + 300}s` }] }]
} });
async function invoke(body=input(), response={routes:[route(46800)]}, status=200, options={}) {
  const oldFetch=global.fetch, oldKey=process.env.GOOGLE_MAPS_API_KEY;
  let called=false, sent;
  const searches=[], details=[], verifications=[];
  if(options.missingKey) delete process.env.GOOGLE_MAPS_API_KEY;
  else process.env.GOOGLE_MAPS_API_KEY='test-only-placeholder';
  global.fetch=async(url,init)=>{
    if(url==='https://places.googleapis.com/v1/places:searchText'){
      searches.push(JSON.parse(init.body));
      if(options.placesReject) throw new Error('private provider diagnostic');
      const supplied=options.searchResponse?.(searches.at(-1));
      const status=supplied?.status||options.placesStatus||200;
      return {ok:status===200,status,json:async()=>supplied?.body??options.placesBody??{places:[]}};
    }
    if(url.startsWith('https://places.googleapis.com/v1/places/')){
      details.push({url,...init});
      assert.equal(init.signal,sent.signal);
      if(options.detailsReject) throw new Error('private provider diagnostic');
      const detailStatus=options.detailsStatus||200;
      return {ok:detailStatus===200,status:detailStatus,json:async()=>options.detailsBody??{id:decodeURIComponent(url.split('/').at(-1))}};
    }
    const routeRequest=JSON.parse(init.body);
    if (routeRequest.intermediates) {
      verifications.push(routeRequest);
      assert.equal(init.signal,sent.signal);
      assert.equal(init.headers['X-Goog-FieldMask'],'routes.duration,routes.legs.duration');
      const supplied=options.viaResponse?.(routeRequest);
      const status=supplied?.status||200;
      return {ok:status===200,status,json:async()=>supplied?.body??{routes:[]}};
    }
    called=true;sent={url,...init};
    if(options.reject) throw new Error('private provider diagnostic');
    return {ok:status>=200&&status<300,status,json:async()=>{if(options.invalidJson) throw new Error('private provider body');return response}};
  };
  const res={headers:{},setHeader(k,v){this.headers[k]=v},status(s){this.statusCode=s;return this},json(b){this.body=b;return this},end(){return this}};
  try {await handler({method:options.method||'POST',headers:{'content-type':options.contentType||'application/json',...(options.origin?{origin:options.origin}:{})},body},res);}
  finally {global.fetch=oldFetch;if(oldKey===undefined) delete process.env.GOOGLE_MAPS_API_KEY;else process.env.GOOGLE_MAPS_API_KEY=oldKey;}
  const publicBody=JSON.stringify(res.body??null);
  assert.ok(!publicBody.includes('test-only-placeholder'));
  assert.ok(!publicBody.includes('private provider'));
  return {...res,called,sent,searches,details,verifications};
}
test('normalizes route and targets with real selection and partial gaps; sends only route inputs',async()=>{
  const r=await invoke(input(),undefined,200,selectable(46800));assert.equal(r.statusCode,200);
  assert.deepEqual(r.body.breakTargetsMinutes,[150,300,450,600,750]);
  assert.equal(r.body.recommendations[0].stop.name,'Real stop');
  assert.deepEqual(r.body.recommendations.slice(1),r.body.breakTargetsMinutes.slice(1).map(targetMinutes=>({targetMinutes,stop:null})));
  assert.deepEqual(r.body.recommendations.map(r=>r.targetMinutes),r.body.breakTargetsMinutes);
  assert.deepEqual(r.body.route,{durationMinutes:780,distanceMeters:1200000,encodedPolyline:'encoded-route',provider:'google',trafficAware:false});
  assert.deepEqual(JSON.parse(r.sent.body),{origin:{address:'Jersey City, NJ'},destination:{address:'Nashville, TN'},travelMode:'DRIVE',routingPreference:'TRAFFIC_UNAWARE'});
  assert.equal(r.sent.headers['X-Goog-FieldMask'],'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline');
});
test('short route, exact arrival boundary, fractional duration and first valid route',async()=>{
  for(const seconds of [1200,9000]){const r=await invoke(input(),{routes:[route(seconds)]});assert.deepEqual(r.body.breakTargetsMinutes,[]);assert.deepEqual(r.body.recommendations,[]);}
  const r=await invoke(input(),{routes:[null,route(18000.5)]},200,selectable(18000.5));assert.deepEqual(r.body.breakTargetsMinutes,[150,300]);
});
test('validates every required field before calling provider',async()=>{
  for(const key of Object.keys(input())){const b=input();delete b[key];const r=await invoke(b);assert.equal(r.body.error.code,'INVALID_INPUT');assert.equal(r.called,false);}
  for(const key of Object.keys(input().preferences)){const b=input();delete b.preferences[key];assert.equal((await invoke(b)).body.error.code,'INVALID_INPUT');}
  for(const b of [null,[], '{broken', {...input(),origin:' '},{...input(),lifeStage:'Puppy'},{...input(),breakCadenceMinutes:0},{...input(),breakCadenceMinutes:Infinity},{...input(),breakCadenceMinutes:'150'},{...input(),maxDetourMinutes:-1},{...input(),dogName:1},{...input(),originCoordinates:{latitude:91,longitude:0}},{...input(),originCoordinates:{latitude:40,longitude:'-74'}},{...input(),preferences:{...input().preferences,largeGrass:'true'}}]) assert.equal((await invoke(b)).body.error.code,'INVALID_INPUT');
  assert.equal((await invoke(input(),{},200,{contentType:'text/plain'})).statusCode,400);
  const r=await invoke(input(),{},200,{method:'GET'});assert.equal(r.statusCode,405);assert.equal(r.headers.Allow,'POST');
});
test('sanitizes missing credentials, provider failures, invalid JSON and unusable routes',async()=>{
  for(const options of [{missingKey:true},{reject:true},{invalidJson:true}]) assert.equal((await invoke(input(),{},200,options)).body.error.code,'PROVIDER_ERROR');
  for(const response of [null,{error:{message:'private provider diagnostic'}},{routes:null},{routes:[{}]},{routes:[route(-1)]},{routes:[{...route(600),distanceMeters:null}]},{unexpected:true}]) assert.equal((await invoke(input(),response)).body.error.code,'PROVIDER_ERROR');
  for(const status of [400,403,500]) assert.equal((await invoke(input(),{error:'private provider diagnostic'},status)).body.error.code,'PROVIDER_ERROR');
  assert.equal((await invoke(input(),{},429)).body.error.code,'RATE_LIMITED');
  for(const response of [{},{routes:[]}]) assert.equal((await invoke(input(),response)).body.error.code,'ROUTE_NOT_FOUND');
});

test('discovery uses the computed polyline without exposing candidates or diagnostics',async()=>{
  const r=await invoke(input(),{routes:[{...route(46800),polyline:{encodedPolyline:'new-route'}}]},200,
    {placesBody:{places:[{id:'candidate',displayName:{text:'Private candidate'},location:{latitude:40,longitude:-74}}]}});
  assert.equal(r.searches.length,4);
  assert.deepEqual(r.searches.map(s=>s.textQuery),['park','recreation area','picnic area','rest area']);
  assert.ok(r.searches.every(s=>s.searchAlongRouteParameters.polyline.encodedPolyline==='new-route'));
  assert.equal(r.statusCode,422);assert.equal(r.body.error.code,'NO_STOP_CANDIDATES');
  assert.ok(!JSON.stringify(r.body).includes('Private candidate'));
});
test('Places failures are sanitized; zero-target routes skip discovery',async()=>{
  for(const options of [{placesStatus:403},{placesReject:true},{placesBody:{places:null}},{placesBody:{error:'private provider diagnostic'}}]){
    const r=await invoke(input(),undefined,200,options);assert.equal(r.statusCode,502);assert.equal(r.body.error.code,'PROVIDER_ERROR');
  }
  const limited=await invoke(input(),undefined,200,{placesStatus:429});assert.equal(limited.statusCode,429);assert.equal(limited.body.error.code,'RATE_LIMITED');
  const short=await invoke(input(),{routes:[route(1200)]},200,{placesStatus:403});
  assert.equal(short.statusCode,200);assert.deepEqual(short.searches,[]);assert.deepEqual(short.details,[]);assert.deepEqual(short.body.recommendations,[]);
  const empty=await invoke(input(),undefined,200,{placesBody:{}});assert.equal(empty.statusCode,422);assert.equal(empty.body.error.code,'NO_STOP_CANDIDATES');
});

async function captureDiscoveryLog(environment, run) {
  const oldEnvironment=process.env.VERCEL_ENV, oldLog=console.log;
  const logs=[];
  if(environment===undefined) delete process.env.VERCEL_ENV;
  else process.env.VERCEL_ENV=environment;
  console.log=(...args)=>logs.push(args);
  try { await run(logs); }
  finally {
    console.log=oldLog;
    if(oldEnvironment===undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV=oldEnvironment;
  }
}
test('discovery logs counts-only lines outside production without changing responses',async()=>{
  const options={placesBody:{places:[{id:'private-id',displayName:{text:'Private name'},formattedAddress:'Private address',location:{latitude:40,longitude:-74}},null]}};
  let productionBody;
  await captureDiscoveryLog('production',async logs=>{
    const result=await invoke(input(),undefined,200,options);
    assert.equal(result.statusCode,422);assert.equal(result.searches.length,4);
    assert.deepEqual(logs,[]);productionBody=result.body;
  });
  for(const environment of ['preview','development',undefined]){
    await captureDiscoveryLog(environment,async logs=>{
      const result=await invoke(input(),undefined,200,options);
      assert.deepEqual(result.body,productionBody);
      assert.deepEqual(logs,[['Phase2A discovery: received=8 candidates=1 duplicates=3 rejected=4'], ['Phase2B routing: candidates=1 routed=0 missing=1 inconsistent=0'], ['Phase2C matching: targets=5 routed=0 pairs=0 coveredTargets=0 gaps=5 overDetour=0 close=0 early=0 late=0'], ['Phase2D enrichment: selected=0 requested=0 enriched=0 unchanged=0 dogsKnown=0 restroomsKnown=0 parkingKnown=0 dedicatedKnown=0 navKnown=0 reviewDogsKnown=0 reviewGrassKnown=0 reviewTrafficKnown=0 reviewFencedKnown=0 reviewLightingKnown=0 reviewDedicatedKnown=0 websiteKnown=0'], ['Phase2E selection: targets=5 scored=0 eligible=0 dogExcluded=0 belowFitThreshold=0 selected=0 gaps=5 reusedSkipped=0 chronologySkipped=0 overDetourSelected=0 unknownDogAccessSelected=0']]);
    });
  }
});
test('zero-target routes and failed discovery emit no discovery log',async()=>{
  await captureDiscoveryLog('preview',async logs=>{
    const short=await invoke(input(),{routes:[route(1200)]});
    assert.equal(short.statusCode,200);assert.deepEqual(short.searches,[]);assert.deepEqual(short.details,[]);assert.deepEqual(logs,[]);
    const failed=await invoke(input(),undefined,200,{placesReject:true});
    assert.equal(failed.statusCode,502);assert.deepEqual(logs,[]);
  });
});

test('real baseline feeds routing diagnostics while raw summaries and candidates stay private', async () => {
  const places = ['routed', 'missing', 'inconsistent'].map(id => ({ id, displayName: { text: 'Private name' }, location: { latitude: 40, longitude: -74 } }));
  const options = { placesBody: { places, routingSummaries: [
    { legs: [{ duration: '662.5s' }, { duration: '12000s' }], directionsUri: 'private-provider-url' },
    {}, { legs: [{ duration: '600s' }, { duration: '600s' }] }
  ] } };
  await captureDiscoveryLog('preview', async logs => {
    const result = await invoke(input(), { routes: [route(12000)] }, 200, options);
    assert.equal(result.statusCode, 422);
    assert.deepEqual(logs, [
      ['Phase2A discovery: received=12 candidates=3 duplicates=9 rejected=0'],
      ['Phase2B routing: candidates=3 routed=1 missing=1 inconsistent=1 tripMin=11.0 tripMax=11.0 detourMin=11.0 detourMax=11.0'],
      ['Phase2C matching: targets=1 routed=1 pairs=0 coveredTargets=0 gaps=1 overDetour=0 close=0 early=0 late=0'],
      ['Phase2D enrichment: selected=0 requested=0 enriched=0 unchanged=0 dogsKnown=0 restroomsKnown=0 parkingKnown=0 dedicatedKnown=0 navKnown=0 reviewDogsKnown=0 reviewGrassKnown=0 reviewTrafficKnown=0 reviewFencedKnown=0 reviewLightingKnown=0 reviewDedicatedKnown=0 websiteKnown=0'],
      ['Phase2E selection: targets=1 scored=0 eligible=0 dogExcluded=0 belowFitThreshold=0 selected=0 gaps=1 reusedSkipped=0 chronologySkipped=0 overDetourSelected=0 unknownDogAccessSelected=0']
    ]);
    assert.deepEqual(result.body, { error: { code: 'NO_STOP_CANDIDATES', message: "We couldn't find a suitable Pawstop along this route." } });
    for (const forbidden of ['routingSummaries', 'legs', 'candidate', 'Private name', 'private-provider-url', 'diagnostics', 'tripMinutes', 'detourMinutes']) assert.ok(!JSON.stringify(result.body).includes(forbidden));
  });
});

test('NODE_ENV production without Vercel environment emits no diagnostics', async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await captureDiscoveryLog(undefined, async logs => {
      assert.equal((await invoke()).statusCode, 422);
      assert.deepEqual(logs, []);
    });
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  }
});

test('Phase 2C uses real routed candidates and user cadence/max detour, with private pools and counts-only logs', async () => {
  const specs = [
    ['close', 100, 5], ['early', 80, 12], ['late', 120, 11],
    ['shared', 150, 12], ['outside', 299, 5]
  ];
  const options = { placesBody: {
    places: specs.map(([id]) => ({ id, displayName: { text: 'Private candidate name' }, formattedAddress: 'Private address', location: { latitude: 40, longitude: -74 } })),
    routingSummaries: specs.map(([, trip, detour]) => ({ legs: [{ duration: `${trip * 60}s` }, { duration: `${(300 + detour - trip) * 60}s` }] }))
  } };
  for (const environment of ['preview', 'development', 'production']) {
    for (const minimalDetours of [true, false]) {
      await captureDiscoveryLog(environment, async logs => {
        const body = input(); body.breakCadenceMinutes = 100;
        body.preferences.minimalDetours = minimalDetours;
        const result = await invoke(body, { routes: [route(18000)] }, 200, options);
        assert.equal(result.statusCode, 200); assert.equal(result.searches.length, 4);
        assert.deepEqual(Object.keys(result.body), ['route','breakTargetsMinutes','recommendations']);
        assert.deepEqual(result.body.breakTargetsMinutes, [100,200]);
        assert.deepEqual(result.body.recommendations.map(r => r.stop?.route.tripMinutes ?? null), [100,null]);
        const matchingLogs = logs.filter(([line]) => line.startsWith('Phase2C'));
        assert.deepEqual(matchingLogs, environment === 'production' ? [] : [
          ['Phase2C matching: targets=2 routed=5 pairs=5 coveredTargets=2 gaps=0 overDetour=4 close=1 early=2 late=2']
        ]);
        if (environment === 'production') assert.deepEqual(logs, []);
        for (const forbidden of ['pools', 'timingPenalty', 'maxDetourPenalty', 'diagnostics', 'routingSummaries', 'legs']) assert.ok(!JSON.stringify(result.body).includes(forbidden));
      });
    }
  }
  await captureDiscoveryLog('preview', async logs => {
    const body = input(); body.breakCadenceMinutes = 100; body.maxDetourMinutes = 12;
    await invoke(body, { routes: [route(18000)] }, 200, options);
    assert.equal(logs.find(([line])=>line.startsWith('Phase2C'))[0], 'Phase2C matching: targets=2 routed=5 pairs=5 coveredTargets=2 gaps=0 overDetour=0 close=1 early=2 late=2');
  });
});

const enrichmentOptions = () => ({ placesBody: {
  places: [{ id: 'private-place-id', displayName: { text: 'Private dog area' }, primaryType: 'dog_park', location: { latitude: 40, longitude: -74 } }],
  routingSummaries: [{ legs: [{ duration: '9000s' }, { duration: '3300s' }] }]
}, detailsBody: { id: 'private-place-id', allowsDogs: false, restroom: true, parkingOptions: { freeParkingLot: true }, googleMapsUri: 'https://maps.google.com/?cid=123', extraPrivate: 'private provider body' } });

test('Phase 2D diagnostics stay counts only and known dog denial never reaches recommendations', async () => {
  let expected;
  for (const environment of ['preview', 'development', 'production']) {
    await captureDiscoveryLog(environment, async logs => {
      const result = await invoke(input(), { routes: [route(12000)] }, 200, enrichmentOptions());
      assert.equal(result.statusCode, 422); assert.equal(result.details.length, 1);
      assert.equal(result.body.error.code, 'NO_STOP_CANDIDATES');
      if (expected) assert.deepEqual(result.body, expected); else expected = result.body;
      assert.deepEqual(logs.filter(([line]) => line.startsWith('Phase2D')), environment === 'production' ? [] : [
        ['Phase2D enrichment: selected=1 requested=1 enriched=1 unchanged=0 dogsKnown=1 restroomsKnown=1 parkingKnown=1 dedicatedKnown=1 navKnown=1 reviewDogsKnown=0 reviewGrassKnown=0 reviewTrafficKnown=0 reviewFencedKnown=0 reviewLightingKnown=0 reviewDedicatedKnown=0 websiteKnown=0']
      ]);
      if (environment === 'production') assert.deepEqual(logs, []);
      for (const forbidden of ['private-place-id', 'Private dog area', 'attributes', 'googleMaps', 'navigation', 'diagnostics', 'candidate', 'extraPrivate', 'test-only-placeholder']) assert.ok(!JSON.stringify(result.body).includes(forbidden));
      for (const forbidden of ['private-place-id', 'Private dog area', 'googleMaps', '123', 'test-only-placeholder', 'Jersey City', 'Nashville', '150']) assert.ok(!JSON.stringify(logs.filter(([line]) => line.startsWith('Phase2D'))).includes(forbidden));
    });
  }
});

test('Phase 2D unavailable details retain unknown evidence while infrastructure failures stay sanitized', async () => {
  await captureDiscoveryLog('preview', async logs => {
    for (const detailsStatus of [404, 410]) {
      const result = await invoke(input(), { routes: [route(12000)] }, 200, { ...enrichmentOptions(), detailsStatus });
      assert.equal(result.statusCode, 422); assert.equal(result.body.error.code, 'NO_STOP_CANDIDATES');
      assert.equal(logs.filter(([line])=>line.startsWith('Phase2D')).at(-1)[0], 'Phase2D enrichment: selected=1 requested=1 enriched=0 unchanged=1 dogsKnown=0 restroomsKnown=0 parkingKnown=0 dedicatedKnown=1 navKnown=0 reviewDogsKnown=0 reviewGrassKnown=0 reviewTrafficKnown=0 reviewFencedKnown=0 reviewLightingKnown=0 reviewDedicatedKnown=0 websiteKnown=0');
    }
    for (const [options, status, code] of [[{ detailsStatus: 429 }, 429, 'RATE_LIMITED'], [{ detailsStatus: 403 }, 502, 'PROVIDER_ERROR'], [{ detailsStatus: 503 }, 502, 'PROVIDER_ERROR'], [{ detailsReject: true }, 502, 'PROVIDER_ERROR']]) {
      logs.length = 0;
      const result = await invoke(input(), { routes: [route(12000)] }, 200, { ...enrichmentOptions(), ...options });
      assert.equal(result.statusCode, status); assert.equal(result.body.error.code, code);
      assert.deepEqual(logs, []);
    }
  });
});

test('Phase 2E exposes normalized enriched stops, partial coverage and counts-only selection diagnostics', async () => {
  for (const environment of ['preview', 'development', 'production']) {
    await captureDiscoveryLog(environment, async logs => {
      const options = enrichmentOptions(); options.detailsBody.allowsDogs = true;
      options.placesBody.routingSummaries[0].legs[1].duration = '9600s';
      const body = input(); body.preferences.avoidDedicatedReliefAreas = false;
      const result = await invoke(body, { routes: [route(18000)] }, 200, options);
      assert.equal(result.statusCode, 200);
      assert.deepEqual(result.body.breakTargetsMinutes, [150]);
      const stop = result.body.recommendations[0].stop;
      assert.equal(stop.name, 'Private dog area');
      assert.equal(stop.attributes.dogsAllowed.value, true); assert.equal(stop.attributes.restrooms.value, true);
      assert.deepEqual(stop.navigation, { googleMapsUrl: 'https://maps.google.com/?cid=123' });
      assert.equal(stop.provenance.placeId, 'private-place-id');
      assert.equal(stop.route.targetMinutes, 150); assert.equal(stop.route.deltaMinutes, 0);
      assert.equal(stop.pawstop.matchScore, 70); assert.equal(stop.pawstop.plannedFitScore, 70);
      assert.equal(stop.pawstop.evidenceCoverage, 50); assert.equal(stop.pawstop.evidenceStrength, 'moderate');
      assert.deepEqual(Object.keys(stop.pawstop), ['matchScore','plannedFitScore','evidenceCoverage','evidenceStrength','why']);
      assert.ok(stop.pawstop.why.includes('Google Places reports that dogs are allowed.'));
      for (const forbidden of ['allowsDogs','parkingOptions','googleMapsUri','routingSummaries','timingPenalty','maxDetourPenalty','extraPrivate','earned','possible','diagnostics','pools']) assert.ok(!JSON.stringify(result.body).includes(forbidden));
      assert.deepEqual(logs.filter(([line])=>line.startsWith('Phase2E')), environment === 'production' ? [] : [
        ['Phase2E selection: targets=1 scored=1 eligible=1 dogExcluded=0 belowFitThreshold=0 selected=1 gaps=0 reusedSkipped=0 chronologySkipped=0 overDetourSelected=0 unknownDogAccessSelected=0']
      ]);
      if (environment === 'production') assert.deepEqual(logs, []);
    });
  }
});

test('quality floor preserves partial 200 coverage and returns NO_STOP_CANDIDATES only when every target is below it', async () => {
  for (const environment of ['preview', 'development', 'production']) {
    for (const partial of [true, false]) {
      await captureDiscoveryLog(environment, async logs => {
        const specs = partial ? [['good',150],['late',368.7]] : [['late-first',218.7],['late-second',368.7]];
        const body = input(); body.preferences = Object.fromEntries(Object.keys(body.preferences).map(key => [key, false]));
        const result = await invoke(body, { routes: [route(24000)] }, 200, { placesBody: {
          places: specs.map(([id])=>({ id, displayName: { text: 'Real stop' }, location: { latitude: 40, longitude: -74 } })),
          routingSummaries: specs.map(([,trip])=>({ legs: [{ duration: `${(trip*60).toFixed(3)}s` }, { duration: `${((405-trip)*60).toFixed(3)}s` }] }))
        } });
        if (partial) {
          assert.equal(result.statusCode, 200);
          assert.deepEqual(result.body.breakTargetsMinutes, [150,300]);
          assert.equal(result.body.recommendations[0].stop.pawstop.plannedFitScore, 70);
          assert.deepEqual(result.body.recommendations[1], { targetMinutes: 300, stop: null });
        } else {
          assert.equal(result.statusCode, 422); assert.equal(result.body.error.code, 'NO_STOP_CANDIDATES');
        }
        const line = `Phase2E selection: targets=2 scored=2 eligible=2 dogExcluded=0 belowFitThreshold=${partial ? 1 : 2} selected=${partial ? 1 : 0} gaps=${partial ? 1 : 2} reusedSkipped=0 chronologySkipped=0 overDetourSelected=0 unknownDogAccessSelected=${partial ? 1 : 0}`;
        assert.deepEqual(logs.filter(([text])=>text.startsWith('Phase2E')), environment === 'production' ? [] : [[line]]);
        if (environment === 'production') assert.deepEqual(logs, []);
      });
    }
  }
});

test('Phase 2G sparse route evidence publishes calibrated match and evidence strength through the API',async()=>{
  await captureDiscoveryLog('production',async()=>{
    const options=selectable(18000);
    options.detailsBody={id:'real-stop',restroom:true};
    const result=await invoke(input(),{routes:[route(18000)]},200,options);
    assert.equal(result.statusCode,200);
    const stop=result.body.recommendations[0].stop;
    assert.equal(stop.pawstop.matchScore,79);assert.equal(stop.pawstop.plannedFitScore,79);
    assert.equal(stop.pawstop.evidenceCoverage,40);assert.equal(stop.pawstop.evidenceStrength,'limited');
    assert.ok(stop.pawstop.why.includes('Dog access is not confirmed.'));
    assert.equal(stop.attributes.dogsAllowed.confidence,'unknown');
    assert.deepEqual(Object.keys(stop.pawstop),['matchScore','plannedFitScore','evidenceCoverage','evidenceStrength','why']);
  });
});

test('Phase 2H projects only normalized review evidence and verification; diagnostics contain counts only',async()=>{
  for(const environment of ['preview','production']){
    await captureDiscoveryLog(environment,async logs=>{
      const options=selectable(18000);
      const phrases=['Dogs allowed. Large grassy area. Few dogs. Fully fenced. Well lit. Dedicated dog area. PRIVATE-REVIEW-TEXT', 'Dogs welcome. Open field. Low dog traffic. Enclosed by fence. Good lighting. Dog run. OTHER-PRIVATE-TEXT'];
      options.detailsBody={id:'real-stop',restroom:true,websiteUri:'https://example.org/park',reviews:phrases.map((text,i)=>({name:`PRIVATE-REVIEW-ID-${i}`,originalText:{text,languageCode:'en'},text:{text:'LOCALIZED-PRIVATE-TEXT',languageCode:'en'},publishTime:new Date(Date.now()-86400000).toISOString(),rating:5,authorAttribution:{displayName:'PRIVATE-REVIEWER',uri:`https://example.org/reviewer-${i}`}}))};
      const body=input();body.preferences.avoidDedicatedReliefAreas=false;
      const result=await invoke(body,{routes:[route(18000)]},200,options);
      assert.equal(result.statusCode,200);assert.equal(result.details.length,1);
      const stop=result.body.recommendations[0].stop;
      assert.equal(stop.attributes.dogsAllowed.confidence,'inferred');assert.equal(stop.attributes.largeGrass.confidence,'inferred');
      assert.equal(stop.pawstop.matchScore,89);assert.equal(stop.pawstop.evidenceCoverage,75);assert.equal(stop.pawstop.evidenceStrength,'strong');
      assert.deepEqual(stop.verification,{placeWebsiteUrl:'https://example.org/park'});
      assert.deepEqual(Object.keys(stop.verification),['placeWebsiteUrl']);
      for(const forbidden of ['PRIVATE-REVIEW','OTHER-PRIVATE','LOCALIZED-PRIVATE','reviewer-','"reviews":','rating','publishTime','authorAttribution','originalText','reviewAttributes','websiteUri']) assert.ok(!JSON.stringify(result.body).includes(forbidden));
      for(const forbidden of ['PRIVATE','originalText','real-stop','https://','example.org','Dogs allowed','Large grassy','reviewer']) assert.ok(!JSON.stringify(logs).includes(forbidden));
      if(environment==='production')assert.deepEqual(logs,[]);
      else{
        const diagnostic=logs.find(([line])=>line.startsWith('Phase2D'))[0];
        for(const counter of ['reviewDogsKnown','reviewGrassKnown','reviewTrafficKnown','reviewFencedKnown','reviewLightingKnown','reviewDedicatedKnown','websiteKnown']) assert.ok(diagnostic.includes(`${counter}=1`));
      }
    });
  }
});


test('native Capacitor origin receives narrow CORS headers and preflight support',async()=>{
  const post=await invoke(input(),undefined,200,{...selectable(46800),origin:'capacitor://localhost'});
  assert.equal(post.headers['Access-Control-Allow-Origin'],'capacitor://localhost');
  assert.equal(post.headers['Access-Control-Allow-Methods'],'POST, OPTIONS');
  assert.equal(post.headers['Access-Control-Allow-Headers'],'Content-Type');
  const preflight=await invoke(input(),{},200,{method:'OPTIONS',origin:'capacitor://localhost'});
  assert.equal(preflight.statusCode,204);
  assert.equal(preflight.headers['Access-Control-Allow-Origin'],'capacitor://localhost');
});

test('unknown origins do not receive native CORS access',async()=>{
  const r=await invoke(input(),{},200,{method:'OPTIONS',origin:'https://example.com'});
  assert.equal(r.statusCode,403);
  assert.equal(r.headers['Access-Control-Allow-Origin'],undefined);
});


test('native current-location coordinates become the route origin without leaking into destination',async()=>{
  const body={...input(),origin:'Current location',originCoordinates:{latitude:40.7178,longitude:-74.0431}};
  const r=await invoke(body,undefined,200,selectable(46800));
  assert.equal(r.statusCode,200);
  const sent=JSON.parse(r.sent.body);
  assert.deepEqual(sent.origin,{location:{latLng:{latitude:40.7178,longitude:-74.0431}}});
  assert.deepEqual(sent.destination,{address:'Nashville, TN'});
  assert.equal(JSON.stringify(sent).includes('Current location'),false);
});

function syntheticPolyline(points) {
  const encode = delta => {
    let value = delta < 0 ? -delta * 2 - 1 : delta * 2, result = '';
    while (value >= 32) { result += String.fromCharCode((value % 32 | 32) + 63); value = Math.floor(value / 32); }
    return result + String.fromCharCode(value + 63);
  };
  let lat = 0, lng = 0;
  return points.map(([latitude, longitude]) => {
    const nextLat = Math.round(latitude * 1e5), nextLng = Math.round(longitude * 1e5);
    const chunk = encode(nextLat - lat) + encode(nextLng - lng);
    lat = nextLat; lng = nextLng; return chunk;
  }).join('');
}
// Synthetic provider fixture shaped like the reported 1-hour-cadence trip, not
// actual route or dog-access data. The first 4 broad queries find no eligible stop.
const longTrip = () => ({...input(),origin:'Chicago, IL',destination:'Las Vegas, NV',breakCadenceMinutes:60});
const crossCountryPolyline = syntheticPolyline([[41.88,-87.63],[41.58,-93.62],[41.26,-95.93],[40.82,-96.68],[39.74,-104.99],[39.05,-108.55],[38.99,-110.15],[37.10,-113.58],[36.17,-115.14]]);
const crossCountryRoute = {routes:[{...route(90000),distanceMeters:2800000,polyline:{encodedPolyline:crossCountryPolyline}}]};
const regionalStop = (id, tripMinutes) => ({places:[{id,displayName:{text:`Fixture stop ${id}`},location:{latitude:40,longitude:-104}}],routingSummaries:[{legs:[{duration:`${tripMinutes*60}s`},{duration:`${(1500+2-tripMinutes)*60}s`}]}]});

test('Chicago–Las Vegas hourly regression: bounded regional discovery can recover eligible stops across the itinerary', async()=>{
  let i=0;
  const result=await invoke(longTrip(),crossCountryRoute,200,{searchResponse: body=>({body:body.locationRestriction?regionalStop(`region-${i}`, [240,540,900,1260][i++]):{places:[]}})});
  assert.equal(result.statusCode,200);
  assert.equal(result.searches.length,8); // four original + four bounded geographic searches
  assert.equal(result.searches.filter(s=>s.locationRestriction).length,4);
  assert.ok(result.searches.every(s=>s.searchAlongRouteParameters.polyline.encodedPolyline===crossCountryPolyline));
  assert.equal(result.body.breakTargetsMinutes.length,24);
  assert.equal(result.body.recommendations.length,24);
  assert.deepEqual(result.body.recommendations.filter(r=>r.stop).map(r=>r.targetMinutes),[240,540,900,1260]);
  assert.ok(result.details.length<=20);
  assert.equal(Object.keys(result.body).length,3);
});

test('long trip with no qualifying stops preserves driving route and explicit gaps, not invented stops',async()=>{
  const result=await invoke(longTrip(),crossCountryRoute);
  assert.equal(result.statusCode,200);
  assert.equal(result.body.route.durationMinutes,1500);
  assert.equal(result.searches.length,8);
  assert.deepEqual(result.details,[]);
  assert.ok(result.body.recommendations.every(r=>r.stop===null));
});

test('long trip still rejects invalid provider data and distinguishes quota failures from exhausted stop coverage',async()=>{
  const primaryFailure=await invoke(longTrip(),crossCountryRoute,200,{placesStatus:429});
  assert.equal(primaryFailure.statusCode,429);
  const regionalFailure=await invoke(longTrip(),crossCountryRoute,200,{searchResponse:body=>({status:body.locationRestriction?429:200,body:{places:[]}})});
  assert.equal(regionalFailure.statusCode,429);
  assert.equal(regionalFailure.body.error.code,'RATE_LIMITED');
});

test('known dog exclusion is maintained for long routes; optional search failure does not discard verified primary results',async()=>{
  let i=0;
  const rejected=await invoke(longTrip(),crossCountryRoute,200,{searchResponse:body=>({body:body.locationRestriction?regionalStop(`region-${i++}`,240):{places:[]}}),detailsBody:{id:'region-0',allowsDogs:false}});
  assert.ok(rejected.body.recommendations.every(r=>r.stop?.provenance.placeId!=='region-0'));
  const partial=await invoke(longTrip(),crossCountryRoute,200,{searchResponse:body=>body.locationRestriction?{status:503}:{body:regionalStop('primary',120)}});
  assert.equal(partial.statusCode,200);
  assert.equal(partial.body.recommendations.find(r=>r.targetMinutes===120).stop.provenance.placeId,'primary');
});

test('native precise-location variant uses same bounded long-route discovery and narrow CORS', async()=>{
  let i=0;
  const body={...longTrip(),origin:'Current location',originCoordinates:{latitude:41.88,longitude:-87.63}};
  const r=await invoke(body,crossCountryRoute,200,{origin:'capacitor://localhost',searchResponse:query=>({body:query.locationRestriction?regionalStop(`region-${i}`, [240,540,900,1260][i++]):{places:[]}})});
  assert.equal(r.statusCode,200);
  assert.equal(r.headers['Access-Control-Allow-Origin'],'capacitor://localhost');
  assert.deepEqual(JSON.parse(r.sent.body).origin,{location:{latLng:{latitude:41.88,longitude:-87.63}}});
  assert.equal(r.searches.length,8);
  assert.equal(r.body.recommendations.filter(r=>r.stop).length,4);
});

// The real preview diagnostic found every candidate over 34 min while max detour
// was ten. Simulate that discrepancy, then return true direct Routes metrics.
function inflatedRoutingSummary() {
  const times=[180,540,900,1260];
  return {places:times.map((t,i)=>({id:`overshoot-${i}`,displayName:{text:`Synthetic candidate ${i}`},location:{latitude:40,longitude:-104}})),
    routingSummaries:times.map(t=>({legs:[{duration:`${t*60}s`},{duration:`${(1500+34-t)*60}s`}]}))};
}
function viaFixture(body,detour=2){
  const index=Number(body.intermediates[0].placeId.split('-').at(-1));
  const t=[180,540,900,1260][index];
  return {routes:[{duration:`${(1500+detour)*60}s`,legs:[{duration:`${t*60}s`},{duration:`${(1500+detour-t)*60}s`}]}]};
}

test('all-high detour regression uses at most four direct Routes verifications, never a guessed offset',async()=>{
  const result=await invoke(longTrip(),crossCountryRoute,200,{placesBody:inflatedRoutingSummary(),viaResponse:body=>({body:viaFixture(body)})});
  assert.equal(result.statusCode,200);
  assert.equal(result.searches.length,8);
  assert.equal(result.verifications.length,4);
  assert.equal(result.details.length,4);
  const recommendations=result.body.recommendations.filter(r=>r.stop);
  assert.deepEqual(recommendations.map(r=>r.targetMinutes),[180,540,900,1260]);
  assert.ok(recommendations.every(r=>r.stop.route.detourMinutes===2));
  for(const verification of result.verifications){
    assert.deepEqual(verification.origin,{address:'Chicago, IL'});
    assert.deepEqual(verification.destination,{address:'Las Vegas, NV'});
    assert.equal(verification.routingPreference,'TRAFFIC_UNAWARE');
  }
});

test('a true excessive or negative verified detour stays unselected',async()=>{
  for(const detour of [35,-4]){
    const r=await invoke(longTrip(),crossCountryRoute,200,{placesBody:inflatedRoutingSummary(),viaResponse:body=>({body:viaFixture(body,detour)})});
    assert.equal(r.statusCode,200);
    assert.ok(r.body.recommendations.every(r=>r.stop===null));
    assert.equal(r.verifications.length,4);
  }
});

test('rate-limited verification is not reported as successful empty coverage',async()=>{
  const r=await invoke(longTrip(),crossCountryRoute,200,{placesBody:inflatedRoutingSummary(),viaResponse:()=>({status:429})});
  assert.equal(r.statusCode,429);
  assert.equal(r.body.error.code,'RATE_LIMITED');
  assert.equal(r.details.length,0);
});
