// Curated data is used only by the separate urgent-stop demo.
const stops=[
{id:"hess",name:"Hess Recreation Area",type:"Recreation area",place:"Danville, PA",address:"843 Meadow Ln, Danville, PA 17821",tripMinutes:145,detour:6,minutes:26,grass:5,traffic:4,restrooms:5,fenced:1,lighting:3,relief:false,tags:["🌱 115-acre recreation area","🐕 Leashed dogs permitted","🚻 Year-round restrooms","🚗 Parking"],why:"Large public recreation area with fields and trails, while avoiding a concentrated highway pet-relief area.",confidence:"High",provenance:"Official MARC park page + official park rules",source:"https://montourrec.com/hess-fields/",caveat:"Dog traffic and current grass condition are not live-verified.",reports:{grass:"Good",traffic:"Low",clean:"Good"},verified:"Prototype demo observation"},
{id:"brandy",name:"Brandy Springs Park",type:"Community park",place:"Mercer, PA",address:"197 William T Wardle Dr, Mercer, PA 16137",tripMinutes:295,detour:7,minutes:31,grass:4,traffic:2,restrooms:3,fenced:4,lighting:3,relief:true,tags:["🌱 Community park","🚗 Parking","🐕 Dog facilities on site","🧺 Recreation space"],why:"A substantial community park near the corridor. A dedicated dog area lowers the match when you prefer to avoid concentrated dog-relief spaces.",confidence:"Medium",provenance:"Official park site + current place data",source:"https://www.brandyspringspark.com/",caveat:"Field verification of pet access outside the dedicated dog park is still needed.",reports:{grass:"Good",traffic:"Medium",clean:"Unknown"},verified:"Demo data only"},
{id:"mill",name:"Mill Creek Park",type:"MetroPark",place:"Youngstown, OH",address:"1001 Canfield Rd, Youngstown, OH 44511",tripMinutes:435,detour:7,minutes:24,grass:5,traffic:3,restrooms:3,fenced:1,lighting:3,relief:false,tags:["🌳 Large park system","🐕 Leashed pets on trails + drives","🚗 Parking","🥾 Walking options"],why:"A large park system where leashed pets are explicitly permitted on trails and drives, offering more room than a highway relief area.",confidence:"High",provenance:"Official Mill Creek MetroParks rules + park information",source:"https://www.millcreekmetroparks.org/park-rules-regulations/",caveat:"Pets are not permitted in picnic, recreation, or garden areas; navigation should target a pet-permitted access point.",reports:{grass:"Good",traffic:"Medium",clean:"Good"},verified:"Demo data only"},
{id:"wildwood",name:"Wildwood Preserve Metropark",type:"Nature preserve",place:"Toledo, OH",address:"5100 W Central Ave, Toledo, OH 43615",tripMinutes:575,detour:6,minutes:29,grass:5,traffic:3,restrooms:5,fenced:1,lighting:2,relief:false,tags:["🌱 493-acre preserve","🐕 Dogs welcome on leash","🚗 Designated parking","🥾 Trails"],why:"Large preserve with extensive outdoor space. Metroparks Toledo explicitly welcomes leashed dogs in Wildwood.",confidence:"High",provenance:"Official Metroparks Toledo Wildwood page + park rules",source:"https://metroparkstoledo.com/wildwoodpreserve",caveat:"Open 7 a.m. to dark. Current dog traffic and grass condition need community verification.",reports:{grass:"Excellent",traffic:"Medium",clean:"Good"},verified:"Demo data only"},
{id:"patrick",name:"St. Patrick's County Park",type:"County park",place:"South Bend, IN",address:"50651 Laurel Rd, South Bend, IN 46637",tripMinutes:700,detour:7,minutes:33,grass:5,traffic:4,restrooms:5,fenced:1,lighting:3,relief:false,tags:["🌳 398 acres","🐕 Leashed dogs documented","🚻 Restrooms","🚗 Parking"],why:"Large county park with trails and practical traveler amenities, with leashed dogs documented in current county programming.",confidence:"High",provenance:"Official St. Joseph County park + facilities information",source:"https://www.sjcparks.org/592/St-Patricks-County-Park",caveat:"Hours and possible seasonal vehicle fees should be checked at trip time.",reports:{grass:"Good",traffic:"Low",clean:"Good"},verified:"Demo data only"},
{id:"rest",name:"I-80 Highway Rest Area",type:"Rest area",place:"Danville area, PA",address:"I-80 Rest Area, Danville, PA",tripMinutes:130,detour:0,minutes:14,grass:2,traffic:1,restrooms:5,fenced:1,lighting:5,relief:true,tags:["↪ Direct highway access","🚻 Restrooms","🐕 Pet area","💡 Lighting"],why:"The fastest option with essentially no route detour, but it conflicts with a preference to avoid concentrated pet-relief areas.",confidence:"Medium",provenance:"Public highway/rest-area information",source:"https://www.pa.gov/agencies/penndot",caveat:"Dog traffic and pet-area condition are unknown.",reports:{grass:"Limited",traffic:"High",clean:"Unknown"},verified:"Demo data only"}
];

const $=id=>document.getElementById(id);
const NATIVE_API_ORIGIN="https://pawstop-one.vercel.app";
const NATIVE_PROFILE_KEY="pawstop.nativeProfile.v1";
function isNativeApp(){
  const capacitorNative=typeof window!=="undefined"&&window.Capacitor?.isNativePlatform?.()===true;
  const capacitorProtocol=typeof location!=="undefined"&&location.protocol==="capacitor:";
  return capacitorNative||capacitorProtocol;
}
function nativeBridge(){return typeof window!=="undefined"?window.PawstopNative:null}
function apiUrl(path){return isNativeApp()?NATIVE_API_ORIGIN+path:path}
let preferences={grass:true,traffic:true,restrooms:true,detour:true,fenced:false,lighting:false};
let routePlan=null;
let routeInputs=null;
let activeTripRequest=null;
let skippedPlaceIds=[];
let currentOriginCoordinates=null;
let locationRevision=0;
let lifeStage="Puppy", cadenceMinutes=150;
let avoidRelief=true, maxDetour=10, dogName="Conan", current=null, urgentWindow=30;

function saveNativeProfile(){
  if(!isNativeApp()||typeof localStorage==="undefined") return;
  try{
    localStorage.setItem(NATIVE_PROFILE_KEY,JSON.stringify({
      dog:$("dog").value,
      age:$("age").value,
      breakEvery:$("break").value,
      detour:$("detour").value,
      avoidRelief:$("avoidRelief").checked,
      preferences
    }));
  }catch{}
}
function restoreNativeProfile(){
  if(!isNativeApp()||typeof localStorage==="undefined") return;
  try{
    const saved=JSON.parse(localStorage.getItem(NATIVE_PROFILE_KEY)||"null");
    if(!saved||typeof saved!=="object") return;
    if(typeof saved.dog==="string") $("dog").value=saved.dog;
    if(["Puppy","Adult","Senior"].includes(saved.age)) $("age").value=saved.age;
    if(Array.from($("break").options).some(option=>option.value===saved.breakEvery)) $("break").value=saved.breakEvery;
    if(["5","10","15"].includes(saved.detour)) $("detour").value=saved.detour;
    if(typeof saved.avoidRelief==="boolean") $("avoidRelief").checked=saved.avoidRelief;
    if(saved.preferences&&typeof saved.preferences==="object"){
      for(const key of Object.keys(preferences)) if(typeof saved.preferences[key]==="boolean") preferences[key]=saved.preferences[key];
      document.querySelectorAll(".chip").forEach(b=>b.classList.toggle("active",preferences[b.dataset.pref]===true));
    }
  }catch{}
}

