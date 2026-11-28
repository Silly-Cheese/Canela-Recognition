const defaultMilestones=[
 {id:'first-scoop',name:'First Scoop',metric:'shifts',target:1,category:'',active:true},
 {id:'sweet-beginnings',name:'Sweet Beginnings',metric:'shifts',target:5,category:'',active:true},
 {id:'dedicated-contributor',name:'Dedicated Contributor',metric:'shifts',target:25,category:'',active:true},
 {id:'community-favorite',name:'Community Favorite',metric:'commendations',target:10,category:'',active:true},
 {id:'hall-of-excellence',name:'Hall of Excellence',metric:'awards',target:5,category:'',active:true},
 {id:'helping-hands',name:'Helping Hands',metric:'commendations',target:5,category:'Teamwork',active:true}
];
const defaultTemplate='# {program} | {cycle}\n\nCongratulations to our latest recipients!\n\n{recipients}\n\nEvery scoop makes a difference. Every contribution deserves recognition.';
const metricLabels={shifts:'Shifts attended',commendations:'Commendations',awards:'Awards received'};
const activeWin=w=>!w.revoked&&!w.unawarded&&!!w.candidateId;
const participatedStatus=e=>['attended','partial','present','late'].includes(e.status);
const within=(date,start='',end='')=>!!date&&(!start||date>=start)&&(!end||date<=end);
function shiftDay(day,amount){const d=new Date(day+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+amount);return d.toISOString().slice(0,10);}
function localDay(now,zone){const parts=new Intl.DateTimeFormat('en-US',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);const get=t=>parts.find(x=>x.type===t).value;return get('year')+'-'+get('month')+'-'+get('day');}
function periods(day){
 const d=new Date(day+'T12:00:00Z'),start=shiftDay(day,-((d.getUTCDay()+6)%7)),month=day.slice(0,7)+'-01';
 const next=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)).toISOString().slice(0,10);
 return [{program:'weekly',start,end:shiftDay(start,6),name:'Week of '+start},{program:'monthly',start:month,end:shiftDay(next,-1),name:new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'}).format(d)}];
}
function metricCount(data,id,rule,start='',end=''){
 if(rule.metric==='shifts')return (data.shifts||[]).filter(s=>!s.cancelled&&within(s.date,start,end)&&s.entries.some(e=>e.candidateId===id&&participatedStatus(e))).length;
 if(rule.metric==='commendations')return (data.commendations||[]).filter(x=>!x.archived&&x.candidateId===id&&within(x.date,start,end)&&(!rule.category||x.category===rule.category)).length;
 if(rule.metric==='awards')return (data.winners||[]).filter(w=>activeWin(w)&&w.candidateId===id&&within(w.date,start,end)).length;
 return 0;
}
function recommendations(data,today){
 const start=shiftDay(today,-29),prevStart=shiftDay(start,-30),prevEnd=shiftDay(start,-1),out=[];
 for(const c of data.candidates||[]){
  const shifts=metricCount(data,c.id,{metric:'shifts'},start,today),commend=metricCount(data,c.id,{metric:'commendations'},start,today),prior=metricCount(data,c.id,{metric:'shifts'},prevStart,prevEnd)+metricCount(data,c.id,{metric:'commendations'},prevStart,prevEnd),total=shifts+commend;
  const awards=metricCount(data,c.id,{metric:'awards'}),reasons=[];
  if(total>=2&&!awards)reasons.push('Hidden Gem — '+total+' recent contributions, no prior award');
  if(total>=3&&total>prior&&prior>0)reasons.push('Rising Star — '+total+' recent contributions vs '+prior+' in previous period');
  if(shifts>=3&&metricCount(data,c.id,{metric:'shifts'},prevStart,prevEnd)>=2)reasons.push('Consistent Contributor — participation across both periods');
  if(total>=2&&!prior&&(data.shifts||[]).some(s=>!s.cancelled&&s.date<prevStart&&s.entries.some(e=>e.candidateId===c.id&&participatedStatus(e))))reasons.push('Returning Contributor — renewed recent participation');
  if(c.classification==='community'&&commend>=2)reasons.push('Community Builder — '+commend+' recent commendations');
  if(commend>=3)reasons.push('Spotlight Candidate — multiple documented contributions');
  const strong=(data.evaluations||[]).filter(e=>e.candidateId===c.id&&!e.draft&&!e.excluded&&e.total>=90&&!(data.winners||[]).some(w=>activeWin(w)&&w.candidateId===c.id&&w.cycleId===e.cycleId&&w.awardId===e.awardId)&& (data.cycles||[]).some(x=>x.id===e.cycleId&&x.closed));
  if(strong.length)reasons.push('Previously Overlooked — '+strong.length+' strong unselected evaluation(s) in closed cycles');
  if(reasons.length)out.push({id:c.id,username:c.username,classification:c.classification,shifts,commend,reasons});
 }
 return out.sort((a,b)=>b.reasons.length-a.reasons.length||b.shifts+b.commend-a.shifts-a.commend||a.username.localeCompare(b.username));
}
function renderTemplate(template,values){return template.replace(/\{(program|cycle|recipients|date)\}/g,(_,k)=>String(values[k]??''));}

module.exports={defaultMilestones,defaultTemplate,metricLabels,activeWin,participatedStatus,within,shiftDay,localDay,periods,metricCount,recommendations,renderTemplate};
