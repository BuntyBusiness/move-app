// Mac layout (wide window): day grids, the Calendar and the side panel
const ViewsCalendar = (() => {
  const esc = (v) => MoveState.escapeHtml(v);
  const wideQuery = window.matchMedia('(min-width: 900px)');
  const isWide = () => wideQuery.matches;
  const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  let selected = null;     // key of the session shown in the side panel
  let scrollWanted = true; // Calendar jumps to this week when first opened

  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const toDate = (str) => { const [y, m, d] = str.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (str, n) => { const d = toDate(str); d.setDate(d.getDate() + n); return iso(d); };
  const mondayOf = (str) => addDays(str, -((toDate(str).getDay() + 6) % 7));
  const dayLabel = (str) => toDate(str).toLocaleDateString('en-GB', { weekday: 'long' }) + ' · ' + str;
  const shortDate = (str) => toDate(str).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

  const resolvedRuns = () => MoveState.getPlanWorkouts().map(MoveState.resolveWorkout);

  // Everything that has a day: plan runs, strength, added activities, added races and hike days
  function items() {
    const runs = resolvedRuns().map(w => {
      const done = w.status === 'done';
      const km = done ? w.actualDistanceKm ?? w.estimatedKm : w.estimatedKm;
      const time = done ? w.actualDuration : MoveState.formatDuration(w.minutes);
      return {
        key: 'run:' + w.id, date: w.effectiveDate, title: w.type, icon: 'run', status: w.status,
        summary: [km ? km + ' km' : '', time].filter(Boolean).join(' · '),
        card: () => ViewsWeek.renderWorkoutRow(w)
      };
    });
    const strength = MoveState.getStrengthSessions().map(s => ({
      key: 'str:' + s.id, date: s.effectiveDate, title: s.name, icon: 'strength', status: s.status,
      summary: s.status === 'done' ? s.log.duration || '' : s.minutes + ' min',
      card: () => ViewsStrength.renderCard(s, dayLabel(s.effectiveDate))
    }));
    const added = MoveState.getActivities().map(a => ({
      key: 'act:' + a.id, date: a.date, icon: a.type, status: a.status,
      title: a.type === 'strength' ? a.name || 'Strength' : a.type,
      summary: [!a.distanceKm ? '' : a.type === 'swim' ? Math.round(a.distanceKm * 1000) + ' m' : a.distanceKm + ' km', a.duration].filter(Boolean).join(' · '),
      card: () => ViewsToday.renderAddedCard(a, dayLabel(a.date))
    }));
    const races = ViewsPlan.addedRaces().map(r => ({
      key: 'race:' + (r.id || r.name), date: r.raceDate, title: r.name, icon: 'run', status: ViewsPlan.raceStatus(r),
      summary: r.finishTime || r.distance || '',
      card: () => ViewsPlan.renderRaceCard(r, dayLabel(r.raceDate))
    }));
    const hikes = ViewsHikes.allDays().map(d => ({
      key: 'hike:' + d.id, date: d.date, title: d.title, icon: 'hike', status: d.status, noBadge: d.kind !== 'hike',
      summary: d.kind !== 'hike' ? d.route || '' : [d.km ? d.km + ' km' : '', d.up ? '↑' + d.up : '', d.down ? '↓' + d.down : ''].filter(Boolean).join(' · '),
      card: () => ViewsHikes.renderDayCard(d, dayLabel(d.date))
    }));
    return [...runs, ...strength, ...added, ...races, ...hikes];
  }

  const tile = (item) =>
    `<button type="button" class="day-tile is-${esc(item.status)}${item.key === selected ? ' is-selected' : ''}" data-key="${esc(item.key)}">
      ${ViewsToday.typeLabel(item.title, item.icon)}
      ${item.summary ? `<span class="tile-summary">${esc(item.summary)}</span>` : ''}
      ${item.noBadge ? '' : ViewsToday.statusBadge(item.status)}
    </button>`;

  // Seven day boxes starting at the given Monday
  function weekCells(monday, all) {
    const today = MoveState.getTodayStr();
    return DAY_NAMES.map((name, i) => {
      const date = addDays(monday, i);
      return `<div class="day-cell${date === today ? ' is-today' : ''}" data-date="${date}">
        <div class="day-head"><span>${esc(shortDate(date))}</span>
          <button type="button" class="day-add" aria-label="Add on ${esc(shortDate(date))}">+</button></div>
        ${all.filter(item => item.date === date).map(tile).join('')}
      </div>`;
    }).join('');
  }

  const dayNames = () => `<div class="week-grid day-names">${DAY_NAMES.map(n => `<span class="eyebrow">${n}</span>`).join('')}</div>`;

  // The Week tab on a wide window
  const weekColumns = (monday) => `${dayNames()}<div class="week-grid week-columns">${weekCells(monday, items())}</div>`;

  function render() {
    const plan = MoveState.getState().plan;
    if (!plan?.workouts?.length) {
      return '<div class="card"><h2>No training plan loaded</h2><p class="muted">Connect move-data via Setup in the top right.</p></div>';
    }
    const all = items();
    const planDates = MoveState.getPlanWorkouts().map(w => w.date).filter(Boolean).sort();
    const start = plan.startDate || planDates[0];
    // Goes back to the earliest session; today's week is always there
    const first = mondayOf([start, MoveState.getTodayStr(), ...all.map(item => item.date)].filter(Boolean).sort()[0]);
    const last = mondayOf([plan.raceDate, ...planDates, ...(MoveState.getState().strength?.sessions || []).map(s => s.date),
      ...ViewsHikes.allDays().map(d => d.date)]
      .filter(Boolean).sort().pop());
    const thisWeek = mondayOf(MoveState.getTodayStr());

    const rows = [];
    for (let monday = first; monday <= last && rows.length < 520; monday = addDays(monday, 7)) {
      rows.push(`<div class="week-grid calendar-row${monday === thisWeek ? ' is-this-week' : ''}">${weekCells(monday, all)}</div>`);
    }
    return `<h1 style="margin:0;">${esc(plan.name)}</h1>
      <p class="muted">Click a session to open it, or a day's + to add a run.</p>
      ${dayNames()}${rows.join('')}`;
  }

  // The plan a new run on this date would join; none up to the last race already run,
  // on a race day, or after the last race
  function planFor(date) {
    const st = MoveState.getState();
    const raced = Object.entries(st.pastPlans)
      .filter(([path]) => path !== st.planPath)
      .map(([, plan]) => plan.raceDate);
    if (raced.some(raceDate => date <= raceDate)) return null;
    const plans = [{ path: null, plan: st.plan }, ...Object.entries(st.laterPlans).map(([path, plan]) => ({ path, plan }))]
      .filter(p => p.plan?.raceDate)
      .sort((a, b) => a.plan.raceDate.localeCompare(b.plan.raceDate));
    if (plans.some(p => p.plan.raceDate === date)) return null;
    return plans.find(p => date < p.plan.raceDate) || null;
  }

  function addOneOff(date) {
    ViewsToday.openActivitySheet();
    document.getElementById('act-date').value = date;
  }

  function openAddRun(date) {
    closeDetail();
    const target = planFor(date);
    if (!target) return addOneOff(date);
    const field = (id, label, attrs) =>
      `<div class="field-group"><label class="field-label" for="${id}">${label}</label><input id="${id}" class="field-input" ${attrs} /></div>`;
    ViewsToday.openSheet(`
      <p class="eyebrow">${esc(target.plan.name)}</p>
      <h2>Add a run</h2>
      ${field('new-date', 'Date', `type="date" value="${esc(date)}"`)}
      ${field('new-type', 'Workout Type', 'type="text" value="EASY"')}
      ${field('new-time', 'Planned Duration (h:mm:ss, or minutes)', 'type="text" placeholder="0:45:00"')}
      ${field('new-km', 'Distance in km (optional if a time is given)', 'type="text" inputmode="decimal"')}
      ${field('new-details', 'Session Notes / Structure', 'type="text"')}
      <p id="new-error" class="muted hidden" role="alert"></p>
      <div class="btn-stack">
        <button id="new-save-btn" class="btn btn-primary" type="button">Add to Plan</button>
        <button id="new-oneoff-btn" class="btn btn-secondary" type="button">Add a one-off activity instead</button>
        <button id="new-cancel-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);
    document.getElementById('new-cancel-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('new-oneoff-btn').addEventListener('click', () => addOneOff(document.getElementById('new-date').value || date));
    document.getElementById('new-save-btn').addEventListener('click', async () => {
      const value = (id) => document.getElementById(id).value.trim();
      const day = value('new-date');
      const chosen = day && planFor(day);
      const time = value('new-time');
      const km = value('new-km') ? Number(value('new-km').replace(',', '.')) : null;
      const timeOk = !time || /^(\d+|\d{1,2}:[0-5]\d:[0-5]\d)$/.test(time);
      const error = !chosen ? 'Choose a date after your last race and before the next one, not race day itself.'
        : !timeOk ? 'Enter the time as h:mm:ss, for example 0:45:00, or minutes, for example 45.'
        : km !== null && !(km > 0) ? 'Distance must be a number, or left empty.'
        : !time && !km ? 'Enter a time or a distance.' : '';
      if (error) {
        const el = document.getElementById('new-error');
        el.textContent = error;
        el.classList.remove('hidden');
        return;
      }
      const parts = time.split(':').map(Number);
      const workout = {
        id: `${(chosen.path || MoveState.getState().planPath || 'plan').replace(/^plans\/|\.json$/g, '')}-add-${Date.now().toString(36)}`,
        date: day,
        day: toDate(day).toLocaleDateString('en-GB', { weekday: 'long' }),
        week: ViewsWeek.getMondayWeekNumber(chosen.plan, { effectiveDate: day }),
        type: value('new-type').toUpperCase() || 'EASY',
        details: value('new-details'),
        addedByHand: true,
        ...(time ? { minutes: parts.length === 3 ? parts[0] * 60 + parts[1] + parts[2] / 60 : parts[0] } : {}),
        ...(km ? { distanceKm: km } : {})
      };
      const saving = MoveState.addWorkout(chosen.path, workout);
      ViewsToday.closeSheet();
      window.MoveApp?.renderCurrentTab();
      await saving;
      window.MoveApp?.renderCurrentTab();
    });
  }

  function markSelected() {
    document.querySelectorAll('.day-tile').forEach(btn => btn.classList.toggle('is-selected', btn.dataset.key === selected));
  }

  function closeDetail() {
    selected = null;
    markSelected();
  }

  function openDetail(key) {
    const item = items().find(x => x.key === key);
    if (!item) return ViewsToday.closeSheet();
    ViewsToday.openSheet(item.card() +
      '<div class="btn-stack"><button id="detail-close-btn" class="btn btn-ghost" type="button">Close</button></div>');
    // A view, not a form: the grid behind stays clickable and syncing carries on
    document.body.classList.add('sheet-detail');
    selected = key;
    markSelected();
    document.getElementById('detail-close-btn').addEventListener('click', ViewsToday.closeSheet);
    ViewsWeek.bindWorkoutEvents();
    ViewsToday.bindActivityEvents();
    ViewsStrength.bindEvents();
    ViewsPlan.bindRaceEvents();
    ViewsHikes.bindDayEvents();
  }

  // After the screen is redrawn, show the open session's new state
  function refreshDetail() {
    if (document.body.classList.contains('sheet-detail') && selected) openDetail(selected);
  }

  function bindGrid() {
    document.querySelectorAll('.day-tile').forEach(btn => btn.addEventListener('click', () => openDetail(btn.dataset.key)));
    document.querySelectorAll('.day-cell').forEach(cell => cell.addEventListener('click', (event) => {
      if (!event.target.closest('.day-tile')) openAddRun(cell.dataset.date);
    }));
    if (scrollWanted && MoveState.getState().activeTab === 'calendar') {
      const row = document.querySelector('.calendar-row.is-this-week');
      if (row) {
        row.scrollIntoView({ block: 'center' });
        scrollWanted = false;
      }
    }
  }

  return {
    isWide,
    wideQuery,
    render,
    weekColumns,
    bindGrid,
    refreshDetail,
    closeDetail,
    scrollToToday: () => { scrollWanted = true; }
  };
})();