document.querySelectorAll(".chip").forEach(b=>b.onclick=()=>{b.classList.toggle("active");preferences[b.dataset.pref]=b.classList.contains("active");b.setAttribute("aria-pressed",b.classList.contains("active"));saveNativeProfile()});
document.querySelectorAll(".time-pill").forEach(b=>b.onclick=()=>{document.querySelectorAll(".time-pill").forEach(x=>x.classList.remove("active"));b.classList.add("active");urgentWindow=+b.dataset.window;renderUrgent(bestForWindow(urgentWindow));syncSelectionState()});

// Presentation state only; ranking, preferences, and navigation remain unchanged.
function syncSelectionState(alternative="best"){
  document.querySelectorAll(".chip").forEach(b=>b.setAttribute("aria-pressed",b.classList.contains("active")));
  document.querySelectorAll(".time-pill").forEach(b=>b.setAttribute("aria-pressed",b.classList.contains("active")));
  document.querySelectorAll("[data-alt]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.alt===alternative));
}
syncSelectionState();
restoreNativeProfile();
syncSelectionState();

for(const id of ["dog","age","break","detour","avoidRelief"]){
  const field=$(id);
  if(field) field.onchange=()=>saveNativeProfile();
}
$("from").oninput=()=>{currentOriginCoordinates=null;locationRevision++;$("locationStatus").replaceChildren()};
if($("useLocation")) $("useLocation").onclick=async()=>{
  const bridge=nativeBridge();
  if(!bridge?.getCurrentPosition) return;
  const revision=++locationRevision;
  const locationStatus=$("locationStatus");
  $("useLocation").disabled=true;
  $("useLocation").textContent="Finding your location…";
  if(locationStatus){
    locationStatus.textContent="Requesting location…";
    locationStatus.classList.remove("warning");
  }
  $("planError").textContent="";
  $("planError").classList.add("hidden");
  try{
    bridge.impact?.();
    const position=await bridge.getCurrentPosition();
    if(!Number.isFinite(position?.latitude)||!Number.isFinite(position?.longitude)) throw new Error("LOCATION_UNAVAILABLE");
    if(revision!==locationRevision) return;
    currentOriginCoordinates={latitude:position.latitude,longitude:position.longitude};
    $("from").value="Current location";
    $("clear-from").hidden = false;
    if(locationStatus){
      const accuracy=Number.isFinite(position.accuracy)&&position.accuracy>=0?Math.ceil(position.accuracy):null;
      const weak=accuracy===null||accuracy>100;
      const address=document.createElement('span');
      address.textContent='Current location selected.';
      const detail=document.createElement('span');
      detail.textContent=accuracy===null?'Location accuracy unavailable.':`Reported location accuracy approximately ${accuracy} m.`;
      const link=document.createElement('a');
      link.textContent='View starting point in Google Maps';
      link.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(`${position.latitude},${position.longitude}`);
      link.target='_blank';
      link.rel='noopener noreferrer';
      const change=document.createElement('button');
      change.type='button';
      change.className='change-location';
      change.textContent='Change starting location';
      change.onclick=()=>{
        $('clear-from').click();
      };
      locationStatus.replaceChildren(address,document.createElement('br'),detail,document.createElement('br'),link,document.createElement('br'),change);
      locationStatus.classList.toggle('warning',weak);
      if(weak){
        const warning=document.createElement('span');
        warning.textContent=' Check the pin before planning. Try your location again or enter an address if it looks off.';
        locationStatus.append(document.createElement('br'),warning);
      }
      fetch(apiUrl('/api/location-address'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(currentOriginCoordinates),signal:AbortSignal.timeout(6000)})
        .then(response=>response.ok?response.json():null)
        .then(result=>{
          if(revision!==locationRevision||!result?.address) return;
          address.textContent=`Near ${result.address}`;
          address.insertAdjacentHTML('beforeend','<span class="maps-credit" translate="no">Google Maps</span>');
        })
        .catch(()=>{});
    }
    $("planStatus").textContent="Using your current location as the trip start.";
  }catch(error){
    if(revision!==locationRevision) return;
    currentOriginCoordinates=null;
    if(locationStatus){
      const directCode=error?.pawstopDiagnostic?.directCode||"";
      const pluginCode=error?.pawstopDiagnostic?.pluginCode||"";
      const webCode=error?.pawstopDiagnostic?.webCode??"";
      const diagnosticCode=directCode||pluginCode||(webCode!==""?`WEB-${webCode}`:"");
      const diagnostic=diagnosticCode?` Diagnostic: ${diagnosticCode}.`:"";
      const messages={
        LOCATION_DENIED:"Location access is off for Pawstop. Enable it in iOS Settings or enter a city manually.",
        LOCATION_SERVICES_DISABLED:"Location Services are turned off on this iPhone.",
        LOCATION_RESTRICTED:"Location access is restricted on this iPhone.",
        LOCATION_TIMEOUT:"Pawstop couldn’t get a location in time."
      };
      locationStatus.textContent=(messages[error?.message]||"Location wasn’t available. You can try again or enter a city manually.")+diagnostic;
      locationStatus.classList.add("warning");
    }
    bridge.error?.();
  }finally{
    $("useLocation").disabled=false;
    $("useLocation").textContent="Use my current location";
  }
};

function scoreStop(s){
  let earned=0,possible=0;
  const add=(enabled,value)=>{if(enabled){earned+=value;possible+=5}};
  add(preferences.grass,s.grass);
  add(preferences.traffic,s.traffic);
  add(preferences.restrooms,s.restrooms);
  add(preferences.fenced,s.fenced);
  add(preferences.lighting,s.lighting);
  if(preferences.detour){possible+=5;earned+=Math.max(0,5-(s.detour/Math.max(maxDetour,1))*3)}
  if(avoidRelief){possible+=5;earned+=s.relief?0:5}
  const raw=possible?earned/possible:0.7;
  // Traffic scores run from 1 (high traffic) to 5 (low traffic).
  const lifeBonus=lifeStage==="Puppy"?(s.traffic-3)*1.5:lifeStage==="Senior"?Math.max(-3,3-s.detour/2):0;
  const excessPenalty=s.detour>maxDetour?10+(s.detour-maxDetour)*6:0;
  return Math.max(0,Math.min(98,Math.round(raw*100+lifeBonus-excessPenalty)));
}
function rankedStops(){return stops.map(s=>({...s,match:scoreStop(s)})).sort((a,b)=>b.match-a.match||a.detour-b.detour)}
function navUrl(s){return "https://www.google.com/maps/dir/?api=1&destination="+encodeURIComponent(s.address)}
function prov(s){return `<strong>${s.confidence} confidence</strong><br>${s.provenance}<br><a class="source-link" href="${s.source}" target="_blank" rel="noopener">View source ↗</a>`}
function reason(s){
  const reasons=[];
  if(preferences.grass&&s.grass>=4) reasons.push("large green space");
  if(preferences.traffic&&s.traffic>=4) reasons.push("lower expected dog traffic");
  if(preferences.restrooms&&s.restrooms>=4) reasons.push("restrooms");
  if(preferences.detour&&s.detour<=7) reasons.push("small route detour");
  if(avoidRelief&&!s.relief) reasons.push("not a dedicated highway dog-relief area");
  return reasons.length?`It matches your priorities for ${reasons.slice(0,-1).join(", ")}${reasons.length>1?" and ":""}${reasons.slice(-1)}.`:s.why;
}
function formatMinutes(minutes){const rounded=Math.round(minutes);return `${Math.floor(rounded/60)}h ${rounded%60}m`}
function plannedTargets(){return routePlan.breakTargetsMinutes}
function plannedTimingPenalty(actualMinutes,targetMinutes){
  const delta=actualMinutes-targetMinutes;
  return Math.max(0,Math.abs(delta)-15)*(delta<0?0.20:0.75);
}
function timingLabel(actual,target){
  const delta=actual-target;
  if(Math.abs(delta)<=15) return "Close to planned break";
  return delta<0?`${-delta} min early`:`${delta} min after planned break`;
}
// Escape every public string before inserting recommendation markup.
function escapeHtml(value){return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
function displayAddress(value){
  if(typeof value!=="string") return null;
  const text=value.trim().replace(/\s+/g," ");
  if(!text) return null;
  const parts=text.split(",").map(part=>part.trim()).filter(Boolean);
  // Some route-search results include provider-only numeric location codes ahead of the useful locality.
  // For those narrow malformed US patterns, show the trustworthy city/state/ZIP tail rather than inventing a street address.
  const usLocalityTail=parts.at(-1)==="USA"&&/^[A-Z]{2}\s+\d{5}(?:-\d{4})?$/.test(parts.at(-2)||"");
  if(usLocalityTail&&parts.length>=5&&/^\d{5,}$/.test(parts[0])) return parts.slice(-3).join(", ");
  if(parts.length>=4&&/^\d{5,}$/.test(parts[0])&&/^\d{5,}\s+\S/.test(parts[1])) return parts.slice(-3).join(", ");
  return text;
}
function displayStopName(stop){
  const name=typeof stop?.name==="string"?stop.name.trim():"";
  if(!name) return name;
  const rawAddress=typeof stop?.address==="string"?stop.address.trim():"";
  const firstAddressPart=rawAddress.split(",")[0]?.trim()||"";
  const restAreaType=stop.primaryType==="rest-area"||stop.primaryType==="rest_area";
  const subFacility=/^(?:truckers?'? lounge|restrooms?|restroom building|food court|vending(?: area)?|lounge)$/i.test(name);
  const namedFacility=/(?:service plaza|rest area|welcome center|travel center)$/i.test(firstAddressPart);
  return restAreaType&&subFacility&&namedFacility?firstAddressPart:name;
}
function readableType(type){
  const normalized=type.replace(/[_-]/g," ").trim();
  if(normalized==="dedicated dog area") return "Dog area";
  return normalized.replace(/^./,c=>c.toUpperCase());
}
function supported(attribute){return attribute?.confidence==="confirmed"||attribute?.confidence==="inferred"}
function safePublicUrl(value,googleOnly=false){
  if(typeof value!=="string"||/[\s\\]/.test(value)) return null;
  try{
    const url=new URL(value);
    if(url.protocol!=="https:"||url.username||url.password) return null;
    if(googleOnly&&!['www.google.com','maps.google.com','maps.app.goo.gl','goo.gl'].includes(url.hostname)) return null;
    return url.href;
  }catch{return null}
}
function recommendationNavUrl(stop){
  if(Number.isFinite(stop.lat)&&Math.abs(stop.lat)<=90&&Number.isFinite(stop.lng)&&Math.abs(stop.lng)<=180&&routeInputs){
    return "https://www.google.com/maps/dir/?api=1&origin="+encodeURIComponent(routeInputs.origin)
      +"&destination="+encodeURIComponent(routeInputs.destination)+"&waypoints="+encodeURIComponent(`${stop.lat},${stop.lng}`)+"&travelmode=driving"
      +(routeInputs.originPlaceId?"&origin_place_id="+encodeURIComponent(routeInputs.originPlaceId):"")
      +(routeInputs.destinationPlaceId?"&destination_place_id="+encodeURIComponent(routeInputs.destinationPlaceId):"");
  }
  return safePublicUrl(stop.navigation?.googleMapsUrl,true);
}
function renderRecommendation({targetMinutes,stop},index){
  const label=`<div class="rec-label">PLANNED BREAK ${index+1} · ${formatMinutes(targetMinutes)}</div>`;
  if(!validPublicStop(stop)) return `<article class="stop coverage-gap">${label}
    <h3>No strong Pawstop match for this break</h3>
    <p class="meta">No recommendation met the current timing and fit requirements for this break. Consider stopping sooner if your dog needs a break.</p>
  </article>`;
  const tags=[];
  for(const [key,title] of Object.entries({largeGrass:"Large grass",restrooms:"Restrooms",dogsAllowed:"Dogs allowed",fenced:"Fenced",lighting:"Good lighting",parking:"Parking",dedicatedDogArea:"Dog area"})){
    const attribute=stop.attributes?.[key];
    if(attribute?.value===true&&supported(attribute)) tags.push(`${title}${attribute.confidence==="inferred"?" · inferred":""}`);
  }
  const traffic=stop.attributes?.dogTraffic;
  if(supported(traffic)&&["low","medium","high"].includes(traffic.value)) tags.push(`${readableType(traffic.value)} dog traffic${traffic.confidence==="inferred"?" · inferred":""}`);
  const dogs=stop.attributes?.dogsAllowed;
  const dogAccess=dogs?.value===true&&supported(dogs)?null:"Dog access not confirmed";
  const evidenceLabel={strong:"MORE DETAILS CONFIRMED",moderate:"SOME DETAILS CONFIRMED",limited:"SOME DETAILS UNCONFIRMED",very_limited:"MOST DETAILS UNCONFIRMED"}[stop.pawstop.evidenceStrength];
  const detour=Math.round(stop.route.detourMinutes);
  const navigation=recommendationNavUrl(stop);
  const website=safePublicUrl(stop.verification?.placeWebsiteUrl);
  // The dedicated caveat already covers this fact; keep distinct evidence reasons.
  const why=stop.pawstop.why.filter(reason=>dogs?.confidence!=="unknown"
    ||!/^dog(?:s)? (?:access|permission|allowance|allowed)(?: is| are|:)? (?:not (?:yet )?confirmed|unconfirmed|unknown|uncertain|not (?:yet )?verified|not known)[.!]?$/i.test(reason.trim())).slice(0,4);
  return `<article class="stop recommended real-stop">${label}
    <div class="stop-head"><h3>${escapeHtml(displayStopName(stop))}</h3><span class="match">${Math.round(stop.pawstop.matchScore)} MATCH</span></div>
    ${displayAddress(stop.address)?`<p class="place">${escapeHtml(displayAddress(stop.address))}</p>`:""}
    <span class="maps-attribution stop-maps-attribution" role="img" aria-label="Google Maps"></span>
    <div class="recommendation-summary">${typeof stop.primaryType==="string"&&stop.primaryType.trim()?`<span class="type-badge">${escapeHtml(readableType(stop.primaryType))}</span>`:""}${evidenceLabel?`<span class="evidence-badge">${evidenceLabel}</span>`:""}</div>
    <div class="recommendation-timing"><span>${formatMinutes(stop.route.tripMinutes)} into trip · ${detour?`+${detour} min detour`:"No meaningful route detour"}</span><span>${escapeHtml(stop.route.timingLabel)}</span></div>
    ${tags.length?`<div class="tags">${tags.map(tag=>`<span>${escapeHtml(tag)}</span>`).join("")}</div>`:""}
    ${why.length?`<div class="why"><strong>Why Pawstop picked this</strong><ul>${why.map(reason=>`<li>${escapeHtml(reason)}</li>`).join("")}</ul></div>`:""}
    ${dogAccess?`<p class="dog-access">${dogAccess}</p>`:""}
    ${website?`<a class="source-link place-website" href="${escapeHtml(website)}" target="_blank" rel="noopener">Place website ↗</a>`:""}
    ${navigation?`<div class="stop-actions"><a class="recommendation-nav" href="${escapeHtml(navigation)}" target="_blank" rel="noopener">Open in Google Maps</a></div>`:""}
    ${stop.provenance?.placeId ? `<div class="stop-actions">${saveStopButton(stop.provenance.placeId, `planned:${index}`)}</div>` : ""}
    <div class="stop-actions"><button type="button" data-check-in="planned:${index}">Share a check-in</button></div>
    ${feedbackMarkup(stop.provenance?.placeId, index)}
  </article>`;
}
const SAVED_STOPS_KEY = "pawstop.savedStops.v2";
const MAX_SAVED_STOPS = 30;
let savedDetails = new Map();
let savedRequest;

function readSavedStops() {
  try {
    const saved = JSON.parse(localStorage.getItem(SAVED_STOPS_KEY) || "[]");
    return Array.isArray(saved) ? saved.filter(id => typeof id === "string" && /^[A-Za-z0-9_-]{1,300}$/.test(id)).slice(0, MAX_SAVED_STOPS) : [];
  } catch {
    return [];
  }
}

function saveStopButton(id, source) {
  const saved = readSavedStops().includes(id);
  return `<button type="button" data-save-stop="${source}" aria-pressed="${saved}">${saved ? "Saved stop" : "Save this stop"}</button>`;
}

function renderSavedStops() {
  $("savedStops").innerHTML = readSavedStops().map((id, index) => {
    const {name = `Saved stop ${index + 1}`, address = ""} = savedDetails.get(id) || {};
    const maps = new URL("https://www.google.com/maps/dir/");
    maps.searchParams.set("api", "1");
    maps.searchParams.set("destination", address || name);
    maps.searchParams.set("destination_place_id", id);
    maps.searchParams.set("travelmode", "driving");
    return `<article class="stop">
      <h3>${escapeHtml(name)}</h3>
      ${address ? `<p class="place">${escapeHtml(address)}</p>` : ""}
      <div class="stop-actions">
        <a class="recommendation-nav" href="${escapeHtml(maps.href)}" target="_blank" rel="noopener">Get directions</a>
        <button type="button" data-save-stop="saved:${index}">Remove</button>
      </div>
    </article>`;
  }).join("") || '<p class="meta">No saved stops yet. Save a place from a trip or Urgent Stop to find it here later.</p>';
}

document.addEventListener?.("click", event => {
  const button = event.target.closest("[data-save-stop]");
  if (!button) return;
  $("saveStopStatus").classList.remove("save-stop-error");
  const [source, index] = button.dataset.saveStop.split(":");
  const saved = readSavedStops();
  const id = source === "saved" ? saved[index]
    : source === "planned" ? routePlan?.recommendations[index]?.stop?.provenance?.placeId
    : nearbyStops[index]?.id;
  if (!id || !/^[A-Za-z0-9_-]{1,300}$/.test(id)) return;
  const wasSaved = saved.includes(id);
  if (!wasSaved && saved.length >= MAX_SAVED_STOPS) {
    $("saveStopStatus").classList.add("save-stop-error");
    $("saveStopStatus").textContent = "You have 30 saved stops. Remove one to save another.";
    return;
  }
  const next = wasSaved ? saved.filter(item => item !== id) : [id, ...saved];
  try {
    localStorage.setItem(SAVED_STOPS_KEY, JSON.stringify(next));
  } catch {
    $("saveStopStatus").classList.add("save-stop-error");
    $("saveStopStatus").textContent = "Saved stops are unavailable on this device.";
    return;
  }
  if (source === "saved") {
    renderSavedStops();
    $("savedTitle").focus();
  } else {
    button.textContent = wasSaved ? "Save this stop" : "Saved stop";
    button.setAttribute("aria-pressed", String(!wasSaved));
  }
  $("saveStopStatus").textContent = wasSaved ? "Stop removed." : "Stop saved on this device.";
});

function showHomePage(id, title) {
  $("planner").classList.add("hidden");
  $(id).classList.remove("hidden");
  $(title).focus();
  scrollTo(0, 0);
}

function returnHome(id, focus) {
  $(id).classList.add("hidden");
  $("planner").classList.remove("hidden");
  $(focus).focus();
  if (focus === "trip-form") $(focus).scrollIntoView();
}

$("sampleTrip")?.addEventListener("click", () => {
  $("sampleStops").innerHTML = [stops[0], stops[2], stops[4]].map((stop, index) => `
    <article class="stop recommended">
      <p class="rec-label">BREAK ${index + 1} · ${formatMinutes(stop.tripMinutes)} INTO THE DRIVE</p>
      <h3>${escapeHtml(stop.name)}</h3>
      <p class="place">${escapeHtml(stop.place)} · +${stop.detour} min detour</p>
      <p class="meta">${escapeHtml(stop.why)}</p>
    </article>`).join("");
  showHomePage("sample", "sampleTitle");
});
$("sampleBack")?.addEventListener("click", () => returnHome("sample", "sampleTrip"));
$("samplePlan")?.addEventListener("click", () => returnHome("sample", "trip-form"));
$("showSavedStops")?.addEventListener("click", async () => {
  const ids = readSavedStops();
  savedDetails = new Map();
  renderSavedStops();
  showHomePage("saved", "savedTitle");
  if (!ids.length) return;
  const request = new AbortController();
  savedRequest = request;
  $("savedLoadStatus").textContent = "Loading place details…";
  try {
    const response = await fetch(apiUrl("/api/saved-stop-details"), {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({ids}), signal: request.signal
    });
    if (!response.ok) throw new Error("Cannot load details");
    const {places} = await response.json();
    if (request.signal.aborted) return;
    savedDetails = new Map(places.map(place => [place.id, place]));
    renderSavedStops();
    $("savedLoadStatus").textContent = places.length < ids.length ? "Some place details are unavailable." : "";
  } catch {
    if (!request.signal.aborted) $("savedLoadStatus").textContent = "Place details couldn’t load.";
  }
});
$("savedBack")?.addEventListener("click", () => {
  savedRequest?.abort();
  $("savedLoadStatus").textContent = "";
  returnHome("saved", "showSavedStops");
});

const FEEDBACK_KEY = "pawstop.stopFeedback.v2";
const FEEDBACK_REASONS = ["Closed", "No parking", "Dogs weren’t allowed", "Other"];
function savedFeedback() {
  try { return new Map(JSON.parse(localStorage.getItem(FEEDBACK_KEY) || "[]")); }
  catch { return new Map(); }
}

function avoidedPlaces(extra = []) {
  const negative = [...savedFeedback()].filter(([, answer]) => !answer.again).map(([id]) => id);
  return [...new Set([...extra, ...negative])].slice(0, 50);
}

function feedbackMarkup(placeId, plannedIndex) {
  if (!placeId) return "";
  const saved = savedFeedback().get(placeId);
  return `<details class="why"><summary>After your stop</summary>
    <form data-stop-feedback="${plannedIndex === undefined ? escapeHtml(placeId) : `planned:${plannedIndex}`}">
      <p>Would you stop here again?</p>
      <div class="stop-actions">
        <button type="submit" value="yes">Yes</button>
        <button type="button" data-feedback-no>No</button>
      </div>
      <div class="stop-actions hidden" data-feedback-reasons>
        ${FEEDBACK_REASONS.map((reason, index) => `<button type="submit" value="${index}">${reason}</button>`).join("")}
      </div>
      <p class="meta" role="status">${saved ? (saved.again ? "Saved on this device · Yes" : `Saved on this device · ${escapeHtml(saved.reason)}`) : ""}</p>
    </form></details>`;
}

document.addEventListener?.("click", event => {
  const form = event.target.closest("[data-feedback-no]")?.form;
  form?.querySelector("[data-feedback-reasons]").classList.remove("hidden");
});
document.addEventListener?.("submit", event => {
  const form = event.target.closest("[data-stop-feedback]");
  if (!form) return;
  event.preventDefault();
  const value = event.submitter?.value;
  const again = value === "yes";
  const reason = FEEDBACK_REASONS[value];
  if (!again && !reason) return;
  const feedback = savedFeedback();
  const key = form.dataset.stopFeedback;
  const placeId = key.startsWith("planned:")
    ? routePlan?.recommendations[Number(key.slice(8))]?.stop?.provenance?.placeId : key;
  if (!placeId) return;
  feedback.delete(placeId);
  feedback.set(placeId, { again, ...(reason ? {reason} : {}) });
  const status = form.querySelector("[role=status]");
  try {
    localStorage.setItem(FEEDBACK_KEY, JSON.stringify([...feedback].slice(-200)));
    status.textContent = `Saved on this device · ${again ? "Yes" : reason}`;
    form.querySelector("[data-feedback-reasons]").classList.add("hidden");
  } catch {
    status.textContent = "Feedback couldn’t be saved on this device.";
  }
});

function renderStops(){
  const route=routePlan.route;
  $("routeMetrics").textContent=`${formatMinutes(route.durationMinutes)} driving · ${(route.distanceMeters/1609.344).toLocaleString(undefined,{maximumFractionDigits:0})} miles · Traffic not included`;
  $("routeLogic").textContent="Pawstop looks for real stops near each planned break, then weighs timing, detour, and the preferences it can verify. If no strong option is found, Pawstop leaves that break open rather than forcing a poor match.";
  if (routePlan.recommendations.length && !routePlan.recommendations.some(({stop})=>validPublicStop(stop))) {
    $("routeLogic").textContent="Driving route found, but no stops met the current timing and fit requirements. These planned breaks are open, not verified stops. Consider stopping sooner if your dog needs a break.";
  }
  if ($("skipStop")) $("skipStop").disabled=!routePlan.recommendations.some(({stop})=>stop?.provenance?.placeId);
  $("stops").innerHTML=routePlan.recommendations.map(renderRecommendation).join("")||'<article class="stop"><h3>No planned breaks before arrival</h3><p class="meta">This route is within your selected break cadence. Stop whenever your dog needs a break.</p></article>';
}

function validPublicStop(stop){
  return stop&&typeof stop.name==="string"&&stop.name.trim()&&stop.route&&stop.pawstop
    &&Number.isFinite(stop.route.tripMinutes)&&Number.isFinite(stop.route.detourMinutes)
    &&typeof stop.route.timingLabel==="string"&&Number.isFinite(stop.pawstop.matchScore)
    &&Array.isArray(stop.pawstop.why)&&stop.pawstop.why.every(why=>typeof why==="string");
}

const routeErrors={
  INVALID_INPUT:"Please check your origin, destination, and dog profile, then try again.",
  NO_STOP_CANDIDATES:"We couldn't find a suitable Pawstop along this route.",
  ROUTE_NOT_FOUND:"We couldn't find a drivable route between those locations. Try more specific addresses.",
  PROVIDER_ERROR:"We couldn't load your route right now. Please try again shortly.",
  RATE_LIMITED:"Route planning is busy right now. Please try again shortly."
};
async function requestRoute(request) {
  const response=await fetch(apiUrl("/api/plan-route"),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(request),signal:AbortSignal.timeout(20000)});
  const data=await response.json();
  if(!response.ok) throw new Error(Object.hasOwn(routeErrors,data?.error?.code)?data.error.code:"PROVIDER_ERROR");
  if(!data?.route||!Number.isFinite(data.route.durationMinutes)||data.route.durationMinutes<=0
    ||!Number.isFinite(data.route.distanceMeters)||data.route.distanceMeters<=0
    ||!Array.isArray(data.breakTargetsMinutes)||!data.breakTargetsMinutes.every((t,i,all)=>Number.isFinite(t)&&t>0&&t<data.route.durationMinutes&&(i===0||t>all[i-1]))
    ||!Array.isArray(data.recommendations)||data.recommendations.length!==data.breakTargetsMinutes.length
    ||!data.recommendations.every((r,i)=>r&&r.targetMinutes===data.breakTargetsMinutes[i]&&Object.hasOwn(r,"stop"))) throw new Error("PROVIDER_ERROR");
  return data;
}
$("planBtn").onclick=async()=>{
  if($("planBtn").disabled) return;
  const request={
    origin:$("from").value.trim(),destination:$("to").value.trim(),
    originPlaceId:selectedPlaces.from,destinationPlaceId:selectedPlaces.to,
    ...(currentOriginCoordinates?{originCoordinates:currentOriginCoordinates}:{}),
    dogName:$("dog").value.trim()||"Your dog",lifeStage:$("age").value.toLowerCase(),
    breakCadenceMinutes:Number($("break").value)*60,maxDetourMinutes:Number($("detour").value),
    avoidPlaceIds: avoidedPlaces(),
    preferences:{largeGrass:preferences.grass,lowDogTraffic:preferences.traffic,restrooms:preferences.restrooms,
      minimalDetours:preferences.detour,fencedSpace:preferences.fenced,goodLighting:preferences.lighting,
      avoidDedicatedReliefAreas:$("avoidRelief").checked}
  };
  nativeBridge()?.impact?.();
  $("planBtn").disabled=true;
  $("planBtn").textContent="Building your route…";
  $("planner").setAttribute("aria-busy","true");
  $("planError").textContent="";
  $("planError").classList.add("hidden");
  $("planStatus").textContent="Finding your driving route…";
  try{
    const data=await requestRoute(request);
    activeTripRequest=request;
    skippedPlaceIds=[];
    routePlan=data;
    routeInputs={origin:request.originCoordinates?`${request.originCoordinates.latitude},${request.originCoordinates.longitude}`:request.origin,destination:request.destination,originPlaceId:request.originPlaceId,destinationPlaceId:request.destinationPlaceId};
    dogName=request.dogName;avoidRelief=request.preferences.avoidDedicatedReliefAreas;
    maxDetour=request.maxDetourMinutes;lifeStage=request.lifeStage[0].toUpperCase()+request.lifeStage.slice(1);
    cadenceMinutes=request.breakCadenceMinutes;
    $("routeFrom").textContent=request.origin;$("routeTo").textContent=request.destination;
    $("dogName").textContent=dogName;$("profile").textContent=lifeStage;
    $("breakPlan").textContent="Every "+formatMinutes(cadenceMinutes);
    $("maxDetour").textContent=maxDetour+" min";
    renderStops();
    saveNativeProfile();
    nativeBridge()?.success?.();
    $("planner").classList.add("hidden");$("route").classList.remove("hidden");scrollTo(0,0);
  }catch(error){
    $("planError").textContent=Object.hasOwn(routeErrors,error.message)?routeErrors[error.message]:routeErrors.PROVIDER_ERROR;
    $("planError").classList.remove("hidden");
    nativeBridge()?.error?.();
  }finally{
    $("planBtn").disabled=false;$("planBtn").textContent="Build my Pawstop route →";
    $("planner").setAttribute("aria-busy","false");$("planStatus").textContent="";
  }
};
$("backBtn").onclick=()=>{replanRevision++; endReplan();$("route").classList.add("hidden");$("planner").classList.remove("hidden");scrollTo(0,0)};
function directionsToStop(stop) {
  const url = new URL("https://www.google.com/maps/dir/");
  url.searchParams.set("api", "1");
  url.searchParams.set("destination", stop.address || stop.name);
  const id = stop.provenance?.placeId || stop.id;
  if (id) url.searchParams.set("destination_place_id", id);
  url.searchParams.set("travelmode", "driving");
  return url.href;
}

function routeShareMessage(plan, from, to) {
  const origin = from && from !== "Current location" ? from : "";
  const trip = origin ? `${origin} → ${to}` : `Trip to ${to}`;
  const stops = plan.recommendations.map(({stop}) => stop).filter(validPublicStop);
  const itinerary = stops.map(stop =>
    `${displayStopName(stop)} · ${formatMinutes(stop.route.tripMinutes)} into the drive\n${directionsToStop(stop)}`);
  const maps = new URL("https://www.google.com/maps/dir/");
  maps.searchParams.set("api", "1");
  if (origin) maps.searchParams.set("origin", origin);
  maps.searchParams.set("destination", to);
  maps.searchParams.set("travelmode", "driving");
  if (stops.length && stops.length <= 3) {
    maps.searchParams.set("waypoints", stops.map(stop => stop.address || stop.name).join("|"));
    const ids = stops.map(stop => stop.provenance?.placeId);
    if (ids.every(Boolean)) maps.searchParams.set("waypoint_place_ids", ids.join("|"));
  }
  const label = stops.length > 3 ? "Drive to destination" : "Open route";
  return [`My Pawstop route: ${trip}`, `${label}: ${maps.href}`, ...itinerary].join("\n\n");
}

function openTripShare(title, text, withPhoto = false) {
  $("tripShareTitle").textContent = title;
  $("tripShareText").value = text;
  $("tripSharePhoto").value = "";
  $("tripSharePhotoLabel").classList.toggle("hidden", !withPhoto);
  $("tripShareStatus").textContent = "";
  $("tripShare").showModal();
}

$("shareRoute").onclick = () => {
  if (!routePlan) return;
  openTripShare("Share this route", routeShareMessage(routePlan, $("routeFrom").textContent, $("routeTo").textContent));
};

document.addEventListener?.("click", event => {
  const trigger = event.target.closest("[data-check-in]");
  if (!trigger) return;
  const [source, index] = trigger.dataset.checkIn.split(":");
  const stop = source === "planned" ? routePlan?.recommendations[index]?.stop : nearbyStops[index];
  if (stop?.name) openTripShare("Share a check-in", `We made it to ${stop.name}! 🐾`, true);
});

$("tripShareSend")?.addEventListener("click", async () => {
  const button = $("tripShareSend");
  const status = $("tripShareStatus");
  const text = $("tripShareText").value.trim();
  const photo = $("tripSharePhoto").files?.[0];
  if (!text) {
    status.textContent = "Enter a message to share.";
    return;
  }
  if (photo && (!photo.type.startsWith("image/") || photo.size > 12000000)) {
    status.textContent = "Choose an image under 12 MB.";
    return;
  }
  const data = {title: $("tripShareTitle").textContent, text, ...(photo ? {files: [photo]} : {})};
  const bridge = nativeBridge();
  button.disabled = true;
  try {
    if (bridge?.shareTrip) {
      const result = await bridge.shareTrip({title: data.title, text, photo});
      if (result?.completed === false) return;
    }
    else if (!photo && bridge?.shareRoute) await bridge.shareRoute({text});
    else if (navigator.share && (!photo || navigator.canShare?.({files: [photo]}))) await navigator.share(data);
    else {
      status.textContent = photo ? "Copy the message and attach your photo in your messaging app." : "Copy the message to share it.";
      return;
    }
    $("tripShare").close();
  } catch (error) {
    if (error?.name !== "AbortError") status.textContent = "Sharing didn’t open. You can copy the message instead.";
  } finally {
    button.disabled = false;
  }
});

$("tripShareCopy")?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("tripShareText").value);
    $("tripShareStatus").textContent = $("tripSharePhoto").files?.length
      ? "Message copied. Attach your photo when you send it." : "Message copied.";
  } catch {
    $("tripShareText").select();
    $("tripShareStatus").textContent = "The message is selected and ready to copy.";
  }
});

