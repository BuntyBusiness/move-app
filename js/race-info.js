// Race-day details: start time, bib, pickup, travel, links and packing list
const ViewsRaceInfo = (() => {
  const esc = (v) => MoveState.escapeHtml(v);
  const FIELDS = [
    { key: 'startTime', label: 'Start time', hint: 'e.g. 8:30' },
    { key: 'bib', label: 'Bib number', hint: '' },
    { key: 'pickup', label: 'Bib pickup', hint: 'Where and when', long: true },
    { key: 'travel', label: 'Travel', hint: 'How to get there', long: true },
    { key: 'links', label: 'Links (one per line)', title: 'Links', hint: 'Bib pickup https://…', long: true },
    { key: 'packing', label: 'Packing list (one item per line)', title: 'Packing list', hint: 'Shoes', long: true }
  ];

  const own = (date) => (date && MoveState.getState().raceInfo[date]) || {};

  // A race with no list of its own starts with the one from the race before
  function infoFor(date) {
    const info = { ...own(date) };
    if (date && info.packing === undefined) {
      const all = MoveState.getState().raceInfo;
      const from = Object.keys(all).filter(d => d < date && all[d].packing).sort().pop();
      if (from) info.packing = all[from].packing;
    }
    return info;
  }

  const lines = (text) => String(text || '').split('\n').map(l => l.trim()).filter(Boolean);

  // Only web addresses become links
  function linkHtml(line) {
    const found = line.match(/(https?:\/\/|www\.)\S+/i);
    if (!found) return `<p class="muted" style="margin:0;">${esc(line)}</p>`;
    const url = found[0].toLowerCase().startsWith('www.') ? `https://${found[0]}` : found[0];
    const label = line.replace(found[0], '').replace(/^[\s:–-]+|[\s:–-]+$/g, '') || found[0].replace(/^https?:\/\//i, '').split('/')[0];
    return `<a class="hike-link" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
  }

  const tickId = (date) => `race-${date}`;

  function html(date) {
    const info = infoFor(date);
    const ticks = MoveState.getState().ticks[tickId(date)] || {};
    return FIELDS.map(f => {
      const items = lines(info[f.key]);
      if (!items.length) return '';
      const title = `<p class="eyebrow" style="margin:10px 0 2px;">${f.title || f.label}</p>`;
      if (f.key === 'links') return title + items.map(linkHtml).join('');
      if (f.key === 'packing') return title + [...new Set(items)].map(item =>
        `<div class="tick-row" style="padding:0;"><div class="tick-text">${esc(item)}</div>
          <button type="button" class="tick race-tick${ticks[item] ? ' is-on' : ''}" data-item="${esc(item)}" aria-pressed="${Boolean(ticks[item])}" aria-label="${esc(item)}"></button></div>`).join('');
      return title + `<p class="muted" style="margin:0;white-space:pre-line;">${esc(items.join('\n'))}</p>`;
    }).join('');
  }

  function bindTicks(date) {
    const st = MoveState.getState();
    document.querySelectorAll('.race-tick').forEach(btn => btn.addEventListener('click', () => {
      const on = btn.classList.toggle('is-on');
      btn.setAttribute('aria-pressed', on);
      st.ticks[tickId(date)] = { ...st.ticks[tickId(date)], [btn.dataset.item]: on };
      MoveState.saveCache();
    }));
  }

  // The boxes on the race's Edit form
  function formHtml(date) {
    const info = infoFor(date);
    return '<h3 style="margin:16px 0 0;">Race day</h3>' + FIELDS.map(f => {
      const value = esc(info[f.key] || '');
      const attrs = `id="info-${f.key}" class="field-input" placeholder="${esc(f.hint)}"`;
      const box = f.long
        ? `<textarea ${attrs} rows="${f.key === 'packing' ? 6 : 2}">${value}</textarea>`
        : `<input ${attrs} type="text" value="${value}" />`;
      return `<div class="field-group"><label class="field-label" for="info-${f.key}">${f.label}</label>${box}</div>`;
    }).join('');
  }

  // Only the boxes that were altered
  function readChanges(date) {
    const before = infoFor(date);
    const changes = {};
    FIELDS.forEach(f => {
      const value = document.getElementById(`info-${f.key}`).value.trim();
      if (value !== String(before[f.key] || '').trim()) changes[f.key] = value;
    });
    // Once anything is saved, a carried-over list belongs to this race
    if (Object.keys(changes).length && before.packing && own(date).packing === undefined && changes.packing === undefined) {
      changes.packing = before.packing;
    }
    return changes;
  }

  // Saves the changes; details follow a race to a new date
  async function save(oldDate, newDate, changes, otherRaceOnOldDate) {
    const moved = oldDate && oldDate !== newDate;
    const all = moved ? { ...own(oldDate), ...changes } : changes;
    const saving = [];
    if (newDate && Object.keys(all).length) saving.push(MoveState.saveRaceInfo(newDate, { changes: all }));
    if (moved && Object.keys(own(oldDate)).length && !otherRaceOnOldDate) {
      const st = MoveState.getState();
      if (newDate && st.ticks[tickId(oldDate)]) st.ticks[tickId(newDate)] = st.ticks[tickId(oldDate)];
      delete st.ticks[tickId(oldDate)];
      saving.push(MoveState.saveRaceInfo(oldDate, { deleted: true }));
    }
    // Both are stored on the device at once, then uploaded
    await Promise.all(saving);
  }

  return { html, bindTicks, formHtml, readChanges, save };
})();
