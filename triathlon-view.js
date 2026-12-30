// The triathlon section and its entry form. app.js passes in what it needs from the page:
// ui = {$, esc, km, fmtDate, pills, today, addDays, sportByName, people, withBusy, showToast, post, stored}
window.createTriathlonView=function(ui){
  'use strict';
  var T=window.Triathlon,$=ui.$,PAGE=4,limit=PAGE,shown=[];
  var draft=null; // {item: triathlon being edited or null, id, wer, art} while the form is open

  function icon(split){return split.sport?ui.sportByName(split.sport).icon:'⏱️'}
  function color(split){return split.sport?ui.sportByName(split.sport).color:'#9aa3b2'}
  function card(t){
    var total=T.totalTime(t),splits=T.splits(t);
    return'<article class="card tri-card"><div class="tri-head"><div><h3>'+ui.esc(T.title(t))+'</h3><p><b class="runner-tag '+ui.esc(t.wer)+'">'+ui.esc(t.wer)+'</b> · '+
      ui.fmtDate(t.datum,{day:'numeric',month:'long',year:'numeric'})+(t.name&&t.art==='Training'?' · Training':'')+'</p></div>'+
      '<div class="tri-total"><b>'+T.formatTime(total)+'</b><span>Gesamtzeit</span></div></div>'+
      '<div class="tri-bar" aria-hidden="true">'+splits.map(function(s){return'<i style="flex-grow:'+s.sec+';background:'+color(s)+'"></i>'}).join('')+'</div>'+
      '<table class="tri-splits"><thead class="sr"><tr><th>Abschnitt</th><th>Distanz</th><th>Tempo</th><th>Zeit</th></tr></thead><tbody>'+splits.map(function(s){
        return'<tr class="'+(s.sport?'':'change')+'"><td><i style="background:'+color(s)+'"></i>'+icon(s)+' '+s.label+'</td><td>'+(s.km?ui.km(s.km)+' km':'')+'</td><td>'+s.speed+'</td><td>'+T.formatTime(s.sec)+'</td></tr>';
      }).join('')+'</tbody></table><button type="button" class="tri-edit" data-id="'+ui.esc(t.id)+'">Bearbeiten</button></article>';
  }
  // list = triathlons of the chosen year and person
  function render(list,year){
    shown=list.slice().sort(function(a,b){return b.datum.localeCompare(a.datum)});
    $('tri-list').innerHTML=shown.slice(0,limit).map(card).join('');
    $('tri-empty').hidden=shown.length>0;
    $('tri-empty').textContent='Noch kein Triathlon in '+year+'. Auch Training aus zwei Disziplinen lässt sich hier zusammen eintragen, z. B. Rad und Lauf.';
    $('tri-more').hidden=shown.length<=limit;$('tri-more').textContent='Mehr anzeigen ('+(shown.length-limit)+')';
  }

  // ---------- form ----------
  function open(item,wer){
    // The id is fixed when the form opens: pressing save again after a lost connection updates the same entry.
    draft={item:item,id:item?item.id:'t-'+crypto.randomUUID(),wer:item?item.wer:wer,art:item?item.art:'Training'};
    $('tri-title').textContent=item?'Triathlon bearbeiten':'Triathlon eintragen';
    $('t-date').value=item?item.datum:ui.today();$('t-name').value=item?item.name:'';
    ['swim','bike','run'].forEach(function(k){$('t-'+k+'Km').value=item&&item[k+'Km']||''});
    ['swim','t1','bike','t2','run'].forEach(function(k){$('t-'+k+'Sec').value=item&&item[k+'Sec']?T.formatTime(item[k+'Sec']):''});
    $('btn-tri-delete').hidden=!item;
    draw();
    $('tri-overlay').classList.add('open');document.body.classList.add('no-scroll');$('tri-overlay').querySelector('.modal').scrollTop=0;
    $('btn-tri-save').focus({preventScroll:true});
  }
  function close(){if(!draft)return;$('tri-overlay').classList.remove('open');document.body.classList.remove('no-scroll');draft=null}
  function read(){
    var t={id:draft.id,datum:$('t-date').value,wer:draft.wer,art:draft.art,name:$('t-name').value.trim()};
    ['swim','bike','run'].forEach(function(k){var i=$('t-'+k+'Km');t[k+'Km']=i.validity.badInput?NaN:Number(i.value)});
    ['swim','t1','bike','t2','run'].forEach(function(k){t[k+'Sec']=T.parseTime($('t-'+k+'Sec').value)});
    return t;
  }
  function draw(){
    ui.pills('t-who',ui.people.map(function(p){return{value:p,label:p,cls:'p-'+p}}),draft.wer,'chip');
    ui.pills('t-art',[{value:'Training',label:'Training'},{value:'Wettkampf',label:'Wettkampf'}],draft.art,'chip');
    ui.pills('t-day',[{value:ui.today(),label:'Heute'},{value:ui.addDays(ui.today(),-1),label:'Gestern'}],$('t-date').value,'chip');
    ui.pills('t-format',T.FORMATS.map(function(f){return{value:f.name,label:f.name}}),null,'chip');
    drawTimes();
  }
  function drawTimes(){
    var t=read();
    ['swim','bike','run'].forEach(function(k){$('t-'+k+'Speed').textContent=T.speedText(k,t[k+'Km'],t[k+'Sec'])});
    $('t-total').textContent=T.formatTime(T.totalTime(t));
  }
  function finish(btn,data,message,date){
    ui.withBusy(btn,function(){return ui.post(data)}).then(function(ok){
      if(!ok)return;
      close();ui.showToast(message,'success');ui.stored(date);
    });
  }
  function save(){
    var t=read(),wrong=T.problem(t);
    if(wrong){ui.showToast(wrong,'warn');return}
    finish($('btn-tri-save'),{action:'saveTriathlon',triathlon:t},'Triathlon gespeichert!',t.datum);
  }
  function remove(){
    if(confirm('Triathlon mit allen Disziplinen wirklich löschen?'))
      finish($('btn-tri-delete'),{action:'deleteTriathlon',id:draft.id},'Triathlon gelöscht',draft.item.datum);
  }

  ui.onPill('t-who',function(v){draft.wer=v;draw()});
  ui.onPill('t-art',function(v){draft.art=v;draw()});
  ui.onPill('t-day',function(v){$('t-date').value=v;draw()});
  ui.onPill('t-format',function(v){
    var f=T.FORMATS.find(function(x){return x.name===v});
    ['swim','bike','run'].forEach(function(k){$('t-'+k+'Km').value=f[k+'Km']});
    drawTimes();
  });
  $('t-date').addEventListener('change',draw);
  $('tri-form').addEventListener('input',function(e){
    if(e.target.classList.contains('time'))e.target.value=T.typedTime(e.target.value);
    drawTimes();
  });
  $('tri-form').addEventListener('submit',function(e){e.preventDefault();save()});
  $('btn-tri-cancel').addEventListener('click',close);
  $('btn-tri-delete').addEventListener('click',remove);
  $('tri-overlay').addEventListener('click',function(e){if(e.target===this)close()});
  document.addEventListener('keydown',function(e){if(e.key==='Escape'&&draft)close()});
  $('tri-more').addEventListener('click',function(){limit+=20;$('tri-list').innerHTML=shown.slice(0,limit).map(card).join('');this.hidden=shown.length<=limit});
  $('tri-list').addEventListener('click',function(e){
    var b=e.target.closest('.tri-edit');
    if(b)open(shown.find(function(t){return t.id===b.dataset.id}));
  });
  return{render:render,open:open,close:close};
};
