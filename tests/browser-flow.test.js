const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
// Minimal DOM harness exercises the real event handlers without dependencies or live requests.
function browser(fetch){
  const elements=new Map();
  const documentEvents={};
  const storage=new Map();
  function element(id){if(!elements.has(id)){const classes=new Set(['route','urgent','planError','sample','saved'].includes(id)?['hidden']:[]);elements.set(id,{value:'',textContent:'',innerHTML:'',disabled:false,dataset:{},append(){},after(){},replaceChildren(){},removeAttribute(){},addEventListener(type, handler){this.events[type]=handler},events:{},focus(){},parentElement:{after(){}},setAttribute(){},classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x),toggle(x,on){if(on??!classes.has(x))classes.add(x);else classes.delete(x)}}});}return elements.get(id);}
  const chips=['grass','traffic','restrooms','detour','fenced','lighting'].map(pref=>({...element('chip'+pref),dataset:{pref}}));
  chips.slice(0,4).forEach(chip=>chip.classList.add('active'));
  const pills=['15','30','60'].map(window=>({...element('pill'+window),dataset:{window}}));
  const alternatives=['best','fastest','grass','restrooms'].map(alt=>({...element(alt),dataset:{alt}}));
  for(const [id,value] of Object.entries({from:'New York, NY',to:'Boston, MA',dog:'Conan',age:'Puppy',break:'2.5',detour:'10'}))element(id).value=value;
  element('avoidRelief').checked=true;
  let navigation;
  const context=vm.createContext({document:{addEventListener(type, handler){(documentEvents[type] ??= []).push(handler)},createElement:()=>element(`generated-${elements.size}`),getElementById:element,querySelectorAll:s=>s==='.chip'?chips:s==='.time-pill'?pills:s==='[data-alt]'?alternatives:[]},window:{open:url=>navigation=url,PawstopNative:{getCurrentPosition:async()=>({latitude:40.72,longitude:-74.07})}},fetch,URL,AbortController,AbortSignal,localStorage:{getItem:key=>storage.get(key),setItem:(key,value)=>storage.set(key,value)},scrollTo(){}});
  vm.runInContext(fs.readFileSync(require.resolve('../app.js'),'utf8'),context);
  return {element,documentEvents,storage,pills,alternatives,chips,read:expression=>vm.runInContext(expression,context),navigation:()=>navigation};
}
test('planner awaits real route, renders gaps only, and urgent demo still works',async()=>{
  let resolve,sent;const pending=new Promise(r=>resolve=r);
  const b=browser(async(url,init)=>{assert.equal(url,'/api/plan-route');sent=JSON.parse(init.body);await pending;return {ok:true,json:async()=>({route:{durationMinutes:310,distanceMeters:350000},breakTargetsMinutes:[150,300],recommendations:[{targetMinutes:150,stop:null},{targetMinutes:300,stop:null}]})}});
  const done=b.element('planBtn').onclick();assert.equal(b.element('planBtn').disabled,true);assert.equal(b.element('route').classList.contains('hidden'),true);
  resolve();await done;
  assert.equal(sent.destination,'Boston, MA');assert.equal(sent.lifeStage,'puppy');
  assert.match(b.element('routeMetrics').textContent,/5h 10m.*217 miles/);
  assert.match(b.element('routeLogic').textContent,/Driving route found, but no stops/);
  assert.match(b.element('stops').innerHTML,/PLANNED BREAK 2/);assert.doesNotMatch(b.element('stops').innerHTML,/Hess|Chicago|Navigate|MATCH/);
  b.element('backBtn').onclick();assert.equal(b.element('planner').classList.contains('hidden'),false);
  b.element('plannerDemo').onclick();assert.equal(b.element('urgent').classList.contains('hidden'),false);assert.match(b.element('urgentTitle').textContent,/Demo/);
  for(const button of [...b.pills,...b.alternatives]){button.onclick();assert.ok(b.element('urgentName').textContent);assert.match(b.element('urgentStatus').textContent,/demo estimate/);}
  b.element('navBtn').onclick();assert.match(b.navigation(),/^https:\/\/www.google.com\/maps\/dir/);
  b.element('urgentBack').onclick();assert.equal(b.element('planner').classList.contains('hidden'),false);
  assert.equal(b.element('route').classList.contains('hidden'),true);
});
test('short route has no targets; failures are friendly and allow retry',async()=>{
  const b=browser(async()=>({ok:true,json:async()=>({route:{durationMinutes:20,distanceMeters:20000},breakTargetsMinutes:[],recommendations:[]})}));await b.element('planBtn').onclick();assert.match(b.element('stops').innerHTML,/No planned breaks/);
  for(const fetch of [async()=>{throw Error('private detail')},async()=>({ok:false,json:async()=>({error:{code:'INVALID_INPUT',message:'private detail'}})}),async()=>({ok:true,json:async()=>null})]){
    const b=browser(fetch);await b.element('planBtn').onclick();assert.equal(b.element('planBtn').disabled,false);assert.equal(b.element('planner').classList.contains('hidden'),false);assert.ok(b.element('planError').textContent);assert.doesNotMatch(b.element('planError').textContent,/private detail/);
  }
});

