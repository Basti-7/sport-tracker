// Pure rules for years, weeks, goals and paces. No DOM and no network, so Node can test it.
// All dates are 'YYYY-MM-DD' strings; arithmetic runs in UTC so daylight saving cannot shift a day.
(function(root){
  'use strict';
  var DAY_MS=86400000;
  // The original goals sheet has no year column. Its rows always mean 2026.
  var LEGACY_GOALS_YEAR=2026;
  // Order is the stacking order in the chart; neighbouring colours were checked for colour-blind contrast.
  // name is stored in the sheet and may only hold letters; label is shown where it differs.
  var SPORTS=[
    {name:'Laufen',icon:'🏃',km:true,color:'#257de0'},
    {name:'Rudern',icon:'🚣',km:true,color:'#f47230'},
    {name:'Schwimmen',icon:'🏊',km:true,color:'#00b894'},
    {name:'Padel',icon:'🎾',km:false,color:'#f2a600'},
    {name:'Pilates',icon:'🤸',km:false,color:'#ee7fac'},
    {name:'Fitness',icon:'🏋️',km:false,color:'#008a17'},
    {name:'Radfahren',icon:'🚴',km:true,color:'#6a4ce2'},
    {name:'Skifahren',icon:'⛷️',km:false,color:'#ec4647'},
    {name:'Kitesurfen',icon:'🪁',km:false,color:'#0f9bb5'},
    {name:'Wandern',icon:'🥾',km:true,color:'#9c5a1e'},
    {name:'Yoga',icon:'🧘',km:false,color:'#b04fc4'},
    {name:'TennisPickleball',label:'Tennis & Pickleball',icon:'🏓',km:false,color:'#7a9a00'},
    {name:'Other',icon:'⚡',km:false,color:'#9aa3b2'}
  ];

  // Mobility, stretching and the like. Stored like an activity, but never counted as one: it has its own section and goal.
  var HEALTH={name:'Health',label:'Health',icon:'💚',km:false};
  var HEALTH_FROM_YEAR=2027;

  function pad(n){return String(n).padStart(2,'0')}
  function toMs(iso){var p=iso.split('-');return Date.UTC(+p[0],+p[1]-1,+p[2])}
  function fromMs(ms){return new Date(ms).toISOString().slice(0,10)}
  function addDays(iso,n){return fromMs(toMs(iso)+n*DAY_MS)}
  function localIso(date){return date.getFullYear()+'-'+pad(date.getMonth()+1)+'-'+pad(date.getDate())}
  function yearOf(iso){return /^\d{4}-\d{2}-\d{2}$/.test(iso||'')?+iso.slice(0,4):null}
  function mondayOf(iso){return addDays(iso,-((new Date(toMs(iso)).getUTCDay()+6)%7))}
  // ISO 8601 week, as printed on German calendars: a week belongs to the year of its Thursday.
  function isoWeek(iso){
    var thursday=addDays(mondayOf(iso),3);
    return Math.floor((toMs(thursday)-toMs(thursday.slice(0,4)+'-01-01'))/DAY_MS/7)+1;
  }

  function labelOf(sport){return sport.label||sport.name}
  function isHealth(activity){return activity.sportart===HEALTH.name}
  function sportOf(activity){
    return SPORTS.some(function(s){return s.name===activity.sportart})?activity.sportart:'Other';
  }

  // Next year is offered from December on, so its goals can be set before it starts.
  function availableYears(activities,yearGoals,today){
    var current=yearOf(today),years={};
    years[current]=true;
    if(today.slice(5,7)==='12')years[current+1]=true;
    activities.forEach(function(a){var y=yearOf(a.datum);if(y)years[y]=true});
    yearGoals.forEach(function(g){years[g.jahr]=true});
    return Object.keys(years).map(Number).sort();
  }

  function goalsForYear(year,legacyGoals,yearGoals){
    return year===LEGACY_GOALS_YEAR?legacyGoals:yearGoals.filter(function(g){return Number(g.jahr)===year});
  }

  function totals(activities,people){
    var t={Total_n:0,Health_n:0};
    SPORTS.forEach(function(s){t[s.name+'_n']=0;t[s.name+'_km']=0});
    activities.forEach(function(a){
      if(people.indexOf(a.wer)<0)return;
      if(isHealth(a)){t.Health_n++;return}
      var sport=sportOf(a);
      t.Total_n++;t[sport+'_n']++;t[sport+'_km']+=Number(a.km)||0;
    });
    return t;
  }

  function storedGoal(goals,wer,key){
    var g=goals.find(function(x){return x.wer===wer&&x.kategorie===key});
    return g?Number(g.ziel)||0:0;
  }
  // A sport has one goal, in km or as a count. The 2026 sheet holds both for some sports; km wins there.
  // sport is a sport name or 'Total'. Returns null when the person set no goal.
  function activeGoal(goals,wer,sport){
    var km=storedGoal(goals,wer,sport+'_km'),n=storedGoal(goals,wer,sport+'_n');
    if(km>0)return{unit:'km',key:sport+'_km',goal:km};
    if(n>0)return{unit:'n',key:sport+'_n',goal:n};
    return null;
  }
  // Turns the form rows {wer,sport,unit,value} into the stored values that must change. The other unit is
  // cleared when the unit was switched or the goal removed; otherwise an old second 2026 goal stays stored.
  function goalChanges(goals,rows){
    var changes=[];
    function set(wer,key,value){
      if(storedGoal(goals,wer,key)!==value)changes.push({wer:wer,kategorie:key,ziel:value});
    }
    rows.forEach(function(r){
      var before=activeGoal(goals,r.wer,r.sport),other=r.unit==='km'?'n':'km';
      set(r.wer,r.sport+'_'+r.unit,r.value);
      if(!r.value||(before&&before.unit!==r.unit))set(r.wer,r.sport+'_'+other,0);
    });
    return changes;
  }
  // The goal of several people for one sport. Progress counts only those who set a goal.
  // Goals in different units cannot be added up, so they are returned as separate parts.
  function sharedGoal(goals,activities,people,sport){
    var parts=[];
    people.forEach(function(w){
      var g=activeGoal(goals,w,sport);
      if(g)parts.push({wer:w,unit:g.unit,goal:g.goal,done:totals(activities,[w])[g.key]});
    });
    if(!parts.length)return null;
    var sameUnit=parts.every(function(p){return p.unit===parts[0].unit});
    function sum(key){return parts.reduce(function(s,p){return s+p[key]},0)}
    return{parts:parts,unit:sameUnit?parts[0].unit:null,goal:sameUnit?sum('goal'):0,done:sameUnit?sum('done'):0};
  }

  // Results of one year: running km, activity count (null if never recorded) and fastest paces in seconds.
  function yearStats(activities,history,year,people){
    var past=history.filter(function(h){return h.jahr===year&&people.indexOf(h.wer)>=0});
    var runs=activities.filter(function(a){return yearOf(a.datum)===year&&people.indexOf(a.wer)>=0});
    var t=totals(runs,people),source=past.length?past:runs.filter(function(a){return a.sportart==='Laufen'});
    function fastest(key){return source.reduce(function(m,r){return Math.min(m,paceToSec(r[key]))},Infinity)}
    return{
      year:year,km:past.length?past.reduce(function(s,h){return s+h.km},0):t.Laufen_km,
      count:past.length?null:t.Total_n,pace:fastest('pace'),best:fastest('bestePace')
    };
  }
  // The chosen year first, then up to three earlier years that have results.
  function compareYears(activities,history,year,people){
    var years={};
    history.forEach(function(h){years[h.jahr]=true});
    activities.forEach(function(a){var y=yearOf(a.datum);if(y)years[y]=true});
    var earlier=Object.keys(years).map(Number).filter(function(y){return y<year}).sort().reverse().slice(0,3);
    return[year].concat(earlier).map(function(y){return yearStats(activities,history,y,people)});
  }

  // Compares progress with an even spread of the goal over the year. Up to one week's share
  // behind still counts as on track, otherwise every rest day would show as a delay.
  function goalPace(done,goal,year,today){
    var remaining=Math.max(goal-done,0),current=yearOf(today);
    var start=toMs(year+'-01-01'),days=(toMs((year+1)+'-01-01')-start)/DAY_MS;
    if(done>=goal)return{state:'reached',expected:goal,remaining:0,perWeek:0};
    if(year<current)return{state:'missed',expected:goal,remaining:remaining,perWeek:0};
    if(year>current)return{state:'upcoming',expected:0,remaining:remaining,perWeek:goal/(days/7)};
    var elapsed=(toMs(today)-start)/DAY_MS+1,daysLeft=days-elapsed+1;
    var expected=goal*elapsed/days,behind=expected-done;
    return{
      state:behind>goal/(days/7)?'behind':'on-track',
      expected:expected,remaining:remaining,behind:Math.max(behind,0),
      perWeek:remaining/Math.max(daysLeft/7,1),lastWeek:daysLeft<=7
    };
  }

  function range(first,last,next){
    var keys=[];
    for(var k=first;k<=last;k=next(k))keys.push(k);
    return keys;
  }
  function nextMonth(key){var y=+key.slice(0,4),m=+key.slice(5);return m===12?(y+1)+'-01':y+'-'+pad(m+1)}

  // Returns the bars of the chart: sortable key, and count per sport. Empty periods stay in.
  function chartBuckets(activities,mode,year,today){
    var items=activities.filter(function(a){var y=yearOf(a.datum);return y&&(mode==='yearly'||y===year)});
    var keyOf={
      daily:function(d){return d},weekly:mondayOf,
      monthly:function(d){return d.slice(0,7)},yearly:function(d){return d.slice(0,4)}
    }[mode];
    var counts={},dates=items.map(function(a){return a.datum}).sort();
    items.forEach(function(a){
      var key=keyOf(a.datum),sport=sportOf(a);
      counts[key]=counts[key]||{};counts[key][sport]=(counts[key][sport]||0)+1;
    });
    if(!dates.length)return[];
    var latest=dates[dates.length-1],yearEnd=year+'-12-31';
    var end=today>yearEnd?yearEnd:(today>latest?today:latest),keys;
    if(mode==='daily')keys=range(dates[0],end,function(k){return addDays(k,1)});
    else if(mode==='weekly')keys=range(mondayOf(year+'-01-01'),end,function(k){return addDays(k,7)});
    else if(mode==='monthly')keys=range(year+'-01',end.slice(0,7),nextMonth);
    else keys=Object.keys(counts).sort();
    return keys.map(function(k){return{key:k,counts:counts[k]||{}}});
  }

  function isPace(text){return /^\d{1,2}:[0-5]\d$/.test(text)}
  function paceToSec(text){
    if(!isPace(text||''))return Infinity;
    var p=text.split(':');return +p[0]*60+ +p[1];
  }
  function secToPace(sec){return isFinite(sec)?Math.floor(sec/60)+':'+pad(sec%60):'—'}

  var api={
    SPORTS:SPORTS,HEALTH:HEALTH,HEALTH_FROM_YEAR:HEALTH_FROM_YEAR,isHealth:isHealth,LEGACY_GOALS_YEAR:LEGACY_GOALS_YEAR,addDays:addDays,localIso:localIso,yearOf:yearOf,
    isoWeek:isoWeek,mondayOf:mondayOf,sportOf:sportOf,labelOf:labelOf,availableYears:availableYears,goalsForYear:goalsForYear,
    totals:totals,activeGoal:activeGoal,goalChanges:goalChanges,sharedGoal:sharedGoal,compareYears:compareYears,goalPace:goalPace,chartBuckets:chartBuckets,isPace:isPace,paceToSec:paceToSec,secToPace:secToPace
  };
  if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.Logic=api;
})(this);