function urgentEta(s){return s.minutes+s.detour}
function urgentRank(windowMins){
  const ranked=rankedStops();
  const within=ranked.filter(s=>urgentEta(s)<=windowMins);
  const candidates=within.length?within:ranked;
  const weights=windowMins<=15?{quality:0.2,time:3,detour:3}:windowMins<=30?{quality:0.65,time:1,detour:1.5}:{quality:1,time:0.2,detour:0.5};
  const fit=s=>weights.quality*s.match-weights.time*urgentEta(s)-weights.detour*s.detour;
  // If nothing is within the window, show the soonest option and label it honestly.
  return candidates.sort((a,b)=>(within.length?0:urgentEta(a)-urgentEta(b))||fit(b)-fit(a)||a.detour-b.detour);
}
function bestForWindow(windowMins){return urgentRank(windowMins)[0]}
function renderUrgent(s){
  current=s;
  $("urgentTitle").textContent=`Demo stop for ${dogName}`;
  $("urgentMatch").textContent=s.match+"% MATCH";
  $("urgentType").textContent=s.type.toUpperCase();
  $("urgentName").textContent=s.name;
  $("urgentPlace").textContent=s.place;
  $("urgentMinutes").textContent=urgentEta(s);
  $("urgentDetour").textContent=(s.detour?`+${s.detour} min`:"No")+" estimated route detour";
  const eta=urgentEta(s);
  const within=eta<=urgentWindow;
  $("urgentStatus").textContent=`${eta} min to stop including detour · ${within?`within your ${urgentWindow}-minute window`:`outside your ${urgentWindow}-minute window by ${eta-urgentWindow} min`} · demo estimate`;
  $("urgentStatus").classList.toggle("warning",!within);
  $("urgentFeatures").innerHTML=s.tags.map(t=>`<span>${t}</span>`).join("");
  $("urgentWhy").textContent=reason(s);
  $("communityGrid").innerHTML=`
    <div class="report"><span>Grass</span><strong>${s.reports.grass}</strong></div>
    <div class="report"><span>Dog traffic</span><strong>${s.reports.traffic}</strong></div>
    <div class="report"><span>Cleanliness</span><strong>${s.reports.clean}</strong></div>`;
  $("lastVerified").textContent="Prototype community layer · "+s.verified;
  $("urgentConfidence").innerHTML=prov(s);
  $("urgentCaveat").textContent=s.caveat;
}
function openUrgentDemo(){
  // Avoid switching screens while the existing route request is in flight.
  if($("planBtn").disabled||$("planner").classList.contains("hidden")) return;
  dogName=$("dog").value.trim()||"Your dog";
  lifeStage=$("age").value;
  maxDetour=Number($("detour").value);
  avoidRelief=$("avoidRelief").checked;
  document.querySelectorAll(".chip").forEach(b=>{preferences[b.dataset.pref]=b.classList.contains("active")});
  urgentWindow=30;
  document.querySelectorAll(".time-pill").forEach(b=>b.classList.toggle("active",b.dataset.window==="30"));
  renderUrgent(bestForWindow(30));
  syncSelectionState();
  $("planner").classList.add("hidden");$("urgent").classList.remove("hidden");scrollTo(0,0)
}
$("plannerDemo").onclick=()=>openUrgentDemo();
$("urgentBack").onclick=()=>{$("urgent").classList.add("hidden");$("planner").classList.remove("hidden");scrollTo(0,0)};
$("navBtn").onclick=()=>window.open(navUrl(current),"_blank");