test('independent planner demo reads current form without a request and returns to planner',()=>{
  let requests=0;
  const b=browser(async()=>{requests++;throw Error('No provider available')});
  b.element('dog').value='  Luna  ';b.element('age').value='Senior';
  b.element('detour').value='5';b.element('avoidRelief').checked=false;
  b.chips.forEach(chip=>chip.classList.toggle('active',chip.dataset.pref==='fenced'));
  b.element('plannerDemo').onclick();
  assert.equal(requests,0);assert.equal(b.element('planner').classList.contains('hidden'),true);
  assert.equal(b.element('urgent').classList.contains('hidden'),false);
  assert.equal(b.element('route').classList.contains('hidden'),true);
  assert.equal(b.element('urgentTitle').textContent,'Demo stop for Luna');
  assert.deepEqual(JSON.parse(b.read('JSON.stringify({dogName,lifeStage,maxDetour,avoidRelief,preferences})')),
    {dogName:'Luna',lifeStage:'Senior',maxDetour:5,avoidRelief:false,preferences:{grass:false,traffic:false,restrooms:false,detour:false,fenced:true,lighting:false}});
  b.element('urgentBack').onclick();
  assert.equal(b.element('planner').classList.contains('hidden'),false);
  assert.equal(b.element('urgent').classList.contains('hidden'),true);
  assert.equal(b.element('route').classList.contains('hidden'),true);
  assert.equal(requests,0);
});
test('planner demo remains accessible after route failure without retrying the provider',async()=>{
  let requests=0;const b=browser(async()=>{requests++;throw Error('Provider unavailable')});
  await b.element('planBtn').onclick();b.element('plannerDemo').onclick();
  assert.equal(requests,1);assert.equal(b.element('urgent').classList.contains('hidden'),false);
  b.element('urgentBack').onclick();assert.equal(b.element('planner').classList.contains('hidden'),false);
});

test('NO_STOP_CANDIDATES uses the friendly allowlisted message and allows retry', async () => {
  const b = browser(async () => ({ ok: false, json: async () => ({ error: { code: 'NO_STOP_CANDIDATES', message: 'private provider text' } }) }));
  await b.element('planBtn').onclick();
  assert.equal(b.element('planError').textContent, "We couldn't find a suitable Pawstop along this route.");
  assert.equal(b.element('planBtn').disabled, false);
});

