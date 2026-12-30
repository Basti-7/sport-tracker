const test=require('node:test'),assert=require('node:assert/strict');
const{loadScript,PASSCODE}=require('./fake-apps-script.js');
const ROWS=[['2026-01-01','Basti','Laufen',5,'05:33','05:18',''],['2026-02-02','Maggie','Fitness','','','',''],['2026-03-03','Basti','Other','','','','Tennis']];
const GOALS=[['Basti','Laufen_km',250],['Basti','Laufen_n',50]];
const sheet=()=>loadScript({activities:ROWS,goals:GOALS});
const all=s=>s.post({action:'getAll'});
const entry=(extra={})=>({datum:'2027-01-05',wer:'Maggie',sportart:'Laufen',km:4.25,pace:'5:30',bestePace:'',beschreibung:'2027-01-05',...extra});
const ID='t-00000000-0000-4000-8000-00000000000';
const tri=(n=1,extra={})=>({id:ID+n,datum:'2027-07-04',wer:'Basti',art:'Wettkampf',name:'Sprint',
  swimKm:.75,swimSec:1080,t1Sec:150,bikeKm:20,bikeSec:2400,t2Sec:90,runKm:5,runSec:1500,...extra});
const save=t=>({action:'saveTriathlon',triathlon:t});

test('without the right passcode nothing can be read or written',()=>{
  const s=sheet();
  for(const passcode of ['',null,undefined,'test','x'.repeat(20),true,[PASSCODE],{}])
    for(const request of [{action:'getAll'},{action:'addActivity',...entry()},{action:'deleteActivity',row:2,vorher:{}},{action:'setGoals',jahr:2027,ziele:[]},{action:'nope'}]){
      const r=s.raw(JSON.stringify({...request,passcode}));
      assert.deepEqual(r,{error:'Passcode falsch',code:'auth'});
    }
  assert.deepEqual(Object.keys(s.get('getAll')),['error']);
  for(const text of ['','null','5','{'])assert.deepEqual(Object.keys(s.raw(text)),['error'],text);
  assert.equal(s.stats.writes,0);
});
test('stays closed while no passcode, or a short one, is set',()=>{
  for(const passcode of ['','kurz']){
    const s=loadScript({passcode,activities:ROWS});
    assert.match(s.raw(JSON.stringify({action:'getAll',passcode})).error,/kein Passcode/);
  }
});
test('setup creates one strong passcode and the past years, and can be repeated',()=>{
  const s=loadScript({passcode:'',pastYears:[{jahr:2025,wer:'Basti',km:100.5,pace:'5:00',bestePace:'4:30'}]});
  s.setup();const first=s.props.PASSCODE,writes=s.stats.writes;s.setup();
  assert.match(first,/^([0-9a-f]{5}-){3}[0-9a-f]{5}$/);assert.equal(s.props.PASSCODE,first);assert.equal(s.stats.writes,writes);
  assert.ok(s.logs[0].includes(first));
  assert.deepEqual(s.raw(JSON.stringify({action:'getAll',passcode:first})).history,[{jahr:2025,wer:'Basti',km:100.5,pace:'5:00',bestePace:'4:30'}]);
});
test('reads the existing tabs as before, including paces the sheet stored as times',()=>{
  const d=all(sheet());
  assert.deepEqual(d.activities[0],{row:2,datum:'2026-01-01',wer:'Basti',sportart:'Laufen',km:5,pace:'05:33',bestePace:'05:18',beschreibung:''});
  assert.deepEqual(d.goals,[{wer:'Basti',kategorie:'Laufen_km',ziel:250},{wer:'Basti',kategorie:'Laufen_n',ziel:50}]);
  assert.deepEqual([d.yearGoals,d.triathlons,d.history],[[],[],[]]);
});
test('adds an activity exactly once, even when the request is repeated',()=>{
  const s=sheet(),request={action:'addActivity',requestId:'r1',...entry()};
  assert.deepEqual(s.post(request),{success:true});assert.deepEqual(s.post(request),{success:true});
  s.post({...request,requestId:'r2'});
  const a=all(s).activities;
  assert.equal(a.length,5);assert.deepEqual(a[3],{row:5,...entry()});
});
test('changes and deletes only the entry the sender saw',()=>{
  const s=sheet(),[first,second,third]=all(s).activities;
  assert.deepEqual(s.post({action:'updateActivity',row:first.row,vorher:first,...entry()}),{success:true});
  assert.deepEqual(s.post({action:'deleteActivity',row:second.row,vorher:second}),{success:true});
  // The third entry moved up one row; a page that has not reloaded still sends the old number.
  const before=s.stats.writes;
  assert.match(s.post({action:'deleteActivity',row:third.row,vorher:third}).error,/inzwischen geändert/);
  assert.match(s.post({action:'updateActivity',row:3,vorher:second,...entry()}).error,/inzwischen geändert/);
  assert.equal(s.stats.writes,before);
  assert.deepEqual(all(s).activities.map(a=>a.sportart),['Laufen','Other']);
});
test('rejects invalid activities without writing',()=>{
  const s=sheet(),first=all(s).activities[0];
  for(const bad of [{datum:'5.1.2027'},{wer:'Eve'},{sportart:'=A1'},{sportart:''},{km:-1},{km:'5'},{pace:'6'},{bestePace:5},{beschreibung:'=IMPORTXML(1)'},{beschreibung:'x'.repeat(301)},{beschreibung:undefined}])
    assert.ok(s.post({action:'addActivity',...entry(bad)}).error,JSON.stringify(bad));
  for(const bad of [{row:1,vorher:first},{row:2},{row:'2',vorher:first},{row:2.5,vorher:first}])
    assert.ok(s.post({action:'deleteActivity',...bad}).error,JSON.stringify(bad));
  assert.equal(s.stats.writes,0);
});
test('goals: 2026 stays in its own tab, later years are kept apart, repeats write nothing',()=>{
  const s=sheet(),goal=(wer,kategorie,ziel)=>({wer,kategorie,ziel});
  assert.deepEqual(s.post({action:'setGoals',jahr:2026,ziele:[goal('Basti','Laufen_km',260)]}),{success:true});
  const y27={action:'setGoals',jahr:2027,ziele:[goal('Basti','Laufen_km',300),goal('Maggie','Pilates_n',30)]};
  s.post(y27);const before=s.stats.writes;s.post(y27);assert.equal(s.stats.writes,before);
  s.post({action:'setGoals',jahr:2028,ziele:[goal('Basti','Laufen_km',400)]});
  const d=all(s);
  assert.deepEqual(d.goals.map(g=>g.ziel),[260,50]);
  assert.deepEqual(d.yearGoals.map(g=>[g.jahr,g.wer,g.ziel]),[[2027,'Basti',300],[2027,'Maggie',30],[2028,'Basti',400]]);
  const w=s.stats.writes;
  assert.ok(s.post({action:'setGoals',jahr:2026,ziele:[goal('Basti','Laufen_km',1),goal('Basti','Pilates_n',5)]}).error);
  for(const [jahr,ziele] of [[2025,[goal('Basti','Laufen_km',1)]],['2027',[goal('Basti','Laufen_km',1)]],[2027,[]],[2027,null],
    [2027,[goal('Eve','Laufen_km',1)]],[2027,[goal('Basti','Laufen_km',-1)]],[2027,[goal('Basti','=1+1',1)]]])
    assert.ok(s.post({action:'setGoals',jahr,ziele}).error,JSON.stringify([jahr,ziele]));
  assert.equal(s.stats.writes,w);
});
test('triathlon: read back as saved, updated by id, deleted once',()=>{
  const s=sheet(),t=tri(1,{name:'2027-07-04'});
  s.post(save(t));s.post(save(tri(2)));
  assert.deepEqual(all(s).triathlons,[t,tri(2)]);
  const before=s.stats.writes;s.post(save(t));assert.equal(s.stats.writes,before);
  s.post(save(tri(2,{runSec:1440})));assert.equal(all(s).triathlons[1].runSec,1440);
  s.post({action:'deleteTriathlon',id:ID+1});assert.deepEqual(s.post({action:'deleteTriathlon',id:ID+1}),{success:true});
  assert.deepEqual(all(s).triathlons.map(x=>x.id),[ID+2]);
});
test('triathlon: rejects incomplete or unsafe entries; a busy sheet blocks every write',()=>{
  const s=sheet();
  for(const bad of [{id:'1'},{datum:'4.7.2027'},{wer:'Eve'},{art:'x'},{name:'=1'},{name:'x'.repeat(81)},{swimSec:0},{runKm:0},{bikeSec:'2400'},{t1Sec:-1},{swimKm:0,swimSec:0,runKm:0,runSec:0}])
    assert.ok(s.post(save(tri(1,bad))).error,JSON.stringify(bad));
  assert.ok(s.post({action:'saveTriathlon'}).error);assert.ok(s.post({action:'deleteTriathlon'}).error);
  s.stats.locked=true;
  assert.ok(s.post(save(tri(1))).error);assert.ok(s.post({action:'addActivity',...entry()}).error);
  assert.equal(s.stats.writes,0);
});