document.querySelectorAll("[data-alt]").forEach(b=>b.onclick=()=>{
  const rs=urgentRank(urgentWindow);
  let s;
  if(b.dataset.alt==="best") s=rs[0];
  if(b.dataset.alt==="fastest") s=[...rs].sort((a,b)=>urgentEta(a)-urgentEta(b)||a.detour-b.detour)[0];
  if(b.dataset.alt==="grass") s=[...rs].sort((a,b)=>b.grass-a.grass||b.match-a.match)[0];
  if(b.dataset.alt==="restrooms") s=[...rs].sort((a,b)=>b.restrooms-a.restrooms||b.match-a.match)[0];
  renderUrgent(s||bestForWindow(urgentWindow));
  syncSelectionState(b.dataset.alt);
});

let nearbyReturn;
let nearbyStops = [];
let nearbyRequest;

function openNearby(screen) {
  if ($("planBtn").disabled) return;
  nearbyReturn = screen;
  $("nearbyAddress").value = "";
  $("nearbyManual").open = false;
  $("nearbyStatus").textContent = "";
  nearbyStops = [];
  $("nearbyResults").replaceChildren();
  $("nearbyCredit").classList.add("hidden");
  screen.classList.add("hidden");
  $("nearby").classList.remove("hidden");
  $("nearbyTitle").focus();
  scrollTo(0, 0);
}