function normalizedStop(overrides={}){
  return {id:'real-1',name:'Riverside Meadow',primaryType:'recreation_area',address:'12 River Road',
    route:{tripMinutes:144.4,detourMinutes:6.2,targetMinutes:150,deltaMinutes:-5.6,timingLabel:'Close to planned break'},
    pawstop:{matchScore:82,plannedFitScore:79.5,why:['Reported restrooms available.','Inferred: open grass.']},
    attributes:{restrooms:{value:true,confidence:'confirmed'},parking:{value:true,confidence:'confirmed'},largeGrass:{value:true,confidence:'inferred'},dogsAllowed:{value:null,confidence:'unknown'},fenced:{value:false,confidence:'confirmed'},lighting:{value:true,confidence:'unknown'},dogTraffic:{value:'low',confidence:'inferred'},dedicatedDogArea:{value:null,confidence:'unknown'}},
    navigation:{googleMapsUrl:'https://maps.google.com/?cid=123&mode=driving'},provenance:{provider:'google',placeId:'private-place-id'},...overrides};
}
async function planned(recommendations){
  const b=browser(async()=>({ok:true,json:async()=>({route:{durationMinutes:500,distanceMeters:700000},breakTargetsMinutes:recommendations.map(r=>r.targetMinutes),recommendations})}));
  await b.element('planBtn').onclick();return b;
}
test('normalized recommendation renders identity, product match, real timing, and backend explanations',async()=>{
  const stop=normalizedStop();const before=JSON.stringify(stop);
  const b=await planned([{targetMinutes:150,stop}]);const html=b.element('stops').innerHTML;
  for(const text of ['PLANNED BREAK 1 · 2h 30m','Riverside Meadow','Recreation area','12 River Road','82 MATCH','2h 24m into trip','+6 min detour','Close to planned break','Reported restrooms available.','Inferred: open grass.','Restrooms','Parking','Large grass · inferred','Low dog traffic · inferred','Dog access not confirmed']) assert.ok(html.includes(text),text);
  assert.ok(html.includes('href="https://maps.google.com/?cid=123&amp;mode=driving" target="_blank" rel="noopener"'));
  assert.doesNotMatch(html,/79\.5|private-place-id|Lighting|No restrooms|dog-friendly|Hess/);
  assert.equal(JSON.stringify(stop),before);
  assert.equal(b.element('routeFrom').textContent,'New York, NY');assert.equal(b.element('routeTo').textContent,'Boston, MA');
  assert.equal(b.element('dogName').textContent,'Conan');assert.equal(b.element('profile').textContent,'Puppy');
  assert.equal(b.element('breakPlan').textContent,'Every 2h 30m');assert.equal(b.element('maxDetour').textContent,'10 min');
});
test('optional fields and null navigation are omitted safely; zero detour and confirmed dog access are explicit',async()=>{
  const stop=normalizedStop({primaryType:null,address:null,navigation:null});
  stop.route.detourMinutes=.2;stop.attributes.dogsAllowed={value:true,confidence:'confirmed'};
  const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
  assert.match(html,/No meaningful route detour/);assert.doesNotMatch(html,/recommendation-nav/);
  assert.match(html,/Dogs allowed/);assert.doesNotMatch(html,/class="dog-access"/);
  assert.doesNotMatch(html,/href=|Recreation area|12 River Road/);
});
test('inferred dog permission stays labeled and partial coverage preserves API itinerary order',async()=>{
  const first=normalizedStop();first.attributes.dogsAllowed={value:true,confidence:'inferred'};
  const last=normalizedStop({id:'real-2',name:'Later Park'});last.route={tripMinutes:460,detourMinutes:14,targetMinutes:450,deltaMinutes:10,timingLabel:'Returned timing label'};
  const html=(await planned([{targetMinutes:150,stop:first},{targetMinutes:300,stop:null},{targetMinutes:450,stop:last}])).element('stops').innerHTML;
  assert.match(html,/Dogs allowed · inferred/);assert.match(html,/Dog access not confirmed/);
  assert.match(html,/PLANNED BREAK 2 · 5h 0m/);assert.match(html,/No strong Pawstop match/);
  assert.match(html,/current timing and fit requirements/);assert.match(html,/Returned timing label/);
  assert.match(html,/\+14 min detour/);assert.ok(html.indexOf('Riverside Meadow')<html.indexOf('No strong Pawstop match'));assert.ok(html.indexOf('No strong Pawstop match')<html.indexOf('Later Park'));
  assert.doesNotMatch(html,/provider failure|Stop location not yet available/);
});
test('public strings are escaped instead of interpreted as markup',async()=>{
  const stop=normalizedStop({name:'<img onerror="bad">',address:'A & B'});stop.pawstop.why=['<script>bad</script>'];
  const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
  assert.match(html,/&lt;img/);assert.match(html,/A &amp; B/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<img|<script/);
});
test('route preferences are passed through unchanged and all normalized errors remain sanitized',async()=>{
  let request;const b=browser(async(_,init)=>{request=JSON.parse(init.body);return {ok:true,json:async()=>({route:{durationMinutes:20,distanceMeters:20000},breakTargetsMinutes:[],recommendations:[]})}});
  b.chips[0].onclick();b.element('detour').value='4';b.element('avoidRelief').checked=false;
  await b.element('planBtn').onclick();assert.equal(request.preferences.largeGrass,false);assert.equal(request.preferences.restrooms,true);assert.equal(request.preferences.avoidDedicatedReliefAreas,false);assert.equal(request.maxDetourMinutes,4);
  for(const code of ['INVALID_INPUT','NO_STOP_CANDIDATES','ROUTE_NOT_FOUND','PROVIDER_ERROR','RATE_LIMITED']){
    const e=browser(async()=>({ok:false,json:async()=>({error:{code,message:'secret'}})}));await e.element('planBtn').onclick();
    assert.equal(e.element('planError').textContent,e.read(`routeErrors.${code}`));assert.equal(e.element('planBtn').disabled,false);assert.equal(e.element('planStatus').textContent,'');
  }
});
test('missing recommendation contract is a sanitized error, never reconstructed stops',async()=>{
  const b=browser(async()=>({ok:true,json:async()=>({route:{durationMinutes:200,distanceMeters:20000},breakTargetsMinutes:[150]})}));await b.element('planBtn').onclick();
  assert.equal(b.element('planError').textContent,b.read('routeErrors.PROVIDER_ERROR'));assert.equal(b.element('route').classList.contains('hidden'),true);
});

test('route intro describes real ranking and preserves the dynamic dog name',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  assert.match(html,/Breaks planned for <strong id="dogName"><\/strong> around your route and selected cadence\./);
  assert.doesNotMatch(html,/Stop locations are coming next/);
});
test('real route markup has no demo action or curated-demo copy',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  const route=html.split('<section id="route"')[1].split('</section>')[0];
  assert.match(route, /id="tripUrgent"/);
  assert.doesNotMatch(route,/demo|needStop|needText|curated/i);
  const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
  assert.doesNotMatch(app,/urgentOrigin|needStop|needText/);
});
test('unknown dog access uses one dedicated disclosure without duplicate Why reasons',async()=>{
  for(const caveat of ['Dog access is not confirmed.','Dog access not confirmed.','Dog access not yet confirmed.','Dog permission is unknown.','Dogs allowed: unconfirmed.']){
    const stop=normalizedStop();stop.pawstop.why=[caveat,'Reported restrooms available.','Small route detour.'];
    const before=JSON.stringify(stop);
    const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
    assert.equal((html.match(/class="dog-access"/g)||[]).length,1);
    assert.match(html,/class="dog-access">Dog access not confirmed/);
    assert.ok(!html.includes(`<li>${caveat}</li>`));
    assert.match(html,/<li>Reported restrooms available[.]<\/li>/);
    assert.match(html,/<li>Small route detour[.]<\/li>/);
    assert.equal(JSON.stringify(stop),before);
  }
});
test('Why filtering preserves distinct evidence facts and non-unknown dog-access reasons',async()=>{
  const stop=normalizedStop();
  stop.pawstop.why=['Dog access is inferred, not confirmed.','Dogs allowed on leash only.','Dog access is not confirmed. Check seasonal restrictions.','Restroom access is not confirmed.'];
  const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
  for(const reason of stop.pawstop.why)assert.ok(html.includes(`<li>${reason}</li>`));
  for(const confidence of ['confirmed','inferred']){
    const known=normalizedStop();known.attributes.dogsAllowed={value:true,confidence};
    known.pawstop.why=['Dog access is not confirmed.'];
    const result=(await planned([{targetMinutes:150,stop:known}])).element('stops').innerHTML;
    assert.match(result,/<li>Dog access is not confirmed[.]<\/li>/);
  }
});
test('hyphenated and underscored normalized place types display as spaces without mutation',async()=>{
  for(const [primaryType,label] of [['rest-area','Rest area'],['recreation_area','Recreation area']]){
    const stop=normalizedStop({primaryType});
    const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
    assert.ok(html.includes(`<span class="type-badge">${label}</span>`));assert.equal(stop.primaryType,primaryType);
  }
});

