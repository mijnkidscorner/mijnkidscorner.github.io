const PALETTE = ['#e8763c','#4a9b6e','#4a7bc9','#c45a9c','#c9a23a','#7a6ac9','#3fa0a0','#c9544a'];
const WEEKDAY_SHORT = ['zo','maa','din','woe','don','vrij','zat'];
const DEFAULT_SCHEDULE = { maa:'8u25 - 15u35', din:'8u25 - 15u35', woe:'8u25 - 12u00', don:'8u25 - 15u35', vrij:'8u25 - 15u35' };
const DAYKEYS = ['','maa','din','woe','don','vrij',''];

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2,'0');
const fmt = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

let supa = null;
let configured = false;
let people = [];
let pickups = {};
let vacations = {};
let schedule = { ...DEFAULT_SCHEDULE };
let currentView = 'year';
let yearWeek = null; // week die bovenaan stond toen je het jaaroverzicht verliet
// Het jaaroverzicht is één doorlopende lijst weken; onderaan komt er vanzelf een jaar bij.
const yearFrom = new Date().getFullYear() - 1;
let yearTo = yearFrom + 3;

function toast(msg){
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._h); toast._h = setTimeout(()=>t.classList.remove('show'), 2200);
}

function setStatus(msg){
  $('statusLine').textContent = msg;
}

// ---------- data layer (Supabase) ----------

async function loadPeople(){
  const { data, error } = await supa.from('kidscorner_people').select('*').order('name');
  if(error){ console.error(error); return; }
  people = data || [];
  renderLegend();
  refreshViews();
}
async function loadPickups(){
  const { data, error } = await supa.from('kidscorner_pickups').select('*');
  if(error){ console.error(error); return; }
  pickups = {};
  (data||[]).forEach(r => { pickups[r.date] = { personId:r.person_id, personName:r.person_name, color:r.color, note:r.note }; });
  refreshViews();
}
async function loadVacations(){
  const { data, error } = await supa.from('kidscorner_vacations').select('*');
  if(error){ console.error(error); return; }
  vacations = {};
  (data||[]).forEach(r => { vacations[r.date] = { label: r.label }; });
  refreshViews();
}
async function loadSchedule(){
  const { data, error } = await supa.from('kidscorner_settings').select('*').eq('key','schedule').maybeSingle();
  if(error){ console.error(error); return; }
  if(data && data.value) schedule = { ...DEFAULT_SCHEDULE, ...data.value };
  refreshViews();
}

function loadAll(){
  return Promise.all([loadPeople(), loadPickups(), loadVacations(), loadSchedule(), loadKids(), loadEvents(), loadNotes()]);
}

// De familiecode zit in de gedeelde link (#code=...) en wordt daarna op het toestel onthouden.
// De database geeft zonder juiste code niets terug.
function readCode(){
  const m = location.hash.match(/code=([^&]+)/);
  let code = null;
  if(m){ code = decodeURIComponent(m[1]).trim(); try{ localStorage.setItem('kidscorner-code', code); }catch(e){} }
  else { try{ code = localStorage.getItem('kidscorner-code'); }catch(e){} }
  return code;
}

function openCodeSheet(msg){
  $('codeSheet').innerHTML = `
    <h2>Familiecode</h2>
    <p class="sub">${escapeHtml(msg || 'Vul de code in die je van de familie kreeg. Dat is maar één keer nodig.')}</p>
    <form id="codeForm">
      <div class="field"><label for="codeInput">Code</label><input type="text" id="codeInput" autocomplete="off" autocapitalize="none" spellcheck="false"></div>
      <div class="rowbtns"><button class="btn primary" type="submit">Openen</button></div>
    </form>`;
  $('codeForm').addEventListener('submit', e=>{
    e.preventDefault();
    const code = $('codeInput').value.trim().toLowerCase();
    if(!code) return;
    try{ localStorage.setItem('kidscorner-code', code); }catch(e){}
    connect(code);
  });
  openSheetEl('codeSheetBackdrop');
}

async function connect(code){
  setStatus('Verbinden…');
  configured = false;
  supa = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY, {
    auth: { persistSession:false, autoRefreshToken:false },
    global: { headers: { 'x-family-code': code } }
  });
  const { data, error } = await supa.rpc('kidscorner_ok');
  if(error){ console.error(error); setStatus('Geen verbinding. Controleer je internet en open de app opnieuw.'); return; }
  if(!data){ setStatus('Code nodig om de kalender te openen.'); openCodeSheet('Deze code klopt niet. Probeer opnieuw.'); return; }
  configured = true;
  closeSheet('codeSheetBackdrop');
  setStatus('Gedeeld rooster: iedereen met de familielink kan ophalingen inplannen.');
  await loadAll();
}