function currentPositionForNearby() {
  const bridge = nativeBridge();
  if (bridge?.getCurrentPosition) return bridge.getCurrentPosition();
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("Location unavailable"));
    navigator.geolocation.getCurrentPosition(
      ({coords}) => resolve(coords), reject, { timeout: 10000, maximumAge: 0 }
    );
  });
}

async function findNearby(address) {
  nearbyRequest?.abort();
  const request = new AbortController();
  nearbyRequest = request;
  const status = $("nearbyStatus");
  nearbyStops = [];
  $("nearbyResults").replaceChildren();
  $("nearbyCredit").classList.add("hidden");
  status.textContent = address ? "Finding nearby stops…" : "Finding your current location…";

  let location = {address};
  if (!address) {
    try {
      const {latitude, longitude} = await currentPositionForNearby();
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error("Invalid location");
      location = {latitude, longitude};
    } catch {
      if (!request.signal.aborted) {
        status.textContent = "Current location wasn’t available. Enter an address or city instead.";
        $("nearbyManual").open = true;
        $("nearbyAddress").focus();
      }
      return;
    }
  }
  if (request.signal.aborted) return;

  status.textContent = "Finding nearby stops…";
  const timeout = setTimeout(() => request.abort("timeout"), 18000);
  try {
    const response = await fetch(apiUrl("/api/nearby-stops"), {
      method: "POST", headers: {"Content-Type": "application/json"},
      body: JSON.stringify({...location, avoidPlaceIds: avoidedPlaces()}), signal: request.signal
    });
    if (request.signal.aborted) return;
    if (response.status === 422) {
      status.textContent = "We couldn’t find that location. Try a street address or add the state or region.";
      return;
    }
    if (!response.ok) throw new Error("Search failed");
    const {stops, area} = await response.json();
    if (request.signal.aborted) return;
    status.textContent = stops.length
      ? `Nearby options${area ? ` near ${area}` : ""}, ordered by estimated drive time. Check access and hours before heading over.`
      : "No nearby options found. Try a different search location.";
    $("nearbyCredit").classList.toggle("hidden", !stops.length && !area);
    nearbyStops = stops;
    for (const [index, stop] of stops.entries()) {
      const card = document.createElement("article");
      card.className = index === 0 ? "stop nearby-stop" : "stop nearby-stop nearby-stop--backup";
      const rank = document.createElement("p");
      rank.className = "nearby-stop-rank";
      rank.textContent = index === 0 ? "Best nearby option" : "Backup";
      const driveTime = document.createElement("p");
      driveTime.className = "nearby-drive-time";
      driveTime.textContent = `${Math.max(1, Math.ceil(stop.driveSeconds / 60))} min drive`;
      const title = document.createElement("h3");
      title.textContent = stop.name;
      const address = document.createElement("p");
      address.className = "place";
      address.textContent = stop.address;
      const details = document.createElement("ul");
      details.className = "nearby-stop-details";
      for (const detail of [
        stop.openNow ? "Listed open now" : "Hours unconfirmed",
        stop.parking.length ? `${stop.parking.join(", ")} listed` : "Parking unconfirmed",
        stop.dogsAllowed ? "Dogs listed as allowed" : "Dog access unconfirmed"
      ]) {
        const item = document.createElement("li");
        item.textContent = detail;
        details.append(item);
      }
      const link = document.createElement("a");
      link.className = index === 0 ? "nearby-directions primary" : "nearby-directions";
      link.href = directionsToStop(stop);
      link.target = "_blank";
      link.rel = "noopener";
      link.textContent = "Get directions";
      card.append(rank, driveTime, title, address, details, link);
      card.insertAdjacentHTML("beforeend", `<div class="stop-actions">${saveStopButton(stop.id, `nearby:${index}`)}<button type="button" data-check-in="nearby:${index}">Share a check-in</button></div>${feedbackMarkup(stop.id)}`);
      $("nearbyResults").append(card);
    }
  } catch {
    if (nearbyRequest === request && (!request.signal.aborted || request.signal.reason === "timeout")) {
      status.textContent = "Nearby stops couldn’t load. Try again or use a different location.";
    }
  } finally {
    clearTimeout(timeout);
  }
}

