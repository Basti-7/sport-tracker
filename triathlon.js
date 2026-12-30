// Pure triathlon rules. A triathlon is stored once; its disciplines are derived from it as normal
// activities, so totals, goals and log can never disagree with the triathlon itself.
(function(root){
  'use strict';
  // maxSpeed in km/h is far above what we reach. It catches 1:15 typed for 1:15:00.
  var LEGS=[
    {key:'swim',sport:'Schwimmen',maxSpeed:8},
    {key:'bike',sport:'Radfahren',maxSpeed:70},
    {key:'run',sport:'Laufen',maxSpeed:25}
  ];
  var FORMATS=[
    {name:'Sprint',swimKm:0.75,bikeKm:20,runKm:5},
    {name:'Olympisch',swimKm:1.5,bikeKm:40,runKm:10}
  ];
  function pad(n){return String(n).padStart(2,'0')}

  // '18:05' or '1:15:30' to seconds, '' to 0, anything else to null.
  function parseTime(text){
    if(!text)return 0;
    var m=/^(?:(\d{1,2}):(?=\d\d:))?(\d{1,3}):([0-5]\d)$/.exec(text);
    if(!m||(m[1]&&+m[2]>59))return null;
    return(+m[1]||0)*3600+ +m[2]*60+ +m[3];
  }
  function formatTime(sec){
    var h=Math.floor(sec/3600),m=Math.floor(sec%3600/60);
    return h?h+':'+pad(m)+':'+pad(sec%60):m+':'+pad(sec%60);
  }
  // Puts the colons in while typing, so a phone's number keys are enough: 11530 becomes 1:15:30.
  function typedTime(text){
    var d=text.replace(/\D/g,'').replace(/^0+(?=\d{3})/,'').slice(0,6),parts=[];
    for(;d.length>2&&parts.length<2;d=d.slice(0,-2))parts.unshift(d.slice(-2));
    return[d].concat(parts).join(':');
  }

  function doneLegs(t){return LEGS.filter(function(l){return t[l.key+'Sec']>0})}
  function totalTime(t){return t.swimSec+t.t1Sec+t.bikeSec+t.t2Sec+t.runSec}
  // The usual measure per discipline: min per 100 m, km/h, min per km.
  function speedText(key,km,sec){
    if(!(km>0&&sec>0))return'';
    if(key==='bike')return(km/sec*3600).toLocaleString('de-DE',{maximumFractionDigits:1})+' km/h';
    return formatTime(Math.round(sec/(key==='swim'?km*10:km)))+(key==='swim'?' /100 m':' /km');
  }
  // Splits in race order. Transitions appear only when a time was entered.
  function splits(t){
    var order=[['swim'],['t1','Wechsel 1'],['bike'],['t2','Wechsel 2'],['run']];
    return order.filter(function(o){return t[o[0]+'Sec']>0}).map(function(o){
      var leg=LEGS.find(function(l){return l.key===o[0]}),sec=t[o[0]+'Sec'];
      return{key:o[0],sport:leg?leg.sport:null,label:leg?leg.sport:o[1],km:leg?t[o[0]+'Km']:0,sec:sec,
        speed:leg?speedText(o[0],t[o[0]+'Km'],sec):''};
    });
  }
  function toActivities(triathlons){
    return triathlons.reduce(function(all,t){
      return all.concat(doneLegs(t).map(function(l){
        var km=t[l.key+'Km'],sec=t[l.key+'Sec'];
        return{triathlonId:t.id,datum:t.datum,wer:t.wer,sportart:l.sport,km:km,
          pace:l.key==='run'?formatTime(Math.round(sec/km)):'',bestePace:'',
          beschreibung:formatTime(sec)+' · '+title(t)};
      }));
    },[]);
  }
  function title(t){return t.name||(t.art==='Wettkampf'?'Triathlon':'Triathlon-Training')}

  // Returns what is wrong with an entry in words for the user, or null.
  function problem(t){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(t.datum))return'Bitte Datum eingeben';
    if(/^\s*=/.test(t.name))return'Der Name darf nicht mit = beginnen';
    if(t.t1Sec===null||t.t2Sec===null||LEGS.some(function(l){return t[l.key+'Sec']===null}))return'Bitte Zeiten als 18:30 oder 1:15:30 eingeben';
    for(var i=0;i<LEGS.length;i++){
      var l=LEGS[i],km=t[l.key+'Km'],sec=t[l.key+'Sec'];
      if(!(km>=0)||km>500)return l.sport+': bitte Distanz prüfen';
      if(sec>0&&!km)return l.sport+': Distanz fehlt';
      if(km>0&&!sec)return l.sport+': Zeit fehlt';
      if(sec&&km/sec*3600>l.maxSpeed)return l.sport+': Zeit prüfen, das wären '+Math.round(km/sec*3600)+' km/h';
    }
    if(doneLegs(t).length<2)return'Bitte mindestens zwei Disziplinen eintragen';
    return null;
  }

  var api={LEGS:LEGS,FORMATS:FORMATS,parseTime:parseTime,formatTime:formatTime,typedTime:typedTime,totalTime:totalTime,
    speedText:speedText,splits:splits,toActivities:toActivities,title:title,problem:problem};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Triathlon=api;
})(this);