// De adminpagina vraagt een eigen code. De database kijkt die na; de code zelf staat niet in deze bestanden.
let adminCode = null; // enkel in het geheugen; vervalt na tien minuten of als de app opnieuw geladen wordt

function lockAdmin(){
  adminCode = null;
  rrn = null;
  closeIdCard();
  if($('rrnForm')){ $('hobbySheet').innerHTML = ''; closeSheet('hobbySheetBackdrop'); }
  if(currentView==='admin') setView('year');
  if(currentView==='kids') renderKids();
}

function openAdminLock(then){
  if(!configured){ toast('Nog niet verbonden.'); return; }
  $('hobbySheet').innerHTML = `
    <h2>Admin</h2>
    <p class="sub" id="adminMsg">Vul de toegangscode in.</p>
    <form id="adminForm">
      <div class="field"><label for="adminCode">Toegangscode</label><input type="text" id="adminCode" class="pin" inputmode="numeric" autocomplete="off" maxlength="12"></div>
      <div class="rowbtns"><button type="button" class="btn ghost" id="adminCancel">Sluiten</button><button type="submit" class="btn primary">Openen</button></div>
    </form>`;
  $('adminCancel').addEventListener('click', ()=>closeSheet('hobbySheetBackdrop'));
  $('adminForm').addEventListener('submit', async e=>{
    e.preventDefault();
    const code = $('adminCode').value.trim();
    if(!code) return;
    const { data, error } = await supa.rpc('kidscorner_admin_ok', { code });
    if(error){ console.error(error); $('adminMsg').textContent = 'Geen verbinding. Probeer opnieuw.'; return; }
    if(data === null){ $('adminMsg').textContent = 'Te veel foute pogingen. Probeer over een uur opnieuw.'; return; }
    if(!data){ $('adminMsg').textContent = 'Deze code klopt niet. Probeer opnieuw.'; $('adminCode').value = ''; $('adminCode').focus(); return; }
    adminCode = code;
    setTimeout(lockAdmin, 10*60*1000);
    closeSheet('hobbySheetBackdrop');
    then();
  });
  openSheetEl('hobbySheetBackdrop');
  $('adminCode').focus();
}

async function initSupabase(){
  if(!window.SUPABASE_URL || window.SUPABASE_URL.startsWith('REPLACE_')){ setStatus('Nog niet gekoppeld aan een database.'); return; }
  const code = readCode();
  if(code) await connect(code);
  else { setStatus('Code nodig om de kalender te openen.'); openCodeSheet(); }

  // Wijzigingen van anderen ophalen: elke 30 s, en meteen als de app weer op het scherm komt.
  setInterval(()=>{ if(configured && !document.hidden) loadAll(); }, 30000);
  document.addEventListener('visibilitychange', ()=>{ if(configured && !document.hidden) loadAll(); });
}

// ---------- rendering ----------

function renderLegend(){
  const el = $('legend');
  if(!people.length){ el.innerHTML = '<span class="placeholder">Nog geen personen toegevoegd.</span>'; return; }
  el.innerHTML = people.map(p => `<span class="chip"><span class="dot" style="background:${p.color}"></span>${escapeHtml(p.name)}</span>`).join('');
}

// ISO-weeknummer van een maandag: de week hoort bij het jaar van haar donderdag.
function weekNumber(monday){
  const thu = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate()+3);
  return 1 + Math.floor(Math.round((thu - new Date(thu.getFullYear(), 0, 1)) / 864e5) / 7);
}

const shortMonth = d => d.toLocaleDateString('nl-BE',{month:'short'}).replace('.','');

