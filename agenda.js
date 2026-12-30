// Ophalingen en activiteiten in je eigen agenda. Je abonneert je één keer op een link; daarna haalt je agenda
// wijzigingen zelf op. De geheime sleutel van die link staat enkel in de database, achter de familiecode.

const AGENDAS = [
  ['ophalingen', '🚗 Ophalingen', 'Wie wanneer ophaalt.'],
  ['activiteiten', "⚽ Hobby's, events en kampen", 'Alle activiteiten van het gezin.']
];

function agendaLinks(token, what){
  const url = `${window.SUPABASE_URL}/rest/v1/rpc/kidscorner_agenda?${new URLSearchParams({ token, wat: what, apikey: window.SUPABASE_ANON_KEY })}`;
  const webcal = url.replace(/^https/, 'webcal');
  const outlook = `/calendar/0/addfromweb?${new URLSearchParams({ url, name: 'KidsCorner ' + what })}`;
  return { url, apps: [
    ['Google', 'https://calendar.google.com/calendar/r?cid=' + encodeURIComponent(webcal)],
    ['iPhone, iPad of Mac', webcal],
    ['Outlook', 'https://outlook.live.com' + outlook],
    ['Outlook (werk)', 'https://outlook.office.com' + outlook]
  ] };
}

async function openAgendaSheet(){
  if(!configured){ toast('Nog niet verbonden.'); return; }
  const { data, error } = await supa.from('kidscorner_settings').select('value').eq('key','agenda').maybeSingle();
  if(error || !data){ console.error(error); toast('De agendalink kan niet geladen worden.'); return; }
  $('agendaSheet').innerHTML = `
    <div class="closebar"><span></span></div>
    <h2>In je eigen agenda</h2>
    <p class="sub">Eén keer toevoegen. Daarna volgen wijzigingen vanzelf.</p>
    ${AGENDAS.map(([what, title, about]) => `<section class="agcard"><h3>${title}</h3><p class="sub">${about}</p>
      <div class="people-grid">${agendaLinks(data.value, what).apps.map(([name, href]) =>
        `<a class="pchip" href="${escapeHtml(href)}"${href.startsWith('http') ? ' target="_blank" rel="noopener noreferrer"' : ''}>${name}</a>`).join('')}
        <button type="button" class="pchip" data-copy="${what}">Link kopiëren</button></div></section>`).join('')}
    <p class="placeholder">Google: doe dit op een computer, dan staat het daarna ook op je gsm. Google verwerkt wijzigingen soms pas na 12 tot 24 uur, de andere agenda's meestal binnen enkele uren. Kijk voor een wijziging van vandaag dus hier.</p>
    <p class="placeholder">Wie deze links heeft, kan deze agenda's lezen. Deel ze enkel met familie.</p>
    <div class="rowbtns"><button type="button" class="btn ghost" id="agendaClose">Sluiten</button></div>`;
  $('agendaSheet').querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async ()=>{
    const { url } = agendaLinks(data.value, b.dataset.copy);
    try{ await navigator.clipboard.writeText(url); toast('Link gekopieerd.'); }
    catch(err){ console.error(err); toast('Kopiëren lukt niet op dit toestel.'); }
  }));
  $('agendaClose').addEventListener('click', ()=>closeSheet('agendaSheetBackdrop'));
  openSheetEl('agendaSheetBackdrop');
}

$('btnAgenda').addEventListener('click', openAgendaSheet);
$('agendaSheetBackdrop').addEventListener('click', e=>{ if(e.target.id === 'agendaSheetBackdrop') closeSheet('agendaSheetBackdrop'); });