test('real cards display only normalized evidence-strength badges alongside match',async()=>{
  for(const [evidenceStrength,label] of [['strong','MORE DETAILS CONFIRMED'],['moderate','SOME DETAILS CONFIRMED'],['limited','SOME DETAILS UNCONFIRMED'],['very_limited','MOST DETAILS UNCONFIRMED'],[null,null]]){
    const stop=normalizedStop();stop.pawstop={...stop.pawstop,evidenceStrength,evidenceCoverage:40,why:['Dog access is not confirmed.']};
    const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
    assert.match(html,/82 MATCH/);
    if(label)assert.ok(html.includes(`<span class="evidence-badge">${label}</span>`));else assert.doesNotMatch(html,/class="evidence-badge"/);
    assert.doesNotMatch(html,/<li>Dog access is not confirmed[.]<\/li>/);assert.match(html,/class="dog-access">Dog access not confirmed/);assert.doesNotMatch(html,/40%|confidence percentage|safety confidence/);
  }
});

test('place website is a quiet separate returned verification link without a policy claim',async()=>{
  const stop=normalizedStop({verification:{placeWebsiteUrl:'https://example.org/park?a=1&b=2'}});
  const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
  assert.ok(html.includes('href="https://example.org/park?a=1&amp;b=2" target="_blank" rel="noopener">Place website ↗'));
  assert.match(html,/Dog access not confirmed/);assert.doesNotMatch(html,/Official policy/);
  const missing=(await planned([{targetMinutes:150,stop:normalizedStop({verification:null})}])).element('stops').innerHTML;
  assert.doesNotMatch(missing,/Place website/);
});

for(const destination of ['Boston, MA','Nashville, TN','Chicago, IL']){
  test(`real Jersey City → ${destination} route cannot launch curated demo`,async()=>{
    let request;
    const stop=normalizedStop();
    const b=browser(async(_,init)=>{request=JSON.parse(init.body);return {ok:true,json:async()=>({route:{durationMinutes:500,distanceMeters:700000},breakTargetsMinutes:[150],recommendations:[{targetMinutes:150,stop}]})}});
    b.element('from').value='Jersey City, NJ';b.element('to').value=destination;
    await b.element('planBtn').onclick();
    assert.equal(request.destination,destination);assert.equal(b.element('routeTo').textContent,destination);
    assert.match(b.element('stops').innerHTML,/Riverside Meadow/);assert.equal(b.element('needStop').onclick,undefined);
    b.element('plannerDemo').onclick(); // Even a programmatic call cannot launch from route results.
    assert.equal(b.element('urgent').classList.contains('hidden'),true);assert.equal(b.element('route').classList.contains('hidden'),false);
    b.element('backBtn').onclick();b.element('plannerDemo').onclick();
    assert.equal(b.element('urgent').classList.contains('hidden'),false);assert.equal(b.element('urgentTitle').textContent,'Demo stop for Conan');
    b.element('urgentBack').onclick();assert.equal(b.element('planner').classList.contains('hidden'),false);
    assert.equal(b.element('route').classList.contains('hidden'),true);
  });
}
test('planner and urgent screen prominently disclose fixed route and simulated context',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  const planner=html.split('<section id="planner"')[1].split('</section>')[0];
  assert.match(planner,/type="button" aria-describedby="plannerDemoContext">Preview urgent-stop demo/);
  assert.match(planner,/id="plannerDemoContext"[^>]*>Curated Jersey City → Chicago example\. Not based on your entered route or live location\./);
  const urgent=html.split('<section id="urgent"')[1].split('</section>')[0];
  assert.match(urgent,/URGENT-STOP DEMO/);assert.match(urgent,/Curated Jersey City → Chicago example/);
  assert.match(urgent,/Stops are curated and timing is simulated, not based on your planned route or live location/);
  assert.doesNotMatch(urgent,/stop ahead|How soon does Conan/);
});
test('planner demo cannot interrupt an in-flight real route request',async()=>{
  let resolve;const pending=new Promise(r=>resolve=r);
  const b=browser(async()=>{await pending;return {ok:true,json:async()=>({route:{durationMinutes:20,distanceMeters:20000},breakTargetsMinutes:[],recommendations:[]})}});
  const done=b.element('planBtn').onclick();b.element('plannerDemo').onclick();
  assert.equal(b.element('urgent').classList.contains('hidden'),true);
  resolve();await done;assert.equal(b.element('route').classList.contains('hidden'),false);
});


