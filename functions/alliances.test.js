const test=require('node:test'),assert=require('node:assert/strict');
const {allianceEligible,allianceCount,allianceMilestones}=require('./alliances');
const alliance={id:'a',classification:'alliance',status:'Active',established:'2026-09-01'};
test('alliance eligibility separates organizations from people and checks status and 90-day boundary',()=>{
 const award={program:'alliance',eligibility:'new alliance'};
 assert.equal(allianceEligible(award,alliance,'2026-11-30'),true);
 assert.equal(allianceEligible(award,alliance,'2026-12-01'),false);
 assert.equal(allianceEligible(award,{...alliance,status:'Paused'},'2026-11-30'),false);
 assert.equal(allianceEligible(award,{...alliance,classification:'employee'},'2026-11-30'),false);
 assert.equal(allianceEligible(award,alliance,'2026-08-31'),false);
});
test('milestones exclude archived, future and unrelated interactions',()=>{
 const rule=allianceMilestones[0],rows=[{allianceId:'a',type:'Joint event',date:'2026-11-01'},{allianceId:'a',type:'Joint event',date:'2026-11-01',archived:true},{allianceId:'b',type:'Joint event',date:'2026-11-01'},{allianceId:'a',type:'Joint event',date:'2026-12-01'}];
 assert.equal(allianceCount(rows,alliance,rule,'2026-11-30'),1);
 assert.equal(allianceCount(rows,alliance,allianceMilestones[4],'2027-09-01'),1);
 assert.equal(allianceCount(rows,alliance,allianceMilestones[4],'2027-08-31'),0);
});
