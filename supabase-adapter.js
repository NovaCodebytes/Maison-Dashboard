(function () {
 'use strict';
 const cfg=window.MAISON_CONFIG||{}, base=(cfg.supabaseUrl||'').replace(/\/$/,'');
 if(!base||!cfg.supabaseKey)return;
 const key='maison-supabase-session-'+base, draftKey=key+'-draft';
 let session=null, refreshPromise=null;
 try{session=JSON.parse(localStorage.getItem(key)||'null');}catch(e){}
 function saveSession(s){session=s;try{if(s)localStorage.setItem(key,JSON.stringify(s));else localStorage.removeItem(key);}catch(e){}}
 async function request(path,method='GET',body,token,extra={}){
  const res=await fetch(base+path,{method,headers:{apikey:cfg.supabaseKey,...(token?{Authorization:'Bearer '+token}:{}),'Content-Type':'application/json',...extra},...(body===undefined?{}:{body:JSON.stringify(body)})});
  const raw=await res.text();let data=null;try{data=raw?JSON.parse(raw):null;}catch(e){}
  if(!res.ok){const err=Error(data?.msg||data?.message||data?.error_description||data?.error||'Erreur du service de comptes');err.status=res.status;throw err;}
  return data;
 }
 function accept(s){saveSession({...s,expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600)});}
 const callbackReady=(async()=>{
  const params=new URLSearchParams(location.hash.slice(1));
  const access=params.get('access_token'),refresh=params.get('refresh_token');
  if(!access||!refresh)return;
  history.replaceState(null,'',location.pathname+location.search);
  try{
   const user=await request('/auth/v1/user','GET',undefined,access);
   accept({access_token:access,refresh_token:refresh,user,expires_in:Number(params.get('expires_in'))||3600});
  }catch(e){}
 })();
 async function token(){
  if(!session)return null;
  if(session.expires_at> Date.now()/1000+60)return session.access_token;
  if(!refreshPromise)refreshPromise=request('/auth/v1/token?grant_type=refresh_token','POST',{refresh_token:session.refresh_token})
   .then(s=>{accept(s);return s.access_token;}).catch(e=>{if(e.status===400||e.status===401)saveSession(null);throw e;}).finally(()=>{refreshPromise=null;});
  return refreshPromise;
 }
 function result(row){return {id:session.user.id,email:session.user.email,data:row.data,version:row.version};}
 async function readOrCreate(){
  const t=await token();if(!t||!session?.user)return {authenticated:false};
  const id=session.user.id, filter='?user_id=eq.'+encodeURIComponent(id);
  let rows=await request('/rest/v1/maison_profiles'+filter,'GET',undefined,t);
  if(!rows.length){
   let draft=null;try{const d=JSON.parse(localStorage.getItem(draftKey)||'null');if(d?.email===session.user.email)draft=d.data;}catch(e){}
   const data=draft||{name:'',notes:'',events:[],city:{name:'Paris',lat:48.8566,lon:2.3522}};
   await request('/rest/v1/maison_profiles','POST',{user_id:id,data,version:0},t,{'Prefer':'resolution=ignore-duplicates'});
   rows=await request('/rest/v1/maison_profiles'+filter,'GET',undefined,t);
  }
  try{localStorage.removeItem(draftKey);}catch(e){}
  return result(rows[0]);
 }
 window.maisonCloud=async function(path,body){
  await callbackReady;
  if(path==='register'||path==='login'){
   if(path==='register'){try{localStorage.setItem(draftKey,JSON.stringify({email:body.email.trim().toLowerCase(),data:body.data}));}catch(e){}}
   const r=await request(path==='register'?'/auth/v1/signup':'/auth/v1/token?grant_type=password','POST',{email:body.email,password:body.password});
   if(!r?.access_token){const e=Error('Vérifiez votre e-mail, puis connectez-vous. Votre profil sera importé après confirmation.');throw e;}
   accept(r);return readOrCreate();
  }
  if(path==='session')return readOrCreate();
  if(path==='logout'){
   const t=await token();if(t)await request('/auth/v1/logout','POST',{},t);
   saveSession(null);return {ok:true};
  }
  if(path==='data'){
   const t=await token();if(!t){const e=Error('Connexion requise');e.status=401;throw e;}
   const q='?user_id=eq.'+encodeURIComponent(session.user.id)+'&version=eq.'+body.version;
   const rows=await request('/rest/v1/maison_profiles'+q,'PATCH',{data:body.data,version:body.version+1},t,{'Prefer':'return=representation'});
   if(!rows.length){const e=Error('Conflit de version');e.status=409;throw e;}
   return {version:rows[0].version};
  }
  throw Error('Action inconnue');
 };
})();
