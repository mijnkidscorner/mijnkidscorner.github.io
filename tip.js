// Met de muis over een dag in het jaaroverzicht: een lijstje van wat er die dag gepland is.

let tipDay = null;

function tipHtml(key){
  const pk = pickups[key], vac = vacations[key];
  const items = [];
  if(pk) items.push([pk.color || '#999999', `${pk.personName} haalt af`, pk.note]);
  eventsOn(key).forEach(v => items.push(['#5f5f5f', eventLabel(v), hobbyTime(v)]));
  hobbiesOn(key).forEach(h => items.push(['#b0b0b0', hobbyLabel(h), hobbyTime(h)]));
  if(!items.length && !vac) return '';
  const date = new Date(key+'T00:00:00').toLocaleDateString('nl-BE',{weekday:'long',day:'numeric',month:'long'});
  return `<b>${escapeHtml(date)}</b>${vac ? `<div class="tipvac">${escapeHtml(vac.label || 'Vrije dag')}</div>` : ''}
    ${items.length ? `<ul>${items.map(([color, text, extra]) =>
      `<li><span class="tipdot" style="background:${escapeHtml(color)}"></span><span>${escapeHtml(text)}${extra ? ` <i>${escapeHtml(extra)}</i>` : ''}</span></li>`).join('')}</ul>` : ''}`;
}

function hideTip(){ tipDay = null; $('dayTip').classList.add('hidden'); }

function showTip(td){
  const key = td.dataset.date;
  if(key === tipDay) return;
  const html = tipHtml(key), tip = $('dayTip');
  if(!html){ hideTip(); return; }
  tipDay = key;
  tip.innerHTML = html;
  tip.classList.remove('hidden');
  // Onder de dag, of erboven als daar geen plaats is; altijd binnen het scherm.
  const cell = td.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.max(8, Math.min(cell.left + cell.width/2 - w/2, window.innerWidth - w - 8))}px`;
  tip.style.top = `${cell.bottom + 6 + h > window.innerHeight ? Math.max(8, cell.top - h - 6) : cell.bottom + 6}px`;
}

// Enkel voor een muis: op een aanraakscherm open je de dag gewoon met een tik.
$('yearGrid').addEventListener('pointerover', e=>{
  const td = e.pointerType === 'mouse' && e.target.closest('td.ycell');
  if(td) showTip(td); else hideTip();
});
$('yearGrid').addEventListener('pointerleave', hideTip);
$('yearGrid').addEventListener('pointerdown', hideTip);
$('yearGrid').addEventListener('scroll', hideTip, { passive:true });