function renderYearGrid(){
  const grid = $('yearGrid');
  const today = fmt(new Date());
  const d = new Date(yearFrom,0,1);
  d.setDate(d.getDate()-(d.getDay()+6)%7);
  const end = new Date(yearTo,11,31);

  let html = '<table class="yeartable"><thead><tr><th class="monthcell"><span class="wknum">wk</span></th>'
    + ['Maa','Din','Woe','Don','Vrij','Zat','Zon'].map(n=>`<th>${n}</th>`).join('') + '<th class="notecell">Opmerkingen</th></tr></thead><tbody>';

  while(d <= end){
    let cells = '';
    const monday = fmt(d);
    // Maand en jaar staan bij de eerste week die in de nieuwe maand begint, onder de doorgetrokken maandlijn.
    const newMonth = d.getDate() <= 7;
    const monthLabel = newMonth ? shortMonth(d) + '<br>' + d.getFullYear() : '';
    for(let i=0;i<7;i++){
      const key = fmt(d);
      const vac = vacations[key];
      const pk = pickups[key];
      let cls = 'ycell';
      let style = '';
      if(vac) cls += ' vac';
      else if(i > 4) cls += ' weekend';
      if(key === today) cls += ' today';
      else if(pk && !vac) style = ` style="background:${pk.color}22"`;
      if(d.getDate() <= 7) cls += ' mtop';
      if(d.getDate() === 1 && i > 0) cls += ' mleft';
      cells += `<td class="${cls}" data-date="${key}"${style}><span class="ynum">${d.getDate()}${d.getDate() === 1 ? ' ' + shortMonth(d) : ''}</span><span class="ydotrow">${pk ? `<span class="ydot" style="background:${pk.color}"></span>` : ''}${dayDots(eventsOn(key), hobbiesOn(key))}</span></td>`;
      d.setDate(d.getDate()+1);
    }
    html += `<tr data-week="${monday}"><td class="monthcell${newMonth ? ' mtop' : ''}">${monthLabel}<span class="wknum">${weekNumber(new Date(monday+'T00:00:00'))}</span></td>${cells}${noteCell(monday, newMonth ? 'mtop' : '')}</tr>`;
  }
  html += '</tbody></table>';
  if(html === renderYearGrid.last) return;
  renderYearGrid.last = html;
  // Rijen met hobby's zijn hoger: houd dezelfde week op dezelfde plaats, ook als er hobby's bijkomen.
  const top = grid.scrollTop, side = grid.scrollLeft;
  const week = grid.offsetParent && topWeek();
  const rowTop = () => { const r = grid.querySelector(`tr[data-week="${fmt(week)}"]`); return r ? r.getBoundingClientRect().top : null; };
  const before = week ? rowTop() : null;
  grid.innerHTML = html;
  grid.scrollTop = top;
  grid.scrollLeft = side;
  const after = week ? rowTop() : null;
  if(before !== null && after !== null) grid.scrollTop += after - before;
}

function onYearClick(e){
  const note = e.target.closest('td.notecell');
  if(note){ if(phoneNotes.matches) openNotePopup(note.dataset.note); else if(!e.target.closest('textarea')) editNote(note); return; }
  const left = e.target.closest('td.monthcell');
  if(left){ if(phoneNotes.matches) openNotePopup(left.parentNode.dataset.week); return; }
  const td = e.target.closest('td.ycell');
  if(!td) return;
  const key = td.getAttribute('data-date');
  if(e.target.closest('.yhobs')){ openHobbyInfo(key); return; }
  openDaySheet(key);
}

// Zet de week van deze datum bovenaan in het jaaroverzicht.
function scrollYearTo(date){
  const grid = $('yearGrid');
  const td = grid.querySelector(`td[data-date="${fmt(date)}"]`);
  if(!td) return;
  grid.scrollTop += td.parentElement.getBoundingClientRect().top - grid.getBoundingClientRect().top - grid.querySelector('thead').offsetHeight;
  updateYearLabel();
}

function topWeek(){
  const grid = $('yearGrid');
  const edge = grid.getBoundingClientRect().top + (grid.querySelector('thead') ? grid.querySelector('thead').offsetHeight : 0) + 4;
  const row = [...grid.querySelectorAll('tr[data-week]')].find(r => r.getBoundingClientRect().bottom > edge);
  return row ? new Date(row.getAttribute('data-week')+'T00:00:00') : null;
}

function updateYearLabel(){
  const d = topWeek();
  if(!d) return;
  d.setDate(d.getDate()+6);
  $('monthLabel').textContent = d.toLocaleDateString('nl-BE',{month:'long',year:'numeric'});
}

