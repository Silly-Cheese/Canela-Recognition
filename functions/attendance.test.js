const test=require('node:test'),assert=require('node:assert/strict');
const {summarize,validDate,validateEntries}=require('./attendance');
test('attendance excludes excused, unscheduled, cancelled and unrecorded shifts',()=>{
 const shifts=['present','late','absent','excused','not scheduled'].map(status=>({date:'2026-11-27',entries:[{candidateId:'x',status}]}));
 shifts.push({date:'2026-11-27',cancelled:true,entries:[{candidateId:'x',status:'absent'}]},{date:'2026-11-27',entries:[]},{date:'2026-10-01',entries:[{candidateId:'x',status:'absent'}]});
 const s=summarize(shifts,'x','2026-11-01','2026-11-30');
 assert.equal(s.expected,3);assert.equal(s.attended,2);assert.equal(s.rate,67);assert.equal(s.excused,1);assert.equal(s['not scheduled'],1);
 assert.equal(summarize(shifts,'never').rate,null);
});
test('entries must cover roster exactly without duplicates or unknown statuses',()=>{
 const allowed=new Set(['x','y']);
 assert.equal(validateEntries([{candidateId:'x',status:'present'},{candidateId:'y',status:'absent'}],allowed),true);
 assert.equal(validateEntries([{candidateId:'x',status:'present'}],allowed),false);
 assert.equal(validateEntries([{candidateId:'x',status:'present'},{candidateId:'x',status:'late'}],allowed),false);
 assert.equal(validateEntries([{candidateId:'x',status:'present'},{candidateId:'y',status:''}],allowed),false);
 assert.equal(validDate('2026-02-30'),false);assert.equal(validDate('2026-11-27'),true);
});