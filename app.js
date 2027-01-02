'use strict';
const $ = id => document.getElementById(id);
const paths = {
 home:'<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>',
 note:'<path d="M6 3h12a2 2 0 0 1 2 2v10l-6 6H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM14 21v-6h6M8 8h8m-8 4h6"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3-.6 2.2-2 .9-2-1.1-2 3.5 1.8 1.6v2.3L3.4 14l2 3.5 2-1.1 2 .9L10 20h4l.6-2.7 2-.9 2 1.1 2-3.5-1.8-1.6v-2.3l1.8-1.6-2-3.5-2 1.1-2-.9L14 3z"/>',
 expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5"/>',
 chevron:'<path d="m7 10 5 5 5-5"/>', left:'<path d="m15 5-7 7 7 7"/>',right:'<path d="m9 5 7 7-7 7"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M19 5l-1.5 1.5m-11 11L5 19"/>',
 pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0z"/><circle cx="12" cy="10" r="2.5"/>',
 check:'<rect x="3" y="3" width="18" height="18" rx="5"/><path d="m7 12 3 3 7-7"/>',
 plus:'<path d="M12 4v16M4 12h16"/>', info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-9h.01"/>'
};
document.querySelectorAll('[data-icon]').forEach(el => {el.innerHTML = '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">'+(paths[el.dataset.icon]||'')+'</svg>';});
const STORE='maison-dashboard-v1';
let syncEnabled=false, cloudAuth=false, syncTimer, syncing=false, conflictRemote=null;
const initialCity={name:'Paris',lat:48.8566,lon:2.3522};
const makeProfile=(name)=>({id:uid(),name,events:[],notes:'',city:{...initialCity}});
function uid(){return globalThis.crypto?.randomUUID?.() || Date.now().toString(36)+Math.random().toString(36).slice(2);}
let state, storageOK=true;
try {state=JSON.parse(localStorage.getItem(STORE)||'null');} catch(e){storageOK=false;}
if(!state || !Array.isArray(state.profiles) || !state.profiles.length){const p=makeProfile('');state={active:p.id,profiles:[p]};}
let profile=state.profiles.find(p=>p.id===state.active)||state.profiles[0];
function persist(){try{localStorage.setItem(STORE,JSON.stringify(state));storageOK=true;}catch(e){storageOK=false;} $('saveStatus').textContent=storageOK?'Données enregistrées sur cet appareil':'Stockage indisponible : exportez vos données';}
function save(){if(syncEnabled && state.cloud && profile.id==='cloud-'+state.cloud.id){state.cloud.dirty=true;clearTimeout(syncTimer);syncTimer=setTimeout(syncCloud,700);}persist();}
save();
function dateKey(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
function parseDate(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d,12);}
function addDays(d,n){const v=new Date(d);v.setDate(v.getDate()+n);return v;}
function monday(d){return addDays(d,-((d.getDay()+6)%7));}
function minutes(s){const [h,m]=s.split(':').map(Number);return h*60+m;}
function timeString(n){return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');}
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
let week=monday(new Date()), editing=null, view='accueil', toastTimer;
function toast(message){$('toast').textContent=message;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),2800);}
function updateHeader(){
 const now=new Date();
 $('greeting').textContent=(now.getHours()<6||now.getHours()>=18?'Bonsoir':'Bonjour')+(profile.name?' '+profile.name:' à la maison');
 $('dateLine').textContent=new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric'}).format(now)+' · '+new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit'}).format(now);
 $('profileName').textContent=profile.name||'Mon profil';$('avatar').textContent=(profile.name||'M').slice(0,1).toUpperCase();
}
function renderToday(){
 const list=$('todayList');list.replaceChildren();
 const events=profile.events.filter(e=>e.date===dateKey(new Date())).sort((a,b)=>a.start.localeCompare(b.start));
 $('todayCount').textContent=events.filter(e=>!e.done).length+' à faire';
 if(!events.length){list.append(el('p','empty-today','Votre journée est libre pour le moment. Ajoutez une tâche à votre calendrier.'));return;}
 events.forEach(e=>{
  const row=el('div','today-item'+(e.done?' completed':''));const check=el('input');check.type='checkbox';check.checked=e.done;check.setAttribute('aria-label','Terminer '+e.title);
  check.onchange=()=>{e.done=check.checked;save();renderToday();renderCalendar(false);};
  const link=el('button','task-link',e.start+' · '+e.title);link.onclick=()=>openEvent(e.date,e.start,e);
  row.append(check,link);list.append(row);
 });
}
function renderCalendar(reset=false){
 const sc=$('calendarScroll'), old=sc.scrollTop, oldLeft=sc.scrollLeft;
 const grid=$('calendarGrid');grid.replaceChildren();
 const days=Array.from({length:7},(_,i)=>addDays(week,i)), today=dateKey(new Date());
 const fmt=(d,opts)=>new Intl.DateTimeFormat('fr-FR',opts).format(d);
 const first=days[0],last=days[6];
 $('weekRange').textContent=first.getMonth()===last.getMonth()&&first.getFullYear()===last.getFullYear()
   ? 'Du '+first.getDate()+' au '+fmt(last,{day:'numeric',month:'long',year:'numeric'})
   : 'Du '+fmt(first,{day:'numeric',month:'short',year:'numeric'})+' au '+fmt(last,{day:'numeric',month:'short',year:'numeric'});
 const heads=el('div','day-heads');heads.append(el('div','time-head','HEURE'));
 days.forEach(d=>{const h=el('div','day-head'+(dateKey(d)===today?' current':''));h.append(el('span','weekday',fmt(d,{weekday:'short'}).replace('.','')),el('span','day-num',d.getDate()));heads.append(h);});
 const body=el('div','time-body'), labels=el('div','time-labels');
 for(let h=0;h<24;h++) labels.append(el('div','hour-label',String(h).padStart(2,'0')+' h'));
 body.append(labels);
 days.forEach(d=>{
  const key=dateKey(d),col=el('div','day-col'+(key===today?' current':''));
  for(let h=0;h<24;h++){
   const slot=el('button','slot');slot.style.top=(h*48)+'px';slot.tabIndex=-1;slot.setAttribute('aria-label','Ajouter le '+key+' à '+timeString(h*60));
   slot.onclick=()=>openEvent(key,timeString(h*60));col.append(slot);
  }
  const events=profile.events.filter(e=>e.date===key).sort((a,b)=>minutes(a.start)-minutes(b.start));
  // Assign overlapping tasks to separate lanes within each connected group.
  let group=[],ends=[],groupEnd=-1;
  function flush(){
   const lanes=ends.length;
   group.forEach(({e,lane})=>{
    const start=minutes(e.start),end=minutes(e.end),b=el('button','event '+e.color+(e.done?' done':''));
    b.style.top=(start*.8+1)+'px';b.style.height=Math.max(22,(end-start)*.8-2)+'px';
    b.style.left='calc('+lane*100/lanes+'% + 3px)';b.style.width='calc('+100/lanes+'% - 6px)';
    b.append(el('strong','',e.title),el('span','event-time',e.start+' – '+e.end));
    b.title=e.title+' · '+e.start+' – '+e.end;b.onclick=()=>openEvent(key,e.start,e);col.append(b);
   });group=[];ends=[];groupEnd=-1;
  }
  events.forEach(e=>{
   const start=minutes(e.start),end=minutes(e.end);
   if(group.length&&start>=groupEnd)flush();
   let lane=ends.findIndex(x=>x<=start);if(lane<0)lane=ends.length;
   ends[lane]=end;groupEnd=Math.max(groupEnd,end);group.push({e,lane});
  });if(group.length)flush();body.append(col);
 });
 const now=new Date(),dayIndex=days.findIndex(d=>dateKey(d)===today);
 if(dayIndex>=0){
  const line=el('div','live-line');line.id='liveLine';line.style.top=((now.getHours()*60+now.getMinutes())*.8)+'px';
  const dot=el('span','live-dot');dot.style.left=((dayIndex+.5)/7*100)+'%';line.append(dot);body.append(line);
 }
 grid.append(heads,body);
 sc.scrollTop=reset?Math.max(0,(new Date().getHours()-2)*48-10):old;sc.scrollLeft=oldLeft;
}
function changeView(v){
 view=v;
 $('homeView').hidden=v!=='accueil';$('calendarView').hidden=!['accueil','calendrier'].includes(v);
 $('notesView').hidden=v!=='notes';$('settingsView').hidden=v!=='reglages';
 document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===v));
 if(v==='calendrier')renderCalendar(true);
 if(v==='notes')$('notesText').value=profile.notes||'';
 if(v==='reglages')$('settingsCity').textContent=profile.city.name;
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>changeView(b.dataset.view));
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>$(b.dataset.close).close());
function openEvent(date=dateKey(new Date()),start=null,event=null){
 editing=event?.id||null;
 const now=new Date();let s=start?minutes(start):Math.min(1380,Math.ceil((now.getHours()*60+now.getMinutes())/30)*30);
 if(s>=1440)s=1380;
 $('eventHeading').textContent=event?'Modifier la tâche':'Nouvelle tâche';
 $('eventTitle').value=event?.title||'';$('eventDate').value=event?.date||date;
 $('eventStart').value=event?.start||timeString(s);$('eventEnd').value=event?.end||timeString(Math.min(s+60,1439));
 $('eventColor').value=event?.color||'violet';$('eventDone').checked=!!event?.done;
 $('eventError').textContent='';$('deleteEvent').hidden=!event;$('eventDialog').showModal();$('eventTitle').focus();
}
$('addEvent').onclick=()=>openEvent(dateKey(addDays(week,Math.min(6,Math.max(0,Math.round((parseDate(dateKey(new Date()))-week)/86400000))))));
$('todayAdd').onclick=()=>openEvent();
$('eventForm').onsubmit=e=>{
 e.preventDefault();const title=$('eventTitle').value.trim(),start=$('eventStart').value,end=$('eventEnd').value,date=$('eventDate').value;
 if(!title||!date||!start||!end||minutes(end)<=minutes(start)){$('eventError').textContent='Saisissez un titre et une heure de fin après le début.';return;}
 const data={id:editing||uid(),title,date,start,end,color:$('eventColor').value,done:$('eventDone').checked};
 if(editing){const i=profile.events.findIndex(x=>x.id===editing);if(i>=0)profile.events[i]=data;}else profile.events.push(data);
 week=monday(parseDate(date));save();renderToday();renderCalendar(false);$('eventDialog').close();toast('Tâche enregistrée');
};
$('deleteEvent').onclick=()=>{if(editing&&confirm('Supprimer cette tâche ?')){profile.events=profile.events.filter(e=>e.id!==editing);save();renderToday();renderCalendar(false);$('eventDialog').close();toast('Tâche supprimée');}};
$('prevWeek').onclick=()=>{week=addDays(week,-7);renderCalendar(false);};
$('nextWeek').onclick=()=>{week=addDays(week,7);renderCalendar(false);};
$('thisWeek').onclick=()=>{week=monday(new Date());renderCalendar(true);};
$('notesText').oninput=()=>{profile.notes=$('notesText').value;save();};
function showProfile(){
 const select=$('profileSelect');select.replaceChildren();
 state.profiles.forEach(p=>{const o=el('option','',p.name||'Maison');o.value=p.id;select.append(o);});
 const n=el('option','','＋ Créer un profil');n.value='new';select.append(n);select.value=profile.id;select.disabled=!!state.cloud;
 $('profileInput').value=profile.name;$('profileDialog').showModal();
}
$('profileBtn').onclick=showProfile;$('editProfile').onclick=showProfile;
$('profileSelect').onchange=()=>{
 const id=$('profileSelect').value;
 $('profileInput').value=id==='new'?'':(state.profiles.find(p=>p.id===id)?.name||'');
};
$('profileForm').onsubmit=e=>{
 e.preventDefault();const name=$('profileInput').value.trim(),id=$('profileSelect').value;
 if(!name)return;
 if(id==='new'){profile=makeProfile(name);state.profiles.push(profile);}
 else{profile=state.profiles.find(p=>p.id===id)||profile;profile.name=name;}
 state.active=profile.id;save();updateHeader();renderToday();renderCalendar(true);updateCity();fetchWeather();
 if(view==='notes')$('notesText').value=profile.notes||'';
 $('profileDialog').close();toast('Profil enregistré');
};
const descriptions={0:'Ciel dégagé',1:'Peu nuageux',2:'Partiellement nuageux',3:'Couvert',45:'Brouillard',48:'Brouillard givrant',51:'Bruine légère',53:'Bruine',55:'Bruine dense',56:'Bruine verglaçante',57:'Bruine verglaçante',61:'Pluie légère',63:'Pluie',65:'Forte pluie',66:'Pluie verglaçante',67:'Pluie verglaçante',71:'Neige légère',73:'Neige',75:'Forte neige',77:'Grains de neige',80:'Averses légères',81:'Averses',82:'Fortes averses',85:'Averses de neige',86:'Fortes averses de neige',95:'Orage',96:'Orage avec grêle',99:'Orage avec forte grêle'};
let weatherRequest=0;
function updateCity(){
 $('cityName').textContent=profile.city.name;$('settingsCity').textContent=profile.city.name;
}
async function fetchWeather(){
 const request=++weatherRequest,city=profile.city;
 $('temperature').textContent='—°';$('weatherDesc').textContent='Chargement de la météo…';
 try{
  const url='https://api.open-meteo.com/v1/forecast?latitude='+encodeURIComponent(city.lat)+'&longitude='+encodeURIComponent(city.lon)+'&current=temperature_2m,weather_code,apparent_temperature&timezone=auto';
  const res=await fetch(url,{signal:AbortSignal.timeout(12000)});if(!res.ok)throw Error('weather');
  const data=await res.json();if(request!==weatherRequest)return;
  const c=data.current;if(!c||!Number.isFinite(c.temperature_2m))throw Error('weather');
  $('temperature').textContent=Math.round(c.temperature_2m)+'°';
  $('weatherDesc').textContent=(descriptions[c.weather_code]||'Conditions actuelles')+(Number.isFinite(c.apparent_temperature)?' · Ressenti '+Math.round(c.apparent_temperature)+'°':'');
 }catch(e){if(request===weatherRequest)$('weatherDesc').textContent='Météo indisponible · Vérifiez la connexion';}
}
function showCity(){
 $('cityInput').value='';$('cityResults').replaceChildren();$('cityDialog').showModal();
}
$('locationBtn').onclick=showCity;$('editCity').onclick=showCity;
function setCity(city){profile.city=city;save();updateCity();fetchWeather();$('cityDialog').close();toast('Ville enregistrée');}
$('cityForm').onsubmit=async e=>{
 e.preventDefault();const q=$('cityInput').value.trim(),out=$('cityResults');if(!q)return;
 out.replaceChildren(el('p','','Recherche…'));
 try{
  const r=await fetch('https://geocoding-api.open-meteo.com/v1/search?name='+encodeURIComponent(q)+'&count=8&language=fr&format=json',{signal:AbortSignal.timeout(12000)});
  if(!r.ok)throw Error();const data=await r.json();out.replaceChildren();
  if(!data.results?.length){out.append(el('p','','Aucune ville trouvée.'));return;}
  data.results.forEach(c=>{const b=el('button','',[c.name,c.admin1,c.country].filter(Boolean).join(', '));b.type='button';b.onclick=()=>setCity({name:c.name,lat:c.latitude,lon:c.longitude});out.append(b);});
 }catch(e){out.replaceChildren(el('p','','Recherche indisponible. Vérifiez la connexion.'));}
};
$('geolocate').onclick=()=>{
 if(!navigator.geolocation){$('cityResults').replaceChildren(el('p','','Position indisponible.'));return;}
 $('cityResults').replaceChildren(el('p','','Localisation…'));
 navigator.geolocation.getCurrentPosition(p=>setCity({name:'Ma position',lat:p.coords.latitude,lon:p.coords.longitude}),()=>{$('cityResults').replaceChildren(el('p','','Position indisponible. Choisissez une ville.'));},{timeout:10000});
};
function isIPadOrIPhone(){
 return /iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
}
function isStandaloneApp(){
 return navigator.standalone===true||window.matchMedia('(display-mode: standalone)').matches;
}
function fullScreen(){
 if(isIPadOrIPhone()){
  if(isStandaloneApp()){toast('Maison est déjà ouverte comme une app');return;}
  changeView('reglages');toast('Sur iPad : Partager → Sur l’écran d’accueil');return;
 }
 if(document.fullscreenElement){document.exitFullscreen?.();return;}
 if(document.documentElement.requestFullscreen){
  document.documentElement.requestFullscreen().catch(showFullHelp);
 }else showFullHelp();
}
function showFullHelp(){changeView('reglages');toast('Sur iPad : Partager → Sur l’écran d’accueil');}
$('homeButton').onclick=()=>changeView('accueil');
$('fullscreen').onclick=fullScreen;$('settingsFullscreen').onclick=fullScreen;
$('exportData').onclick=()=>{
 const blob=new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
 const url=URL.createObjectURL(blob),a=el('a');a.href=url;a.download='maison-sauvegarde-'+dateKey(new Date())+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
};
function tick(){
 updateHeader();
 const line=$('liveLine'),now=new Date();
 if(line)line.style.top=((now.getHours()*60+now.getMinutes())*.8)+'px';
}
let lastDate=dateKey(new Date());
setInterval(()=>{
 const key=dateKey(new Date());
 if(key!==lastDate){lastDate=key;renderToday();renderCalendar(false);}
 tick();
},15000);
updateHeader();renderToday();renderCalendar(true);updateCity();fetchWeather();
setInterval(fetchWeather,15*60*1000);
if('serviceWorker' in navigator && location.protocol!=='file:')navigator.serviceWorker.register('./sw.js').catch(()=>{});
function cloudData(p=profile){return {name:p.name,events:p.events,notes:p.notes,city:p.city};}
async function api(path,body){
 if(window.maisonCloud)return window.maisonCloud(path,body);
 const res=await fetch('./api/'+path,{method:body===undefined?'GET':'POST',credentials:'same-origin',cache:'no-store',
   ...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});
 const type=res.headers.get('content-type')||'';
 if(!type.includes('application/json'))throw Error('Comptes indisponibles. Configurez Supabase pour GitHub Pages ou lancez le serveur Maison.');
 const result=await res.json();
 if(!res.ok){const err=Error(result.error||'Erreur du serveur');err.status=res.status;throw err;}
 return result;
}
function applyCloud(result){
 const id='cloud-'+result.id;
 if(state.cloud && state.cloud.id!==result.id){
  const old=state.profiles.find(p=>p.id==='cloud-'+state.cloud.id);
  if(old)old.id=uid();
 }
 let p=state.profiles.find(p=>p.id===id);
 if(!p){p={id};state.profiles.push(p);}
 Object.assign(p,result.data,{id});profile=p;state.active=id;
 state.cloud={id:result.id,email:result.email,version:result.version,dirty:false};
 cloudAuth=true;syncEnabled=true;conflictRemote=null;persist();refreshProfile();
}
function refreshProfile(){
 updateHeader();renderToday();renderCalendar(true);updateCity();fetchWeather();
 if(view==='notes')$('notesText').value=profile.notes||'';
}
function accountUI(){
 const signed=cloudAuth && !!state.cloud;
 $('accountSigned').hidden=!signed;$('accountForm').hidden=signed;
 if(signed){
  $('accountEmail').textContent=state.cloud.email;
  $('accountStatus').textContent=conflictRemote?'Synchronisation en conflit. Choisissez une version.':state.cloud.dirty?'Modifications en attente de synchronisation.':'Compte connecté · Données synchronisées';
  $('conflictActions').hidden=!conflictRemote;
 }
}
let registerMode=false;
function setAccountMode(reg){
 registerMode=reg;$('accountSubmit').textContent=reg?'Créer le compte':'Se connecter';
 $('toggleAccount').textContent=reg?'J’ai déjà un compte':'Créer un compte';
 $('passwordInput').autocomplete=reg?'new-password':'current-password';
 $('accountIntro').textContent=reg?'Le profil actuel sera copié dans votre nouveau compte.':'Connectez-vous pour retrouver votre profil sur cet appareil.';
 $('accountError').textContent='';
}
function showAccount(){
 if($('profileDialog').open)$('profileDialog').close();
 setAccountMode(false);$('passwordInput').value='';accountUI();$('accountDialog').showModal();
}
$('profileAccount').onclick=showAccount;$('settingsAccount').onclick=showAccount;
$('toggleAccount').onclick=()=>setAccountMode(!registerMode);
$('accountForm').onsubmit=async e=>{
 e.preventDefault();
 if(state.cloud && $('accountInput').value.trim().toLowerCase()!==state.cloud.email.toLowerCase()){
  $('accountError').textContent='Reconnectez d’abord le compte déjà enregistré sur cet appareil.';return;
 }
 const button=$('accountSubmit');button.disabled=true;$('accountError').textContent='';
 try{
  const result=await api(registerMode?'register':'login',{email:$('accountInput').value,password:$('passwordInput').value,...(registerMode?{data:cloudData()}: {})});
  if(state.cloud?.id===result.id && state.cloud.dirty && profile.id==='cloud-'+result.id){
   cloudAuth=true;syncEnabled=true;
   if(state.cloud.version!==result.version)conflictRemote=result;
   else syncCloud();
  }else applyCloud(result);
  $('passwordInput').value='';accountUI();toast('Compte connecté');
 }catch(err){$('accountError').textContent=err.message||'Connexion impossible.';}
 finally{button.disabled=false;}
};
async function syncCloud(){
 if(!state.cloud||!cloudAuth||syncing||conflictRemote||!state.cloud.dirty)return;
 syncing=true;
 const id=state.cloud.id,version=state.cloud.version;
 const p=state.profiles.find(x=>x.id==='cloud-'+id);
 if(!p){syncing=false;return;}
 const snapshot=JSON.stringify(cloudData(p));
 try{
  const r=await api('data',{version,data:JSON.parse(snapshot)});
  if(state.cloud?.id!==id)return;
  state.cloud.version=r.version;
  state.cloud.dirty=JSON.stringify(cloudData(p))!==snapshot;
  persist();
 }catch(err){
  if(err.status===409){
   try{conflictRemote=await api('session');}catch(e){}
   toast('Conflit de synchronisation : ouvrez Mon compte.');
  }else if(err.status===401){cloudAuth=false;toast('Reconnectez votre compte pour synchroniser.');}
 }finally{
  syncing=false;accountUI();
  if(state.cloud?.dirty && cloudAuth && !conflictRemote && JSON.stringify(cloudData(p))!==snapshot){clearTimeout(syncTimer);syncTimer=setTimeout(syncCloud,700);}
 }
}
async function initCloud(){
 try{
  const r=await api('session');
  if(!r.id){cloudAuth=false;syncEnabled=!!state.cloud;accountUI();return;}
  if(state.cloud?.id===r.id && state.cloud.dirty){
   cloudAuth=true;syncEnabled=true;
   if(state.cloud.version!==r.version){conflictRemote=r;accountUI();}
   else syncCloud();
  }else if(state.cloud?.id===r.id || !state.cloud){applyCloud(r);}
  else{cloudAuth=false;syncEnabled=true;}
 }catch(e){syncEnabled=!!state.cloud;}
}
$('syncNow').onclick=async()=>{if(!cloudAuth)await initCloud();await syncCloud();accountUI();if(!state.cloud?.dirty)toast('Synchronisation terminée');else if(!conflictRemote)toast('Synchronisation en attente');};
$('useServer').onclick=()=>{
 if(!conflictRemote?.id)return;
 if(confirm('Remplacer les données locales par la version du serveur ?')){applyCloud(conflictRemote);accountUI();toast('Version du serveur chargée');}
};
$('useLocal').onclick=async()=>{
 if(!conflictRemote?.id||!state.cloud)return;
 if(confirm('Remplacer la version du serveur par vos données locales ?')){
  state.cloud.version=conflictRemote.version;state.cloud.dirty=true;conflictRemote=null;persist();await syncCloud();accountUI();
 }
};
$('logout').onclick=async()=>{
 if(state.cloud?.dirty){await syncCloud();if(state.cloud?.dirty){toast('Synchronisez vos modifications avant de vous déconnecter.');return;}}
 try{
  await api('logout',{});
  const id='cloud-'+state.cloud.id;
  state.profiles=state.profiles.filter(p=>p.id!==id);delete state.cloud;
  if(!state.profiles.length)state.profiles.push(makeProfile(''));
  profile=state.profiles[0];state.active=profile.id;cloudAuth=false;syncEnabled=false;conflictRemote=null;
  persist();refreshProfile();accountUI();$('accountDialog').close();toast('Compte déconnecté');
 }catch(e){toast('Déconnexion indisponible. Vérifiez la connexion.');}
};
window.addEventListener('online',initCloud);
initCloud();
let wakeLock=null;
async function requestWake(){
 if(!('wakeLock' in navigator)){toast('Fonction indisponible dans ce navigateur.');return false;}
 try{wakeLock=await navigator.wakeLock.request('screen');wakeLock.addEventListener('release',()=>{wakeLock=null;});return true;}
 catch(e){toast('Le navigateur ne permet pas de garder l’écran allumé.');return false;}
}
function wakeUI(){
 $('wakeToggle').textContent=state.keepAwake?'Désactiver':'Activer';
 $('wakeToggle').setAttribute('aria-pressed',String(!!state.keepAwake));
}
$('wakeToggle').onclick=async()=>{
 if(state.keepAwake){state.keepAwake=false;if(wakeLock)await wakeLock.release();}
 else if(await requestWake())state.keepAwake=true;
 persist();wakeUI();
};
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&state.keepAwake&&!wakeLock)requestWake();});
wakeUI();
if(state.keepAwake&&document.visibilityState==='visible')requestWake();
