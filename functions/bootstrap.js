const {initializeApp,applicationDefault}=require('firebase-admin/app');
const {getFirestore}=require('firebase-admin/firestore');
const {getAuth}=require('firebase-admin/auth');
const {key,hashPassword}=require('./security');
const awards=require('./awards.json');
(async()=>{
 const projectId='canela-recognition';
 initializeApp({credential:applicationDefault(),projectId});
 const db=getFirestore(), uid='canela-owner', username='Executive_Eagle';
 const password=process.env.CANELA_BOOTSTRAP_PASSWORD;
 delete process.env.CANELA_BOOTSTRAP_PASSWORD;
 const hash=await hashPassword(password);
 const recover=process.argv.includes('--recover');
 const ref=db.collection('accounts').doc(uid);
 await db.runTransaction(async tx=>{
  const doc=await tx.get(ref);
  if(doc.exists&&!recover) throw new Error('Owner already exists. Use --recover only for intentional recovery.');
  if(!doc.exists&&recover) throw new Error('Owner does not exist.');
  const index=db.collection('usernames').doc(key('executive_eagle'));
  const idx=await tx.get(index);
  if(idx.exists&&idx.data().uid!==uid)throw new Error('Username collision.');
  tx.set(ref,{username,position:'Vice President',role:'owner',active:true,hash,mustChange:false,expires:0,version:(doc.data()?.version||0)+1,createdAt:doc.data()?.createdAt||Date.now(),updatedAt:Date.now()});
  tx.set(index,{uid});
  if(!recover) for(const a of awards) tx.create(db.collection('awards').doc(a.id),{...a,criteria:a.criteria.map(pair=>({__tuple:pair}))});
  tx.create(db.collection('audit').doc(),{action:recover?'owner-recovery':'owner-bootstrap',actor:uid,at:Date.now()});
 });
 if(recover) { try {await getAuth().revokeRefreshTokens(uid);} catch(e){if(e.code!=='auth/user-not-found')throw e;} }
 console.log(recover?'Owner password reset.':'Owner and 11 recognition rubrics initialized.');
})().catch(e=>{console.error(e.message);process.exitCode=1;});