test('mixed real recommendations render selective evidence, MATCH, gaps, and API order',async()=>{
  const first=normalizedStop({lat:40.2,lng:-74.3});
  first.attributes.largeGrass={value:null,confidence:'unknown'};
  first.attributes.dogTraffic={value:null,confidence:'unknown'};
  const second=normalizedStop({name:'Second Park'});
  second.route={...second.route,tripMinutes:302,targetMinutes:300};
  second.attributes.dogsAllowed={value:true,confidence:'confirmed'};
  const html=(await planned([{targetMinutes:150,stop:first},{targetMinutes:300,stop:second},{targetMinutes:450,stop:null}])).element('stops').innerHTML;
  for(const text of ['Riverside Meadow','Second Park','82 MATCH','Restrooms','Parking','Dogs allowed','Dog access not confirmed','No strong Pawstop match'])assert.ok(html.includes(text),text);
  assert.doesNotMatch(html,/% MATCH|% FIT|Stop location not yet available|Hess/);
  assert.doesNotMatch(html.split('</article>')[0],/Large grass|Low dog traffic/);
  assert.equal((html.match(/Dog access not confirmed/g)||[]).length,1);
  assert.ok(html.indexOf('Riverside Meadow')<html.indexOf('Second Park'));
  assert.ok(html.indexOf('Second Park')<html.indexOf('No strong Pawstop match'));
});
test('real navigation uses submitted route snapshot and selected coordinates without a key',async()=>{
  const b=await planned([{targetMinutes:150,stop:normalizedStop({lat:40.2,lng:-74.3})}]);
  b.element('from').value='Changed after submission';
  const url=new URL(b.read('recommendationNavUrl(routePlan.recommendations[0].stop)'));
  assert.equal(url.origin+url.pathname,'https://www.google.com/maps/dir/');
  for(const [key,value] of Object.entries({api:'1',origin:'New York, NY',destination:'Boston, MA',waypoints:'40.2,-74.3',travelmode:'driving'}))assert.equal(url.searchParams.get(key),value);
  assert.doesNotMatch(url.href,/key=/i);
  assert.match(b.element('stops').innerHTML,/target="_blank" rel="noopener">Open in Google Maps/);
});
test('invalid coordinates fall back only to safe public Google Maps links',async()=>{
  for(const coords of [{},{lat:91,lng:0},{lat:0,lng:181},{lat:'40',lng:2},{lat:null,lng:null}]){
    const html=(await planned([{targetMinutes:150,stop:normalizedStop(coords)}])).element('stops').innerHTML;
    assert.match(html,/href="https:\/\/maps.google.com\/\?cid=123&amp;mode=driving"/);
  }
  for(const url of ['javascript:alert(1)','https://evil.example/','https://www.google.com@evil.example/','https://maps.google.com.evil.example/',null]){
    const html=(await planned([{targetMinutes:150,stop:normalizedStop({navigation:{googleMapsUrl:url}})}])).element('stops').innerHTML;
    assert.doesNotMatch(html,/recommendation-nav/);
  }
});
test('malformed individual stops become gaps while later recommendations survive',async()=>{
  for(const bad of [{},normalizedStop({name:'  '}),normalizedStop({route:{tripMinutes:NaN,detourMinutes:2}}),normalizedStop({pawstop:{matchScore:Infinity,why:[]}})]){
    const b=await planned([{targetMinutes:150,stop:bad},{targetMinutes:300,stop:normalizedStop({name:'Later valid stop'})}]);
    assert.match(b.element('stops').innerHTML,/No strong Pawstop match[\s\S]*Later valid stop/);
    assert.equal(b.element('route').classList.contains('hidden'),false);
  }
});
test('all provider text including type and malicious anchors stays escaped',async()=>{
  const stop=normalizedStop({name:'<script>alert(1)</script>',address:'<img src=x onerror="alert(1)">',primaryType:'<a href="javascript:alert(1)">bad</a>'});
  stop.pawstop.why=['<a onclick="alert(1)">reason</a>'];
  const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
  for(const escaped of ['&lt;script&gt;','&lt;img','&lt;a','&quot;'])assert.ok(html.includes(escaped));
  assert.doesNotMatch(html,/<script|<img|<a onclick|<a href="javascript/);
});
test('explanations stay compact and unknown dog access remains visible beyond truncation',async()=>{
  const stop=normalizedStop();stop.pawstop.why=['One','Two','Three','Four','Dog permission is unknown.'];
  const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
  assert.equal((html.match(/<li>/g)||[]).length,4);
  assert.match(html,/Dog access not confirmed/);
});
test('active frontend copy has no stale discovery placeholders',()=>{
  for(const file of ['../app.js','../index.html'])assert.doesNotMatch(fs.readFileSync(require.resolve(file),'utf8'),/Stop locations are coming next|Real stop discovery is the next V2.2 phase|no real stop recommendations yet/);
});


test('tester-facing header uses beta rather than internal phase language',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  assert.match(html,/class="version">BETA<\/span>/);
  assert.doesNotMatch(html,/V2\.2 PHASE 1/);
});