$("homeUrgent")?.addEventListener("click", () => openNearby($("planner")));
$("tripUrgent")?.addEventListener("click", () => openNearby($("route")));
$("nearbyGps")?.addEventListener("click", () => findNearby());
$("nearbyForm")?.addEventListener("submit", event => {
  event.preventDefault();
  const address = $("nearbyAddress").value.trim();
  if (address) findNearby(address);
});
$("nearbyBack")?.addEventListener("click", () => {
  nearbyRequest?.abort();
  $("nearby").classList.add("hidden");
  nearbyReturn.classList.remove("hidden");
  $(nearbyReturn.id === "route" ? "tripUrgent" : "homeUrgent").focus();
});

let replanRevision = 0;
let replanAction;
let replanning = false;

function endReplan() {
  replanning = false;
  if (!$("replanForm")) return;
  $("stopSooner").disabled = false;
  $("skipStop").disabled = !routePlan?.recommendations.some(({stop}) => stop?.provenance?.placeId);
  $("replanForm").classList.add("hidden");
  $("replanStatus").textContent = "";
}

async function reviseTrip(location, revision) {
  const next = routePlan.recommendations.find(({stop}) => stop?.provenance?.placeId)?.stop;
  const skipping = replanAction === "skip";
  const excluded = skipping && next ? [...skippedPlaceIds, next.provenance.placeId] : skippedPlaceIds;
  const request = {
    ...activeTripRequest,
    origin: location.address || "Current location", originPlaceId: undefined,
    originCoordinates: location.coordinates,
    firstBreakMinutes: skipping ? activeTripRequest.breakCadenceMinutes : 15,
    avoidPlaceIds: avoidedPlaces(excluded)
  };
  $("replanForm").classList.add("hidden");
  $("replanStatus").textContent = "Updating remaining breaks…";
  try {
    const plan = await requestRoute(request);
    if (revision !== replanRevision) return;
    routePlan = plan;
    skippedPlaceIds = excluded;
    routeInputs.origin = location.coordinates
      ? `${location.coordinates.latitude},${location.coordinates.longitude}` : request.origin;
    routeInputs.originPlaceId = undefined;
    $("routeFrom").textContent = request.origin;
    renderStops();
    endReplan();
    $("replanStatus").textContent = skipping ? "Stop skipped. Remaining breaks updated."
      : "Remaining breaks updated. First break targeted in 15 minutes, if still driving.";
  } catch (error) {
    if (revision !== replanRevision) return;
    endReplan();
    $("replanStatus").textContent = routeErrors[error.message] || routeErrors.PROVIDER_ERROR;
    $("replanForm").classList.remove("hidden");
  }
}

