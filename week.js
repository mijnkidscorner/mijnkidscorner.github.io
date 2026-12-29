// "Deze week": zeven dagen met alle ophalingen, events, kampen en hobby's op één scherm.

let weekStart = mondayOf(new Date());

function mondayOf(date){
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - (d.getDay()+6)%7);
  return d;
}

const HOBBY_ICONS = [[/voetbal/i,'⚽'],[/zwem/i,'🏊'],[/dans|ballet/i,'💃'],[/turn|gym/i,'🤸'],[/tennis|padel/i,'🎾'],[/basket/i,'🏀'],[/volley/i,'🏐'],[/hockey/i,'🏑'],
  [/judo|karate/i,'🥋'],[/muziek|piano|gitaar|viool|notenleer|zang|koor/i,'🎵'],[/teken|schilder|knutsel|kunst|atelier/i,'🎨'],[/paard|pony/i,'🐴'],[/fiets/i,'🚴'],
  [/scout|chiro|ksa/i,'🏕️'],[/toneel|theater/i,'🎭'],[/schaak|schaken/i,'♟️'],[/lezen|bib/i,'📚'],[/feest|verjaardag/i,'🎂'],[/tandarts/i,'🦷'],[/dokter|ziekenhuis/i,'🩺'],[/uitstap|zoo|museum/i,'🚌']];
const iconFor = (name, fallback) => (HOBBY_ICONS.find(([re]) => re.test(name)) || [null, fallback])[1];

function weekKids(ids){
  return kids.filter(k => ids.includes(k.id)).map(k =>
    `<span class="wkid" style="background:${escapeHtml(k.color)}">${avatarInner(k.name, photos[k.id] && photos[k.id].data)}</span>`).join('');
}

function weekItem(cls, icon, avatars, text, time, style){
  return `<span class="witem ${cls}"${style ? ` style="${style}"` : ''}><span class="wicon">${icon}</span>${avatars}<span class="wtext">${escapeHtml(text)}${time ? ` <i>${escapeHtml(time)}</i>` : ''}</span></span>`;
}

function weekActivities(key, dow){
  const items = [];
  const school = vacations[key] ? '' : (schedule[DAYKEYS[dow]] || '');
  const schoolEnd = (school.split('-')[1] || '').trim();
  const pk = pickups[key];
  if(pk){
    const color = escapeHtml(pk.color || '#999999');
    items.push([schoolEnd.replace('u',':').padStart(5,'0'), weekItem('wpickup', '🚗', '', `${pk.personName} haalt af`, schoolEnd, `background:${color}22;border-color:${color}`)]);
  } else if(school && key >= fmt(new Date())){
    items.push(['99', weekItem('wnone', '❔', '', 'Nog geen ophaling', schoolEnd)]);
  }
  eventsOn(key).forEach(v => {
    const days = v.end_date ? Math.round((new Date(v.end_date) - new Date(v.date)) / 864e5) + 1 : 1;
    const nth = Math.round((new Date(key) - new Date(v.date)) / 864e5) + 1;
    items.push([v.start_time || '00:00', weekItem('wevent', v.kind === 'kamp' ? '⛺' : iconFor(v.title, '🎉'), weekKids(v.kid_ids || []), eventLabel(v),
      [hobbyTime(v), days > 1 ? `dag ${nth} van ${days}` : ''].filter(Boolean).join(' · '))]);
  });
  hobbiesOn(key).forEach(h => items.push([h.start_time || '00:00', weekItem('whobby', iconFor(h.name, '⭐'), weekKids([h.kid_id]), hobbyLabel(h), hobbyTime(h))]));
  return items.sort((a,b) => a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0).map(i => i[1]).join('');
}

function renderWeek(){
  const now = new Date(), today = fmt(now);
  const last = new Date(weekStart); last.setDate(last.getDate()+6);
  const short = d => `${d.getDate()} ${shortMonth(d)}`;
  $('monthLabel').textContent = `${short(weekStart)} - ${short(last)}${last.getFullYear() !== now.getFullYear() ? ' ' + last.getFullYear() : ''}`;
  $('btnToday').classList.toggle('hidden', fmt(weekStart) === fmt(mondayOf(now)));

  let html = '';
  for(let i=0;i<7;i++){
    const d = new Date(weekStart); d.setDate(d.getDate()+i);
    const key = fmt(d), vac = vacations[key];
    const acts = weekActivities(key, d.getDay());
    const cls = ['wday', vac ? 'wvac' : i > 4 ? 'wweekend' : '', key === today ? 'wtoday' : '', acts ? '' : 'wempty'].filter(Boolean).join(' ');
    const free = vac ? `🏖️ ${escapeHtml(vac.label || 'Vrije dag')}` : i > 4 && !acts ? '☀️ Weekend' : '';
    html += `<button type="button" class="${cls}" data-date="${key}"><span class="wdate"><b>${d.getDate()}</b><span>${WEEKDAY_SHORT[d.getDay()]}</span></span>
      <span class="wacts">${free ? `<span class="wfree">${free}</span>` : ''}${acts}</span></button>`;
  }
  const el = $('weekView');
  if(html !== renderWeek.last){ el.innerHTML = html; renderWeek.last = html; }
  fitWeek();
}

// Drukke week: eerst compacter tonen, zodat alles op één beeld blijft.
function fitWeek(){
  const el = $('weekView');
  el.classList.remove('tight', 'tighter');
  for(const c of ['tight', 'tighter']){
    if(el.scrollHeight <= el.clientHeight + 1) return;
    el.classList.add(c);
  }
}

function stepWeek(n){
  weekStart.setDate(weekStart.getDate() + 7*n);
  renderWeek();
}