test('malformed provider address codes are hidden without changing normal street addresses',async()=>{
  const malformed=normalizedStop({address:'936837, 149838 State Rte 1830, Reynoldsville, PA 15851, USA'});
  const malformedHtml=(await planned([{targetMinutes:150,stop:malformed}])).element('stops').innerHTML;
  assert.match(malformedHtml,/Reynoldsville, PA 15851, USA/);
  assert.doesNotMatch(malformedHtml,/936837|149838/);

  const carlisle=normalizedStop({address:'17015, mile marker 38, 38 I-81, Carlisle, PA 17015, USA'});
  const carlisleHtml=(await planned([{targetMinutes:150,stop:carlisle}])).element('stops').innerHTML;
  assert.match(carlisleHtml,/Carlisle, PA 17015, USA/);
  assert.doesNotMatch(carlisleHtml,/17015, mile marker 38|38 I-81/);

  const normal=normalizedStop({address:'12345 Main St, Springfield, PA 19000, USA'});
  const normalHtml=(await planned([{targetMinutes:150,stop:normal}])).element('stops').innerHTML;
  assert.match(normalHtml,/12345 Main St, Springfield, PA 19000, USA/);
});

test('route explanation uses consumer-facing recommendation language',()=>{
  const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
  assert.match(app,/looks for real stops near each planned break/);
  assert.match(app,/leaves that break open rather than forcing a poor match/);
  assert.doesNotMatch(app,/Gaps remain explicit where no strong match was found/);
});


test('rest-area sub-facility names use the named service plaza when available',async()=>{
  const stop=normalizedStop({
    name:'Truckers Lounge',
    primaryType:'rest-area',
    address:'Middle Ridge Service Plaza, Ohio Tpke Westbound, Amherst, OH 44001, USA'
  });
  const html=(await planned([{targetMinutes:150,stop}])).element('stops').innerHTML;
  assert.match(html,/Middle Ridge Service Plaza/);
  assert.doesNotMatch(html,/>Truckers Lounge</);
  assert.match(html,/82 MATCH/);

  const ordinary=normalizedStop({name:'Willington Rest Area, I-84 Eastbound',primaryType:'rest-area',address:'I-84, Willington, CT 06279, USA'});
  const ordinaryHtml=(await planned([{targetMinutes:150,stop:ordinary}])).element('stops').innerHTML;
  assert.match(ordinaryHtml,/Willington Rest Area, I-84 Eastbound/);
});

test('route heading groups endpoints and wraps long labels on mobile',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  const css=fs.readFileSync(require.resolve('../style.css'),'utf8');
  assert.match(html,/class="route-destination"/);
  assert.match(css,/#routeFrom,\.route-destination\{display:inline-block;max-width:100%;overflow-wrap:anywhere\}/);
});


test('native shell uses production Pawstop API while web keeps relative routing',()=>{
  const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
  assert.match(app,/NATIVE_API_ORIGIN="https:\/\/pawstop-one\.vercel\.app"/);
  assert.match(app,/location\.protocol==="capacitor:"/);
  assert.match(app,/fetch\(apiUrl\("\/api\/plan-route"\)/);
});


test('native app UI and behavior hooks stay isolated from the web surface',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  const css=fs.readFileSync(require.resolve('../style.css'),'utf8');
  const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
  assert.match(html,/id="useLocation" class="native-only native-action"/);
  assert.match(html,/id="shareRoute" class="native-share"/);
  assert.match(css,/\.native-only\{display:none!important\}/);
  assert.match(css,/\.native-app \.native-only\{display:inline-flex!important\}/);
  assert.match(app,/currentOriginCoordinates/);
  assert.match(app,/PawstopNative/);
  assert.match(app,/pawstop\.nativeProfile\.v1/);
  assert.match(app,/originCoordinates:currentOriginCoordinates/);
});

test('mobile build injects a bundled native bridge with location share and haptics',()=>{
  const build=fs.readFileSync(require.resolve('../scripts/build-mobile.mjs'),'utf8');
  const bridge=fs.readFileSync(require.resolve('../mobile/native-bridge.js'),'utf8');
  assert.match(build,/native-bridge\.js/);
  assert.match(build,/esbuild/);
  assert.match(bridge,/@capacitor\/geolocation/);
  assert.match(bridge,/@capacitor\/share/);
  assert.match(bridge,/@capacitor\/haptics/);
});


test('native location bridge uses a bounded short-lived watch and falls back to WKWebView geolocation',()=>{
  const bridge=fs.readFileSync(require.resolve('../mobile/native-bridge.js'),'utf8');
  assert.match(bridge,/function withTimeout/);
  assert.match(bridge,/Geolocation\.watchPosition/);
  assert.match(bridge,/Geolocation\.clearWatch/);
  assert.match(bridge,/navigator\.geolocation\.getCurrentPosition/);
  assert.match(bridge,/withTimeout\(pluginPosition\(\), 35000\)/);
  assert.match(bridge,/withTimeout\(webviewPosition\(\), 20000\)/);
});


test('native location feedback is shown beside the location button',()=>{
  const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
  const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
  assert.match(html,/id="locationStatus"/);
  assert.match(app,/Current location selected\./);
  assert.match(app,/Location wasn’t available/);
  assert.match(app,/Location access is off for Pawstop/);
});