function onYearScroll(){
  $('yearGrid').classList.toggle('swiped', $('yearGrid').scrollLeft > 60);
  if(currentView !== 'year' || onYearScroll.busy) return;
  onYearScroll.busy = true;
  requestAnimationFrame(()=>{
    onYearScroll.busy = false;
    const grid = $('yearGrid');
    if(!editingNote && yearTo < yearFrom + 15 && grid.scrollTop + grid.clientHeight > grid.scrollHeight - 1200){ yearTo++; renderYearGrid(); }
    updateYearLabel();
  });
}

function goToday(){
  const now = new Date();
  if(currentView==='week'){ weekStart = mondayOf(now); renderWeek(); }
  else scrollYearTo(now);
}

function setView(v){
  if(v === currentView) return;
  if(currentView==='year') yearWeek = topWeek();
  currentView = v;
  for(const [name, btn, el] of [['week','viewWeekBtn','weekView'],['year','viewYearBtn','yearGrid'],['kids','viewKidsBtn','kidsView'],['admin','viewAdminBtn','adminView']]){
    $(btn).classList.toggle('active', v===name);
    $(el).classList.toggle('hidden', v!==name);
  }
  document.querySelector('.monthnav').classList.toggle('hidden', v==='kids' || v==='admin');
  $('prevWeek').classList.toggle('hidden', v!=='week');
  $('nextWeek').classList.toggle('hidden', v!=='week');
  $('btnToday').classList.remove('hidden');
  if(v==='kids') renderKids();
  if(v==='week') goToday();
  if(v==='year'){ renderYearGrid(); scrollYearTo(yearWeek || new Date()); }
}

function refreshViews(){
  if(currentView==='kids') renderKids();
  if(currentView==='week') renderWeek();
  if(currentView==='year' && !editingNote) renderYearGrid();
}

// ---------- day booking sheet ----------

function closeSheet(id){ $(id).classList.add('hidden'); }
function openSheetEl(id){ $(id).classList.remove('hidden'); }

function openDaySheet(key){ if(!configured){ toast('Nog niet verbonden.'); return; }
  const pk = pickups[key];
  const sheet = $('daySheet');
  sheet.innerHTML = `
    <div class="closebar"><span></span></div>
    ${dayOverview(key)}
    ${dayTabs('pickup')}
    <div class="field">
      <label>Wie haalt af?</label>
      <div class="people-grid" id="peoplePickGrid"></div>
    </div>
    <div class="field">
      <label>Of andere naam</label>
      <input type="text" id="customName" placeholder="Naam invullen…">
    </div>
    <div class="field">
      <label>Notitie (optioneel)</label>
      <textarea id="dayNote" placeholder="bv. iets vroeger ophalen">${escapeHtml(pk && pk.note || '')}</textarea>
    </div>
    <div class="field">
      <label><input type="checkbox" id="repeatCheck" style="width:auto;margin-right:6px;vertical-align:middle"> Elke week herhalen tot</label>
      <input type="date" id="repeatUntil">
    </div>
    <div class="rowbtns">
      <button class="btn ghost" id="btnCancelDay">Sluiten</button>
      <button class="btn primary" id="btnSaveCustom">Opslaan</button>
    </div>
  `;

  const grid = $('peoplePickGrid');
  grid.innerHTML = people.map(p =>
    `<button type="button" class="pchip ${pk && pk.personId===p.id ? 'active':''}" data-pid="${p.id}" style="${pk && pk.personId===p.id ? `background:${p.color};border-color:${p.color}`:''}">${escapeHtml(p.name)}</button>`
  ).join('') || '<span class="placeholder">Voeg eerst personen toe via Admin.</span>';

  grid.querySelectorAll('.pchip').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      const pid = btn.getAttribute('data-pid');
      const person = people.find(p=>p.id===pid);
      savePickup(key, { personId: person.id, personName: person.name, color: person.color, note: $('dayNote').value.trim() }, $('repeatCheck').checked ? $('repeatUntil').value : null);
    });
  });

  bindOverview('daySheet', key);
  bindDayTabs('daySheet', key);
  $('btnCancelDay').addEventListener('click', ()=>closeSheet('daySheetBackdrop'));
  $('btnSaveCustom').addEventListener('click', ()=>{
    const name = $('customName').value.trim();
    const note = $('dayNote').value.trim();
    const repeat = $('repeatCheck').checked;
    const until = $('repeatUntil').value;
    if(!name && !note){ toast('Kies een naam of vul een notitie in.'); return; }
    if(name) savePickup(key, { personId:null, personName:name, color:'#9a8f80', note }, repeat ? until : null);
    else if(note) savePickup(key, { ...(pickups[key] || {personId:null,personName:'(geen naam)',color:'#9a8f80'}), note });
  });

  openSheetEl('daySheetBackdrop');
}

