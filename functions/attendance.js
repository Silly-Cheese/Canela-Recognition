const STATUSES=['present','late','absent','excused','not scheduled'];
function summarize(shifts,candidateId,start='',end=''){
 const counts={present:0,late:0,absent:0,excused:0,'not scheduled':0};
 for(const shift of shifts){
  if(shift.cancelled||(start&&shift.date<start)||(end&&shift.date>end))continue;
  const entry=(shift.entries||[]).find(e=>e.candidateId===candidateId);
  if(entry&&STATUSES.includes(entry.status))counts[entry.status]++;
 }
 const expected=counts.present+counts.late+counts.absent;
 return {...counts,expected,attended:counts.present+counts.late,rate:expected?Math.round(100*(counts.present+counts.late)/expected):null};
}
function validDate(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
function validateEntries(entries,allowed){
 if(!Array.isArray(entries)||!entries.length||entries.length>250)return false;
 const ids=new Set();
 for(const e of entries){
  if(!e||typeof e.candidateId!=='string'||!allowed.has(e.candidateId)||ids.has(e.candidateId)||!STATUSES.includes(e.status))return false;
  ids.add(e.candidateId);
 }
 return ids.size===allowed.size;
}
module.exports={STATUSES,summarize,validDate,validateEntries};