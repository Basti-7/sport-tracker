const test=require('node:test'),assert=require('node:assert/strict');
const L=require('../logic.js');
const act=(datum,wer='Basti',sportart='Laufen',km=5)=>({datum,wer,sportart,km});

test('isoWeek matches the German calendar around new year',()=>{
  for(const [d,w] of [['2026-01-01',1],['2026-01-04',1],['2026-01-05',2],['2026-12-31',53],
    ['2027-01-01',53],['2027-01-03',53],['2027-01-04',1],['2027-12-31',52],['2024-12-30',1]])
    assert.equal(L.isoWeek(d),w,d);
});
test('next year is offered in December only',()=>{
  assert.deepEqual(L.availableYears([act('2026-05-01')],[],'2026-12-30'),[2026,2027]);
  assert.deepEqual(L.availableYears([act('2026-05-01')],[],'2026-11-30'),[2026]);
  assert.deepEqual(L.availableYears([act('2026-05-01')],[],'2027-01-01'),[2026,2027]);
});
test('goals of 2026 never leak into 2027',()=>{
  const legacy=[{wer:'Basti',kategorie:'Laufen_km',ziel:250}],own=[{jahr:2027,wer:'Basti',kategorie:'Laufen_km',ziel:300}];
  assert.equal(L.goalsForYear(2026,legacy,own)[0].ziel,250);
  assert.equal(L.goalsForYear(2027,legacy,own)[0].ziel,300);
  assert.deepEqual(L.goalsForYear(2028,legacy,own),[]);
});
test('totals count per person and put unknown sports under Other',()=>{
  const t=L.totals([act('2027-01-01'),act('2027-01-02','Maggie'),act('2027-01-03','Basti','Curling',0)],['Basti']);
  assert.equal(t.Total_n,2);assert.equal(t.Laufen_km,5);assert.equal(t.Other_n,1);
});
test('goalPace covers every state',()=>{
  assert.equal(L.goalPace(150,100,2026,'2026-12-30').state,'reached');
  assert.deepEqual([L.goalPace(200,250,2026,'2027-01-01')].map(p=>[p.state,p.remaining])[0],['missed',50]);
  assert.equal(L.goalPace(0,365,2027,'2026-12-30').state,'upcoming');
  assert.equal(L.goalPace(0,365,2027,'2027-01-01').state,'on-track');
  assert.equal(L.goalPace(0,365,2027,'2027-01-07').state,'on-track');
  const late=L.goalPace(100,365,2027,'2027-07-01');
  assert.equal(late.state,'behind');assert.equal(late.expected,182);assert.equal(late.behind,82);
  assert.equal(Math.round(late.perWeek*100),Math.round(265/(184/7)*100));
  assert.equal(late.lastWeek,false);
  assert.equal(L.goalPace(360,365,2027,'2027-12-24').lastWeek,false);
  const end=L.goalPace(300,365,2027,'2027-12-25');
  assert.deepEqual([end.lastWeek,end.remaining],[true,65]);
});
test('weekly chart starts with the week of 1 January and keeps empty weeks',()=>{
  const b=L.chartBuckets([act('2026-12-31'),act('2027-01-01'),act('2027-01-12')],'weekly',2027,'2027-01-20');
  assert.deepEqual(b.map(x=>[L.isoWeek(x.key),x.counts.Laufen||0]),[[53,1],[1,0],[2,1],[3,0]]);
});
test('monthly, daily and yearly charts',()=>{
  const a=[act('2026-03-02'),act('2027-01-30'),act('2027-02-01')];
  assert.deepEqual(L.chartBuckets(a,'monthly',2027,'2027-03-05').map(x=>x.key),['2027-01','2027-02','2027-03']);
  assert.deepEqual(L.chartBuckets(a,'daily',2027,'2027-02-01').map(x=>x.key),['2027-01-30','2027-01-31','2027-02-01']);
  assert.equal(L.chartBuckets(a,'monthly',2026,'2027-03-05').length,12);
  assert.deepEqual(L.chartBuckets(a,'yearly',2027,'2027-03-05').map(x=>x.key),['2026','2027']);
  assert.deepEqual(L.chartBuckets([],'weekly',2027,'2027-03-05'),[]);
});
test('pace parsing ignores malformed values such as the stored "6"',()=>{
  assert.equal(L.paceToSec('05:33'),333);assert.equal(L.paceToSec('6'),Infinity);assert.equal(L.paceToSec(''),Infinity);
  assert.equal(L.isPace('5:75'),false);assert.equal(L.secToPace(283),'4:43');assert.equal(L.secToPace(Infinity),'—');
});

