// Eenmalige kids-events (een feestje, tandarts, schooluitstap) en kampen. Ook deze gegevens staan enkel in de database.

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
    ${[v.kind === 'kamp' ? 'Kamp' : '', hobbyTime(v), v.end_date && v.end_date !== v.date ? `${showDate(v.date)} tot ${showDate(v.end_date)}` : '', v.note].filter(Boolean).map(t => `<span>${escapeHtml(t)}</span>`).join('')}
    <span class="evedit">aanpassen</span></button>`).join('');
}

function bindEventRows(sheetId, key){
  $(sheetId).querySelectorAll('[data-event]').forEach(b => b.addEventListener('click', ()=>{
    closeSheet(sheetId + 'Backdrop');
    openEventSheet(key, b.dataset.event);
  }));
}

// Bovenaan het dagpaneel: eerst wat er die dag al is, daarna pas de keuze om iets toe te voegen
function dayOverview(key){
  const date = new Date(key+'T00:00:00');
  const vac = vacations[key], pk = pickups[key];
  const about = vac ? (vac.label || 'Vakantie') : (schedule[DAYKEYS[date.getDay()]] || '');
  const planned = (pk ? `<div class="current-assign">
      <div><div class="who"><span class="dot" style="background:${escapeHtml(pk.color||'#999')}"></span>${escapeHtml(pk.personName)} haalt af</div>
        ${pk.note ? `<div class="placeholder">${escapeHtml(pk.note)}</div>` : ''}</div>
      <button type="button" class="mini" data-clearpickup="1">verwijderen</button>
    </div>` : '') + eventRows(eventsOn(key)) + hobbyRows(hobbiesOn(key));
  return `<h2>${escapeHtml(date.toLocaleDateString('nl-BE',{weekday:'long',day:'numeric',month:'long'}))}</h2>
    <p class="sub">${escapeHtml(about)}${vac ? ' · <button type="button" class="mini" data-editvac="1">vrije dag aanpassen</button>' : ''}</p>
    <div class="dayplanned">${planned || '<p class="placeholder">Nog niets gepland op deze dag.</p>'}</div>
    <h3 class="addhead">Toevoegen</h3>`;
}

function bindOverview(sheetId, key){
  const on = (sel, fn) => { const b = $(sheetId).querySelector(sel); if(b) b.addEventListener('click', fn); };
  bindEventRows(sheetId, key);
  on('[data-clearpickup]', ()=>clearPickup(key));
  on('[data-editvac]', ()=>{ closeSheet(sheetId + 'Backdrop'); openVacationEdit(key, vacations[key]); });
}

// De drie keuzes om iets toe te voegen; ophaling is de standaard
const DAY_TABS = { pickup:'Ophaling', event:'Event', kamp:'Kamp' };

function dayTabs(active){
  return `<div class="viewToggle daytabs">${Object.entries(DAY_TABS).map(([t, name]) =>
    `<button type="button" class="toggleBtn ${t===active?'active':''}" data-tab="${t}">${name}</button>`).join('')}</div>`;
}

function bindDayTabs(sheetId, key){
  $(sheetId).querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', ()=>{
    if(b.classList.contains('active')) return;
    closeSheet(sheetId + 'Backdrop');
    if(b.dataset.tab === 'pickup') openDaySheet(key); else openEventSheet(key, null, b.dataset.tab);
  }));
}

function openEventSheet(key, id, kind){
  const v = kidEvents.find(x => x.id === id) || { title:'', kid_ids:[], date:key, kind };
  const camp = v.kind === 'kamp';
  const chosen = new Set(v.kid_ids || []);
  $('eventSheet').innerHTML = `
    <div class="closebar"><span></span></div>
    ${id ? `<h2>${camp ? 'Kamp aanpassen' : 'Event aanpassen'}</h2>` : dayOverview(key) + dayTabs(v.kind)}
    <div class="field"><label for="evTitle">${camp ? 'Welk kamp' : 'Wat'}</label><input type="text" id="evTitle" placeholder="${camp ? 'bv. sportkamp' : 'bv. verjaardagsfeestje, tandarts'}" value="${escapeHtml(v.title)}"></div>
    <div class="field"><label>Voor wie</label><div class="people-grid" id="evKids">${kids.map(k=>`<button type="button" class="pchip ${chosen.has(k.id)?'active':''}" data-kid="${escapeHtml(k.id)}">${escapeHtml(k.name)}</button>`).join('')}</div></div>
    <div class="two">
      <div class="field"><label for="evDate">${camp ? 'Eerste dag' : 'Dag'}</label><input type="date" id="evDate" value="${escapeHtml(v.date)}"></div>
      <div class="field"><label for="evEnd">${camp ? 'Laatste dag' : 'Tot en met (optioneel)'}</label><input type="date" id="evEnd" value="${escapeHtml(v.end_date||'')}"></div>
    </div>
    <div class="two">
      <div class="field"><label for="evFrom">Van (uur)</label><input type="time" id="evFrom" value="${escapeHtml(v.start_time||'')}"></div>
      <div class="field"><label for="evTo">Tot (uur)</label><input type="time" id="evTo" value="${escapeHtml(v.end_time||'')}"></div>
    </div>
    <div class="field"><label for="evNote">Plaats of notitie</label><input type="text" id="evNote" placeholder="${camp ? 'bv. sporthal, lunchpakket mee' : 'bv. cadeautje meenemen'}" value="${escapeHtml(v.note||'')}"></div>
    <div class="rowbtns"><button class="btn ghost" id="evClose">Sluiten</button><button class="btn primary" id="evSave">Opslaan</button></div>
    ${id ? '<div class="rowbtns"><button class="btn ghost" id="evDelete">Verwijderen</button></div>' : ''}`;
  if(!id){ bindOverview('eventSheet', key); bindDayTabs('eventSheet', key); }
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
    if(!val('evTitle')){ toast(camp ? 'Vul in welk kamp het is.' : 'Vul in wat er te doen is.'); return; }
    if(!val('evDate')){ toast('Kies een dag.'); return; }
    if(camp && !val('evEnd')){ toast('Kies de laatste dag van het kamp.'); return; }
    if(val('evEnd') && val('evEnd') < val('evDate')){ toast('De einddag komt voor de begindag.'); return; }
    const oneDay = !val('evEnd') || val('evEnd') === val('evDate');
    if((oneDay || camp) && val('evFrom') && val('evTo') && val('evFrom') >= val('evTo')){ toast('Het einduur moet na het beginuur komen.'); return; }
    finish(supa.from('kidscorner_events').upsert({ id: id || newId('e_'), kind: v.kind, title: val('evTitle'), kid_ids: [...chosen], date: val('evDate'),
      end_date: oneDay ? null : val('evEnd'), start_time: val('evFrom'), end_time: val('evTo'), note: val('evNote') }), 'Opgeslagen.');
  });
  if(id) armDelete($('evDelete'), 'Zeker? Tik nog eens', ()=>finish(supa.from('kidscorner_events').delete().eq('id', id), 'Verwijderd.'));
  openSheetEl('eventSheetBackdrop');
}
