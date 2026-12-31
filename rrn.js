// Rijksregisternummer kopiëren per gezinslid. De database geeft de nummers enkel met de admincode.
// Ze blijven alleen in het geheugen van deze pagina en verdwijnen als de admincode vervalt.

let rrn = null; // gezinslid-id -> nummer, of null zolang de admincode niet is ingevuld

const rrnFormat = n => n.replace(/^(\d\d)(\d\d)(\d\d)(\d{3})(\d\d)$/, '$1.$2.$3-$4.$5');

// Controlegetal: 97 min de rest van de eerste negen cijfers; vanaf geboortejaar 2000 met een 2 ervoor.
function rrnValid(n){
  if(!/^\d{11}$/.test(n)) return false;
  const base = n.slice(0,9), check = Number(n.slice(9));
  return 97 - Number(base) % 97 === check || 97 - Number('2' + base) % 97 === check;
}

function rrnButton(id){
  const kid = escapeHtml(id);
  if(rrn && !rrn[id]) return `<button type="button" class="btn ghost addhob" data-rrnedit="${kid}">+ Rijksregisternummer invullen</button>`;
  return `<div class="rrnrow"><button type="button" class="btn ghost" data-rrn="${kid}">${rrn ? '📋' : '🔒'} Rijksregisternummer kopiëren</button>
    ${rrn ? `<button type="button" class="mini" data-rrnedit="${kid}">aanpassen</button>` : ''}</div>`;
}

async function unlockRrn(){
  const { data, error } = await supa.rpc('kidscorner_rrn_lijst', { code: adminCode });
  if(error || !data){ console.error(error); toast('De nummers kunnen niet geladen worden.'); return false; }
  rrn = data;
  if(currentView==='kids') renderKids();
  return true;
}

async function copyRrn(id){
  if(!rrn){
    const go = async ()=>{ if(await unlockRrn() && rrn[id]) copyRrn(id); };
    if(adminCode) go(); else openAdminLock(go);
    return;
  }
  try{ await navigator.clipboard.writeText(rrnFormat(rrn[id])); toast(`Rijksregisternummer van ${kidById(id).name} gekopieerd.`); }
  catch(err){ toast('Tik nog eens op de knop om te kopiëren.'); }
}

function editRrn(id){
  $('hobbySheet').innerHTML = `
    <h2>Rijksregisternummer</h2>
    <p class="sub">${escapeHtml(kidById(id).name)}. Enkel zichtbaar met de admincode.</p>
    <form id="rrnForm">
      <div class="field"><label for="rrnInput">Nummer</label><input type="text" id="rrnInput" inputmode="numeric" autocomplete="off" maxlength="20" placeholder="00.00.00-000.00" value="${escapeHtml(rrn[id] ? rrnFormat(rrn[id]) : '')}"></div>
      <div class="rowbtns"><button type="button" class="btn ghost" id="rrnClose">Sluiten</button><button type="submit" class="btn primary">Opslaan</button></div>
    </form>
    ${rrn[id] ? '<div class="rowbtns"><button type="button" class="btn ghost" id="rrnDelete">Nummer verwijderen</button></div>' : ''}`;
  const close = ()=>{ $('hobbySheet').innerHTML = ''; closeSheet('hobbySheetBackdrop'); };
  const save = async nr => {
    const { data, error } = await supa.rpc('kidscorner_rrn_zet', { code: adminCode, kid: id, nr });
    if(error || !data){ console.error(error); toast('Opslaan mislukt.'); return; }
    if(nr) rrn[id] = nr; else delete rrn[id];
    toast(nr ? 'Opgeslagen.' : 'Verwijderd.');
    close();
    if(currentView==='kids') renderKids();
  };
  $('rrnClose').addEventListener('click', close);
  $('rrnForm').addEventListener('submit', e=>{
    e.preventDefault();
    const nr = $('rrnInput').value.replace(/\D/g, '');
    if(!rrnValid(nr)){ toast('Dit nummer klopt niet. Kijk de cijfers na.'); return; }
    save(nr);
  });
  if(rrn[id]) armDelete($('rrnDelete'), 'Zeker? Tik nog eens', ()=>save(null));
  openSheetEl('hobbySheetBackdrop');
}
