const test=require('node:test'),assert=require('node:assert/strict');
const {periods,localDay,metricCount,recommendations,renderTemplate}=require('./intelligence');
test('calendar handles month and year boundaries and configured timezone',()=>{
 assert.deepEqual(periods('2027-01-01').map(x=>[x.start,x.end]),[['2026-12-28','2027-01-03'],['2027-01-01','2027-01-31']]);
 assert.equal(localDay(new Date('2026-12-01T02:00:00Z'),'America/Chicago'),'2026-11-30');
});
test('voluntary counts exclude nonattendance, cancelled shifts and archived evidence',()=>{
 const data={candidates:[{id:'x',username:'X',classification:'community'}],shifts:[{date:'2026-11-27',entries:[{candidateId:'x',status:'attended'}]},{date:'2026-11-27',entries:[{candidateId:'x',status:'did not attend'}]},{date:'2026-11-27',cancelled:true,entries:[{candidateId:'x',status:'partial'}]}],commendations:[{candidateId:'x',date:'2026-11-27',category:'Teamwork'},{candidateId:'x',date:'2026-11-27',archived:true}],winners:[{candidateId:'x',revoked:true}]};
 assert.equal(metricCount(data,'x',{metric:'shifts'}),1);assert.equal(metricCount(data,'x',{metric:'commendations',category:'Teamwork'}),1);assert.equal(metricCount(data,'x',{metric:'awards'}),0);
 assert.ok(recommendations(data,'2026-11-27')[0].reasons[0].includes('Hidden Gem'));
});
test('templates replace only known tokens without recursively substituting user input',()=>assert.equal(renderTemplate('{program} {recipients} {unknown}',{program:'Weekly',recipients:'{date}',date:'today'}),'Weekly {date} {unknown}'));