async function savePickup(key, data, repeatUntil){
  if(!configured){ toast('Nog niet gekoppeld aan een database.'); return; }
  const row = { date:key, person_id:data.personId, person_name:data.personName, color:data.color, note:data.note, updated_at:new Date().toISOString() };
  const { error } = await supa.from('kidscorner_pickups').upsert(row);
  if(error){ toast('Opslaan mislukt.'); console.error(error); return; }
  if(repeatUntil){
    const start = new Date(key+'T00:00:00');
    const end = new Date(repeatUntil+'T00:00:00');
    let d = new Date(start); d.setDate(d.getDate()+7);
    let count = 0;
    while(d <= end && count < 45){
      const k = fmt(d);
      const { error: e2 } = await supa.from('kidscorner_pickups').upsert({ date:k, person_id:data.personId, person_name:data.personName, color:data.color, note:data.note, updated_at:new Date().toISOString() });
      if(e2){ toast('Niet alle weken opgeslagen.'); console.error(e2); loadPickups(); return; }
      d.setDate(d.getDate()+7); count++;
    }
  }
  toast('Opgeslagen.');
  closeSheet('daySheetBackdrop');
  loadPickups();
}

async function clearPickup(key){
  if(!configured) return;
  const { error } = await supa.from('kidscorner_pickups').delete().eq('date', key);
  if(error){ toast('Verwijderen mislukt.'); return; }
  toast('Verwijderd.');
  closeSheet('daySheetBackdrop');
  closeSheet('eventSheetBackdrop');
  loadPickups();
}

// ---------- people management ----------

function openPeopleSheet(){ if(!configured){ toast('Nog niet verbonden.'); return; } renderPeopleSheet(); openSheetEl('peopleSheetBackdrop'); }

function renderPeopleSheet(){
  $('peopleSheet').innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>Personen beheren</h2>
    <p class="sub">Wie kan ophalen. Tik op een naam om die aan te passen of te verwijderen.</p>
    ${people.length ? people.map(p => `<button type="button" class="people-manage-row" data-pid="${escapeHtml(p.id)}">
      <span class="dot" style="background:${escapeHtml(p.color)};width:18px;height:18px"></span>
      <span class="pname">${escapeHtml(p.name)}</span><span class="mini">aanpassen</span></button>`).join('') : '<div class="empty">Nog geen personen.</div>'}
    <button type="button" class="btn ghost addkid" id="btnAddPerson">+ Persoon toevoegen</button>
    <div class="rowbtns"><button type="button" class="btn ghost" id="btnClosePeople">Sluiten</button></div>`;
  $('peopleSheet').querySelectorAll('[data-pid]').forEach(b => b.addEventListener('click', ()=>renderPersonForm(b.dataset.pid)));
  $('btnAddPerson').addEventListener('click', ()=>renderPersonForm(null));
  $('btnClosePeople').addEventListener('click', ()=>closeSheet('peopleSheetBackdrop'));
}

function renderPersonForm(id){
  const p = people.find(x => x.id === id) || { name:'', color: PALETTE.find(c => !people.some(x => x.color === c)) || PALETTE[0] };
  let color = p.color;
  $('peopleSheet').innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>${id ? 'Persoon aanpassen' : 'Persoon toevoegen'}</h2>
    <p class="sub">${id ? 'Een nieuwe naam of kleur geldt ook voor de ophalingen die al gepland zijn.' : 'Wie kan ophalen.'}</p>
    <div class="field"><label for="personName">Naam</label><input type="text" id="personName" maxlength="40" value="${escapeHtml(p.name)}"></div>
    <div class="field"><label>Kleur</label><div class="swatches" id="personSwatches">${PALETTE.map(c => `<button type="button" class="swatch" data-color="${c}" aria-label="Kleur ${c}" style="background:${c}"></button>`).join('')}
      <label class="owncolor">Eigen kleur <input type="color" id="personColor" value="${escapeHtml(color)}"></label></div></div>
    <div class="rowbtns"><button type="button" class="btn ghost" id="personBack">Terug</button><button type="button" class="btn primary" id="personSave">Opslaan</button></div>
    ${id ? '<div class="rowbtns"><button type="button" class="btn ghost" id="personDelete">Persoon verwijderen</button></div>' : ''}`;
  const show = () => {
    $('personSwatches').querySelectorAll('.swatch').forEach(s => s.classList.toggle('sel', s.dataset.color === color));
    $('personColor').value = color;
  };
  show();
  $('personSwatches').addEventListener('click', e=>{ const c = e.target.dataset.color; if(c){ color = c; show(); } });
  $('personColor').addEventListener('input', e=>{ color = e.target.value; show(); });
  $('personBack').addEventListener('click', renderPeopleSheet);

  const finish = async (request, message) => {
    const { error } = await request;
    if(error){ console.error(error); toast('Opslaan mislukt.'); return; }
    toast(message);
    await Promise.all([loadPeople(), loadPickups()]);
    renderPeopleSheet();
  };
  $('personSave').addEventListener('click', ()=>{
    const name = $('personName').value.trim();
    if(!name){ toast('Vul een naam in.'); return; }
    if(people.some(x => x.id !== id && x.name.toLowerCase() === name.toLowerCase())){ toast('Die naam bestaat al.'); return; }
    if(!id){ finish(supa.from('kidscorner_people').insert({ id: newId('p_'), name, color }), 'Toegevoegd.'); return; }
    // Naam en kleur staan ook bij elke geplande ophaling; die gaan mee.
    const save = async () => {
      const r = await supa.from('kidscorner_people').update({ name, color }).eq('id', id);
      return r.error ? r : supa.from('kidscorner_pickups').update({ person_name: name, color }).eq('person_id', id);
    };
    finish(save(), 'Opgeslagen.');
  });
  if(id) armDelete($('personDelete'), 'Zeker? Geplande ophalingen blijven staan', ()=>finish(supa.from('kidscorner_people').delete().eq('id', id), 'Verwijderd.'));
}

