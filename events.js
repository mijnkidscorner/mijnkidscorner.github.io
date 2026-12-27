// Eenmalige kids-events: een feestje, tandarts, schooluitstap of kamp. Ook deze gegevens staan enkel in de database.

let kidEvents = [];

async function loadEvents(){
  const { data, error } = await supa.from('kidscorner_events').select('*').order('date').order('start_time');
  if(error){ console.error(error); return; }
  kidEvents = data || [];
  refreshViews();
}

const eventsOn = key => kidEvents.filter(v => key >= v.date && key <= (v.end_date || v.date));

function eventLabel(v){
  const names = kids.filter(k => (v.kid_ids||[]).includes(k.id)).map(k => k.name).join(', ');
  return names ? `${names} - ${v.title}` : v.title;
}

function eventLines(list){
  return list.map(v => `<div class="hobline evline">${escapeHtml([eventLabel(v), hobbyTime(v)].filter(Boolean).join(' · '))}</div>`).join('');
}

// Blokken die je kan aantikken om het event aan te passen, in het dagpaneel en in de popup
function eventRows(list){
  return list.map(v => `<button type="button" class="hobinfo evrow" data-event="${escapeHtml(v.id)}"><b>${escapeHtml(eventLabel(v))}</b>
    ${[hobbyTime(v), v.end_date && v.end_date !== v.date ? `${showDate(v.date)} tot ${showDate(v.end_date)}` : '', v.note].filter(Boolean).map(t => `<span>${escapeHtml(t)}</span>`).join('')}
    <span class="evedit">aanpassen</span></button>`).join('');
}

function bindEventRows(sheetId, key){
  $(sheetId).querySelectorAll('[data-event]').forEach(b => b.addEventListener('click', ()=>{
    closeSheet(sheetId + 'Backdrop');
    openEventSheet(key, b.dataset.event);
  }));
}

function openEventSheet(key, id){
  const v = kidEvents.find(x => x.id === id) || { title:'', kid_ids:[], date:key };
  const chosen = new Set(v.kid_ids || []);
  $('eventSheet').innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>${id ? 'Kids-event aanpassen' : 'Kids-event toevoegen'}</h2>
    <p class="sub">bv. verjaardagsfeestje, tandarts of schooluitstap</p>
    <div class="field"><label for="evTitle">Wat</label><input type="text" id="evTitle" value="${escapeHtml(v.title)}"></div>
    <div class="field"><label>Voor wie</label><div class="people-grid" id="evKids">${kids.map(k=>`<button type="button" class="pchip ${chosen.has(k.id)?'active':''}" data-kid="${escapeHtml(k.id)}">${escapeHtml(k.name)}</button>`).join('')}</div></div>
    <div class="two">
      <div class="field"><label for="evDate">Dag</label><input type="date" id="evDate" value="${escapeHtml(v.date)}"></div>
      <div class="field"><label for="evEnd">Tot en met (optioneel)</label><input type="date" id="evEnd" value="${escapeHtml(v.end_date||'')}"></div>
    </div>
    <div class="two">
      <div class="field"><label for="evFrom">Van (uur)</label><input type="time" id="evFrom" value="${escapeHtml(v.start_time||'')}"></div>
      <div class="field"><label for="evTo">Tot (uur)</label><input type="time" id="evTo" value="${escapeHtml(v.end_time||'')}"></div>
    </div>
    <div class="field"><label for="evNote">Plaats of notitie</label><input type="text" id="evNote" placeholder="bv. cadeautje meenemen" value="${escapeHtml(v.note||'')}"></div>
    <div class="rowbtns"><button class="btn ghost" id="evClose">Sluiten</button><button class="btn primary" id="evSave">Opslaan</button></div>
    ${id ? '<div class="rowbtns"><button class="btn ghost" id="evDelete">Event verwijderen</button></div>' : ''}`;
  $('evKids').addEventListener('click', e=>{
    const k = e.target.dataset.kid;
    if(!k) return;
    if(chosen.has(k)) chosen.delete(k); else chosen.add(k);
    e.target.classList.toggle('active', chosen.has(k));
  });
  const finish = async (request, message) => {
    const { error } = await request;
    if(error){ toast('Opslaan mislukt.'); console.error(error); return; }
    toast(message);
    closeSheet('eventSheetBackdrop');
    loadEvents();
  };
  $('evClose').addEventListener('click', ()=>closeSheet('eventSheetBackdrop'));
  $('evSave').addEventListener('click', ()=>{
    const val = i => $(i).value.trim() || null;
    if(!val('evTitle')){ toast('Vul in wat er te doen is.'); return; }
    if(!val('evDate')){ toast('Kies een dag.'); return; }
    if(val('evEnd') && val('evEnd') < val('evDate')){ toast('De einddag komt voor de begindag.'); return; }
    const oneDay = !val('evEnd') || val('evEnd') === val('evDate');
    if(oneDay && val('evFrom') && val('evTo') && val('evFrom') >= val('evTo')){ toast('Het einduur moet na het beginuur komen.'); return; }
    finish(supa.from('kidscorner_events').upsert({ id: id || newId('e_'), title: val('evTitle'), kid_ids: [...chosen], date: val('evDate'),
      end_date: oneDay ? null : val('evEnd'), start_time: val('evFrom'), end_time: val('evTo'), note: val('evNote') }), 'Opgeslagen.');
  });
  if(id) armDelete($('evDelete'), 'Zeker? Tik nog eens', ()=>finish(supa.from('kidscorner_events').delete().eq('id', id), 'Verwijderd.'));
  openSheetEl('eventSheetBackdrop');
}
