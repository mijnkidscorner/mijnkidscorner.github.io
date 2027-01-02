// Gezinsleden en hun hobby's. Alle gegevens staan in de database, achter de familiecode; nooit in deze code.

let kids = [];
let hobbies = [];
let photos = {}; // kind-id -> { version, data }
const HOBBY_DAYS = ['','ma','di','wo','do','vr','za','zo'];

async function loadKids(){
  const [k, h] = await Promise.all([
    supa.from('kidscorner_kids').select('*').order('sort').order('name'),
    supa.from('kidscorner_hobbies').select('*').order('start_time')
  ]);
  if(k.error || h.error){ console.error(k.error || h.error); return; }
  kids = k.data || [];
  hobbies = h.data || [];
  renderLegend();
  refreshViews();
  await loadPhotos();
}

// Foto's staan in een eigen tabel, zodat het verversen om de 30 s alleen nieuwe foto's ophaalt.
async function loadPhotos(){
  const { data, error } = await supa.from('kidscorner_photos').select('kid_id,version');
  if(error){ console.error(error); return; }
  const known = Object.fromEntries(data.map(p => [p.kid_id, p.version]));
  const changed = data.filter(p => !photos[p.kid_id] || photos[p.kid_id].version !== p.version).map(p => p.kid_id);
  const gone = Object.keys(photos).filter(id => !(id in known));
  if(!changed.length && !gone.length) return;
  gone.forEach(id => delete photos[id]);
  if(changed.length){
    const r = await supa.from('kidscorner_photos').select('*').in('kid_id', changed);
    if(r.error){ console.error(r.error); return; }
    r.data.forEach(p => { photos[p.kid_id] = { version: p.version, data: p.data }; });
  }
  refreshViews();
}

// Bijsnijden tot een vierkant van 480 px. De nieuwe JPEG bevat geen locatie of andere gegevens van de telefoon.
async function shrinkPhoto(file){
  const url = URL.createObjectURL(file);
  try{
    const img = new Image();
    img.src = url;
    await img.decode();
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const c = document.createElement('canvas');
    c.width = c.height = 480;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 480, 480);
    g.drawImage(img, (img.naturalWidth-side)/2, (img.naturalHeight-side)/2, side, side, 0, 0, 480, 480);
    return c.toDataURL('image/jpeg', .82);
  } finally { URL.revokeObjectURL(url); }
}

function avatarInner(name, data){
  return data && data.startsWith('data:image/jpeg;base64,') ? `<img src="${escapeHtml(data)}" alt="">` : escapeHtml((name||'?').charAt(0));
}

const kidById = id => kids.find(k => k.id === id);
const showTime = t => t ? t.slice(0,5).replace(':','u') : '';
const showDate = s => new Date(s+'T00:00:00').toLocaleDateString('nl-BE',{day:'numeric',month:'short',year:'numeric'});

function hobbyTime(h){
  return h.start_time && h.end_time ? `${showTime(h.start_time)} - ${showTime(h.end_time)}` : showTime(h.start_time);
}

function hobbiesOn(key){
  if(!hobbies.length) return [];
  const dow = new Date(key+'T00:00:00').getDay() || 7;
  return hobbies.filter(h => (h.days||[]).includes(dow)
    && (!h.from_date || key >= h.from_date) && (!h.to_date || key <= h.to_date)
    && (h.in_vacation || !vacations[key]) && kidById(h.kid_id));
}

const hobbyLabel = h => `${kidById(h.kid_id).name} - ${h.name}`;

// Een grijs bolletje per hobby en een donkerder bolletje per event. Het tikvlak is groter dan de bolletjes zelf.
function dayDots(events, hobs){
  if(!events.length && !hobs.length) return '';
  return `<span class="yhobs">${'<span class="yhob yev"></span>'.repeat(events.length)}${'<span class="yhob"></span>'.repeat(hobs.length)}</span>`;
}

const hobbyDays = h => (h.days||[]).slice().sort((a,b)=>a-b).map(d => HOBBY_DAYS[d]).join(', ');

function hobbyPeriod(h){
  if(h.from_date && h.to_date) return `${showDate(h.from_date)} tot ${showDate(h.to_date)}`;
  return h.from_date ? `vanaf ${showDate(h.from_date)}` : h.to_date ? `tot ${showDate(h.to_date)}` : '';
}

