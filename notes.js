// Opmerkingen per week, rechts in het jaaroverzicht. Zonder eigen opmerking staat er de naam van de vakantie.

let weekNotes = {}; // maandag -> tekst
let editingNote = false; // tijdens het typen wordt het jaaroverzicht niet hertekend

async function loadNotes(){
  const { data, error } = await supa.from('kidscorner_week_notes').select('monday,note');
  if(error){ console.error(error); return; }
  weekNotes = Object.fromEntries(data.map(n => [n.monday, n.note]));
  refreshViews();
}

function defaultNote(monday){
  const d = new Date(monday+'T00:00:00'), labels = new Set();
  for(let i=0;i<7;i++){ const v = vacations[fmt(d)]; if(v && v.label) labels.add(v.label); d.setDate(d.getDate()+1); }
  return [...labels].join(', ');
}

function noteCell(monday, cls){
  const own = weekNotes[monday];
  return `<td class="notecell ${cls}" data-note="${monday}"><span class="ynote ${own ? 'own' : ''}">${escapeHtml(own || defaultNote(monday))}</span></td>`;
}

async function saveNote(monday, text){
  // Leeg of gelijk aan de vakantienaam: dan is er geen eigen opmerking nodig.
  const own = text && text !== defaultNote(monday) ? text : null;
  const old = weekNotes[monday];
  if(own) weekNotes[monday] = own; else delete weekNotes[monday];
  refreshViews();
  const table = supa.from('kidscorner_week_notes');
  const { error } = await (own ? table.upsert({ monday, note: own }) : table.delete().eq('monday', monday));
  if(error){
    console.error(error);
    if(old) weekNotes[monday] = old; else delete weekNotes[monday];
    refreshViews();
    toast('Opslaan mislukt.');
    return false;
  }
  toast('Opgeslagen.');
  return true;
}

// Op een gsm steekt de kolom grotendeels buiten beeld: tik op de opmerking of op de linkse cel en ze komt in een popup.
const phoneNotes = window.matchMedia('(max-width:700px),(max-width:960px) and (max-height:500px)');

function openNotePopup(monday){
  if(!configured){ toast('Nog niet verbonden.'); return; }
  const first = new Date(monday+'T00:00:00'), last = new Date(first);
  last.setDate(last.getDate()+6);
  const day = d => d.toLocaleDateString('nl-BE',{day:'numeric',month:'long'});
  $('hobbySheet').innerHTML = `
    <h2>Opmerking</h2>
    <div class="sub">${day(first)} - ${day(last)} ${last.getFullYear()}</div>
    <div class="field"><textarea id="noteText" maxlength="200" aria-label="Opmerking bij deze week" placeholder="Nog geen opmerking. Tik om te typen…">${escapeHtml(weekNotes[monday] || defaultNote(monday))}</textarea></div>
    <div class="rowbtns">
      <button type="button" class="btn ghost" id="noteClose">Sluiten</button>
      <button type="button" class="btn primary" id="noteSave">Opslaan</button>
    </div>`;
  $('noteClose').addEventListener('click', ()=>closeSheet('hobbySheetBackdrop'));
  $('noteSave').addEventListener('click', async ()=>{
    $('noteSave').disabled = true;
    if(await saveNote(monday, $('noteText').value.trim())) closeSheet('hobbySheetBackdrop');
    else $('noteSave').disabled = false;
  });
  openSheetEl('hobbySheetBackdrop');
}

function editNote(td){
  if(editingNote) return;
  if(!configured){ toast('Nog niet verbonden.'); return; }
  const monday = td.dataset.note;
  const before = weekNotes[monday] || defaultNote(monday);
  const box = document.createElement('textarea');
  box.className = 'noteedit';
  box.maxLength = 200;
  box.value = before;
  box.setAttribute('aria-label', 'Opmerking bij deze week');
  editingNote = true;
  td.appendChild(box);
  box.focus();
  box.setSelectionRange(before.length, before.length);

  const finish = async save => {
    if(!editingNote) return;
    editingNote = false;
    const text = box.value.trim();
    box.remove();
    if(!save || text === before){ refreshViews(); return; }
    saveNote(monday, text);
  };
  box.addEventListener('blur', ()=>finish(true));
  box.addEventListener('keydown', e=>{
    if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); finish(true); }
    if(e.key==='Escape') finish(false);
  });
}
