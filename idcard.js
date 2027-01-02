// Foto's van de identiteitskaart per gezinslid, voor- en achterkant. De database geeft ze enkel met de admincode.
// Ze blijven alleen in het geheugen zolang het venster openstaat.

const ID_SIDES = { voor:'Voorkant', achter:'Achterkant' };
const isJpeg = s => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(s || '');

// Verkleinen tot hoogstens 1600 px. De nieuwe JPEG bevat geen locatie of andere gegevens van de telefoon.
async function shrinkCard(file){
  const url = URL.createObjectURL(file);
  try{
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * k);
    c.height = Math.round(img.naturalHeight * k);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .85);
  } finally { URL.revokeObjectURL(url); }
}

function closeIdCard(){
  $('idSheet').innerHTML = '';
  $('idZoom').innerHTML = '';
  $('idZoom').classList.add('hidden');
  closeSheet('idSheetBackdrop');
}

async function openIdCard(id){
  if(!adminCode){ openAdminLock(()=>openIdCard(id)); return; }
  $('idSheet').innerHTML = '<div class="closebar"><span></span></div><p class="sub">Laden…</p>';
  openSheetEl('idSheetBackdrop');
  const { data, error } = await supa.rpc('kidscorner_id_haal', { code: adminCode, kid: id });
  if(!$('idSheet').innerHTML) return; // intussen gesloten of de admincode is vervallen
  if(error || !data){ console.error(error); toast('De foto\'s kunnen niet geladen worden.'); closeIdCard(); return; }
  renderIdCard(id, data);
}

function renderIdCard(id, cards){
  $('idSheet').innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>Identiteitskaart van ${escapeHtml(kidById(id).name)}</h2>
    <p class="sub">Enkel zichtbaar met de admincode. Tik op een foto om ze groot te zien.</p>
    ${Object.entries(ID_SIDES).map(([side, name]) => `<section class="idside"><h3>${name}</h3>
      ${isJpeg(cards[side]) ? `<button type="button" class="idphoto" data-zoom="${side}" aria-label="${name} groot tonen"><img src="${cards[side]}" alt="${name}"></button>` : ''}
      <div class="idactions"><label class="btn ghost photobtn">📷 ${cards[side] ? 'Andere foto' : 'Foto toevoegen'}<input type="file" accept="image/*" data-side="${side}"></label>
        ${cards[side] ? `<button type="button" class="mini" data-idwipe="${side}">wissen</button>` : ''}</div></section>`).join('')}
    <div class="rowbtns"><button type="button" class="btn ghost" id="idClose">Sluiten</button></div>`;

  const save = async (side, foto) => {
    const code = adminCode;
    if(!code){ closeIdCard(); return; }
    toast('Even geduld…');
    const { data, error } = await supa.rpc('kidscorner_id_zet', { code, kid: id, zijde: side, foto });
    if(error || !data){ console.error(error); toast('Opslaan mislukt.'); return; }
    toast(foto ? 'Opgeslagen.' : 'Gewist.');
    if(foto) cards[side] = foto; else delete cards[side];
    if($('idSheet').innerHTML) renderIdCard(id, cards);
  };
  $('idClose').addEventListener('click', closeIdCard);
  $('idSheet').querySelectorAll('[data-side]').forEach(i => i.addEventListener('change', async ()=>{
    if(!i.files[0]) return;
    let foto;
    try{ foto = await shrinkCard(i.files[0]); }
    catch(err){ console.error(err); toast('Deze foto kan niet geopend worden. Kies een andere.'); return; }
    save(i.dataset.side, foto);
  }));
  $('idSheet').querySelectorAll('[data-idwipe]').forEach(b => armDelete(b, 'Zeker? Tik nog eens', ()=>save(b.dataset.idwipe, null)));
  $('idSheet').querySelectorAll('[data-zoom]').forEach(b => b.addEventListener('click', ()=>{
    $('idZoom').innerHTML = `<img src="${cards[b.dataset.zoom]}" alt="${ID_SIDES[b.dataset.zoom]}"><button type="button" class="btn ghost">Sluiten</button>`;
    $('idZoom').classList.remove('hidden');
  }));
}

$('idZoom').addEventListener('click', ()=>{ $('idZoom').innerHTML = ''; $('idZoom').classList.add('hidden'); });
$('idSheetBackdrop').addEventListener('click', e=>{ if(e.target.id === 'idSheetBackdrop') closeIdCard(); });
