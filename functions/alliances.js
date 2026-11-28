const interactionTypes=['Communication','Visit','Joint event','Shift visit','Commendation','Collaboration'];
const allianceStatuses=['Active','Paused','Ended'];
const allianceMilestones=[{id:'alliance-first-event',name:'First Collaboration',type:'Joint event',target:1},{id:'alliance-five-visits',name:'Sweet Connections',type:'Shift visit',target:5},{id:'alliance-five-events',name:'Partnership in Bloom',type:'Joint event',target:5},{id:'alliance-support',name:'Shared Spirit Milestone',type:'Commendation',target:5},{id:'alliance-anniversary',name:'One Year Together',type:'anniversary',target:1}];
function allianceEligible(a,c,end){
 if(!a||!c||a.program!=='alliance'||c.classification!=='alliance'||c.status!=='Active'||!c.established||!end||c.established>end)return false;
 return a.eligibility==='alliance'||(a.eligibility==='new alliance'&&(Date.parse(end)-Date.parse(c.established))/86400000<=90);
}
function allianceCount(interactions,c,rule,day){
 if(rule.type==='anniversary'){const d=new Date(c.established+'T12:00:00Z');d.setUTCFullYear(d.getUTCFullYear()+1);return day>=d.toISOString().slice(0,10)?1:0;}
 return interactions.filter(x=>x.allianceId===c.id&&!x.archived&&x.type===rule.type&&x.date<=day).length;
}

module.exports={interactionTypes,allianceStatuses,allianceMilestones,allianceEligible,allianceCount};