// ---------- vacation management ----------

function openVacationSheet(){ if(!configured){ toast('Nog niet verbonden.'); return; }
  const sheet = $('vacationSheet');
  sheet.innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>Vakantie / vrije dagen plannen</h2>
    <p class="sub">Markeer een periode als schoolvrij. Je kan op die dagen nog altijd een ophaling inboeken.</p>
    <div class="field"><label>Van</label><input type="date" id="vacFrom"></div>
    <div class="field"><label>Tot en met</label><input type="date" id="vacTo"></div>
    <div class="field"><label>Label</label><input type="text" id="vacLabel" placeholder="bv. Herfstvakantie"></div>
    <div class="rowbtns">
      <button class="btn ghost" id="btnCloseVac">Sluiten</button>
      <button class="btn primary" id="btnSaveVac">Markeren</button>
    </div>
  `;
  $('btnCloseVac').addEventListener('click', ()=>closeSheet('vacationSheetBackdrop'));
  $('btnSaveVac').addEventListener('click', async ()=>{
    const from = $('vacFrom').value, to = $('vacTo').value, label = $('vacLabel').value.trim() || 'Vakantie';
    if(!from || !to){ toast('Kies een start- en einddatum.'); return; }
    let d = new Date(from+'T00:00:00'); const end = new Date(to+'T00:00:00');
    let count = 0;
    while(d <= end && count < 120){
      const k = fmt(d);
      { const { error } = await supa.from('kidscorner_vacations').upsert({ date:k, label }); if(error){ toast('Opslaan mislukt.'); console.error(error); return; } }
      d.setDate(d.getDate()+1); count++;
    }
    toast('Periode gemarkeerd.');
    closeSheet('vacationSheetBackdrop');
    loadVacations();
  });
  openSheetEl('vacationSheetBackdrop');
}

function openVacationEdit(key, vac){ if(!configured){ toast('Nog niet verbonden.'); return; }
  const sheet = $('vacationSheet');
  const date = new Date(key+'T00:00:00');
  sheet.innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>${escapeHtml(date.toLocaleDateString('nl-BE',{weekday:'long',day:'numeric',month:'long'}))}</h2>
    <p class="sub">Dit is gemarkeerd als vrije dag.</p>
    <div class="field"><label>Label</label><input type="text" id="vacEditLabel" value="${escapeHtml(vac.label||'')}"></div>
    <div class="rowbtns">
      <button class="btn danger" id="btnUnmarkVac">Niet meer vrij</button>
      <button class="btn primary" id="btnSaveVacEdit">Opslaan</button>
    </div>
    <div class="rowbtns">
      <button class="btn ghost" id="btnCloseVacEdit">Sluiten</button>
    </div>
  `;
  $('btnCloseVacEdit').addEventListener('click', ()=>closeSheet('vacationSheetBackdrop'));
  $('btnUnmarkVac').addEventListener('click', async ()=>{
    { const { error } = await supa.from('kidscorner_vacations').delete().eq('date', key); if(error){ toast('Opslaan mislukt.'); console.error(error); return; } }
    toast('Verwijderd.'); closeSheet('vacationSheetBackdrop'); loadVacations();
  });
  $('btnSaveVacEdit').addEventListener('click', async ()=>{
    const label = $('vacEditLabel').value.trim() || 'Vakantie';
    { const { error } = await supa.from('kidscorner_vacations').upsert({ date:key, label }); if(error){ toast('Opslaan mislukt.'); console.error(error); return; } }
    toast('Opgeslagen.'); closeSheet('vacationSheetBackdrop'); loadVacations();
  });
  openSheetEl('vacationSheetBackdrop');
}