const goal=(wer,kategorie,ziel)=>({wer,kategorie,ziel});
test('each sport has one goal, km wins where 2026 stored both',()=>{
  const g=[goal('Basti','Laufen_km',250),goal('Basti','Laufen_n',50),goal('Basti','Padel_n',50),goal('Basti','Other_n',0)];
  assert.deepEqual(L.activeGoal(g,'Basti','Laufen'),{unit:'km',key:'Laufen_km',goal:250});
  assert.equal(L.activeGoal(g,'Basti','Padel').unit,'n');
  assert.equal(L.activeGoal(g,'Basti','Other'),null);
  assert.equal(L.activeGoal(g,'Maggie','Laufen'),null);
});
test('goalChanges writes only what changed and leaves one goal per sport',()=>{
  const g=[goal('Basti','Laufen_km',250),goal('Basti','Laufen_n',50)];
  const row=(unit,value)=>[{wer:'Basti',sport:'Laufen',unit,value}];
  assert.deepEqual(L.goalChanges(g,row('km',250)),[]);
  assert.deepEqual(L.goalChanges(g,row('km',300)),[goal('Basti','Laufen_km',300)]);
  assert.deepEqual(L.goalChanges(g,row('n',60)),[goal('Basti','Laufen_n',60),goal('Basti','Laufen_km',0)]);
  assert.deepEqual(L.goalChanges(g,row('n',50)),[goal('Basti','Laufen_km',0)]);
  assert.deepEqual(L.goalChanges(g,row('km',0)),[goal('Basti','Laufen_km',0),goal('Basti','Laufen_n',0)]);
  assert.deepEqual(L.goalChanges([],row('km',0)),[]);
});
test('shared goals add up only in the same unit and count only people with a goal',()=>{
  const a=[act('2027-01-01','Basti'),act('2027-01-02','Maggie')],who=['Basti','Maggie'];
  const both=L.sharedGoal([goal('Basti','Laufen_km',100),goal('Maggie','Laufen_km',50)],a,who,'Laufen');
  assert.deepEqual([both.unit,both.goal,both.done],['km',150,10]);
  const one=L.sharedGoal([goal('Basti','Laufen_km',100)],a,who,'Laufen');
  assert.deepEqual([one.goal,one.done,one.parts.length],[100,5,1]);
  const mixed=L.sharedGoal([goal('Basti','Laufen_km',100),goal('Maggie','Laufen_n',20)],a,who,'Laufen');
  assert.deepEqual([mixed.unit,mixed.parts.map(p=>p.done)],[null,[5,1]]);
  assert.equal(L.sharedGoal([],a,who,'Laufen'),null);
});
test('years before the log come from the history, without an activity count',()=>{
  const H=[{jahr:2025,wer:'Basti',km:200.5,pace:'5:00',bestePace:'4:40'},{jahr:2025,wer:'Maggie',km:100,pace:'6:00',bestePace:'5:30'},
    {jahr:2024,wer:'Basti',km:150,pace:'5:00',bestePace:'4:35'}];
  const a=[{...act('2026-05-01'),pace:'4:50',bestePace:'4:20'},{...act('2026-05-02','Basti','Padel',0),pace:'',bestePace:''}];
  assert.deepEqual(L.compareYears(a,H,2026,['Basti']),[
    {year:2026,km:5,count:2,pace:290,best:260},
    {year:2025,km:200.5,count:null,pace:300,best:280},
    {year:2024,km:150,count:null,pace:300,best:275}]);
  const both=L.compareYears(a,H,2026,['Basti','Maggie'])[1];
  assert.equal(both.km,300.5);assert.equal(both.pace,300);
  assert.deepEqual(L.compareYears(a,H,2028,['Basti']).map(s=>s.year),[2028,2026,2025,2024]);
  assert.equal(L.compareYears(a,H,2025,['Maggie'])[0].best,330);
});
test('every sport is counted under its own name and accepted by the script',()=>{
  const {loadScript}=require('./fake-apps-script.js'),s=loadScript();
  for(const {name} of L.SPORTS){
    const a={datum:'2027-01-05',wer:'Basti',sportart:name,km:2,pace:'',bestePace:'',beschreibung:''};
    assert.equal(L.sportOf(a),name);assert.equal(L.totals([a],['Basti'])[name+'_n'],1);
    assert.deepEqual(s.post({action:'addActivity',requestId:name,...a}),{success:true},name);
    assert.deepEqual(s.post({action:'setGoals',jahr:2027,ziele:[{wer:'Basti',kategorie:name+'_n',ziel:5}]}),{success:true},name);
  }
  assert.ok(['Yoga','Kitesurfen','Wandern','TennisPickleball'].every(n=>L.SPORTS.some(x=>x.name===n)));
  assert.equal(new Set(L.SPORTS.map(x=>x.icon)).size,L.SPORTS.length);
});
test('health entries count for their own goal, never as an activity',()=>{
  const {loadScript}=require('./fake-apps-script.js'),s=loadScript();
  const entry=(wer,sportart)=>({datum:'2027-01-05',wer,sportart,km:'',pace:'',bestePace:'',beschreibung:'Stretching'});
  const acts=[entry('Basti','Health'),entry('Basti','Health'),entry('Maggie','Health'),entry('Basti','Yoga')];
  const t=L.totals(acts,['Basti']);
  assert.deepEqual([t.Health_n,t.Total_n,t.Other_n,t.Yoga_n],[2,1,0,1]);
  assert.deepEqual(acts.map(L.isHealth),[true,true,true,false]);
  // The script that is already deployed stores both the entry and the goal.
  assert.deepEqual(s.post({action:'addActivity',requestId:'h',...acts[0]}),{success:true});
  assert.deepEqual(s.post({action:'setGoals',jahr:2027,ziele:[{wer:'Basti',kategorie:'Health_n',ziel:100}]}),{success:true});
  const d=s.post({action:'getAll'});
  assert.ok(L.isHealth(d.activities[0]));
  assert.deepEqual(L.activeGoal(L.goalsForYear(2027,[],d.yearGoals),'Basti','Health'),{unit:'n',key:'Health_n',goal:100});
});