function hobbyRows(list){
  return list.map(h => `<div class="hobinfo"><b>${escapeHtml(hobbyLabel(h))}</b>
    ${[hobbyTime(h), hobbyDays(h) && 'Elke ' + hobbyDays(h), hobbyPeriod(h), h.note].filter(Boolean).map(t => `<span>${escapeHtml(t)}</span>`).join('')}</div>`).join('');
}

// Popup met de events en hobby's van een dag
function openHobbyInfo(key){
  const date = new Date(key+'T00:00:00').toLocaleDateString('nl-BE',{weekday:'long',day:'numeric',month:'long'});
  $('hobbySheet').innerHTML = `
    <h2>${escapeHtml(date)}</h2>
    ${eventRows(eventsOn(key))}${hobbyRows(hobbiesOn(key))}
    <div class="rowbtns">
      <button type="button" class="btn ghost" id="hobbyInfoClose">Sluiten</button>
      <button type="button" class="btn primary" id="hobbyInfoPlan">Ophaling inplannen</button>
    </div>`;
  bindEventRows('hobbySheet', key);
  $('hobbyInfoClose').addEventListener('click', ()=>closeSheet('hobbySheetBackdrop'));
  $('hobbyInfoPlan').addEventListener('click', ()=>{ closeSheet('hobbySheetBackdrop'); openDaySheet(key); });
  openSheetEl('hobbySheetBackdrop');
}

// ---------- pagina ----------

function kidAge(birthdate){
  const b = new Date(birthdate+'T00:00:00'), n = new Date();
  return n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
}

function renderKids(){
  const el = $('kidsView');
  const top = el.scrollTop;
  el.innerHTML = kids.map(k => {
    const facts = [k.birthdate ? `${kidAge(k.birthdate)} jaar (${showDate(k.birthdate)})` : '', k.class].filter(Boolean).join(' · ');
    const own = hobbies.filter(h => h.kid_id === k.id);
    return `<section class="kidcard" style="border-left-color:${escapeHtml(k.color)}">
      <div class="kidhead">
        <button type="button" class="kidavatar" data-kid="${escapeHtml(k.id)}" aria-label="Foto van ${escapeHtml(k.name)}" style="background:${escapeHtml(k.color)}">${avatarInner(k.name, photos[k.id] && photos[k.id].data)}</button>
        <div class="kidname"><h2>${escapeHtml(k.name)}</h2>${facts ? `<p class="sub">${escapeHtml(facts)}</p>` : ''}</div>
        <button type="button" class="mini" data-kid="${escapeHtml(k.id)}">aanpassen</button>
      </div>
      ${k.info ? `<p class="kidinfo">${escapeHtml(k.info)}</p>` : ''}
      ${own.map(h => {
        const days = hobbyDays(h), period = hobbyPeriod(h);
        return `<button type="button" class="hobrow" data-hobby="${escapeHtml(h.id)}" data-of="${escapeHtml(k.id)}">
          <b>${escapeHtml(h.name)}</b><span>${escapeHtml([days, hobbyTime(h)].filter(Boolean).join(' · '))}</span>
          ${period ? `<span>${escapeHtml(period)}</span>` : ''}${h.note ? `<span>${escapeHtml(h.note)}</span>` : ''}</button>`;
      }).join('')}
      ${rrnButton(k.id)}
      <button type="button" class="btn ghost addhob" data-idcard="${escapeHtml(k.id)}">🪪 Identiteitskaart</button>
      <button type="button" class="btn ghost addhob" data-addhobby="${escapeHtml(k.id)}">+ Hobby toevoegen</button>
    </section>`;
  }).join('') + `<button type="button" class="btn ghost addkid" data-addkid="1">+ Persoon toevoegen</button>`;
  el.scrollTop = top;
}

function onKidsClick(e){
  const b = e.target.closest('button');
  if(!b) return;
  if(!configured){ toast('Nog niet verbonden.'); return; }
  if(b.dataset.addkid) openKidSheet(null);
  else if(b.dataset.kid) openKidSheet(b.dataset.kid);
  else if(b.dataset.idcard) openIdCard(b.dataset.idcard);
  else if(b.dataset.rrn) copyRrn(b.dataset.rrn);
  else if(b.dataset.rrnedit) editRrn(b.dataset.rrnedit);
  else if(b.dataset.addhobby) openHobbySheet(b.dataset.addhobby, null);
  else if(b.dataset.hobby) openHobbySheet(b.dataset.of, b.dataset.hobby);
}