// ---------- schedule ----------

function openScheduleSheet(){ if(!configured){ toast('Nog niet verbonden.'); return; }
  const sheet = $('scheduleSheet');
  const labels = { maa:'Maandag', din:'Dinsdag', woe:'Woensdag', don:'Donderdag', vrij:'Vrijdag' };
  sheet.innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>Lesuren per dag</h2>
    <p class="sub">Dit tijdstip wordt getoond bij elke schooldag.</p>
    ${Object.keys(labels).map(k => `<div class="field"><label>${labels[k]}</label><input type="text" id="sched_${k}" value="${escapeHtml(schedule[k]||'')}"></div>`).join('')}
    <div class="rowbtns">
      <button class="btn ghost" id="btnCloseSched">Sluiten</button>
      <button class="btn primary" id="btnSaveSched">Opslaan</button>
    </div>
  `;
  $('btnCloseSched').addEventListener('click', ()=>closeSheet('scheduleSheetBackdrop'));
  $('btnSaveSched').addEventListener('click', async ()=>{
    const next = {};
    Object.keys(labels).forEach(k => next[k] = $('sched_'+k).value.trim());
    { const { error } = await supa.from('kidscorner_settings').upsert({ key:'schedule', value: next }); if(error){ toast('Opslaan mislukt.'); console.error(error); return; } }
    toast('Opgeslagen.'); closeSheet('scheduleSheetBackdrop'); loadSchedule();
  });
  openSheetEl('scheduleSheetBackdrop');
}

// ---------- init ----------

$('prevWeek').addEventListener('click', ()=>stepWeek(-1));
$('nextWeek').addEventListener('click', ()=>stepWeek(1));
$('weekView').addEventListener('click', e=>{ const b = e.target.closest('.wday'); if(b) openDaySheet(b.dataset.date); });
window.addEventListener('resize', ()=>{ if(currentView==='week') fitWeek(); });
$('btnToday').addEventListener('click', goToday);
$('yearGrid').addEventListener('click', onYearClick);
$('yearGrid').addEventListener('scroll', onYearScroll, { passive:true });
$('viewWeekBtn').addEventListener('click', ()=>{ if(currentView==='week') goToday(); else setView('week'); });
$('viewYearBtn').addEventListener('click', ()=>setView('year'));
$('viewKidsBtn').addEventListener('click', ()=>setView('kids'));
// Nog eens op Admin tikken brengt je terug naar de kalender.
$('viewAdminBtn').addEventListener('click', ()=>{ if(currentView==='admin') setView('year'); else if(adminCode) setView('admin'); else openAdminLock(()=>setView('admin')); });
$('kidsView').addEventListener('click', onKidsClick);
$('btnPeople').addEventListener('click', openPeopleSheet);
$('btnVacation').addEventListener('click', openVacationSheet);
$('btnSchedule').addEventListener('click', openScheduleSheet);
['daySheetBackdrop','peopleSheetBackdrop','vacationSheetBackdrop','scheduleSheetBackdrop','kidSheetBackdrop','hobbySheetBackdrop','eventSheetBackdrop'].forEach(id=>{
  $(id).addEventListener('click', (e)=>{ if(e.target.id===id) closeSheet(id); });
});

renderYearGrid();
renderLegend();
goToday();
initSupabase();