async function startReplan(action) {
  if (!activeTripRequest || replanning) return;
  replanAction = action;
  replanning = true;
  $("stopSooner").disabled = $("skipStop").disabled = true;
  $("replanForm").classList.add("hidden");
  $("replanAddress").value = "";
  $("replanStatus").textContent = "Finding your current location…";
  const revision = ++replanRevision;
  try {
    const {latitude, longitude} = await currentPositionForNearby();
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) throw new Error("Invalid location");
    if (revision === replanRevision) await reviseTrip({ coordinates: {latitude, longitude} }, revision);
  } catch {
    if (revision !== replanRevision) return;
    endReplan();
    $("replanStatus").textContent = "Current location wasn’t available. Enter your location to update the trip.";
    $("replanForm").classList.remove("hidden");
    $("replanAddress").focus();
  }
}

$("stopSooner")?.addEventListener("click", () => startReplan("sooner"));
$("skipStop")?.addEventListener("click", () => startReplan("skip"));
$("replanForm")?.addEventListener("submit", event => {
  event.preventDefault();
  const address = $("replanAddress").value.trim();
  if (!address || replanning) return;
  replanning = true;
  $("stopSooner").disabled = $("skipStop").disabled = true;
  reviseTrip({address}, ++replanRevision);
});

// Keep selected place IDs separate from editable text so edits cannot route to a stale selection.
const selectedPlaces = {};
for (const id of ['from', 'to']) {
  const input = $(id);
  const clear = $(`clear-${id}`);
  clear.hidden = !input.value;
  clear.onclick = () => {
    input.value = '';
    input.focus();
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const container = document.createElement('div');
  container.className = 'location-suggestions';
  container.hidden = true;
  input.parentElement.after(container);
  input.autocomplete = 'off';
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-expanded', 'false');
  const list = document.createElement('div');
  list.id = `${id}-suggestions`;
  list.setAttribute('role', 'listbox');
  input.setAttribute('aria-controls', list.id);
  container.append(list);
  const attribution = document.createElement('img');
  attribution.className = 'maps-attribution';
  attribution.src = 'google-maps-attribution.svg';
  attribution.alt = 'Google Maps';
  container.append(attribution);
  let timer, controller, revision = 0, active = -1;
  function close() {
    clearTimeout(timer);
    controller?.abort();
    revision++;
    container.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  }
  input.addEventListener('input', () => {
    clear.hidden = !input.value;
    delete selectedPlaces[id];
    close();
    const query = input.value.trim();
    if (query.length < 3) return;
    const version = revision;
    timer = setTimeout(async () => {
      controller = new AbortController();
      try {
        const response = await fetch(apiUrl('/api/autocomplete'), {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ input: query, bias: currentOriginCoordinates }), signal: controller.signal
        });
        if (!response.ok) return;
        const data = await response.json();
        if (version !== revision || document.activeElement !== input) return;
        list.replaceChildren();
        for (const [index, place] of data.suggestions.entries()) {
          const option = document.createElement('button');
          option.type = 'button';
          option.id = `${id}-suggestion-${index}`;
          option.setAttribute('role', 'option');
          option.setAttribute('aria-selected', 'false');
          option.textContent = place.label;
          option.addEventListener('pointerdown', event => event.preventDefault());
          option.onclick = () => {
            input.value = place.label;
            clear.hidden = false;
            selectedPlaces[id] = place.placeId;
            if (id === 'from') { currentOriginCoordinates = null; locationRevision++; $('locationStatus').replaceChildren(); }
            close();
            input.focus();
          };
          list.append(option);
        }
        container.hidden = !list.children.length;
        input.setAttribute('aria-expanded', String(!container.hidden));
      } catch { /* Manual entry remains available when suggestions cannot load. */ }
    }, 300);
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Escape') { close(); return; }
    if (container.hidden) return;
    const options = [...list.children];
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      active = (active + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      options.forEach((option, index) => option.setAttribute('aria-selected', String(index === active)));
      input.setAttribute('aria-activedescendant', options[active].id);
    }
    if (event.key === 'Enter' && active >= 0) { event.preventDefault(); options[active].click(); }
  });
  input.addEventListener('blur', close);
  if (id === 'from') $('useLocation')?.addEventListener('click', () => { delete selectedPlaces.from; close(); });
}
