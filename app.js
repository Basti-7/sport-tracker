(function(){
'use strict';
var API='https://script.google.com/macros/s/AKfycbyPQshYQ1iW1yM6RX-QKc_LP5V0zskOUTFgss3kLMk2FvYFUqk8Tk5dxOQmqeqx77xC/exec';
var L=window.Logic,SPORTS=L.SPORTS,PEOPLE=['Basti','Maggie'],LOG_PAGE=15,LAST_PERSON_KEY='sport-tracker.lastPerson',PASSCODE_KEY='sport-tracker.passcode';
// Saved through its own form, not as a sport of its own.
var TRIATHLON='Triathlon';
var HEALTH=L.HEALTH,HEALTH_IDEAS=['Mobility','Stretching','Fußübungen'],HEALTH_SHOWN=5;
var state={
  person:'alle',logSport:'alle',logLimit:LOG_PAGE,chartMode:'weekly',year:new Date().getFullYear(),
  activities:[], // from the sheet, plus the disciplines of every triathlon (those have a triathlonId and no row)
  health:[],healthAll:false, // health entries are kept apart, so no activity count, chart or log includes them
  legacyGoals:[],yearGoals:[],triathlons:[],
  history:[] // yearly results from before the activity log
};
var form=null; // {item: activity being edited or null, wer, sportart}
var chart=null,toastTimer=null;

function $(id){return document.getElementById(id)}
function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return'&#'+c.charCodeAt(0)+';'})}
function num(v){return Number(v).toLocaleString('de-DE',{maximumFractionDigits:1})}
function kmText(v){return Number(v).toLocaleString('de-DE',{maximumFractionDigits:2})}
function today(){return L.localIso(new Date())}
function people(){return state.person==='alle'?PEOPLE:[state.person]}
function sportByName(name){return SPORTS.find(function(s){return s.name===name})}
function inYear(a){return L.yearOf(a.datum)===state.year}
function yearActivities(){return state.activities.filter(inYear)}
function yearHealth(){return state.health.filter(inYear)}
function yearGoalsNow(){return L.goalsForYear(state.year,state.legacyGoals,state.yearGoals)}
function amount(v,unit){return num(v)+(unit==='km'?' km':'×')}
function fmtDate(iso,opts){return new Date(iso+'T12:00:00').toLocaleDateString('de-DE',opts)}

