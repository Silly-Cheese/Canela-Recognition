const test=require('node:test'),assert=require('node:assert/strict');
const {hashPassword,verify,normalize,temporary}=require('./security');
const awards=require('./awards.json');
test('all 15 rubrics total 100 and programs have expected categories',()=>{assert.equal(awards.length,15);assert.equal(new Set(awards.map(a=>a.id)).size,15);for(const [program,count] of Object.entries({weekly:5,monthly:4,spotlight:2,alliance:4}))assert.equal(awards.filter(a=>a.program===program).length,count);for(const a of awards)assert.equal(a.criteria.reduce((s,c)=>s+c[1],0),100,a.name);});
test('password hash and verification',async()=>{const p=temporary(),h=await hashPassword(p);assert.notEqual(h,p);assert.equal(await verify(p,h),true);assert.equal(await verify('wrong password',h),false);assert.equal(await verify(p,null),false);});
test('case insensitive usernames',()=>assert.equal(normalize(' Executive_Eagle '),'executive_eagle'));