test('native location tries WKWebView after plugin permission failures',()=>{
  const bridge=fs.readFileSync(require.resolve('../mobile/native-bridge.js'),'utf8');
  assert.match(bridge,/catch \(pluginError\)/);
  assert.match(bridge,/withTimeout\(webviewPosition\(\), 20000\)/);
  assert.match(bridge,/makeLocationError\('LOCATION_DENIED'\)/);
  assert.match(bridge,/makeLocationError\('LOCATION_UNAVAILABLE'\)/);
});


test('native iOS shell explicitly allows vertical route scrolling',()=>{
  const css=fs.readFileSync(require.resolve('../style.css'),'utf8');
  assert.match(css,/html\.native-app,html\.native-app body\{[^}]*overflow-y:auto!important/);
  assert.match(css,/-webkit-overflow-scrolling:touch/);
  assert.match(css,/touch-action:auto!important/);
  assert.match(css,/html\.native-app button,html\.native-app input,html\.native-app select\{touch-action:auto!important\}/);
  assert.match(css,/html\.native-app main\{min-height:100vh;height:auto;overflow:visible\}/);
});


test('native iOS does not force pan-y or manipulation on interactive controls',()=>{
  const css=fs.readFileSync(require.resolve('../style.css'),'utf8');
  const nativeBlock=css.slice(css.indexOf('html.native-app,html.native-app body'));
  assert.doesNotMatch(nativeBlock,/touch-action:pan-y/);
  assert.match(nativeBlock,/button,html\.native-app input,html\.native-app select\{touch-action:auto!important\}/);
});




test('native iOS current position uses a recoverable watch and ignores transient location events',()=>{
  const bridge=fs.readFileSync(require.resolve('../mobile/native-bridge.js'),'utf8');
  const start=bridge.indexOf('async function pluginPosition()');
  const end=bridge.indexOf('function webviewPosition()');
  const pluginBlock=bridge.slice(start,end);
  assert.match(pluginBlock,/Geolocation\.watchPosition/);
  assert.match(pluginBlock,/Geolocation\.clearWatch/);
  assert.doesNotMatch(pluginBlock,/checkPermissions/);
  assert.doesNotMatch(pluginBlock,/requestPermissions/);
  assert.match(pluginBlock,/maximumAge: 300000/);
  assert.match(pluginBlock,/OS-PLUG-GLOC-0002/);
  assert.match(pluginBlock,/OS-PLUG-GLOC-0010/);
  assert.match(pluginBlock,/LOCATION_WATCH_TIMEOUT/);
  assert.match(bridge,/withTimeout\(pluginPosition\(\), 35000\)/);
});


test('native beta location failures surface the exact plugin diagnostic code',()=>{
  const bridge=fs.readFileSync(require.resolve('../mobile/native-bridge.js'),'utf8');
  const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
  assert.match(bridge,/pawstopDiagnostic/);
  assert.match(bridge,/Pawstop location diagnostic/);
  assert.match(app,/Diagnostic:/);
  assert.match(app,/LOCATION_SERVICES_DISABLED/);
  assert.match(app,/LOCATION_RESTRICTED/);
  assert.match(app,/LOCATION_TIMEOUT/);
});


