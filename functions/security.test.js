const test=require('node:test'),assert=require('node:assert/strict');
const {hashPassword,verify,normalize,temporary}=require('./security');
const awards=require('./awards.json');
test('all 11 rubrics total 100',()=>{assert.equal(awards.length,11);for(const a of awards)assert.equal(a.criteria.reduce((s,c)=>s+c[1],0),100);});
test('password hash and verification',async()=>{const p=temporary(),h=await hashPassword(p);assert.notEqual(h,p);assert.equal(await verify(p,h),true);assert.equal(await verify('wrong password',h),false);assert.equal(await verify(p,null),false);});
test('case insensitive usernames',()=>assert.equal(normalize(' Executive_Eagle '),'executive_eagle'));
