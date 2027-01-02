// F7: multi-day hikes, one card per day. Made and edited on the Mac, followed on the iPhone.
const ViewsHikes = (() => {
  const esc = (v) => MoveState.escapeHtml(v);
  const KINDS = { hike: 'Hike', rest: 'Rest', travel: 'Travel' };

  const TEMPLATE = [
    'Hike name,',
    ',',
    'Date (dd.mm.yyyy),Type (Hike / Rest / Travel),Route,Distance (km),Ascent (m),Descent (m),Moving time (h:mm),Breaks (h:mm),Start time (hh:mm),Swisstopo link,Notes'
  ].join('\r\n') + '\r\n';

  const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const format = (date, options) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });
  const dayLabel = (date) => `${format(date, { weekday: 'long' })} · ${date}`;
  const newId = (prefix) => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const isMarked = (day) => day.status === 'done' || day.status === 'skipped';

  // ---- Reading and showing values ----

  // "5:30" is hours and minutes, "45" minutes; Excel may have added ":00". Blank: null. Unreadable: NaN.
  function parseTime(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;
    if (/^\d+$/.test(text)) return Number(text);
    const m = text.match(/^(\d{1,2}):([0-5]\d)(?::00)?$/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
  }

  const hm = (mins) => mins || mins === 0 ? `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}` : '';

  function parseStart(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;
    const m = text.match(/^(\d{1,2})[:.h]([0-5]\d)(?::00)?$/);
    return m && Number(m[1]) < 24 ? `${m[1].padStart(2, '0')}:${m[2]}` : NaN;
  }

  function parseKm(raw) {
    const text = String(raw || '').trim().replace(/\s*km$/i, '').replace(',', '.');
    if (!text) return null;
    return /^\d+(\.\d+)?$/.test(text) ? Number(text) : NaN;
  }

  // Metres, also written 1'200, 1 200 or 1,200
  function parseMetres(raw) {
    const text = String(raw || '').trim().replace(/\s*m$/i, '').replace(/['’\s]|,(?=\d{3}$)/g, '');
    if (!text) return null;
    return /^\d+$/.test(text) ? Number(text) : NaN;
  }

  // Only web addresses are ever made into a link
  function parseLink(raw) {
    const text = String(raw || '').trim();
    if (!text) return null;
    const url = /^https?:\/\//i.test(text) ? text : /^[\w-]+(\.[\w-]+)+(\/|$)/.test(text) ? `https://${text}` : '';
    return url && !/\s/.test(url) ? url : NaN;
  }

  const PARSERS = { km: parseKm, up: parseMetres, down: parseMetres, moving: parseTime, breaks: parseTime, start: parseStart, link: parseLink };
  const PROBLEMS = {
    km: 'Distance must be a number of km.',
    up: 'Ascent must be a whole number of metres.',
    down: 'Descent must be a whole number of metres.',
    moving: 'Moving time must look like 5:30.',
    breaks: 'Breaks must look like 0:45.',
    start: 'Start time must look like 07:30.',
    link: 'The link must be a web address.'
  };

  function finishTime(day) {
    if (!day.start || !day.moving) return '';
    const [h, m] = day.start.split(':').map(Number);
    const total = h * 60 + m + day.moving + (day.breaks || 0);
    return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  // ---- The hikes and their days ----

  const getHikes = () => MoveState.getState().hikes || [];
  const findHike = (id) => getHikes().find(h => h.id === id);
  const firstDate = (hike) => hike.days[0]?.date || '';
  const lastDate = (hike) => hike.days[hike.days.length - 1]?.date || '';

  // Every day of every hike, with its stage number and the hike's tallest climb or drop
  function allDays() {
    return getHikes().flatMap(hike => {
      let stage = 0;
      const tallest = Math.max(1, ...hike.days.flatMap(d => [d.up || 0, d.down || 0]));
      return hike.days.map(day => ({
        ...day,
        hikeId: hike.id,
        hikeName: hike.name,
        tallest,
        title: day.kind === 'hike' ? `Stage ${++stage}` : KINDS[day.kind],
        status: isMarked(day) ? day.status : 'planned'
      }));
    });
  }

  function totals(hike) {
    const sum = (key) => hike.days.filter(d => d.kind === 'hike').reduce((acc, d) => acc + (d[key] || 0), 0);
    return [
      `${hike.days.length} ${hike.days.length === 1 ? 'day' : 'days'}`,
      `${Number(sum('km').toFixed(1))} km`,
      `↑ ${sum('up')} m`,
      `↓ ${sum('down')} m`
    ].join(' · ');
  }

  // Shows the change straight away, then again once the upload has finished
  async function save(id, change) {
    const saving = MoveState.saveHike(id, change);
    ViewsToday.closeSheet();
    window.MoveApp?.renderCurrentTab();
    await saving;
    window.MoveApp?.renderCurrentTab();
  }

  const saveDay = (day, patch) => save(day.hikeId, { days: { [day.id]: patch } });

  // ---- Day card (Plan on iPhone, Today, Week, Calendar panel) ----

  function bar(label, metres, tallest) {
    return `<div class="climb-row"><span>${label}</span>
      <span class="climb-track"><span class="climb-fill" style="width:${Math.round((metres || 0) / tallest * 100)}%;"></span></span>
      <span class="climb-value">${metres || metres === 0 ? `${metres} m` : '–'}</span></div>`;
  }

  function renderDayCard(day, label) {
    const hiking = day.kind === 'hike';
    const summary = !hiking ? '' : [day.km ? `${day.km} km` : '', hm(day.moving)].filter(Boolean).join(' · ');
    const finish = finishTime(day);
    const times = [
      day.start ? `Start ${day.start}` : '',
      day.breaks ? `Breaks ${hm(day.breaks)}` : '',
      finish ? `Finish ${finish}` : ''
    ].filter(Boolean).join(' · ');
    const button = (cls, text) =>
      `<button type="button" class="icon-action-btn ${cls}" data-day="${esc(day.id)}"><span>${text}</span></button>`;
    const host = /swisstopo|geo\.admin\.ch/i.test(day.link || '') ? 'Open in swisstopo' : 'Open link';

    return `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
          <span class="eyebrow" style="margin:0;">${esc(label)}</span>
          ${hiking ? ViewsToday.statusBadge(day.status) : ''}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
          ${ViewsToday.typeLabel(day.title, 'hike')}
          <span class="eyebrow" style="margin:0;white-space:nowrap;">${esc(summary)}</span>
        </div>
        ${day.route ? `<p class="hike-route">${esc(day.route)}</p>` : ''}
        ${hiking && (day.up || day.down) ? `<div class="climb">${bar('Ascent', day.up, day.tallest)}${bar('Descent', day.down, day.tallest)}</div>` : ''}
        ${times ? `<p class="muted" style="margin:4px 0 0;">${esc(times)}</p>` : ''}
        ${day.actual ? `<p class="muted" style="margin:4px 0 0;">Your time ${esc(hm(day.actual))}</p>` : ''}
        ${day.notes ? `<p class="muted" style="margin:4px 0 0;white-space:pre-line;">${esc(day.notes)}</p>` : ''}
        ${day.link ? `<a class="hike-link" href="${esc(day.link)}" target="_blank" rel="noopener">${host} ›</a>` : ''}
        <div class="icon-action-row">
          ${hiking ? button(`hike-done-btn${day.status === 'done' ? ' is-done' : ''}`, 'Done') : ''}
          ${!hiking ? '' : day.status === 'planned' ? button('hike-not-btn', 'Not Done') : button('hike-undo-btn', 'Undo')}
          ${button('hike-edit-btn', 'Edit')}
        </div>
      </div>
    `;
  }

  function showError(message) {
    const el = document.getElementById('hike-error');
    el.textContent = message;
    el.classList.remove('hidden');
  }

  function sheet(eyebrow, title, fields, saveLabel, onSave) {
    ViewsToday.openSheet(`
      <p class="eyebrow">${esc(eyebrow)}</p>
      <h2>${esc(title)}</h2>
      ${fields}
      <p id="hike-error" class="muted hidden" role="alert"></p>
      <div class="btn-stack">
        <button id="hike-save-btn" class="btn btn-sage" type="button">${saveLabel}</button>
        <button id="hike-cancel-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);
    document.getElementById('hike-cancel-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('hike-save-btn').addEventListener('click', onSave);
  }

  const field = (id, label, value, attrs) =>
    `<div class="field-group"><label class="field-label" for="${id}">${label}</label>
      <input id="${id}" class="field-input" ${attrs} value="${esc(value)}" /></div>`;

  function openDone(day) {
    sheet(day.hikeName, `${day.title} done`,
      field('hike-actual', 'Your time (h:mm, optional)', hm(day.actual), 'type="text" placeholder="5:30"'),
      'Save as Done', () => {
        const actual = parseTime(document.getElementById('hike-actual').value);
        if (Number.isNaN(actual)) return showError('Enter the time as h:mm, for example 5:30.');
        saveDay(day, { status: 'done', actual });
      });
  }

  // On the day only the start time and the notes can change
  function openDayEdit(day) {
    sheet(day.hikeName, `Edit ${day.title}`,
      field('hike-start', 'Start time', day.start || '', 'type="time"') +
      `<div class="field-group"><label class="field-label" for="hike-notes">Notes</label>
        <textarea id="hike-notes" class="field-input" rows="4">${esc(day.notes || '')}</textarea></div>`,
      'Save', () => {
        const start = parseStart(document.getElementById('hike-start').value);
        const notes = document.getElementById('hike-notes').value.trim();
        if (Number.isNaN(start)) return showError(PROBLEMS.start);
        const patch = {};
        if (start !== (day.start || null)) patch.start = start;
        if (notes !== (day.notes || '')) patch.notes = notes;
        if (!Object.keys(patch).length) return ViewsToday.closeSheet();
        saveDay(day, patch);
      });
  }

  function bindDayEvents() {
    const on = (cls, handler) => document.querySelectorAll(`.${cls}`).forEach(btn => btn.addEventListener('click', () => {
      const day = allDays().find(d => d.id === btn.dataset.day);
      if (day) handler(day);
    }));
    on('hike-done-btn', openDone);
    on('hike-not-btn', day => saveDay(day, { status: 'skipped', actual: null }));
    on('hike-undo-btn', day => saveDay(day, { status: 'planned', actual: null }));
    on('hike-edit-btn', openDayEdit);
  }

  // ---- The list on the Plan tab ----

  function renderListCard(hike) {
    const today = MoveState.getTodayStr();
    const days = MoveState.daysUntil(firstDate(hike));
    const side = lastDate(hike) < today ? ''
      : days > 1 ? `${days} days to go` : days === 1 ? '1 day to go'
      : `Day ${1 - days} of ${hike.days.length}`;
    const range = hike.days.length === 1 ? firstDate(hike) : `${firstDate(hike)} to ${lastDate(hike)}`;
    return `
      <button type="button" class="card race-card hike-card" data-hike="${esc(hike.id)}">
        <span>
          <span class="eyebrow">${esc(range)}</span>
          <span class="race-name">${esc(hike.name)}</span>
          <span class="muted">${esc(totals(hike))}</span>
        </span>
        ${side ? `<span class="countdown-label">${side}</span>` : ''}
      </button>
    `;
  }

  function open(id) {
    MoveState.getState().openHike = id;
    ViewsToday.closeSheet();
    window.MoveApp?.renderCurrentTab();
    window.scrollTo(0, 0);
  }

  function bindListEvents() {
    document.querySelectorAll('.hike-card').forEach(btn => btn.addEventListener('click', () => open(btn.dataset.hike)));
    document.getElementById('add-hike-btn')?.addEventListener('click', openNewHike);
    document.getElementById('hike-template-btn')?.addEventListener('click', downloadTemplate);
    document.getElementById('upload-hike-btn')?.addEventListener('click', chooseFile);
  }

  function openNewHike() {
    sheet('Hikes', 'New Hike',
      field('new-hike-name', 'Name', '', 'type="text" placeholder="e.g. Via Alpina"') +
      field('new-hike-date', 'First day', '', 'type="date"') +
      field('new-hike-days', 'Number of days', '', 'type="text" inputmode="numeric" placeholder="7"'),
      'Create Hike', () => {
        const value = (id) => document.getElementById(id).value.trim();
        const count = Number(value('new-hike-days'));
        const date = value('new-hike-date');
        if (!value('new-hike-name')) return showError('Enter a name.');
        if (!date) return showError('Choose the first day.');
        if (!Number.isInteger(count) || count < 1 || count > 60) return showError('Enter a number of days from 1 to 60.');
        const id = newId('hike');
        const days = Array.from({ length: count }, (_, i) => ({ id: `${id}-${i + 1}`, date: addDays(date, i), kind: 'hike' }));
        MoveState.getState().openHike = id;
        save(id, { hike: { id, name: value('new-hike-name'), days } });
      });
  }

  // ---- One hike ----

  function renderHike(hike) {
    const wide = ViewsCalendar.isWide();
    const days = allDays().filter(d => d.hikeId === hike.id);
    const marked = days.some(isMarked);
    const back = '<button type="button" id="hike-back-btn" class="plan-text-action" style="align-self:flex-start;">‹ All plans</button>';

    if (!wide) {
      return `${back}
        <div><h1>${esc(hike.name)}</h1><p class="muted" id="hike-totals">${esc(totals(hike))}</p></div>
        ${days.map(d => renderDayCard(d, dayLabel(d.date))).join('')}`;
    }

    // A day can be added or removed only if no marked day would change date
    const markedFrom = (i) => days.slice(i).some(isMarked);
    const input = (day, key, value, cls, type) =>
      `<input class="hike-input ${cls}" data-day="${esc(day.id)}" data-key="${key}" type="${type || 'text'}" value="${esc(value)}" aria-label="${key} on ${esc(day.date)}" />`;
    const rows = days.map((d, i) => {
      const off = d.kind !== 'hike' ? ' disabled' : '';
      const numbers = [
        input(d, 'km', d.km ?? '', 'is-num'), input(d, 'up', d.up ?? '', 'is-num'), input(d, 'down', d.down ?? '', 'is-num'),
        input(d, 'moving', hm(d.moving), 'is-num'), input(d, 'breaks', hm(d.breaks), 'is-num')
      ].map(html => `<td>${html.replace('<input ', `<input${off} `)}</td>`).join('');
      return `<tr>
        <td><strong>${esc(format(d.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</strong>
          <div class="muted">${esc(d.title)}</div>${d.status === 'planned' ? '' : ViewsToday.statusBadge(d.status)}</td>
        <td><select class="hike-input" data-day="${esc(d.id)}" data-key="kind" aria-label="Type on ${esc(d.date)}"${isMarked(d) ? ' disabled' : ''}>
          ${Object.entries(KINDS).map(([v, label]) => `<option value="${v}"${v === d.kind ? ' selected' : ''}>${label}</option>`).join('')}</select></td>
        <td>${input(d, 'route', d.route || '', 'is-wide')}</td>
        ${numbers}
        <td>${input(d, 'start', d.start || '', 'is-time', 'time')}</td>
        <td class="hike-finish" data-finish="${esc(d.id)}">${esc(finishTime(d))}</td>
        <td>${input(d, 'link', d.link || '', 'is-link')}</td>
        <td>${input(d, 'notes', d.notes || '', 'is-wide')}</td>
        <td style="white-space:nowrap;">
          <button type="button" class="hike-row-btn hike-insert-btn" data-i="${i}" title="Add a day after this one" aria-label="Add a day after ${esc(d.date)}"${markedFrom(i + 1) ? ' disabled' : ''}>+</button>
          <button type="button" class="hike-row-btn hike-remove-btn" data-i="${i}" title="Delete this day" aria-label="Delete ${esc(d.date)}"${markedFrom(i) || days.length === 1 ? ' disabled' : ''}>×</button>
        </td>
      </tr>`;
    }).join('');

    return `
      <div class="hike-wide">
        ${back}
        <div class="hike-head">
          <div class="field-group"><label class="field-label" for="hike-name">Name</label>
            <input id="hike-name" class="field-input" type="text" value="${esc(hike.name)}" /></div>
          <div class="field-group"><label class="field-label" for="hike-first">First day</label>
            <input id="hike-first" class="field-input" type="date" value="${esc(firstDate(hike))}"${marked ? ' disabled' : ''} /></div>
          ${marked ? '' : '<button id="hike-delete-btn" type="button" class="btn btn-secondary btn-compact-add">Delete hike</button>'}
        </div>
        <p class="muted" id="hike-totals">${esc(totals(hike))}</p>
        <p class="muted hidden" id="hike-table-error" role="alert"></p>
        <div class="card hike-table-box">
          <table class="hike-table">
            <thead><tr>${['Date', 'Type', 'Route', 'km', 'Ascent m', 'Descent m', 'Moving', 'Breaks', 'Start', 'Finish', 'Swisstopo link', 'Notes', '']
              .map(h => `<th>${h}</th>`).join('')}</tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
        <p class="muted">Changes save as you leave a box. Times are h:mm.</p>
      </div>
    `;
  }

  // Drops the focus first, so the screen may be drawn again
  function saveAndRedraw(id, change) {
    document.activeElement?.blur();
    return save(id, change);
  }

  // The days in their new order, each moved to its new date
  function reorder(hike, days) {
    const start = firstDate(hike);
    const patches = {};
    days.forEach((d, i) => {
      const date = addDays(start, i);
      if (!hike.days.some(old => old.id === d.id)) patches[d.id] = { ...d, date, _add: true };
      else if (d.date !== date) patches[d.id] = { date };
    });
    hike.days.filter(old => !days.some(d => d.id === old.id)).forEach(old => { patches[old.id] = null; });
    return patches;
  }

  async function saveCell(el, hikeId) {
    const day = findHike(hikeId)?.days.find(d => d.id === el.dataset.day);
    if (!day) return;
    const key = el.dataset.key;
    const raw = el.value.trim();
    const value = PARSERS[key] ? PARSERS[key](raw) : raw;
    const error = document.getElementById('hike-table-error');
    const bad = Number.isNaN(value);
    el.classList.toggle('is-bad', bad);
    error.classList.toggle('hidden', !bad);
    if (bad) {
      error.textContent = `${day.date}: ${PROBLEMS[key]} Not saved.`;
      return;
    }
    if ((value ?? '') === (day[key] ?? '')) return;
    const change = { days: { [day.id]: { [key]: value } } };
    // A change of type alters the stage numbers
    if (key === 'kind') return saveAndRedraw(hikeId, change);
    // Otherwise only the worked-out parts are redrawn, so typing carries on
    const saving = MoveState.saveHike(hikeId, change);
    const hike = findHike(hikeId);
    const now = hike.days.find(d => d.id === day.id);
    document.querySelector(`[data-finish="${CSS.escape(day.id)}"]`).textContent = finishTime(now);
    document.getElementById('hike-totals').textContent = totals(hike);
    // After the cursor has reached the next box, so the table is not drawn over it
    setTimeout(() => window.MoveApp?.renderCurrentTab(), 0);
    await saving;
    window.MoveApp?.renderCurrentTab();
  }

  function bindHikeEvents(hike) {
    document.getElementById('hike-back-btn').addEventListener('click', () => open(null));
    if (!ViewsCalendar.isWide()) return bindDayEvents();

    document.querySelectorAll('.hike-input').forEach(el => el.addEventListener('change', () => saveCell(el, hike.id)));
    document.getElementById('hike-name').addEventListener('change', (e) => {
      const name = e.target.value.trim();
      if (name) save(hike.id, { name });
      else e.target.value = hike.name;
    });
    // Saved on leaving the box: a date box reports every digit as it is typed
    document.getElementById('hike-first').addEventListener('blur', (e) => {
      const date = e.target.value;
      const current = findHike(hike.id);
      if (!current || !/^20\d\d-/.test(date) || date === firstDate(current)) return;
      save(hike.id, { days: Object.fromEntries(current.days.map((d, i) => [d.id, { date: addDays(date, i) }])) });
    });
    document.getElementById('hike-delete-btn')?.addEventListener('click', () => {
      if (!window.confirm('Delete this hike and all its days?')) return;
      MoveState.getState().openHike = null;
      saveAndRedraw(hike.id, { deleted: true });
    });
    const change = (cls, edit) => document.querySelectorAll(`.${cls}`).forEach(btn => btn.addEventListener('click', () => {
      const current = findHike(hike.id);
      if (!current) return;
      const days = [...current.days];
      if (edit(days, Number(btn.dataset.i)) === false) return;
      saveAndRedraw(hike.id, { days: reorder(current, days) });
    }));
    change('hike-insert-btn', (days, i) => { days.splice(i + 1, 0, { id: newId(hike.id), kind: 'hike' }); });
    change('hike-remove-btn', (days, i) => {
      if (!window.confirm('Delete this day? Later days move one day earlier.')) return false;
      days.splice(i, 1);
    });
  }

  // ---- CSV upload (makes a new hike only) ----

  function parseHike(text) {
    const rows = ViewsUpload.parseCsv(text);
    const problems = [];
    const head = rows.findIndex(r => /^date\b/i.test(r[0] || '') && /\broute\b/i.test(r.join(' ')));
    if (head < 0) return { problems: ['This is not the hike template: the line with Date and Route is missing.'], days: [] };
    const name = rows.slice(0, head).find(r => /^hike name/i.test(r[0] || ''))?.[1] || '';
    if (!name) problems.push('Hike name is missing.');

    const days = [];
    rows.slice(head + 1).forEach((cells, i) => {
      const [date = '', type = '', route = '', km = '', up = '', down = '', moving = '', breaks = '', start = '', link = '', ...rest] = cells;
      if (!cells.some(Boolean)) return;
      const add = (message) => problems.push(`Line ${head + i + 2}: ${message}`);
      const kind = !type ? 'hike' : Object.keys(KINDS).find(k => k === type.toLowerCase().replace(/ day$/, ''));
      const day = { date: ViewsUpload.parseDate(date), kind: kind || 'hike', route, notes: rest.filter(Boolean).join(' ') };
      if (!day.date) add(date ? `"${date}" is not a date like 14.07.2027.` : 'the date is missing.');
      if (!kind) add(`the type "${type}" is not Hike, Rest or Travel.`);
      Object.entries({ km, up, down, moving, breaks, start, link }).forEach(([key, raw]) => {
        const value = PARSERS[key](raw);
        if (Number.isNaN(value)) add(PROBLEMS[key]);
        else if (value !== null) day[key] = value;
      });
      const before = days[days.length - 1];
      if (day.date && before?.date && day.date !== addDays(before.date, 1)) {
        add(`the date must be the day after ${before.date.split('-').reverse().join('.')}. Use a Rest or Travel line to fill a gap.`);
      }
      days.push(day);
    });
    if (!days.length) problems.push('There are no days under the Date line.');
    return { name, days, problems };
  }

  // What else is already planned on these dates
  function clashes(days) {
    const dates = new Set(days.map(d => d.date));
    const found = [
      ...MoveState.getPlanWorkouts().map(MoveState.resolveWorkout).map(w => [w.effectiveDate, `${w.type} run`]),
      ...MoveState.getStrengthSessions().map(s => [s.effectiveDate, s.name]),
      ...ViewsPlan.addedRaces().map(r => [r.raceDate, r.name]),
      ...allDays().map(d => [d.date, d.hikeName])
    ].filter(([date]) => dates.has(date)).sort((a, b) => a[0].localeCompare(b[0]));
    return found.map(([date, what]) => `${date.split('-').reverse().join('.')}: ${what}`);
  }

  function showMessage(title, lines) {
    ViewsToday.openSheet(`
      <p class="eyebrow">Upload hike</p>
      <h2>${esc(title)}</h2>
      ${lines.map(line => `<p class="muted" style="margin:4px 0;">${esc(line)}</p>`).join('')}
      <div class="btn-stack"><button id="up-close-btn" class="btn btn-ghost" type="button">Close</button></div>
    `);
    document.getElementById('up-close-btn').addEventListener('click', ViewsToday.closeSheet);
  }

  async function preview(file) {
    showMessage('Checking the file…', []);
    try {
      const parsed = parseHike(ViewsUpload.decode(await file.arrayBuffer()));
      if (!parsed.problems.length) {
        await ViewsUpload.syncFirst();
        if (getHikes().some(h => h.name === parsed.name && firstDate(h) === parsed.days[0].date)) {
          parsed.problems.push('This hike is already saved. Change it in its table, or delete it first.');
        }
      }
      if (parsed.problems.length) {
        return showMessage('Nothing saved', [...parsed.problems.slice(0, 20),
          ...(parsed.problems.length > 20 ? [`…and ${parsed.problems.length - 20} more.`] : []),
          'Correct the file and upload it again.']);
      }

      const id = newId('hike');
      const hike = { id, name: parsed.name, days: parsed.days.map((d, i) => ({ id: `${id}-${i + 1}`, ...d })) };
      const busy = clashes(hike.days);
      sheet('Check before saving', hike.name,
        `<p class="muted" style="margin:4px 0;">${esc(`${firstDate(hike)} to ${lastDate(hike)}`)}</p>
         <p class="muted" style="margin:4px 0;">${esc(totals(hike))}</p>
         ${busy.length ? `<p class="eyebrow" style="margin:12px 0 2px;">Also planned on these days (nothing changes)</p>
           ${busy.slice(0, 15).map(line => `<p class="muted" style="margin:2px 0;">${esc(line)}</p>`).join('')}
           ${busy.length > 15 ? `<p class="muted">…and ${busy.length - 15} more.</p>` : ''}` : ''}`,
        'Save Hike', () => {
          MoveState.getState().openHike = id;
          save(id, { hike });
        });
    } catch (err) {
      showMessage('Nothing saved', [err.message.startsWith('GitHub') || err.name === 'TypeError'
        ? 'Could not reach GitHub. Check your connection and try again.' : err.message]);
    }
  }

  function chooseFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.addEventListener('change', () => { if (input.files[0]) preview(input.files[0]); });
    input.click();
  }

  function downloadTemplate() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF' + TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    link.download = 'Move hike template.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  return {
    getHikes, findHike, allDays, firstDate, lastDate, hm, dayLabel,
    renderDayCard, bindDayEvents, renderListCard, bindListEvents, renderHike, bindHikeEvents
  };
})();
