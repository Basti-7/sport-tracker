const test=require('node:test'),assert=require('node:assert/strict');
const T=require('../triathlon.js'),L=require('../logic.js');
const tri=(extra={})=>({id:'t-1',datum:'2027-07-04',wer:'Maggie',art:'Wettkampf',name:'Hamburg',
  swimKm:.75,swimSec:1080,t1Sec:150,bikeKm:20,bikeSec:2400,t2Sec:90,runKm:5,runSec:1500,...extra});

test('times are read, written and typed with number keys only',()=>{
  for(const [t,s] of [['18:05',1085],['1:15:30',4530],['75:30',4530],['',0],['45',null],['1:75:00',null],['5:75',null],['x',null]])
    assert.equal(T.parseTime(t),s,t);
  assert.equal(T.formatTime(4530),'1:15:30');assert.equal(T.formatTime(65),'1:05');
  for(const [i,o] of [['1','1'],['18','18'],['180','1:80'],['1805','18:05'],['11530','1:15:30'],['1:15:3','11:53'],['01805','18:05'],['','']])
    assert.equal(T.typedTime(i),o,i);
});
test('total time includes transitions, splits are in race order',()=>{
  assert.equal(T.formatTime(T.totalTime(tri())),'1:27:00');
  assert.deepEqual(T.splits(tri()).map(s=>[s.label,s.speed]),[['Schwimmen','2:24 /100 m'],['Wechsel 1',''],
    ['Radfahren','30 km/h'],['Wechsel 2',''],['Laufen','5:00 /km']]);
});
test('each discipline counts as its own activity in totals and goals',()=>{
  const a=T.toActivities([tri(),tri({swimKm:0,swimSec:0,t1Sec:0,art:'Training',name:''})]);
  const t=L.totals(a,['Maggie']);
  assert.deepEqual([t.Total_n,t.Schwimmen_km,t.Radfahren_km,t.Laufen_km],[5,.75,40,10]);
  assert.equal(L.compareYears(a,[],2027,['Maggie'])[0].pace,300);
  assert.equal(a[0].triathlonId,'t-1');assert.equal(a[4].beschreibung,'25:00 · Triathlon-Training');
});
test('problem explains what is missing or implausible',()=>{
  assert.equal(T.problem(tri()),null);
  assert.equal(T.problem(tri({swimKm:0,swimSec:0})),null);
  for(const [extra,text] of [[{datum:''},/Datum/],[{runSec:0},/Laufen: Zeit fehlt/],[{bikeKm:0},/Radfahren: Distanz fehlt/],
    [{bikeSec:75},/960 km\/h/],[{t1Sec:null},/Zeiten/],[{name:'=1'},/Name/],[{swimKm:NaN},/Distanz prüfen/],
    [{swimKm:0,swimSec:0,runKm:0,runSec:0},/zwei Disziplinen/]])
    assert.match(T.problem(tri(extra)),text);
});