test('native iOS location watch clears itself after the first valid fix',()=>{
  const bridge=fs.readFileSync(require.resolve('../mobile/native-bridge.js'),'utf8');
  const start=bridge.indexOf('async function pluginPosition()');
  const end=bridge.indexOf('function webviewPosition()');
  const pluginBlock=bridge.slice(start,end);
  assert.match(pluginBlock,/if \(position\) \{[\s\S]*finish\(resolve, position\)/);
  assert.match(pluginBlock,/cleanup\(\)/);
  assert.match(pluginBlock,/clearWatch/);
});


test('iOS sync generates and registers direct Apple CoreLocation plugin',()=>{
  const configure=fs.readFileSync(require.resolve('../scripts/configure-ios.mjs'),'utf8');
  const bridge=fs.readFileSync(require.resolve('../mobile/native-bridge.js'),'utf8');
  assert.match(configure,/PawstopLocationPlugin/);
  assert.match(configure,/CLLocationManager/);
  assert.match(configure,/requestLocation/);
  assert.match(configure,/didFailWithError/);
  assert.match(configure,/registerPluginInstance\(PawstopLocationPlugin\(\)\)/);
  assert.match(configure,/customClass="ViewController" customModule="App"/);
  assert.match(configure,/PawstopNative\.swift in Sources/);
  assert.match(bridge,/registerPlugin\('PawstopLocation'\)/);
  assert.match(bridge,/directCoreLocationPosition/);
  assert.match(bridge,/PAWSTOP_CORELOCATION_TIMEOUT/);
});


test('custom iOS bridge inherits the app target module so local plugin registration runs',()=>{
  const configure=fs.readFileSync(require.resolve('../scripts/configure-ios.mjs'),'utf8');
  assert.match(configure,/customModuleProvider="target"/);
  assert.match(configure,/registerPluginInstance\(PawstopLocationPlugin\(\)\)/);
});

test('location beta diagnostic prioritizes direct CoreLocation failure code',()=>{
  const app=fs.readFileSync(require.resolve('../app.js'),'utf8');
  assert.match(app,/pawstopDiagnostic\?\.directCode/);
  assert.match(app,/directCode\|\|pluginCode/);
});


test('iOS SceneDelegate instantiates Pawstop custom bridge controller',()=>{
  const configure=fs.readFileSync(require.resolve('../scripts/configure-ios.mjs'),'utf8');
  assert.match(configure,/SceneDelegate\.swift/);
  assert.match(configure,/window\?\.rootViewController = ViewController\(\)/);
  assert.match(configure,/window\?\.rootViewController = CAPBridgeViewController\(\)/);
});


test('direct iOS location bridge requests foreground permission and one location',()=>{
  const configure=fs.readFileSync(require.resolve('../scripts/configure-ios.mjs'),'utf8');
  const bridge=fs.readFileSync(require.resolve('../mobile/native-bridge.js'),'utf8');

  assert.match(configure,/NSLocationWhenInUseUsageDescription/);
  assert.match(configure,/case \.notDetermined:\s+manager\.requestWhenInUseAuthorization\(\)/);
  assert.match(configure,/guard manager === self\.manager, !requestedLocation else \{ return \}\s+requestedLocation = true\s+manager\.requestLocation\(\)/);
  assert.match(configure,/locationManagerDidChangeAuthorization[\s\S]*case \.authorizedWhenInUse, \.authorizedAlways:\s+requestLocation\(manager\)/);
  assert.doesNotMatch(configure,/CLLocationUpdate\.liveUpdates|CLServiceSession\(/);
  assert.match(bridge,/withTimeout\(directCoreLocationPosition\(\), 60000, 'PAWSTOP_NATIVE_BRIDGE_TIMEOUT'\)/);
});

test('replanning uses current coordinates, preserves cadence, and excludes the skipped stop', async()=>{
  const requests=[];
  const b=browser(async(url, init)=>{
    assert.equal(url, '/api/plan-route');
    const request=JSON.parse(init.body);
    requests.push(request);
    const target=request.firstBreakMinutes ?? request.breakCadenceMinutes;
    return {ok:true,json:async()=>({
      route:{durationMinutes:120,distanceMeters:100000},
      breakTargetsMinutes:[target],
      recommendations:[{targetMinutes:target,stop:normalizedStop()}]
    })};
  });
  b.element('break').value='1';
  await b.element('planBtn').onclick();
  await b.element('stopSooner').events.click();
  assert.equal(requests[1].firstBreakMinutes,15);
  assert.equal(requests[1].breakCadenceMinutes,60);
  assert.deepEqual(requests[1].originCoordinates,{latitude:40.72,longitude:-74.07});
  await b.element('skipStop').events.click();
  assert.equal(requests[2].firstBreakMinutes,60);
  assert.deepEqual(requests[2].avoidPlaceIds,['private-place-id']);
  assert.match(b.element('replanStatus').textContent,/Stop skipped/);
});

test('sample trip opens and returns to untouched planner without calling providers', ()=>{
  const b=browser(()=>assert.fail('Sample trips must work offline'));
  b.element('from').value='My entered origin';
  b.element('sampleTrip').events.click();
  assert.equal(b.element('sample').classList.contains('hidden'),false);
  assert.match(b.element('sampleStops').innerHTML,/Mill Creek Park/);
  b.element('sampleBack').events.click();
  assert.equal(b.element('planner').classList.contains('hidden'),false);
  assert.equal(b.element('from').value,'My entered origin');
});

test('a saved planned stop stores just its place ID and can be removed from Saved stops', async()=>{
  const b=await planned([{targetMinutes:150,stop:normalizedStop()}]);
  assert.match(b.element('stops').innerHTML,/Save this stop/);
  const button={dataset:{saveStop:'planned:0'},setAttribute(){}};
  const click=target=>b.documentEvents.click.forEach(handle=>handle({target:{closest:selector=>selector==='[data-save-stop]'?target:null}}));
  click(button);
  assert.equal(button.textContent,'Saved stop');
  assert.deepEqual(JSON.parse(b.storage.get('pawstop.savedStops.v2')),['private-place-id']);
  click({dataset:{saveStop:'saved:0'}});
  assert.deepEqual(JSON.parse(b.storage.get('pawstop.savedStops.v2')),[]);
  assert.match(b.element('savedStops').innerHTML,/No saved stops yet/);
});

test('shared routes include usable stop links and omit the current GPS origin', async()=>{
  const b=await planned([{targetMinutes:150,stop:normalizedStop()}]);
  const message=b.read('routeShareMessage(routePlan, "Current location", "Boston, MA")');
  assert.match(message,/Trip to Boston, MA/);
  assert.match(message,/Riverside Meadow/);
  assert.match(message,/waypoint_place_ids=private-place-id/);
  assert.match(message,/destination_place_id=private-place-id/);
  assert.doesNotMatch(message,/origin=|Current location/);
});

test('check-in controls open an editable message for the selected stop', async()=>{
  const b=await planned([{targetMinutes:150,stop:normalizedStop()}]);
  b.element('tripShare').showModal=()=>{};
  const button={dataset:{checkIn:'planned:0'}};
  for(const click of b.documentEvents.click){
    click({target:{closest:selector=>selector==='[data-check-in]'?button:null}});
  }
  assert.match(b.element('tripShareText').value,/We made it to Riverside Meadow/);
  assert.equal(b.element('tripSharePhotoLabel').classList.contains('hidden'),false);
});