// ========== API ==========
// Apps Script answers errors with HTTP 200 and an "error" field.
function readReply(r){
  if(!r.ok)throw new Error('Server antwortet mit '+r.status);
  return r.json().then(function(d){if(d.error){var e=new Error(d.error);e.code=d.code;throw e}return d});
}
// Reading goes through POST too, so the passcode never appears in an address or a log.
function request(data,passcode){
  return fetch(API,{method:'POST',body:JSON.stringify(Object.assign({},data,{passcode:passcode})),headers:{'Content-Type':'text/plain'}}).then(readReply);
}
function apiPost(data){
  return request(data,localStorage.getItem(PASSCODE_KEY)||'').catch(function(e){
    if(e.code==='auth')showLogin('Der Passcode gilt nicht mehr. Bitte neu eingeben.');
    throw e;
  });
}
function syncStatus(kind,msg){$('sync-dot').className='sync-dot '+kind;$('sync-text').textContent=msg}
function applyData(d){
  state.triathlons=d.triathlons;state.history=d.history;
  state.health=d.activities.filter(L.isHealth);
  state.activities=d.activities.filter(function(a){return!L.isHealth(a)}).concat(window.Triathlon.toActivities(d.triathlons));
  state.legacyGoals=d.goals;state.yearGoals=d.yearGoals;
  syncStatus('ok','Live · '+new Date().toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'}));
  render();
}
function loadData(){
  syncStatus('loading','Lade Daten...');
  return apiPost({action:'getAll'}).then(applyData).catch(function(e){
    syncStatus('error','Fehler: '+e.message);
    if(e.code!=='auth')showToast('Laden fehlgeschlagen','warn');
  });
}

// ========== SIGN-IN ==========
// The passcode is checked by the Apps Script. The page itself holds no data, so hiding it is only for looks.
function showLogin(message){
  if(form)closeForm();
  triathlonView.close();
  $('app').hidden=true;$('login').hidden=false;$('login-error').textContent=message||'';
  $('login-code').value='';$('login-code').focus();
}
function login(){
  var code=$('login-code').value.trim(),btn=$('btn-login');
  if(!code)return;
  btn.disabled=true;$('login-error').textContent='';
  request({action:'getAll'},code).then(function(d){
    localStorage.setItem(PASSCODE_KEY,code);
    $('login').hidden=true;$('app').hidden=false;
    applyData(d);
  }).catch(function(e){
    $('login-error').textContent=e.code==='auth'?'Der Passcode stimmt nicht.':'Anmelden fehlgeschlagen: '+e.message;
  }).then(function(){btn.disabled=false});
}
function logout(){
  localStorage.removeItem(PASSCODE_KEY);
  location.reload(); // also drops everything already loaded
}

// Runs a save with a busy button. Resolves to true when it was stored.
function withBusy(btn,task){
  var label=btn.textContent;
  btn.disabled=true;btn.innerHTML='<span class="spinner"></span>Speichern...';
  return task().then(function(){return true},function(e){showToast('Fehler: '+e.message,'warn');return false})
    .then(function(ok){btn.disabled=false;btn.textContent=label;return ok});
}

// ========== RENDER ==========
function render(){
  document.title='Sport Tracker '+state.year;
  $('title-year').textContent=state.year;
  renderFilters();renderKpis();renderPace();renderSports();renderHealth();renderTriathlons();renderChart();renderLog();renderGoals();
}
function pills(id,items,active,cls){
  $(id).innerHTML=items.map(function(i){
    var on=i.value===active;
    return'<button type="button" class="'+cls+(on?' active':'')+(i.cls?' '+i.cls:'')+'" data-v="'+esc(i.value)+'" aria-pressed="'+on+'">'+(i.icon?i.icon+' ':'')+esc(i.label)+'</button>';
  }).join('');
}
function renderFilters(){
  pills('year-bar',L.availableYears(state.activities.concat(state.health),state.yearGoals,today()).map(function(y){return{value:y,label:y}}),state.year,'year-btn');
  pills('filter-bar',[{value:'alle',label:'Gemeinsam',cls:'p-alle'}].concat(PEOPLE.map(function(p){return{value:p,label:p,cls:'p-'+p}})),state.person,'filter-btn');
  pills('chart-toggles',[['daily','Täglich'],['weekly','Wöchentlich'],['monthly','Monatlich'],['yearly','Jahresvergleich']]
    .map(function(m){return{value:m[0],label:m[1]}}),state.chartMode,'chart-toggle');
}
// One card: this year's value, the goal if there is one, how it compares with last year, and all years below.
function kpi(k){
  var goal=k.goal?'<div class="kpi-goal"><div class="kpi-bar-bg"><div class="kpi-bar-fill" style="width:'+Math.min(k.goal.done/k.goal.goal*100,100)+'%"></div></div>'+goalText(k.goal)+' · '+Math.round(k.goal.done/k.goal.goal*100)+'%</div>':'';
  var rows=k.rows.length>1?'<dl class="kpi-years">'+k.rows.map(function(r,i){
    return'<div class="'+(i?'':'now')+'"><dt>'+r.year+'</dt><dd>'+(r.top?'<span class="record" title="Bestwert">★<span class="sr"> Bestwert</span></span> ':'')+r.text+'</dd>'+
      (r.share==null?'':'<span class="year-bar-line"><i style="width:'+r.share+'%"></i></span>')+'</div>';
  }).join('')+'</dl>':'';
  return'<div class="kpi-card p-'+state.person+'"><div class="kpi-label">'+k.label+'</div><div class="kpi-value">'+k.value+'<small>'+k.unit+'</small></div>'+goal+
    '<div class="kpi-note '+k.note.tone+'">'+k.note.text+'</div>'+rows+'</div>';
}
function goalText(g){
  var all=g.parts.length===people().length;
  return g.unit?'Ziel'+(all?'':' '+g.parts[0].wer)+': '+amount(g.goal,g.unit):'Ziele: '+g.parts.map(function(p){return p.wer+' '+amount(p.goal,p.unit)}).join(', ');
}
function sumNote(now,last,unit){
  if(!last)return{tone:'',text:'Wird erst seit '+state.year+' gezählt'};
  var diff=now-last.value;
  if(diff>0)return{tone:'good',text:'▲ '+num(diff)+unit+' mehr als '+last.year};
  if(diff===0)return{tone:'',text:'Gleichauf mit '+last.year};
  return{tone:'',text:state.year>=L.yearOf(today())?'Noch '+num(-diff)+unit+', um '+last.year+' einzuholen':'▼ '+num(-diff)+unit+' weniger als '+last.year};
}
function paceNote(now,last){
  if(!isFinite(now))return{tone:'',text:'Noch kein Lauf mit Pace'};
  if(!last)return{tone:'',text:''};
  var diff=last.value-now;
  if(diff===0)return{tone:'',text:'Gleich schnell wie '+last.year};
  return diff>0?{tone:'good',text:'▲ '+diff+' s schneller als '+last.year}:{tone:'',text:'▼ '+(-diff)+' s langsamer als '+last.year};
}
function sumKpi(label,unit,key,stats,goal){
  var known=stats.filter(function(s){return s[key]!=null}).map(function(s){return{year:s.year,value:s[key]}});
  var max=Math.max.apply(null,known.map(function(s){return s.value}));
  return kpi({label:label,unit:unit,value:num(known[0].value),goal:goal,note:sumNote(known[0].value,known[1],unit),
    rows:known.map(function(s){return{year:s.year,text:num(s.value),top:max>0&&s.value===max,share:max>0?s.value/max*100:0}})});
}
function paceKpi(label,key,stats){
  var known=stats.map(function(s){return{year:s.year,value:s[key]}}).filter(function(s,i){return!i||isFinite(s.value)});
  var min=Math.min.apply(null,known.map(function(s){return s.value}));
  return kpi({label:label,unit:isFinite(known[0].value)?' /km':'',value:L.secToPace(known[0].value),goal:null,note:paceNote(known[0].value,known[1]),
    rows:known.map(function(s){return{year:s.year,text:L.secToPace(s.value),top:isFinite(min)&&s.value===min}})});
}
function renderKpis(){
  var who=people(),acts=yearActivities(),goals=yearGoalsNow(),stats=L.compareYears(state.activities,state.history,state.year,who);
  var run=L.sharedGoal(goals,acts,who,'Laufen');
  $('kpi-row').innerHTML=sumKpi('Gelaufen',' km','km',stats,run&&run.unit==='km'?run:null)+
    sumKpi('Aktivitäten','','count',stats,L.sharedGoal(goals,acts,who,'Total'))+
    paceKpi('Beste Ø Pace','pace',stats)+paceKpi('Schnellster km','best',stats);
}

// ========== GOAL PACE ==========
function goalSubjects(){
  return[{name:'Total',label:'Gesamt',icon:'🎯',km:false}].concat(SPORTS.map(function(s){return{name:s.name,label:L.labelOf(s),icon:s.icon,km:s.km}}),HEALTH);
}
function paceText(p,unit){
  var need=p.lastWeek?'noch '+amount(p.remaining,unit)+' bis 31.12.':amount(p.perWeek,unit)+' pro Woche nötig';
  switch(p.state){
    case'reached':return{badge:'✓ Erreicht',hint:''};
    case'missed':return{badge:'– Nicht erreicht',hint:amount(p.remaining,unit)+' gefehlt'};
    case'upcoming':return{badge:'○ Startet bald',hint:amount(p.perWeek,unit)+' pro Woche nötig'};
    case'on-track':return{badge:'▲ Im Plan',hint:need};
    case'behind':return{badge:'▼ '+amount(unit==='km'?p.behind:Math.ceil(p.behind),unit)+' zurück',hint:need};
    default:throw new Error('Unbekannter Zielstatus '+p.state);
  }
}
function renderPace(){
  var acts=yearActivities().concat(yearHealth()),goals=yearGoalsNow(),running=state.year===L.yearOf(today());
  $('pace-hint').textContent=running?'Der Strich zeigt, wo du heute stehen solltest.':'';
  $('progress-grid').innerHTML=people().map(function(w){
    var t=L.totals(acts,[w]);
    var rows=goalSubjects().map(function(s){
      var g=L.activeGoal(goals,w,s.name);if(!g)return'';
      var done=t[g.key],p=L.goalPace(done,g.goal,state.year,today()),txt=paceText(p,g.unit);
      var marker=running&&p.state!=='reached'?'<span class="pace-marker" style="left:'+Math.min(p.expected/g.goal*100,100)+'%"></span>':'';
      return'<div class="pace-row"><div class="pace-top"><span>'+s.icon+' '+esc(s.label)+'</span><span class="pace-badge '+p.state+'">'+txt.badge+'</span></div>'+
        '<div class="pace-bar"><div class="pace-fill" style="width:'+Math.min(done/g.goal*100,100)+'%"></div>'+marker+'</div>'+
        '<div class="pace-detail"><span>'+num(done)+' von '+amount(g.goal,g.unit)+' · '+Math.round(done/g.goal*100)+'%</span><span>'+txt.hint+'</span></div></div>';
    }).join('');
    return'<div class="card p-'+w+'"><h3 class="person">'+w+'</h3>'+
      (rows||'<p class="empty">Noch keine Ziele für '+state.year+'. <a href="#goals-section">Ziele setzen</a></p>')+'</div>';
  }).join('');
}

// ========== SPORT CARDS ==========
function renderSports(){
  var who=people(),acts=yearActivities(),t=L.totals(acts,who),goals=yearGoalsNow();
  $('activity-grid').innerHTML=SPORTS.map(function(s){
    var km=t[s.name+'_km'],n=t[s.name+'_n'],g=L.sharedGoal(goals,acts,who,s.name),showKm=s.km&&km>0;
    if(!n&&!g)return'';
    return'<div class="activity-card" style="--s:'+s.color+'"><div class="activity-head"><span class="activity-icon">'+s.icon+'</span>'+esc(L.labelOf(s))+'</div>'+
      '<div class="activity-stat">'+(showKm?num(km)+'<small> km</small>':n+'<small>×</small>')+'</div>'+
      '<div class="activity-sub">'+(showKm?n+(n===1?' Aktivität':' Aktivitäten'):'')+'</div>'+
      (g?'<div class="activity-sub">'+goalText(g)+'</div>':'')+
      (g&&g.unit?'<div class="act-progress-bar"><div style="width:'+Math.min(g.done/g.goal*100,100)+'%"></div></div>':'')+'</div>';
  }).join('')||'<p class="empty">Noch keine Aktivitäten in '+state.year+'. Mit + trägst du die erste ein.</p>';
}

// ========== HEALTH ==========
function renderHealth(){
  var entries=yearHealth(),goals=yearGoalsNow(),week=L.mondayOf(today()),most=0;
  $('health-section').hidden=state.year<L.HEALTH_FROM_YEAR&&!entries.length;
  $('health-list').innerHTML=people().map(function(w){
    var mine=entries.filter(function(a){return a.wer===w}).sort(function(a,b){return b.datum.localeCompare(a.datum)||b.row-a.row});
    var g=L.activeGoal(goals,w,HEALTH.name),thisWeek=mine.filter(function(a){return L.mondayOf(a.datum)===week}).length;
    most=Math.max(most,mine.length);
    return'<div class="card p-'+w+'"><h3 class="person">'+w+'</h3><div class="activity-stat">'+mine.length+'<small>×</small></div>'+
      '<div class="activity-sub">'+(state.year===L.yearOf(today())?'Diese Woche '+thisWeek+'×':'')+(g?' · Ziel: '+amount(g.goal,g.unit):'')+'</div>'+
      (g?'<div class="act-progress-bar"><div style="width:'+Math.min(mine.length/g.goal*100,100)+'%"></div></div>':'')+
      '<ul class="health-entries">'+mine.slice(0,state.healthAll?mine.length:HEALTH_SHOWN).map(function(a){
        return'<li><button type="button" data-row="'+esc(a.row)+'"><span>'+fmtDate(a.datum,{day:'2-digit',month:'2-digit'})+'</span>'+esc(a.beschreibung||'Health')+'</button></li>';
      }).join('')+'</ul></div>';
  }).join('');
  $('health-more').hidden=most<=HEALTH_SHOWN;$('health-more').textContent=state.healthAll?'Weniger anzeigen':'Alle anzeigen';
}

// ========== TRIATHLON ==========
var triathlonView=window.createTriathlonView({
  $:$,esc:esc,km:kmText,fmtDate:fmtDate,pills:pills,onPill:onPill,today:today,addDays:L.addDays,sportByName:sportByName,
  people:PEOPLE,withBusy:withBusy,showToast:showToast,post:apiPost,
  stored:function(date){state.year=L.yearOf(date);loadData()}
});
function renderTriathlons(){
  triathlonView.render(state.triathlons.filter(function(t){
    return L.yearOf(t.datum)===state.year&&people().indexOf(t.wer)>=0;
  }),state.year);
}

// ========== CHART ==========
function bucketLabel(key){
  if(state.chartMode==='daily')return fmtDate(key,{day:'2-digit',month:'2-digit'});
  if(state.chartMode==='weekly')return'KW '+String(L.isoWeek(key)).padStart(2,'0');
  if(state.chartMode==='monthly')return fmtDate(key+'-01',{month:'short'});
  return key;
}
function renderChart(){
  var who=people(),acts=state.activities.filter(function(a){return who.indexOf(a.wer)>=0});
  var buckets=L.chartBuckets(acts,state.chartMode,state.year,today());
  var sums=buckets.map(function(b){return Object.keys(b.counts).reduce(function(n,k){return n+b.counts[k]},0)});
  var used=SPORTS.filter(function(s){return buckets.some(function(b){return b.counts[s.name]})});
  if(chart){chart.destroy();chart=null}
  $('chart-empty').hidden=used.length>0;$('chart-wrap').hidden=!used.length;
  if(!used.length)return;
  var ink='#5b6475',grid='#e6e9ef',font={family:'DM Sans',size:11};
  var sumLabels={id:'sumLabels',afterDraw:function(c){
    var bars=c.getDatasetMeta(used.length-1).data,ctx=c.ctx;
    if(bars.length>1&&bars[1].x-bars[0].x<16)return; // labels would run into each other; the tooltip has the sum
    ctx.save();ctx.font='600 11px "DM Sans",sans-serif';ctx.fillStyle=ink;ctx.textAlign='center';ctx.textBaseline='bottom';
    bars.forEach(function(bar,i){if(sums[i])ctx.fillText(sums[i],bar.x,c.scales.y.getPixelForValue(sums[i])-4)});
    ctx.restore();
  }};
  chart=new Chart($('actChart'),{type:'bar',plugins:[sumLabels],
    data:{labels:buckets.map(function(b){return bucketLabel(b.key)}),datasets:used.map(function(s){return{
      label:L.labelOf(s),data:buckets.map(function(b){return b.counts[s.name]||0}),backgroundColor:s.color,
      borderColor:'#ffffff',borderWidth:{top:2},maxBarThickness:24}})},
    options:{responsive:true,maintainAspectRatio:false,layout:{padding:{top:20}},interaction:{mode:'index',intersect:false},
      plugins:{legend:{position:'bottom',labels:{color:ink,font:font,boxWidth:12,padding:14}},
        tooltip:{backgroundColor:'#ffffff',titleColor:'#1b2230',bodyColor:'#1b2230',footerColor:'#1b2230',borderColor:'#d5dae3',borderWidth:1,cornerRadius:10,padding:10,
          filter:function(i){return i.raw>0},callbacks:{footer:function(items){return items.length?'Gesamt: '+sums[items[0].dataIndex]:''}}}},
      scales:{x:{stacked:true,ticks:{color:ink,font:font,maxRotation:0,autoSkipPadding:10},grid:{display:false}},
        y:{stacked:true,beginAtZero:true,ticks:{color:ink,font:font,precision:0},grid:{color:grid}}}}});
}

// ========== LOG ==========
function logDetails(a){
  var parts=[];
  if(Number(a.km)>0)parts.push(kmText(a.km)+' km');
  if(a.pace)parts.push('Ø '+a.pace);
  if(a.bestePace)parts.push('Best '+a.bestePace);
  if(a.beschreibung)parts.push(a.beschreibung);
  return parts.join(' · ')||'—';
}
function renderLog(){
  var who=people(),mine=yearActivities().filter(function(a){return who.indexOf(a.wer)>=0});
  var used=SPORTS.filter(function(s){return mine.some(function(a){return L.sportOf(a)===s.name})});
  if(!used.some(function(s){return s.name===state.logSport}))state.logSport='alle';
  pills('log-pills',[{value:'alle',label:'Alle'}].concat(used.map(function(s){return{value:s.name,label:L.labelOf(s)}})),state.logSport,'log-pill');
  var items=mine.filter(function(a){return state.logSport==='alle'||L.sportOf(a)===state.logSport})
    .sort(function(a,b){return b.datum.localeCompare(a.datum)||(b.row||0)-(a.row||0)});
  $('log-body').innerHTML=items.slice(0,state.logLimit).map(function(a){
    var s=sportByName(L.sportOf(a));
    return'<tr tabindex="0" '+(a.triathlonId?'data-triathlon="'+esc(a.triathlonId):'data-row="'+esc(a.row))+'"><td>'+fmtDate(a.datum,{day:'2-digit',month:'2-digit'})+'</td><td><span class="runner-tag '+esc(a.wer)+'">'+esc(a.wer)+'</span></td>'+
      '<td><span class="sport-tag"><i style="background:'+s.color+'"></i>'+esc(s.name===a.sportart?L.labelOf(s):a.sportart)+'</span></td><td>'+esc(logDetails(a))+'</td></tr>';
  }).join('')||'<tr class="none"><td colspan="4">Keine Einträge</td></tr>';
  var rest=items.length-state.logLimit;
  $('log-more').hidden=rest<=0;$('log-more').textContent='Mehr anzeigen ('+rest+')';
}

// ========== GOALS ==========
function renderGoals(){
  var goals=yearGoalsNow(),legacy=state.year===L.LEGACY_GOALS_YEAR;
  $('goals-year').textContent=state.year;
  $('btn-copy-goals').hidden=legacy;$('btn-copy-goals').textContent='Ziele '+(state.year-1)+' übernehmen';
  drawGoalRows(goals,goals);
}
// Shows a goal per sport. "stored" decides which rows exist, "shown" which values they get.
function drawGoalRows(stored,shown){
  var legacy=state.year===L.LEGACY_GOALS_YEAR;
  $('goals-grid').innerHTML=PEOPLE.map(function(w){
    return'<div class="p-'+w+'"><h3 class="person">'+w+'</h3>'+goalSubjects().filter(function(s){
      // The 2026 sheet has a fixed set of rows, so only those can be changed there.
      return!legacy||stored.some(function(g){return g.wer===w&&g.kategorie===s.name+'_n'});
    }).map(function(s){
      var g=L.activeGoal(shown,w,s.name),id='goal-'+w+'-'+s.name,unit=g?g.unit:s.km?'km':'n';
      return'<div class="goal-row" data-w="'+w+'" data-s="'+s.name+'" data-unit="'+unit+'"><label for="'+id+'">'+s.icon+' '+esc(s.label)+'</label>'+
        '<input id="'+id+'" type="number" min="0" step="any" inputmode="decimal" placeholder="–" value="'+(g?g.goal:'')+'"/>'+
        (s.km?'<span class="unit-switch" role="group" aria-label="Einheit '+esc(s.label)+'">'+[['km','km'],['n','Anzahl']].map(function(u){
          return'<button type="button" data-u="'+u[0]+'" aria-pressed="'+(u[0]===unit)+'">'+u[1]+'</button>'}).join('')+'</span>':'<span class="unit">Anzahl</span>')+'</div>';
    }).join('')+'</div>';
  }).join('');
}
function switchGoalUnit(btn){
  var row=btn.closest('.goal-row'),unit=btn.dataset.u;
  if(row.dataset.unit===unit)return;
  row.dataset.unit=unit;
  row.querySelectorAll('button').forEach(function(b){b.setAttribute('aria-pressed',b===btn)});
  // 250 km must not turn into 250 runs, so the field starts empty in the new unit.
  var input=row.querySelector('input');input.value='';input.focus();
}
function copyPreviousGoals(){
  drawGoalRows(yearGoalsNow(),L.goalsForYear(state.year-1,state.legacyGoals,state.yearGoals));
  showToast('Übernommen – jetzt anpassen und speichern','info');
}
function saveGoals(){
  var goals=yearGoalsNow(),rows=Array.prototype.slice.call(document.querySelectorAll('.goal-row'));
  if(rows.some(function(r){return!r.querySelector('input').checkValidity()})){showToast('Bitte nur Zahlen ab 0 eingeben','warn');return}
  var changed=L.goalChanges(goals,rows.map(function(r){
    return{wer:r.dataset.w,sport:r.dataset.s,unit:r.dataset.unit,value:Number(r.querySelector('input').value)||0}}));
  if(!changed.length){showToast('Keine Änderungen','info');return}
  withBusy($('btn-goals'),function(){
    return apiPost({action:'setGoals',jahr:state.year,ziele:changed});
  }).then(function(ok){if(ok){showToast('Ziele gespeichert!','success');loadData()}});
}

// ========== ENTRY FORM (add and edit) ==========
function lastPerson(){
  if(state.person!=='alle')return state.person;
  var saved=localStorage.getItem(LAST_PERSON_KEY);
  return PEOPLE.indexOf(saved)>=0?saved:PEOPLE[0];
}
// sportart is the preselected one for a new entry
function openForm(item,sportart){
  // requestId stays the same while the form is open, so saving again after a lost connection adds nothing twice.
  form={item:item,requestId:item?null:crypto.randomUUID(),wer:item?item.wer:lastPerson(),sportart:item?item.sportart:sportart};
  var health=L.isHealth(form),kind=health?'Health-Aktivität':'Aktivität';
  $('modal-title').textContent=item?kind+' bearbeiten':'Neue '+kind;
  $('f-sport-g').hidden=health;$('f-health-g').hidden=!health;
  $('f-note').placeholder=health?'z.B. Blackroll, 10 Min':'z.B. Halbmarathon, 40 Min';
  $('f-date').value=item?item.datum:today();
  $('f-km').value=item&&Number(item.km)?item.km:'';
  $('f-pace').value=item?item.pace||'':'';$('f-best').value=item?item.bestePace||'':'';
  $('f-note').value=item?item.beschreibung||'':'';
  $('btn-delete').hidden=!item;
  renderForm();
  $('modal-overlay').classList.add('open');document.body.classList.add('no-scroll');
  $('btn-save').focus({preventScroll:true});
}
function closeForm(){$('modal-overlay').classList.remove('open');document.body.classList.remove('no-scroll');form=null}
function renderForm(){
  pills('f-who',PEOPLE.map(function(p){return{value:p,label:p,cls:'p-'+p}}),form.wer,'chip');
  var choices=SPORTS.map(function(s){return{value:s.name,label:L.labelOf(s),icon:s.icon}});
  if(!form.item)choices.push({value:TRIATHLON,label:TRIATHLON,icon:'🏅'});
  pills('f-sport',choices,form.sportart,'chip');
  pills('f-health',HEALTH_IDEAS.map(function(h){return{value:h,label:h}}),$('f-note').value.trim(),'chip');
  pills('f-day',[{value:today(),label:'Heute'},{value:L.addDays(today(),-1),label:'Gestern'}],$('f-date').value,'chip');
  var s=sportByName(form.sportart),run=form.sportart==='Laufen';
  $('f-km-g').hidden=!(s&&s.km);$('f-pace-g').hidden=!run;$('f-best-g').hidden=!run;
}
// A hidden field sends nothing, except when editing without changing the sport:
// then the stored value stays, so opening an old entry never loses data.
function fieldValue(id,key){
  if(!$(id+'-g').hidden)return $(id).value.trim();
  return form.item&&form.item.sportart===form.sportart?form.item[key]||'':'';
}
function saveForm(){
  var date=$('f-date').value,entry={
    datum:date,wer:form.wer,sportart:form.sportart,km:Number(fieldValue('f-km','km'))||'',
    pace:fieldValue('f-pace','pace'),bestePace:fieldValue('f-best','bestePace'),beschreibung:$('f-note').value.trim()
  },item=form.item;
  if(!L.yearOf(date)){showToast('Bitte Datum eingeben','warn');return}
  if(!$('f-km').checkValidity()){showToast('Bitte Distanz als Zahl eingeben','warn');return}
  if([entry.pace,entry.bestePace].some(function(p){return p&&!L.isPace(p)})){showToast('Pace bitte als 5:30 eingeben','warn');return}
  entry.action=item?'updateActivity':'addActivity';
  if(item){entry.row=item.row;entry.vorher=item}else entry.requestId=form.requestId;
  withBusy($('btn-save'),function(){return apiPost(entry)}).then(function(ok){
    if(!ok)return;
    localStorage.setItem(LAST_PERSON_KEY,entry.wer);
    state.year=L.yearOf(date); // show the year the entry went into
    closeForm();showToast(item?'Aktualisiert!':L.isHealth(entry)?'Gut gemacht! Gespeichert 💚':'Aktivität gespeichert!','success');loadData();
  });
}
function deleteEntry(){
  if(!confirm('Eintrag wirklich löschen?'))return;
  var item=form.item;
  withBusy($('btn-delete'),function(){return apiPost({action:'deleteActivity',row:item.row,vorher:item})}).then(function(ok){
    if(ok){closeForm();showToast('Gelöscht','info');loadData()}
  });
}

function showToast(msg,type){
  var t=$('toast');t.textContent=msg;t.className='toast '+type+' show';
  clearTimeout(toastTimer);toastTimer=setTimeout(function(){t.classList.remove('show')},3000);
}

// ========== EVENTS ==========
function onPill(id,handler){$(id).addEventListener('click',function(e){var b=e.target.closest('button');if(b)handler(b.dataset.v)})}
onPill('year-bar',function(v){state.year=Number(v);state.logLimit=LOG_PAGE;render()});
onPill('filter-bar',function(v){state.person=v;state.logLimit=LOG_PAGE;render()});
onPill('chart-toggles',function(v){state.chartMode=v;renderFilters();renderChart()});
onPill('log-pills',function(v){state.logSport=v;state.logLimit=LOG_PAGE;renderLog()});
onPill('f-who',function(v){form.wer=v;renderForm()});
onPill('f-sport',function(v){
  if(v===TRIATHLON){var wer=form.wer;closeForm();triathlonView.open(null,wer);return}
  form.sportart=v;renderForm();
});
$('btn-tri').addEventListener('click',function(){triathlonView.open(null,lastPerson())});
// The chips only fill in the note, so there is one text to store. A second tap clears it.
onPill('f-health',function(v){$('f-note').value=$('f-note').value.trim()===v?'':v;renderForm()});
$('f-note').addEventListener('input',renderForm);
$('btn-health').addEventListener('click',function(){openForm(null,HEALTH.name)});
$('health-more').addEventListener('click',function(){state.healthAll=!state.healthAll;renderHealth()});
$('health-list').addEventListener('click',function(e){
  var b=e.target.closest('button[data-row]');
  if(b)openForm(state.health.find(function(a){return String(a.row)===b.dataset.row}));
});
onPill('f-day',function(v){$('f-date').value=v;renderForm()});
$('f-date').addEventListener('change',renderForm);
$('sync-btn').addEventListener('click',loadData);
$('log-more').addEventListener('click',function(){state.logLimit+=50;renderLog()});
function editRow(e){
  var tr=e.target.closest('tr[data-row],tr[data-triathlon]');if(!tr)return;
  if(tr.dataset.triathlon){triathlonView.open(state.triathlons.find(function(t){return t.id===tr.dataset.triathlon}));return}
  openForm(state.activities.find(function(a){return String(a.row)===tr.dataset.row}));
}
$('log-body').addEventListener('click',editRow);
$('log-body').addEventListener('keydown',function(e){if(e.key==='Enter')editRow(e)});
$('btn-goals').addEventListener('click',saveGoals);
$('goals-grid').addEventListener('click',function(e){var b=e.target.closest('.unit-switch button');if(b)switchGoalUnit(b)});
$('btn-copy-goals').addEventListener('click',copyPreviousGoals);
$('fab').addEventListener('click',function(){openForm(null,SPORTS[0].name)});
$('btn-cancel').addEventListener('click',closeForm);
$('btn-delete').addEventListener('click',deleteEntry);
$('entry-form').addEventListener('submit',function(e){e.preventDefault();saveForm()});
$('modal-overlay').addEventListener('click',function(e){if(e.target===this)closeForm()});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&form)closeForm()});
$('login-form').addEventListener('submit',function(e){e.preventDefault();login()});
$('btn-logout').addEventListener('click',logout);

if(localStorage.getItem(PASSCODE_KEY))loadData();else showLogin();
})();
