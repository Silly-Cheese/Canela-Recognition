const STATUSES=['attended','partial','did not attend','not recorded'];
function normalizeStatus(status){return ({present:'attended',late:'partial',absent:'did not attend',excused:'not recorded','not scheduled':'not recorded'})[status]||status;}
function summarize(shifts,candidateId,start='',end=''){
 const counts={attended:0,partial:0,'did not attend':0,'not recorded':0};
 for(const shift of shifts){
  if(shift.cancelled||(start&&shift.date<start)||(end&&shift.date>end))continue;
  const entry=(shift.entries||[]).find(e=>e.candidateId===candidateId);
  const status=normalizeStatus(entry?.status);
  if(entry&&STATUSES.includes(status))counts[status]++;
 }
 return {...counts,participated:counts.attended+counts.partial};
}
function validDate(s){return typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;}
function validateEntries(entries,allowed){
 if(!Array.isArray(entries)||entries.length>250)return false;
 const ids=new Set();
 for(const e of entries){
  if(!e||typeof e.candidateId!=='string'||!allowed.has(e.candidateId)||ids.has(e.candidateId)||!STATUSES.includes(e.status))return false;
  ids.add(e.candidateId);
 }
 return true;
}
module.exports={STATUSES,normalizeStatus,summarize,validDate,validateEntries};
