const {onCall,HttpsError}=require('firebase-functions/v2/https');
const {defineSecret}=require('firebase-functions/params');
const ownerBootstrapHash=defineSecret('CANELA_OWNER_BOOTSTRAP_HASH');
const initialAwards=require('./awards.json');
const {initializeApp}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const {key,normalize,validPassword,hashPassword,verify,temporary}=require('./security');
const crypto=require('node:crypto');
const {interactionTypes,allianceStatuses,allianceMilestones,allianceEligible,allianceCount}=require('./alliances');
const allianceAwards=initialAwards.filter(a=>a.program==='alliance');
const {defaultMilestones,defaultTemplate,metricLabels,activeWin,localDay,periods,metricCount}=require('./intelligence');
const {validateEntries,validDate}=require('./attendance');
initializeApp();
const db=getFirestore();
const opts={region:'us-central1',memory:'512MiB',maxInstances:5,concurrency:4,cors:['https://silly-cheese.github.io','https://canela-recognition.web.app','https://canela-recognition.firebaseapp.com','http://localhost:5000','http://127.0.0.1:5000']};
const fail=(message,code='invalid-argument')=>{throw new HttpsError(code,message);};
const str=(v,max=200)=>{if(typeof v!=='string'||!v.trim()||v.trim().length>max)fail('Invalid or missing text.');return v.trim();};
const optional=(v,max=2000)=>v==null||v===''?'':str(v,max);
const doc=(c,id)=>{if(typeof id!=='string'||!(/^[\w-]{1,128}$/).test(id))fail('Invalid record ID.');return db.collection(c).doc(id);};
// Firestore does not accept arrays directly nested inside arrays. Encode tuple rows as maps.
const encode=v=>Array.isArray(v)?v.map(x=>Array.isArray(x)?{__tuple:encode(x)}:encode(x)):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)])):v;
const decode=v=>Array.isArray(v)?v.map(decode):v&&typeof v==='object'?(Array.isArray(v.__tuple)?v.__tuple.map(decode):Object.fromEntries(Object.entries(v).map(([k,x])=>[k,decode(x)]))):v;
const data=(s)=>s.exists?{...decode(s.data()),id:s.id}:null;
const rows=(s)=>s.docs.map(data);
const safeAccount=({hash,...a})=>a;
const validName=v=>{const n=str(v,64);if(!/^[a-zA-Z0-9_. -]+$/.test(n))fail('Use letters, numbers, spaces, dots, underscores or hyphens.');return n;};
const roles=['leadership','executive'];
const classes=['community','employee','new employee','management','executive'];
const programs=['weekly','monthly','spotlight','alliance'];
const commendationCategories=["Customer service","Leadership & initiative","Kindness & compassion","Community involvement","Professionalism","Teamwork","Personal growth","Above and beyond"];
const watchStatuses=["Under observation","Promising candidate","Ready for evaluation","Recognized","Archived"];
const modes=['individual','collaborative','assigned','discretion'];
const audit=(tx,actor,action,details={})=>tx.create(db.collection('audit').doc(),{actor,action,details:encode(details),at:Date.now()});
async function throttle(req,name){
 const now=Date.now(), ip=req.rawRequest.ip||'unknown';
 const refs=[doc('limits',key('ip:'+ip)),doc('limits',key('name:'+name))];
 const allowed=await db.runTransaction(async tx=>{
  const ss=await Promise.all(refs.map(r=>tx.get(r)));
  const counts=ss.map(s=>s.exists&&now-s.data().start<600000?s.data():{start:now,count:0});
  if(counts[0].count>=40||counts[1].count>=8)return false;
  refs.forEach((r,i)=>tx.set(r,{start:counts[i].start,count:counts[i].count+1,expiresAt:new Date(now+86400000)}));
  return true;
 });
 if(!allowed)fail('Too many attempts. Try again in ten minutes.','resource-exhausted');
}
async function initializeOwnerIfNeeded(password){
 const ref=doc('accounts','canela-owner'), index=doc('usernames',key('executive_eagle'));
 // Once initialized, the bootstrap secret can never reset the owner.
 if((await ref.get()).exists)return;
 const stored=ownerBootstrapHash.value().trim();
 if(!/^[a-f0-9]{48}:[a-f0-9]{128}$/.test(stored)||!await verify(password,stored))return;
 await db.runTransaction(async tx=>{
  const [owner,idx]=await Promise.all([tx.get(ref),tx.get(index)]);
  if(owner.exists)return;
  if(idx.exists)fail('Owner username already reserved. Contact the project administrator.','failed-precondition');
  const awardDocs=await Promise.all(initialAwards.map(a=>tx.get(doc('awards',a.id))));
  const now=Date.now();
  tx.create(ref,{username:'Executive_Eagle',position:'Vice President',role:'owner',active:true,hash:stored,mustChange:false,expires:0,version:1,createdAt:now,updatedAt:now});
  tx.create(index,{uid:'canela-owner'});
  initialAwards.forEach((a,i)=>{if(!awardDocs[i].exists)tx.create(doc('awards',a.id),encode(a));});
  audit(tx,'canela-owner','owner-bootstrap');
 });
}
const sessionLifetimeMs=12*60*60*1000;
const sessionTokenValid=token=>typeof token==='string'&&/^[A-Za-z0-9_-]{43}$/.test(token);
async function issueSession(uid,version){
 const token=crypto.randomBytes(32).toString('base64url');
 const expiresAt=Date.now()+sessionLifetimeMs;
 await db.runTransaction(async tx=>{
  const a=data(await tx.get(doc('accounts',uid)));
  if(!a?.active||a.mustChange||a.version!==version)fail('Credentials changed. Sign in again.','unauthenticated');
  tx.create(doc('sessions',key(token)),{uid,version,createdAt:Date.now(),expiresAt,cleanupAt:new Date(expiresAt)});
 });
 return {sessionToken:token,expiresAt};
}
function withDiagnostics(label,handler){
 return async req=>{try{return await handler(req);}catch(e){
  if(e instanceof HttpsError)throw e;
  // Never log request payloads, passwords, hashes or session tokens.
  console.error('Canela '+label+' backend failure',{code:String(e.code||'unknown'),type:String(e.name||'Error'),message:String(e.message||'').slice(0,500)});
  throw new HttpsError('internal','Server error. Check Firebase function logs.');
 }};
}
exports.login=onCall({...opts,secrets:[ownerBootstrapHash]},withDiagnostics('login',async req=>{
 const d=req.data||{}, name=normalize(validName(d.username));
 await throttle(req,name);
 if(name==='executive_eagle')await initializeOwnerIfNeeded(d.password);
 const idx=await doc('usernames',key(name)).get();
 const ref=idx.exists?doc('accounts',idx.data().uid):null;
 const a=ref?data(await ref.get()):null;
 const ok=await verify(d.password,a?.hash);
 if(!ok||!a?.active||(a.mustChange&&a.expires<Date.now()))fail('Invalid credentials or account unavailable.','unauthenticated');
 if(a.mustChange){
  if(!d.newPassword)return {mustChange:true};
  if(!validPassword(d.newPassword)||d.newPassword===d.password)fail('Choose a different password with 12–128 characters.');
  const hash=await hashPassword(d.newPassword);
  const version=await db.runTransaction(async tx=>{
   const latest=data(await tx.get(ref));
   if(!latest?.active||!latest.mustChange||latest.version!==a.version||latest.expires<Date.now())fail('Credentials changed. Sign in again.','unauthenticated');
   tx.update(ref,{hash,mustChange:false,expires:0,version:a.version+1,lastLogin:Date.now()});
   audit(tx,a.id,'first-password-change');
   return a.version+1;
  });
  return issueSession(a.id,version);
 }
 if(d.newPassword)fail('Password change not required.');
 await db.runTransaction(async tx=>{
  const latest=data(await tx.get(ref));
  if(!latest?.active||latest.version!==a.version||latest.mustChange)fail('Credentials changed. Sign in again.','unauthenticated');
  tx.update(ref,{lastLogin:Date.now()});
 });
 return issueSession(a.id,a.version);
}));
function eligible(a,c){return a.eligibility==='everyone'||a.eligibility===c.classification||(a.eligibility==='staff'&&c.classification!=='community')||(a.eligibility==='employee'&&c.classification==='new employee')||(a.eligibility==='management'&&c.classification==='executive');}
function validScores(a,scores){if(!Array.isArray(scores)||scores.length!==a.criteria.length||scores.some((s,i)=>!Number.isInteger(s)||s<0||s>a.criteria[i][1]))fail('Every criterion requires an integer score within its maximum.');return scores.reduce((a,b)=>a+b,0);}
function cycleKey(c,a){if(!c||!a||c.program!==a.program)fail('Award and cycle do not match.');}
const cleanReason=d=>str(d.reason,2000);
function newCandidate(d){
 const username=str(d.username,80),classification=d.classification;
 if(!classes.includes(classification))fail('Choose a candidate classification.');
 return {username,normalized:normalize(username),classification,aliases:[],createdAt:Date.now()};
}
exports.api=onCall(opts,withDiagnostics('api',async req=>{
 const d=req.data||{}, action=d.action;
 if(!sessionTokenValid(d.sessionToken))fail('Sign in required.','unauthenticated');
 const sessionRef=doc('sessions',key(d.sessionToken));
 const session=data(await sessionRef.get());
 if(!session||session.expiresAt<=Date.now())fail('Session expired. Sign in again.','unauthenticated');
 const uid=session.uid;
 // Reject invalid sessions before expensive password operations; transaction rechecks authorization.
 const initial=data(await doc('accounts',uid).get());
 if(!initial?.active||initial.mustChange||session.version!==initial.version)fail('Session expired. Sign in again.','unauthenticated');
 if(['createAccount','resetAccount'].includes(action)&&initial.role!=='owner')fail('Owner permission required.','permission-denied');
 // Precompute expensive hashes outside Firestore transactions.
 let generated, hash;
 if(action==='createAccount'||action==='resetAccount'){generated=temporary();hash=await hashPassword(generated);}
 if(action==='changePassword'){if(!validPassword(d.newPassword)||d.newPassword===d.password)fail('Choose a different password, 12–128 characters.');hash=await hashPassword(d.newPassword);}
 return db.runTransaction(async tx=>{
  const [me,live]=await Promise.all([tx.get(doc('accounts',uid)).then(data),tx.get(sessionRef).then(data)]);
  if(!live||live.uid!==uid||live.expiresAt<=Date.now()||!me?.active||me.mustChange||live.version!==me.version)fail('Session expired. Sign in again.','unauthenticated');
  if(action==='logout'){tx.delete(sessionRef);return {};}
  const owner=me.role==='owner', leadership=owner||me.role==='leadership';
  const requireOwner=()=>{if(!owner)fail('Owner permission required.','permission-denied');};
  const get=async(c,id)=>data(await tx.get(doc(c,id)));
  const all=async c=>rows(await tx.get(db.collection(c)));
  const write=(c,id,v)=>tx.set(doc(c,id),encode(v));
  const candidate=async()=>{
   if(d.candidateId){const c=await get('candidates',d.candidateId);if(!c)fail('Candidate not found.');return {c,created:false};}
   const proposed=newCandidate(d), id=key(proposed.normalized);
   const existing=await get('candidates',id);
   if(existing&&(existing.normalized===proposed.normalized||existing.aliases?.includes(proposed.normalized)))return {c:existing,created:false};
   const named=await tx.get(db.collection('candidates').where('normalized','==',proposed.normalized).limit(1));
   if(!named.empty)return {c:data(named.docs[0]),created:false};
   const alias=await tx.get(db.collection('candidates').where('aliases','array-contains',proposed.normalized).limit(1));
   if(!alias.empty)return {c:data(alias.docs[0]),created:false};
   return {c:{...proposed,id:existing?crypto.randomUUID():id},created:true};
  };
  const recognitionCandidate=async(a)=>{
   if(a.program!=='alliance'){if(d.subjectType==='alliance')fail('Individual awards require an individual candidate.');return candidate();}
   if(d.subjectType!=='alliance'||!d.candidateId)fail('Select a registered alliance.');
   const c=await get('alliances',d.candidateId);if(!c)fail('Alliance not found.');return {c,created:false};
  };
  const persistCandidate=({c,created})=>{if(created)tx.create(doc('candidates',c.id),c);};
  const now=Date.now();
  const settingsRef=doc('settings','generation4');
  const defaults={weekly:false,monthly:false,alliance:false,timezone:'America/Chicago',mode:'individual',template:defaultTemplate,milestones:defaultMilestones};
  const readSettings=async()=>({...defaults,...(data(await tx.get(settingsRef))||{})});
  if(action==='saveGeneration4'){
   requireOwner();const current=await readSettings();
   const zone=str(d.timezone,80);try{localDay(new Date(now),zone);}catch{fail('Invalid IANA time zone.');}
   if(!modes.includes(d.mode))fail('Invalid cycle mode.');
   const template=str(d.template,4000);
   if(!template.includes('{recipients}'))fail('Template must include {recipients}.');
   if(!Array.isArray(d.milestones)||d.milestones.length>30)fail('Maximum 30 milestone rules.');
   const seen=new Set(),milestones=d.milestones.map(x=>{
    const id=str(x.id,64);if(!/^[a-zA-Z0-9_-]+$/.test(id)||seen.has(id))fail('Invalid or duplicate milestone ID.');seen.add(id);
    if(!Object.hasOwn(metricLabels,x.metric)||!Number.isInteger(x.target)||x.target<1||x.target>10000)fail('Invalid milestone metric or target.');
    const category=optional(x.category,100);
    if(category&&(x.metric!=='commendations'||!commendationCategories.includes(category)))fail('Invalid milestone category.');
    const old=current.milestones.find(y=>y.id===id);
    if(old&&(old.metric!==x.metric||old.target!==x.target||(old.category||'')!==category))fail('Create a new rule ID to change milestone requirements.');
    return {id,name:str(x.name,100),metric:x.metric,target:x.target,category,active:x.active!==false};
   });
   if(current.milestones.some(x=>!seen.has(x.id)))fail('Deactivate existing milestone rules instead of removing them.');
   tx.set(settingsRef,encode({weekly:d.weekly===true,monthly:d.monthly===true,alliance:d.alliance===true,timezone:zone,mode:d.mode,template,milestones}));
   audit(tx,uid,action);return {};
  }
  if(action==='confirmMilestone'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   const [settings,c]=await Promise.all([readSettings(),get('candidates',d.candidateId)]);
   const rule=settings.milestones.find(x=>x.id===d.ruleId&&x.active);
   if(!c||!rule)fail('Candidate or active milestone not found.');
   const id=key(c.id+':'+rule.id),old=await get('milestoneRecords',id);
   if(old&&!old.revoked)fail('Milestone already confirmed.');
   const collection={shifts:'shifts',commendations:'commendations',awards:'winners'}[rule.metric];
   const count=metricCount({[collection]:await all(collection)},c.id,rule);
   if(count<rule.target)fail('Current records do not meet the milestone requirement.');
   write('milestoneRecords',id,{candidateId:c.id,ruleId:rule.id,name:rule.name,metric:rule.metric,target:rule.target,category:rule.category,count,confirmedAt:now,confirmedBy:uid,revoked:false});
   audit(tx,uid,action,{id,previous:old||null});return {};
  }
  if(action==='revokeMilestone'){
   requireOwner();const x=await get('milestoneRecords',d.id);if(!x||x.revoked)fail('Active milestone not found.');
   const reason=cleanReason(d);tx.update(doc('milestoneRecords',x.id),{revoked:true,revokedAt:now,reason});audit(tx,uid,action,{id:x.id,reason});return {};
  }
  if(action==='markPublished'){
   requireOwner();const c=await get('cycles',d.id);if(!c)fail('Cycle not found.');
   const wins=(await all('winners')).filter(w=>w.cycleId===c.id&&activeWin(w));
   if(!wins.length)fail('No recipients to publish.');
   const signature=wins.map(w=>w.id+':'+w.selectedAt).sort().join('|');
   if(d.signature!==signature)fail('Award selections have changed. Refresh and prepare the announcement again.');
   const old=await get('publications',c.id);
   write('publications',c.id,{cycleId:c.id,publishedAt:now,publishedBy:uid,signature,channel:optional(d.channel,100)});
   audit(tx,uid,action,{id:c.id,previous:old||null});return {};
  }
  if(action==='saveAlliance'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   const old=d.id?await get('alliances',d.id):null;if(d.id&&!old)fail('Alliance not found.');
   const username=str(d.name,100),normalized=normalize(username);
   if(!validDate(d.established)||!allianceStatuses.includes(d.status))fail('Choose a valid establishment date and status.');
   if(!Array.isArray(d.representatives)||d.representatives.length>30)fail('Maximum 30 representatives.');
   const representatives=[...new Set(d.representatives.map(x=>str(x,80)))];
   const list=await all('alliances');if(list.some(x=>x.id!==old?.id&&x.normalized===normalized))fail('Alliance name already exists.');
   const id=old?.id||'alliance-'+crypto.randomUUID();
   write('alliances',id,{username,normalized,classification:'alliance',established:d.established,status:d.status,representatives,notes:optional(d.notes,2000),createdAt:old?.createdAt||now,updatedAt:now});
   audit(tx,uid,action,{id,previous:old||null});return {id};
  }
  if(action==='saveAllianceInteraction'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   const old=d.id?await get('allianceInteractions',d.id):null;if(d.id&&(!old||old.archived))fail('Active interaction not found.');
   const c=await get('alliances',d.allianceId);if(!c||(old&&old.allianceId!==c.id))fail('Invalid alliance.');
   if(!interactionTypes.includes(d.type)||!validDate(d.date))fail('Choose a valid interaction type and date.');
   let shift=null;if(d.shiftId){shift=await get('shifts',d.shiftId);if(d.type!=='Shift visit'||!shift||shift.cancelled||shift.date!==d.date)fail('Choose a valid shift on the interaction date.');}
   const id=old?.id||crypto.randomUUID(),title=str(d.title,120),notes=str(d.notes,2000);
   write('allianceInteractions',id,{allianceId:c.id,type:d.type,date:d.date,title,notes,representative:optional(d.representative,100),shiftId:shift?.id||'',archived:false,author:old?.author||uid,createdAt:old?.createdAt||now,updatedAt:now});
   audit(tx,uid,action,{id,previous:old||null});return {};
  }
  if(action==='archiveAllianceInteraction'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   const x=await get('allianceInteractions',d.id);if(!x||x.archived)fail('Interaction not found.');
   const reason=cleanReason(d);tx.update(doc('allianceInteractions',x.id),{archived:true,archiveReason:reason,updatedAt:now});audit(tx,uid,action,{id:x.id,reason});return {};
  }
  if(action==='confirmAllianceMilestone'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   const [c,settings,interactions]=await Promise.all([get('alliances',d.candidateId),readSettings(),all('allianceInteractions')]);
   const rule=allianceMilestones.find(x=>x.id===d.ruleId);if(!c||!rule||c.status!=='Active')fail('Active alliance or milestone not found.');
   const id=key(c.id+':'+rule.id),old=await get('milestoneRecords',id);
   if(old&&!old.revoked)fail('Milestone already confirmed.');
   const count=allianceCount(interactions,c,rule,localDay(new Date(now),settings.timezone));if(count<rule.target)fail('Milestone requirement not met.');
   write('milestoneRecords',id,{candidateId:c.id,subjectType:'alliance',ruleId:rule.id,name:rule.name,metric:rule.type,target:rule.target,count,confirmedAt:now,confirmedBy:uid,revoked:false});
   audit(tx,uid,action,{id,previous:old||null});return {};
  }
  if(action==='state'){
   const mine=async(collection,field)=>rows(await tx.get(db.collection(collection).where(field,'==',uid)));
   const [awards,cycles,candidates,evaluations,assignments,winners,shifts,commendations,watchlist,settings,milestoneRecords,publications,accounts,history,alliances,allianceInteractions]=await Promise.all([
    all('awards'),all('cycles'),all('candidates'),leadership?all('evaluations'):mine('evaluations','evaluator'),leadership?all('assignments'):mine('assignments','evaluator'),all('winners'),all('shifts'),leadership?all('commendations'):rowsQueryActive(),leadership?all('watchlist'):[],readSettings(),all('milestoneRecords'),leadership?all('publications'):[],owner?all('accounts'):[],owner?tx.get(db.collection('audit').orderBy('at','desc').limit(200)).then(rows):[],all('alliances'),all('allianceInteractions')
   ]);
   async function rowsQueryActive(){return rows(await tx.get(db.collection('commendations').where('archived','==',false)));}
   // Demand-driven cycle automation; no scheduler, extra services or permissions.
   const currentPeriods=periods(localDay(new Date(now),settings.timezone));
   const monthly=currentPeriods.find(p=>p.program==='monthly');currentPeriods.push({...monthly,program:'alliance',name:'Alliance Honors · '+monthly.name});
   const suppressed=await Promise.all(currentPeriods.map(p=>get('deletedCyclePeriods',key([p.program,p.start,p.end].join(':')))));
   for(const a of allianceAwards)if(!awards.some(x=>x.id===a.id)){tx.create(doc('awards',a.id),encode(a));awards.push(a);}
   for(const [i,p] of currentPeriods.entries()){
    if(!settings[p.program]||suppressed[i]||cycles.some(c=>c.program===p.program&&c.start===p.start&&c.end===p.end))continue;
    const id=key([p.program,p.start,p.end].join(':'));
    const cycle={...p,id,mode:settings.mode,closed:false,createdAt:now,automatic:true};
    tx.create(doc('cycles',id),cycle);cycles.push(cycle);audit(tx,uid,'automatic-cycle-created',{id,program:p.program});
   }
   return {me:safeAccount(me),awards,cycles,candidates,alliances:leadership?alliances:alliances.map(({id,username,normalized,classification,established,status})=>({id,username,normalized,classification,established,status})),allianceInteractions:leadership?allianceInteractions:allianceInteractions.filter(x=>!x.archived).map(({id,allianceId,type,date,title,notes})=>({id,allianceId,type,date,title,notes})),commendations:leadership?commendations:commendations.filter(x=>!x.archived).map(({id,candidateId,category,date,notes,author})=>({id,candidateId,category,date,notes,author:author===uid?uid:''})),watchlist:leadership?watchlist:[],shifts:leadership?shifts:shifts.map(({id,date,entries,cancelled})=>({id,date,entries,cancelled:!!cancelled})),evaluations,assignments,winners:leadership?winners:winners.map(({id,candidateId,username,awardName,awardId,cycleId,date,revoked,unawarded,program})=>({id,candidateId,username,awardName,awardId,cycleId,date,revoked,unawarded,program})),accounts:accounts.map(safeAccount),history,settings:owner?settings:{milestones:settings.milestones,template:leadership?settings.template:defaultTemplate,timezone:settings.timezone},milestoneRecords:leadership?milestoneRecords:milestoneRecords.filter(x=>!x.revoked).map(({id,candidateId,ruleId,name,confirmedAt})=>({id,candidateId,ruleId,name,confirmedAt})),publications};
  }
  if(action==='saveCommendation'){
   const old=d.id?await get('commendations',d.id):null;
   if(d.id&&(!old||old.archived||(!leadership&&old.author!==uid)))fail('Commendation cannot be edited.','permission-denied');
   if(!commendationCategories.includes(d.category)||!validDate(d.date))fail('Choose a valid category and date.');
   const pick=await candidate(),c=pick.c;
   if(old&&old.candidateId!==c.id)fail('The recipient cannot be changed.');
   const id=old?.id||crypto.randomUUID(),notes=str(d.notes,1500);
   persistCandidate(pick);
   write('commendations',id,{candidateId:c.id,category:d.category,date:d.date,notes,author:old?.author||uid,authorName:old?.authorName||me.username,archived:false,createdAt:old?.createdAt||now,updatedAt:now});
   audit(tx,uid,action,{id,candidateId:c.id,previous:old||null});return {id};
  }
  if(action==='archiveCommendation'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   const x=await get('commendations',d.id);if(!x||x.archived)fail('Active commendation not found.');
   const reason=cleanReason(d);tx.update(doc('commendations',x.id),{archived:true,archiveReason:reason,updatedAt:now});audit(tx,uid,action,{id:x.id,reason});return {};
  }
  if(action==='saveWatch'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   const old=d.id?await get('watchlist',d.id):null;
   if(d.id&&!old)fail('Watch entry not found.');
   if(!watchStatuses.includes(d.status)||!validDate(d.reviewDate))fail('Choose a valid status and review date.');
   const award=d.awardId?await get('awards',d.awardId):null;
   const alliance=d.subjectType==='alliance';
   if(award&&((award.program==='alliance')!==alliance))fail('Award does not match the candidate type.');
   const pick=alliance?await recognitionCandidate({program:'alliance'}):await candidate(),c=pick.c;
   if(old&&old.candidateId!==c.id)fail('The candidate cannot be changed.');
   if(d.awardId&&!award)fail('Award not found.');
   const reason=str(d.notes,1500),id=old?.id||crypto.randomUUID();
   persistCandidate(pick);write('watchlist',id,{candidateId:c.id,subjectType:alliance?'alliance':'individual',awardId:award?.id||'',status:d.status,reviewDate:d.reviewDate,notes:reason,author:old?.author||uid,createdAt:old?.createdAt||now,updatedAt:now});
   audit(tx,uid,action,{id,previous:old||null});return {id};
  }
  if(action==='rosterBulk'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   if(!Array.isArray(d.usernames)||!d.usernames.length||d.usernames.length>100||!classes.includes(d.classification))fail('Enter 1–100 usernames and a valid classification.');
   const people=await all('candidates'), lookup=new Map();
   for(const c of people)for(const name of [c.normalized,...(c.aliases||[])])lookup.set(name,c);
   const seen=new Set(),usedIds=new Set(people.map(c=>c.id)),registered=[];
   for(const value of d.usernames){
    const proposed=newCandidate({username:value,classification:d.classification});
    if(seen.has(proposed.normalized))continue;seen.add(proposed.normalized);
    const existing=lookup.get(proposed.normalized);
    const id=existing?.id||(usedIds.has(key(proposed.normalized))?crypto.randomUUID():key(proposed.normalized));
    if(registered.some(x=>x.id===id))continue;
    usedIds.add(id);registered.push({id,username:existing?.username||proposed.username,classification:existing?.classification||proposed.classification});
    if(existing)tx.update(doc('candidates',id),{attendanceActive:true});
    else tx.create(doc('candidates',id),{...proposed,attendanceActive:true});
   }
   audit(tx,uid,action,{count:registered.length});return {registered};
  }
  if(action==='rosterAdd'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   const pick=await candidate(),c=pick.c;
   if(pick.created)tx.create(doc('candidates',c.id),{...c,attendanceActive:true});
   else tx.update(doc('candidates',c.id),{attendanceActive:true});
   audit(tx,uid,action,{candidateId:c.id});return {};
  }
  if(action==='rosterRemove'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   const c=await get('candidates',d.id);if(!c)fail('Candidate not found.');
   tx.update(doc('candidates',c.id),{attendanceActive:false});audit(tx,uid,action,{candidateId:c.id});return {};
  }
  if(action==='saveShift'){
   if(!leadership)fail('Leadership permission required.','permission-denied');
   if(!validDate(d.date)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.time))fail('Choose a valid shift date and time.');
   const old=d.id?await get('shifts',d.id):null;
   if(d.id&&!old)fail('Shift not found.');
   if(old&&(old.cancelled||old.version!==d.version))fail('Shift changed or was cancelled. Refresh and try again.');
   const people=await all('candidates'), active=people.filter(c=>c.attendanceActive);
   const allowed=new Set([...active.map(c=>c.id),...(old?.entries||[]).map(e=>e.candidateId)]);
   if(!validateEntries(d.entries,allowed))fail('Invalid participant or duplicate entry. Refresh if the roster changed.');
   const entries=d.entries.map(e=>({candidateId:e.candidateId,status:e.status}));
   const id=old?.id||crypto.randomUUID();
   write('shifts',id,{title:str(d.title,100),date:d.date,time:d.time,host:optional(d.host,100),notes:optional(d.notes,1000),entries,cancelled:false,version:(old?.version||0)+1,createdAt:old?.createdAt||now,createdBy:old?.createdBy||uid,updatedAt:now,updatedBy:uid});
   audit(tx,uid,action,{id,previous:old||null});return {id};
  }
  if(action==='cancelShift'){
   requireOwner();const shift=await get('shifts',d.id);if(!shift||shift.cancelled)fail('Active shift not found.');
   const reason=cleanReason(d);
   tx.update(doc('shifts',shift.id),{cancelled:true,cancelReason:reason,version:shift.version+1,updatedAt:now,updatedBy:uid});
   audit(tx,uid,action,{id:shift.id,reason});return {};
  }
  if(action==='changePassword'){
   if(!await verify(d.password,me.hash))fail('Current password incorrect.');
   tx.update(doc('accounts',uid),{hash,version:me.version+1});audit(tx,uid,action);return {};
  }
  if(action==='createAccount'){
   requireOwner();const username=validName(d.username), index=doc('usernames',key(normalize(username)));
   if((await tx.get(index)).exists)fail('Username already exists.');
   if(!roles.includes(d.role))fail('Invalid role.');
   const id=crypto.randomUUID();
   tx.create(doc('accounts',id),{username,position:optional(d.position,100),role:d.role,hash,version:1,active:true,mustChange:true,expires:now+72*3600000,createdAt:now});
   tx.create(index,{uid:id});audit(tx,uid,action,{target:id,username});
   return {username,temporaryPassword:generated};
  }
  if(['resetAccount','setAccount','revokeSessions','renameAccount'].includes(action)){
   requireOwner();const a=await get('accounts',d.id);
   if(!a||a.role==='owner')fail('The owner account is protected.');
   if(action==='resetAccount'){tx.update(doc('accounts',a.id),{hash,mustChange:true,expires:now+72*3600000,version:a.version+1});audit(tx,uid,action,{target:a.id});return {username:a.username,temporaryPassword:generated};}
   if(action==='renameAccount'){
    const username=validName(d.username),old=key(normalize(a.username)),next=key(normalize(username));
    if(old!==next){if((await tx.get(doc('usernames',next))).exists)fail('Username already exists.');tx.delete(doc('usernames',old));tx.create(doc('usernames',next),{uid:a.id});}
    tx.update(doc('accounts',a.id),{username,version:a.version+1});
   }else if(action==='setAccount'){
    if(!roles.includes(d.role)||typeof d.active!=='boolean')fail('Invalid role or status.');
    tx.update(doc('accounts',a.id),{role:d.role,active:d.active,position:optional(d.position,100),version:a.version+1});
   }else tx.update(doc('accounts',a.id),{version:a.version+1});
   audit(tx,uid,action,{target:a.id});return {};
  }
  if(action==='quickCycle'){
   requireOwner();
   if(!['weekly','monthly','alliance'].includes(d.program)||!/^\d{4}-\d{2}-\d{2}$/.test(d.start)||!/^\d{4}-\d{2}-\d{2}$/.test(d.end)||d.start>d.end||!Number.isFinite(Date.parse(d.start))||!Number.isFinite(Date.parse(d.end)))fail('Invalid period.');
   const list=await all('cycles'), existing=list.find(c=>c.program===d.program&&c.start===d.start&&c.end===d.end);
   if(existing)return {id:existing.id,existing:true};
   const periodId=key([d.program,d.start,d.end].join(':'));
   const suppressed=await get('deletedCyclePeriods',periodId);
   const id=suppressed?crypto.randomUUID():periodId;
   if(suppressed)tx.delete(doc('deletedCyclePeriods',periodId));
   tx.create(doc('cycles',id),{program:d.program,name:str(d.name,100),mode:'individual',start:d.start,end:d.end,closed:false,createdAt:now});
   audit(tx,uid,action,{id});return {id};
  }
  if(action==='saveCycle'){
   requireOwner();
   if(!programs.includes(d.program)||!modes.includes(d.mode)||!/^\d{4}-\d{2}-\d{2}$/.test(d.start)||!/^\d{4}-\d{2}-\d{2}$/.test(d.end)||d.start>d.end||!Number.isFinite(Date.parse(d.start))||!Number.isFinite(Date.parse(d.end)))fail('Invalid cycle dates or mode.');
   const id=d.id||crypto.randomUUID(), old=d.id?await get('cycles',id):null;
   const existing=await all('cycles');if(existing.some(x=>x.id!==id&&x.program===d.program&&x.start===d.start&&x.end===d.end))fail('A cycle for this program and date range already exists.');
   if(d.id&&!old)fail('Cycle no longer exists.');
   if(old&&old.program!==d.program)fail('Cycle program cannot be changed.');
   const periodId=key([d.program,d.start,d.end].join(':'));
   const suppressed=await get('deletedCyclePeriods',periodId);
   if(suppressed)tx.delete(doc('deletedCyclePeriods',periodId));
   write('cycles',id,{program:d.program,name:str(d.name,100),mode:d.mode,start:d.start,end:d.end,closed:old?.closed||false,createdAt:old?.createdAt||now});
   audit(tx,uid,action,{id});return {id};
  }
  if(action==='deleteCycle'){
   requireOwner();const c=await get('cycles',d.id);if(!c)fail('Cycle not found.');
   if(d.confirmation!=='DELETE')fail('Type DELETE to confirm permanent deletion.');
   const reason=cleanReason(d);
   const collections=['evaluations','assignments','winners'];
   const linked=await Promise.all(collections.map(name=>tx.get(db.collection(name).where('cycleId','==',c.id))));
   const publication=await tx.get(doc('publications',c.id));
   const counts={evaluations:linked[0].size,assignments:linked[1].size,winners:linked[2].size,publications:publication.exists?1:0};
   if(Object.keys(counts).some(k=>d.counts?.[k]!==counts[k]))fail('Linked records changed. Refresh and review the deletion counts again.');
   if(Object.values(counts).reduce((a,b)=>a+b,0)>450)fail('Too many linked records for a single safe deletion. Contact the administrator.');
   for(const snapshot of linked)for(const item of snapshot.docs)tx.delete(item.ref);
   if(publication.exists)tx.delete(publication.ref);
   tx.delete(doc('cycles',c.id));
   // Prevent automatic creation from immediately restoring a deliberately deleted period.
   write('deletedCyclePeriods',key([c.program,c.start,c.end].join(':')),{program:c.program,start:c.start,end:c.end,deletedAt:now,deletedBy:uid});
   audit(tx,uid,action,{id:c.id,name:c.name,program:c.program,start:c.start,end:c.end,counts,reason});
   return {counts};
  }
  if(action==='closeCycle'){
   requireOwner();const c=await get('cycles',d.id);if(!c)fail('Cycle not found.');
   const reason=cleanReason(d);
   tx.update(doc('cycles',c.id),{closed:!c.closed});audit(tx,uid,action,{id:c.id,closed:!c.closed,reason});return {};
  }
  if(action==='saveAward'){
   requireOwner();const a=d.award;
   if(!a||!programs.includes(a.program)||!(a.program==='alliance'?['alliance','new alliance']:[...classes,'staff','everyone']).includes(a.eligibility)||!Number.isInteger(a.threshold)||a.threshold<0||a.threshold>100||!Array.isArray(a.criteria)||!a.criteria.length||a.criteria.length>20)fail('Invalid award.');
   const criteria=a.criteria.map(c=>[str(c[0],100),c[1]]);
   if(criteria.some(c=>!Number.isInteger(c[1])||c[1]<1)||criteria.reduce((s,c)=>s+c[1],0)!==100)fail('Criterion weights must total 100.');
   const id=a.id||crypto.randomUUID(),old=a.id?await get('awards',id):null;
   if(old&&old.program!==a.program)fail('Existing award program cannot be changed.');
   write('awards',id,{id,name:str(a.name,100),program:a.program,eligibility:a.eligibility,threshold:a.threshold,criteria,description:optional(a.description??old?.description,1500),active:a.active!==false});audit(tx,uid,action,{id});return {};
  }
  if(action==='saveEvaluation'){
   const [a,cycle,old]=await Promise.all([get('awards',d.awardId),get('cycles',d.cycleId),d.id?get('evaluations',d.id):null]);cycleKey(cycle,a);
   if(cycle.closed||!a.active)fail('Cycle or award is closed.');
   if(!owner&&['individual','discretion'].includes(cycle.mode))fail('This cycle is reserved for the owner.','permission-denied');
   if(old&&(old.evaluator!==uid||old.cycleId!==cycle.id||old.awardId!==a.id||old.excluded||old.overridden))fail('This evaluation cannot be edited.','permission-denied');
   const pick=await recognitionCandidate(a),c=pick.c;
   if(old&&old.candidateId!==c.id)fail('Candidate cannot be changed on an existing evaluation.');
   if(a.program!=='alliance'&&(normalize(me.username)===c.normalized||c.aliases?.includes(normalize(me.username))))fail('You cannot evaluate yourself.');
   if(a.program==='alliance'?!allianceEligible(a,c,cycle.end):(!eligible(a,c)&&!owner))fail('Candidate is not eligible for this award.');
   const rubric=old?.rubric||a.criteria, total=validScores({criteria:rubric},d.scores);
   const id=key([cycle.id,a.id,c.id,uid].join(':')), existing=await get('evaluations',id);
   if(existing&&!old)fail('You already have an evaluation for this candidate and award. Edit it from My Evaluations.');
   const draft=d.draft===true, notes=draft?optional(d.notes):str(d.notes,2000);
   const matching=await tx.get(db.collection('assignments').where('evaluator','==',uid));
   const matched=matching.docs.filter(s=>{const x=s.data();return x.cycleId===cycle.id&&x.awardId===a.id&&x.candidateId===c.id;});
   if(!owner&&cycle.mode==='assigned'&&!matched.some(s=>['pending','completed'].includes(s.data().status)))fail('An assignment is required for this cycle.','permission-denied');
   let replacement=null;
   if(d.replacementAssignmentId){
    requireOwner(); replacement=await get('assignments',d.replacementAssignmentId);
    if(!replacement||replacement.status!=='pending'||replacement.evaluator===uid||replacement.cycleId!==cycle.id||replacement.awardId!==a.id||replacement.candidateId!==c.id)fail('Replacement assignment no longer matches.');
   }
   persistCandidate(pick);
   write('evaluations',id,{cycleId:cycle.id,awardId:a.id,awardName:a.name,candidateId:c.id,username:c.username,evaluator:uid,evaluatorName:me.username,rubric,scores:d.scores,total,notes,draft,excluded:false,createdAt:old?.createdAt||now,updatedAt:now});
   if(!draft)for(const s of matching.docs){const x=s.data();if(x.cycleId===cycle.id&&x.awardId===a.id&&x.candidateId===c.id&&x.status==='pending')tx.update(s.ref,{status:'completed'});}
   if(replacement&&!draft){tx.update(doc('assignments',replacement.id),{status:'replaced',replacementEvaluationId:id,replacedBy:uid});audit(tx,uid,'replace-assigned-evaluation',{assignmentId:replacement.id,evaluationId:id});}
   audit(tx,uid,action,{id,previous:old||null,draft});return {id};
  }
  if(action==='assign'){
   requireOwner();const [a,cycle,evaluator]=await Promise.all([get('awards',d.awardId),get('cycles',d.cycleId),get('accounts',d.evaluator)]);cycleKey(cycle,a);
   if(cycle.closed||!evaluator?.active)fail('Cycle or evaluator unavailable.');
   if(['individual','discretion'].includes(cycle.mode)&&evaluator.role!=='owner')fail('Switch to collaborative or assigned mode to delegate evaluations.');
   const pick=await recognitionCandidate(a),c=pick.c,id=key([cycle.id,a.id,c.id,evaluator.id].join(':'));
   if(a.program==='alliance'&&!allianceEligible(a,c,cycle.end))fail('Alliance is not eligible for this award.');
   const existing=await get('assignments',id), evaluated=await get('evaluations',id);
   if(existing)fail('Assignment already exists.');
   persistCandidate(pick);write('assignments',id,{cycleId:cycle.id,awardId:a.id,awardName:a.name,candidateId:c.id,username:c.username,evaluator:evaluator.id,evaluatorName:evaluator.username,status:evaluated&&!evaluated.draft?'completed':'pending',deadline:optional(d.deadline,30)});audit(tx,uid,action,{id});return {};
  }
  if(action==='waive'){
   requireOwner();const a=await get('assignments',d.id);if(!a||a.status!=='pending')fail('No pending assignment.');
   tx.update(doc('assignments',a.id),{status:'waived',reason:cleanReason(d)});audit(tx,uid,action,{id:a.id,reason:d.reason});return {};
  }
  if(action==='overrideEvaluation'){
   requireOwner();const e=await get('evaluations',d.id);if(!e)fail('Evaluation not found.');
   const reason=cleanReason(d);
   const patch=d.exclude===true?{excluded:true}:{excluded:false,overridden:true,total:validScores({criteria:e.rubric},d.scores),scores:d.scores};
   tx.update(doc('evaluations',e.id),{...patch,overrideReason:reason,updatedAt:now});audit(tx,uid,action,{id:e.id,previous:e,reason});return {};
  }
  if(action==='saveWinner'){
   requireOwner();const [a,cycle]=await Promise.all([get('awards',d.awardId),get('cycles',d.cycleId)]);cycleKey(cycle,a);
   const pick=d.unawarded===true?null:await recognitionCandidate(a),c=pick?.c;
   if(c&&a.program==='alliance'&&!allianceEligible(a,c,cycle.end))fail('Alliance is not eligible for this award.');
   const id=key(cycle.id+':'+a.id),old=await get('winners',id);
   const evals=rows(await tx.get(db.collection('evaluations').where('cycleId','==',cycle.id))).filter(e=>e.awardId===a.id&&e.candidateId===c?.id&&!e.draft&&!e.excluded);
   const score=evals.length?Math.round(evals.reduce((s,e)=>s+e.total,0)/evals.length*10)/10:null;
   const pending=rows(await tx.get(db.collection('assignments').where('cycleId','==',cycle.id))).some(e=>e.awardId===a.id&&e.status==='pending');
   const prior=rows(await tx.get(db.collection('winners').where('awardId','==',a.id))).filter(w=>w.candidateId===c?.id&&w.cycleId!==cycle.id&&!w.revoked&&!w.unawarded&&w.date<cycle.end).sort((a,b)=>b.date.localeCompare(a.date))[0];
   const recent=prior&&a.program==='weekly'&&(Date.parse(cycle.end)-Date.parse(prior.date))/86400000<=7;
   const override=!!(old||cycle.closed||pending||score===null||score<a.threshold||!c||(a.program!=='alliance'&&!eligible(a,c))||recent);
   const reason=override?cleanReason(d):optional(d.reason);
   if(pick)persistCandidate(pick);
   write('winners',id,{cycleId:cycle.id,awardId:a.id,awardName:a.name,program:a.program,candidateId:c?.id||null,username:c?.username||'',classification:c?.classification||'',score,date:cycle.end,unawarded:!c,revoked:false,reason,selectedBy:uid,selectedAt:now,notes:optional(d.notes),evaluationIds:evals.map(e=>e.id)});
   audit(tx,uid,action,{id,previous:old||null,reason});return {id};
  }
  if(action==='revokeWinner'){
   requireOwner();const w=await get('winners',d.id);if(!w||w.unawarded)fail('Award not found.');
   const reason=cleanReason(d);tx.update(doc('winners',w.id),{revoked:true,revocationReason:reason});audit(tx,uid,action,{id:w.id,reason});return {};
  }
  if(action==='updateCandidate'){
   requireOwner();const c=await get('candidates',d.id);if(!c)fail('Candidate not found.');
   const username=str(d.username,80),normalized=normalize(username);
   if(!classes.includes(d.classification))fail('Invalid classification.');
   const candidates=await all('candidates');
   if(candidates.some(x=>x.id!==c.id&&(x.normalized===normalized||x.aliases?.includes(normalized))))fail('Username already belongs to another candidate; merge instead.');
   tx.update(doc('candidates',c.id),{username,normalized,classification:d.classification,aliases:[...new Set([...(c.aliases||[]),c.normalized])].filter(x=>x!==normalized),discordId:optional(d.discordId,30)});audit(tx,uid,action,{id:c.id,previous:c});return {};
  }
  if(action==='mergeCandidate'){
   requireOwner();const [source,target]=await Promise.all([get('candidates',d.id),get('candidates',d.targetId)]);
   if(!source||!target||source.id===target.id)fail('Choose two different candidates.');
   const reason=cleanReason(d);
   const lists=await Promise.all(['evaluations','assignments','winners'].map(c=>all(c)));
   const milestoneLinks=(await all('milestoneRecords')).filter(x=>x.candidateId===source.id||x.candidateId===target.id);
   if(milestoneLinks.some(x=>x.candidateId===source.id))fail('Candidate has milestone history. Contact the administrator before merging to preserve confirmation records.');
   const related=(await Promise.all(['commendations','watchlist'].map(all))).flatMap((list,i)=>list.filter(x=>x.candidateId===source.id).map(x=>({id:x.id,collection:['commendations','watchlist'][i]})));
   if(related.length>40)fail('Too many linked engagement records for this merge. Contact the administrator.');
   const linkedShifts=(await all('shifts')).filter(s=>s.entries.some(e=>e.candidateId===source.id));
   if(linkedShifts.length>100)fail('Too many shift records for a single merge. Contact the administrator.');
   if(linkedShifts.some(s=>s.entries.some(e=>e.candidateId===target.id)))fail('Both candidates appear on the same shift. Resolve the attendance records before merging.');
   const moves=lists.flatMap((list,i)=>list.filter(r=>r.candidateId===source.id).map(r=>({r,collection:['evaluations','assignments','winners'][i]})));
   if(moves.length>180)fail('Too many records for a single merge.');
   // Keep original IDs and snapshots, but prevent double-counting reviews or assignments.
   for(const m of moves)if(m.collection!=='winners'&&lists[m.collection==='evaluations'?0:1].some(x=>x.candidateId===target.id&&x.cycleId===m.r.cycleId&&x.awardId===m.r.awardId&&x.evaluator===m.r.evaluator))fail('Conflicting evaluations or assignments must be resolved before merging.');
   const remapped=new Map();
   for(const m of moves)if(m.collection==='evaluations')remapped.set(m.r.id,key([m.r.cycleId,m.r.awardId,target.id,m.r.evaluator].join(':')));
   for(const m of moves){
    if(m.collection==='winners')continue;
    const newId=key([m.r.cycleId,m.r.awardId,target.id,m.r.evaluator].join(':'));
    const {id:oldId,...record}=m.r;
    tx.create(doc(m.collection,newId),encode({...record,candidateId:target.id}));
    tx.delete(doc(m.collection,oldId));
   }
   for(const w of lists[2]){
    if(w.candidateId!==source.id&&!(w.evaluationIds||[]).some(id=>remapped.has(id)))continue;
    tx.update(doc('winners',w.id),{candidateId:w.candidateId===source.id?target.id:w.candidateId,evaluationIds:(w.evaluationIds||[]).map(id=>remapped.get(id)||id)});
   }
   if(moves.length*2+lists[2].length+linkedShifts.length+related.length+3>490)fail('Too many records for one merge.');
   for(const x of related)tx.update(doc(x.collection,x.id),{candidateId:target.id});
   for(const s of linkedShifts)tx.update(doc('shifts',s.id),{entries:s.entries.map(e=>e.candidateId===source.id?{...e,candidateId:target.id}:e),version:s.version+1});
   tx.update(doc('candidates',target.id),{attendanceActive:!!(source.attendanceActive||target.attendanceActive),aliases:[...new Set([...(target.aliases||[]),source.normalized,...(source.aliases||[])])].filter(x=>x!==target.normalized)});
   tx.delete(doc('candidates',source.id));audit(tx,uid,action,{source,targetId:target.id,reason});return {};
  }
  fail('Unknown action.');
 });
}));
