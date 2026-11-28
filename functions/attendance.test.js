const test=require('node:test'),assert=require('node:assert/strict');
const {summarize,validDate,validateEntries}=require('./attendance');
test('voluntary participation counts only attendance, with no absence penalty',()=>{
 const shifts=['attended','partial','did not attend','not recorded','present','late','absent','excused'].map(status=>({date:'2026-11-27',entries:[{candidateId:'x',status}]}));
 shifts.push({date:'2026-11-27',cancelled:true,entries:[{candidateId:'x',status:'attended'}]},{date:'2026-11-27',entries:[]},{date:'2026-10-01',entries:[{candidateId:'x',status:'attended'}]});
 const s=summarize(shifts,'x','2026-11-01','2026-11-30');
 assert.equal(s.participated,4);assert.equal(s['did not attend'],2);assert.equal(s['not recorded'],2);assert.equal('rate' in s,false);
 assert.equal(summarize(shifts,'never').participated,0);
});
test('roster entries may be partial or empty but never duplicated or invalid',()=>{
 const allowed=new Set(['x','y']);
 assert.equal(validateEntries([{candidateId:'x',status:'attended'}],allowed),true);
 assert.equal(validateEntries([],allowed),true);
 assert.equal(validateEntries([{candidateId:'x',status:'attended'},{candidateId:'x',status:'partial'}],allowed),false);
 assert.equal(validateEntries([{candidateId:'z',status:'attended'}],allowed),false);
 assert.equal(validateEntries([{candidateId:'y',status:'absent'}],allowed),false);
 assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2026-11-27'),true);
});