const newId = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2,6);

// Wissen vraagt een tweede tik
function armDelete(btn, question, action){
  btn.addEventListener('click', ()=>{
    if(btn.dataset.sure){ action(); return; }
    btn.dataset.sure = '1';
    btn.textContent = question;
  });
}

async function finishKid(request, message){
  const { error } = await request;
  if(error){ toast('Opslaan mislukt.'); console.error(error); return; }
  toast(message);
  closeSheet('kidSheetBackdrop');
  loadKids();
}

function openKidSheet(id){
  const k = kidById(id) || { name:'', color: PALETTE[(kids.length*3+2) % PALETTE.length] };
  let color = k.color;
  const oldPhoto = (id && photos[id] && photos[id].data) || null;
  let photo = oldPhoto;
  $('kidSheet').innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>${id ? escapeHtml(k.name) : 'Persoon toevoegen'}</h2>
    <p class="sub">Zichtbaar voor iedereen met de familiecode.</p>
    <div class="photorow">
      <span class="kidavatar big" id="kidPhoto"></span>
      <div><label class="btn ghost photobtn" for="kidPhotoFile" id="kidPhotoLabel"></label>
        <button type="button" class="mini" id="kidPhotoRemove">foto wissen</button></div>
      <input type="file" id="kidPhotoFile" accept="image/*">
    </div>
    <div class="field"><label for="kidName">Naam</label><input type="text" id="kidName" value="${escapeHtml(k.name)}"></div>
    <div class="field"><label for="kidBirth">Geboortedatum</label><input type="date" id="kidBirth" value="${escapeHtml(k.birthdate||'')}"></div>
    <div class="field"><label for="kidClass">Klas of werk</label><input type="text" id="kidClass" value="${escapeHtml(k.class||'')}"></div>
    <div class="field"><label for="kidInfo">Goed om te weten</label><textarea id="kidInfo" rows="4" placeholder="bv. allergieën, dokter, wat mee moet">${escapeHtml(k.info||'')}</textarea></div>
    <div class="field"><label>Kleur</label><div class="swatches" id="kidSwatches">${PALETTE.map(c=>`<span class="swatch ${c===color?'sel':''}" data-color="${c}" style="background:${c}"></span>`).join('')}</div></div>
    <div class="rowbtns"><button class="btn ghost" id="kidClose">Sluiten</button><button class="btn primary" id="kidSave">Opslaan</button></div>
    ${id ? '<div class="rowbtns"><button class="btn ghost" id="kidDelete">Persoon verwijderen</button></div>' : ''}`;
  const showPhoto = () => {
    $('kidPhoto').innerHTML = avatarInner(k.name, photo);
    $('kidPhoto').style.background = color;
    $('kidPhotoLabel').textContent = photo ? '📷 Andere foto' : '📷 Foto toevoegen';
    $('kidPhotoRemove').classList.toggle('hidden', !photo);
  };
  showPhoto();
  $('kidPhotoFile').addEventListener('change', async e=>{
    const file = e.target.files[0];
    if(!file) return;
    try{ photo = await shrinkPhoto(file); showPhoto(); }
    catch(err){ console.error(err); toast('Deze foto kan niet geopend worden. Kies een andere.'); }
    e.target.value = '';
  });
  $('kidPhotoRemove').addEventListener('click', ()=>{ photo = null; showPhoto(); });
  $('kidSwatches').addEventListener('click', e=>{
    const c = e.target.getAttribute('data-color');
    if(!c) return;
    color = c;
    $('kidPhoto').style.background = c;
    $('kidSwatches').querySelectorAll('.swatch').forEach(s=>s.classList.toggle('sel', s===e.target));
  });
  $('kidClose').addEventListener('click', ()=>closeSheet('kidSheetBackdrop'));
  $('kidSave').addEventListener('click', ()=>{
    const name = $('kidName').value.trim();
    if(!name){ toast('Vul een naam in.'); return; }
    const kidId = id || newId('k_');
    const saveKid = async () => {
      const r = await supa.from('kidscorner_kids').upsert({ id: kidId, name, color, sort: id ? k.sort : kids.length + 1,
      birthdate: $('kidBirth').value || null, class: $('kidClass').value.trim() || null, info: $('kidInfo').value.trim() || null });
      if(r.error || photo === oldPhoto) return r;
      const table = supa.from('kidscorner_photos');
      return photo ? table.upsert({ kid_id: kidId, data: photo, version: newId('') }) : table.delete().eq('kid_id', kidId);
    };
    finishKid(saveKid(), 'Opgeslagen.');
  });
  if(id) armDelete($('kidDelete'), "Zeker? Ook de hobby's worden gewist", ()=>finishKid(supa.from('kidscorner_kids').delete().eq('id', id), 'Verwijderd.'));
  openSheetEl('kidSheetBackdrop');
}

function openHobbySheet(kidId, id){
  const now = new Date();
  const yearEnd = `${now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0)}-06-30`;
  const h = hobbies.find(x => x.id === id) || { name:'', days:[], from_date: fmt(now), to_date: yearEnd };
  const days = new Set(h.days || []);
  $('kidSheet').innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>${id ? 'Hobby aanpassen' : 'Hobby toevoegen'}</h2>
    <p class="sub">${escapeHtml(kidById(kidId).name)}</p>
    <div class="field"><label for="hobName">Hobby</label><input type="text" id="hobName" placeholder="bv. zwemmen" value="${escapeHtml(h.name)}"></div>
    <div class="field"><label>Dagen</label><div class="people-grid" id="hobDays">${[1,2,3,4,5,6,7].map(d=>`<button type="button" class="pchip ${days.has(d)?'active':''}" data-day="${d}">${HOBBY_DAYS[d]}</button>`).join('')}</div></div>
    <div class="two">
      <div class="field"><label for="hobStart">Van (uur)</label><input type="time" id="hobStart" value="${escapeHtml(h.start_time||'')}"></div>
      <div class="field"><label for="hobEnd">Tot (uur)</label><input type="time" id="hobEnd" value="${escapeHtml(h.end_time||'')}"></div>
    </div>
    <div class="two">
      <div class="field"><label for="hobFrom">Periode van</label><input type="date" id="hobFrom" value="${escapeHtml(h.from_date||'')}"></div>
      <div class="field"><label for="hobTo">Tot en met</label><input type="date" id="hobTo" value="${escapeHtml(h.to_date||'')}"></div>
    </div>
    <div class="field"><label for="hobNote">Plaats of notitie</label><input type="text" id="hobNote" placeholder="bv. sporthal, zwemzak mee" value="${escapeHtml(h.note||'')}"></div>
    <div class="field"><label><input type="checkbox" id="hobVac" style="width:auto;margin-right:6px;vertical-align:middle" ${h.in_vacation?'checked':''}> Gaat ook door in schoolvakanties</label></div>
    <div class="rowbtns"><button class="btn ghost" id="hobClose">Sluiten</button><button class="btn primary" id="hobSave">Opslaan</button></div>
    ${id ? '<div class="rowbtns"><button class="btn ghost" id="hobDelete">Hobby verwijderen</button></div>' : ''}`;
  $('hobDays').addEventListener('click', e=>{
    const d = Number(e.target.getAttribute('data-day'));
    if(!d) return;
    if(days.has(d)) days.delete(d); else days.add(d);
    e.target.classList.toggle('active', days.has(d));
  });
  $('hobClose').addEventListener('click', ()=>closeSheet('kidSheetBackdrop'));
  $('hobSave').addEventListener('click', ()=>{
    const v = i => $(i).value.trim() || null;
    if(!v('hobName')){ toast('Vul een hobby in.'); return; }
    if(!days.size){ toast('Kies minstens één dag.'); return; }
    if(v('hobFrom') && v('hobTo') && v('hobFrom') > v('hobTo')){ toast('De periode eindigt voor ze begint.'); return; }
    if(v('hobStart') && v('hobEnd') && v('hobStart') >= v('hobEnd')){ toast('Het einduur moet na het beginuur komen.'); return; }
    finishKid(supa.from('kidscorner_hobbies').upsert({ id: id || newId('h_'), kid_id: kidId, name: v('hobName'), days: [...days].sort((a,b)=>a-b),
      start_time: v('hobStart'), end_time: v('hobEnd'), from_date: v('hobFrom'), to_date: v('hobTo'), note: v('hobNote'), in_vacation: $('hobVac').checked }), 'Opgeslagen.');
  });
  if(id) armDelete($('hobDelete'), 'Zeker? Tik nog eens', ()=>finishKid(supa.from('kidscorner_hobbies').delete().eq('id', id), 'Verwijderd.'));
  openSheetEl('kidSheetBackdrop');
}
