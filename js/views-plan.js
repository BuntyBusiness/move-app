const ViewsPlan = (() => {
  const esc = (v) => MoveState.escapeHtml(v);

  function daysUntil(dateStr) {
    return dateStr ? MoveState.daysUntil(dateStr) : null;
  }

  const isPast = (item) => Boolean(item.raceDate) && item.raceDate < MoveState.getTodayStr();

  function getDefaultEvents() {
    return [
      {
        id: 'malta-hm-2027',
        name: 'LifeStar Malta Half Marathon',
        raceDate: '2027-02-28',
        location: 'Mdina to Sliema, Malta',
        distance: '21.1 km',
        goalTime: 'Sub 2:05:00',
        notes: 'Net downhill from Mdina bastions to the Sliema waterfront promenade. Watch early quad load on the first 6 km descent.'
      },
      {
        id: 'lago-maggiore-2027',
        name: 'Lago Maggiore Marathon',
        raceDate: '2027-11-07',
        location: 'Arona – Verbania, Italy',
        distance: '42.2 km',
        goalTime: 'Finish Strong',
        notes: 'Fast point-to-point lakeside course along Lake Maggiore via Stresa and Baveno with gentle rolling undulations.'
      }
    ];
  }

  // Races saved by hand; the starter list applies only until something has been saved
  function getSavedEvents() {
    const st = MoveState.getState();
    const list = Array.isArray(st.extraPlans) ? st.extraPlans : [];
    return st.extraPlansStored || list.length ? list : getDefaultEvents();
  }

  // Details of a race that has a training plan file
  function fromPlan(plan, saved) {
    const meta = plan.eventMeta || {};
    const km = plan.raceDistanceKm ? `${Math.round(plan.raceDistanceKm * 10) / 10} km` : '';
    return {
      id: plan.id || plan.name,
      name: plan.name,
      raceDate: plan.raceDate,
      location: plan.location || meta.location || saved?.location || '',
      distance: plan.distance || saved?.distance || km,
      goalTime: plan.goalTime || saved?.goalTime || '',
      notes: plan.notes || meta.notes || saved?.notes || ''
    };
  }

  // Every race once: training plan files first, then hand-saved races on other dates
  function getRaces() {
    const st = MoveState.getState();
    const saved = getSavedEvents();
    const races = [];
    const addPlan = (plan, extra) => {
      if (!plan || !plan.raceDate || races.some(r => r.raceDate === plan.raceDate)) return;
      const match = saved.find(e => e.raceDate === plan.raceDate);
      races.push({ ...fromPlan(plan, match), plan, ...extra });
    };
    addPlan(st.plan, { active: true });
    MoveState.getPlanList().forEach(p => addPlan(st.pastPlans[p.path] || st.laterPlans[p.path], { path: p.path }));
    saved.forEach(e => {
      if (races.some(r => r.id === e.id || (r.plan && r.raceDate === e.raceDate))) return;
      const garmin = MoveState.garminFor('race', e.id, e.name);
      // A typed finish time is the official one and stays
      races.push({ ...e, saved: e, ...(garmin ? { garmin, finishTime: e.finishTime || garmin.duration } : {}) });
    });
    return races;
  }

  // The goal as the Plan tab shows it
  const raceGoal = (plan) =>
    getRaces().find(r => r.raceDate === plan.raceDate)?.goalTime ?? plan.goalTime ?? '';

  // Races with a training plan keep their date and cannot be deleted
  const hasTrainingPlan = (race) =>
    Boolean(race.plan) || MoveState.getPlanList().some(p => p.raceDate === race.raceDate);

  const raceRun = (plan) => {
    const workouts = plan?.workouts || [];
    return workouts.find(w => w.type === 'RACE') || workouts.find(w => w.date === plan.raceDate) || null;
  };

  // Races added by hand, with no training plan behind them
  const addedRaces = () => getRaces().filter(r => r.raceDate && !hasTrainingPlan(r));

  const raceId = (race) => String(race.id || race.name);

  const sharesDate = (race) => getRaces().some(r => r.raceDate === race.raceDate && raceId(r) !== raceId(race));

  // Races from a week ahead to race day get a button on Today
  function infoButtons() {
    return getRaces().filter(r => {
      const days = daysUntil(r.raceDate);
      return days !== null && days >= 0 && days <= 7;
    }).sort((a, b) => a.raceDate.localeCompare(b.raceDate)).map(r =>
      `<button type="button" class="btn btn-secondary race-info-btn" data-rid="${esc(raceId(r))}">Race info · ${esc(r.name)}</button>`).join('');
  }

  function bindInfoButtons() {
    document.querySelectorAll('.race-info-btn').forEach(btn => btn.addEventListener('click', () => {
      const race = getRaces().find(r => raceId(r) === btn.dataset.rid);
      if (race) openDetails(race);
    }));
  }

  // A finish time typed before statuses existed also means done
  const raceStatus = (race) => race.garmin ? 'done' : race.saved?.status || (race.finishTime ? 'done' : 'planned');

  // "21.1 km" as a number; null if there is none
  const raceKm = (race) => parseFloat(String(race.distance || '').replace(',', '.')) || null;

  // What was run: the logged distance, otherwise the race distance
  const doneKm = (race) => race.garmin?.distanceKm ?? race.saved?.distanceKm ?? raceKm(race);

  function renderRaceCard(race, label) {
    const status = raceStatus(race);
    const km = status === 'done' ? doneKm(race) : raceKm(race);
    const summary = [km ? `${km} km` : race.distance, status === 'done' ? race.finishTime : ''].filter(Boolean).join(' · ');
    const details = [race.location, race.goalTime ? `Goal ${race.goalTime}` : ''].filter(Boolean).join(' · ');
    return `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
          <span class="eyebrow" style="margin:0;">${esc(label)}</span>
          ${ViewsToday.statusBadge(status)}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
          ${ViewsToday.typeLabel(race.name, 'run')}
          <span class="eyebrow" style="margin:0;white-space:nowrap;">${esc(summary)}</span>
        </div>
        ${details ? `<p class="muted" style="margin:4px 0 0;">${esc(details)}</p>` : ''}
        ${ViewsGarmin.statsLine(race.garmin)}
        ${ViewsToday.actionButtons('race', `data-rid="${esc(raceId(race))}"`, status, true)}
      </div>
    `;
  }

  function openRaceLog(race) {
    ViewsToday.openSheet(`
      <p class="eyebrow">Manual Check-In</p>
      <h2>Log ${esc(race.name)}</h2>
      <div class="field-group"><label class="field-label" for="race-dist">Distance (km)</label>
        <input id="race-dist" class="field-input" type="text" inputmode="decimal" value="${esc(doneKm(race) ?? '')}" /></div>
      <div class="field-group"><label class="field-label" for="race-time">Time (h:mm:ss)</label>
        <input id="race-time" class="field-input" type="text" value="${esc(race.finishTime || '')}" /></div>
      <div class="field-group"><label class="field-label" for="race-pace">Avg Pace (optional)</label>
        <input id="race-pace" class="field-input" type="text" value="${esc(race.saved?.pace || '')}" /></div>
      <p id="race-error" class="muted hidden" role="alert"></p>
      <div class="btn-stack">
        <button id="save-race-log-btn" class="btn btn-sage" type="button">Save Race as Done</button>
        <button id="cancel-race-log-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);
    document.getElementById('cancel-race-log-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('save-race-log-btn').addEventListener('click', () => {
      const value = (id) => document.getElementById(id).value.trim();
      const time = parseFinishTime(value('race-time'));
      const distanceKm = value('race-dist') ? Number(value('race-dist').replace(',', '.')) : null;
      const error = value('race-time') && !time ? 'Enter the time as h:mm:ss, for example 2:04:30.'
        : distanceKm !== null && !(distanceKm > 0) ? 'Distance must be a number, or left empty.' : '';
      if (error) {
        const el = document.getElementById('race-error');
        el.textContent = error;
        el.classList.remove('hidden');
        return;
      }
      refreshAfter(saveEvent(race, { status: 'done', finishTime: time || '', distanceKm, pace: value('race-pace') || null }));
    });
  }

  function bindRaceEvents() {
    const on = (action, handler) => document.querySelectorAll(`.race-${action}-btn`).forEach(btn => btn.addEventListener('click', () => {
      const race = addedRaces().find(r => raceId(r) === btn.dataset.rid);
      if (race) handler(race);
    }));
    on('log', openRaceLog);
    on('edit', openEditor);
    on('skip', race => race.garmin ? ViewsGarmin.openLinked(race.garmin) : refreshAfter(saveEvent(race, { status: raceStatus(race) === 'skipped' ? 'planned' : 'skipped' })));
  }

  // The time logged for the race run, otherwise one typed on the race itself
  function finishTime(race) {
    const run = raceRun(race.plan);
    if (run) {
      const done = MoveState.resolveWorkout(run);
      if (done.status !== 'done') return '';
      return done.actualDuration && (done.garmin || done.log?.duration) ? done.actualDuration : '';
    }
    return raceStatus(race) === 'skipped' ? '' : race.finishTime || '';
  }

  // h:mm:ss, or mm:ss from 10 minutes up (so "2:05" is not read as two minutes)
  function parseFinishTime(raw) {
    const clean = raw.trim();
    return /^(\d{1,2}:[0-5]\d|[1-9]\d):[0-5]\d$/.test(clean) ? ViewsToday.normalizeHms(clean) : null;
  }

  async function saveEvent(race, changes) {
    const patch = race.saved?.id ? changes : { ...changes, id: `event-${Date.now()}` };
    const { garmin, ...plain } = race;
    await MoveState.saveRace(getSavedEvents(), race.saved || null, race.saved ? patch : { ...plain, ...patch });
  }

  // Shows the change straight away, then again once the upload has finished
  async function refreshAfter(saving) {
    ViewsToday.closeSheet();
    window.MoveApp?.renderCurrentTab();
    await saving;
    window.MoveApp?.renderCurrentTab();
  }

  function openEditor(race) {
    const item = race || {};
    const locked = Boolean(race) && hasTrainingPlan(race);
    const field = (id, label, value, attrs) =>
      `<div class="field-group"><label class="field-label" for="${id}">${label}</label>
        <input id="${id}" class="field-input" ${attrs} value="${esc(value)}" /></div>`;

    ViewsToday.openSheet(`
      <p class="eyebrow">${race ? 'Edit Race' : 'Add Race'}</p>
      <h2>${race ? esc(item.name) : 'New Race'}</h2>
      ${field('ev-name', 'Name', item.name, 'type="text" placeholder="e.g. Zurich Half Marathon"')}
      ${locked ? '' : field('ev-date', 'Race Date', item.raceDate, 'type="date"')}
      ${field('ev-loc', 'Location', item.location, 'type="text" placeholder="City, Country"')}
      ${field('ev-dist', 'Distance', race ? item.distance : '21.1 km', 'type="text" placeholder="21.1 km or 42.2 km"')}
      ${field('ev-goal', 'Goal Time / Target', item.goalTime, 'type="text" placeholder="e.g. Sub 2:05:00"')}
      ${field('ev-notes', 'Notes', item.notes, 'type="text" placeholder="Course notes, focus..."')}
      ${ViewsRaceInfo.formHtml(item.raceDate)}
      <p id="ev-error" class="muted hidden" role="alert">Add a race date to save the race-day details.</p>
      <div class="btn-stack">
        <button id="save-ev-btn" class="btn btn-primary" type="button">Save Race</button>
        ${race?.garmin ? '<button id="unlink-btn" class="btn btn-secondary" type="button">Unlink Garmin</button>' : ''}
        ${race && !locked ? '<button id="delete-ev-btn" class="btn btn-secondary" type="button">Delete Race</button>' : ''}
        <button id="cancel-ev-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);

    document.getElementById('cancel-ev-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('unlink-btn')?.addEventListener('click', () => ViewsGarmin.unlink(race.garmin.id));
    document.getElementById('delete-ev-btn')?.addEventListener('click', () => {
      if (!window.confirm('Delete this race?')) return;
      const info = sharesDate(race) ? null : race.raceDate;
      refreshAfter(Promise.all([
        MoveState.deleteRace(getSavedEvents(), race.saved),
        info ? ViewsRaceInfo.save(info, '', {}, false) : null
      ]));
    });
    document.getElementById('save-ev-btn').addEventListener('click', () => {
      const value = (id) => document.getElementById(id).value.trim();
      const fields = {
        name: value('ev-name'),
        location: value('ev-loc'),
        distance: value('ev-dist'),
        goalTime: value('ev-goal'),
        notes: value('ev-notes')
      };
      if (!fields.name) return;
      if (!locked) fields.raceDate = value('ev-date');

      // Only the details that were altered are saved
      const changed = !race ? fields : Object.fromEntries(Object.entries(fields)
        .filter(([k, v]) => v !== String(item[k] ?? '').trim()));
      const oldDate = item.raceDate || '';
      const newDate = locked ? oldDate : fields.raceDate;
      const info = ViewsRaceInfo.readChanges(oldDate);
      if (!newDate && Object.values(info).some(Boolean)) {
        document.getElementById('ev-error').classList.remove('hidden');
        return;
      }
      const raceChanged = !race || Object.keys(changed).length > 0;
      if (!raceChanged && !Object.keys(info).length) return ViewsToday.closeSheet();

      const saving = [ViewsRaceInfo.save(oldDate, newDate, info, Boolean(race) && sharesDate(race))];
      if (raceChanged) {
        saving.push(race?.active || race?.path
          ? MoveState.savePlanFields(race.path || null, changed)
          : saveEvent(race || {}, changed));
      }
      refreshAfter(Promise.all(saving));
    });
  }

  // Past training runs, week by week, view only
  function runsHtml(plan) {
    const runs = (plan?.workouts || []).map(MoveState.resolveWorkout);
    if (!runs.length) return '';
    const weeks = [...new Set(runs.map(r => r.week))].sort((a, b) => a - b);
    return weeks.map(week => `
      <h3 style="margin:14px 0 2px;">Week ${esc(week)}</h3>
      ${runs.filter(r => r.week === week)
        .sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate))
        .map(r => {
          const done = r.status === 'done';
          const km = done ? r.actualDistanceKm : r.estimatedKm;
          const time = done && (r.garmin || r.log?.duration) ? r.actualDuration : '';
          const detail = [r.effectiveDate, km ? `${km} km` : '', time].filter(Boolean).join(' · ');
          return `<div class="tick-row">
            <div class="tick-text"><strong>${esc(r.type)}</strong><div class="muted">${esc(detail)}</div>${ViewsGarmin.statsLine(r.garmin)}
              ${r.garmin ? `<button type="button" class="plan-text-action past-unlink-btn" data-gid="${esc(r.garmin.id)}">Unlink Garmin</button>` : ''}</div>
            ${ViewsToday.statusBadge(done ? 'done' : 'skipped')}
          </div>`;
        }).join('')}
    `).join('');
  }

  function openDetails(race) {
    const past = isPast(race);
    // A race logged on the day can have its time changed here too
    const showFinish = past || Boolean(finishTime(race));
    const facts = [
      ['Location', race.location],
      ['Distance', race.distance],
      ['Goal', race.goalTime],
      ['Notes', race.notes]
    ].filter(([, v]) => v);

    ViewsToday.openSheet(`
      <p class="eyebrow">${esc(race.raceDate || 'Date to be decided')}</p>
      <h2>${esc(race.name)}</h2>
      ${ViewsRaceInfo.html(race.raceDate)}
      ${facts.map(([label, v]) => `<p class="eyebrow" style="margin:10px 0 2px;">${label}</p><p class="muted" style="margin:0;">${esc(v)}</p>`).join('')}
      ${showFinish ? `
        <div class="field-group" style="margin-top:14px;">
          <label class="field-label" for="ev-finish">Finish time (h:mm:ss)</label>
          <input id="ev-finish" class="field-input" type="text" value="${esc(finishTime(race))}" placeholder="2:04:30" />
        </div>
        <p id="ev-finish-error" class="muted hidden" role="alert">Enter the time as h:mm:ss, for example 2:04:30.</p>
      ` : ''}
      <div class="btn-stack">
        ${showFinish ? '<button id="save-finish-btn" class="btn btn-sage" type="button">Save Finish Time</button>' : ''}
        <button id="edit-ev-btn" class="btn btn-secondary" type="button">Edit</button>
        ${ViewsCalendar.isWide() && ViewsUpload.canRemove(race.plan) ? '<button id="remove-plan-btn" class="btn btn-secondary" type="button">Remove plan</button>' : ''}
        <button id="close-ev-btn" class="btn btn-ghost" type="button">Close</button>
      </div>
      ${past ? runsHtml(race.plan) : ''}
    `);
    document.getElementById('bottom-sheet').scrollTop = 0;

    ViewsRaceInfo.bindTicks(race.raceDate);
    document.getElementById('close-ev-btn').addEventListener('click', ViewsToday.closeSheet);
    document.querySelectorAll('.past-unlink-btn').forEach(btn => btn.addEventListener('click', () => ViewsGarmin.unlink(btn.dataset.gid)));
    document.getElementById('edit-ev-btn').addEventListener('click', () => openEditor(race));
    document.getElementById('remove-plan-btn')?.addEventListener('click', () => ViewsUpload.removePlan(race.raceDate));
    document.getElementById('save-finish-btn')?.addEventListener('click', () => {
      const raw = document.getElementById('ev-finish').value.trim();
      const run = raceRun(race.plan);
      const time = parseFinishTime(raw);
      // Only a hand-typed time can be cleared; a logged run keeps what it has
      if (!time && (raw || run)) {
        document.getElementById('ev-finish-error').classList.remove('hidden');
        return;
      }
      let saving;
      if (run) {
        const current = MoveState.resolveWorkout(run);
        // An already logged run keeps its distance; a new time drops the old pace
        const patch = { status: 'done', duration: time };
        if (current.log?.status !== 'done') patch.distanceKm = current.actualDistanceKm ?? current.estimatedKm;
        if (time !== current.log?.duration) patch.pace = null;
        saving = MoveState.saveWorkoutLog(run, patch);
      } else {
        const patch = { finishTime: time || '' };
        if (time) patch.status = 'done';
        if ((time || '') !== (race.finishTime || '')) patch.pace = null;
        saving = saveEvent(race, patch);
      }
      refreshAfter(saving);
    });
  }

  function renderCard(race) {
    const past = isPast(race);
    const days = daysUntil(race.raceDate);
    const side = past || finishTime(race)
      ? finishTime(race)
      : days === null ? '' : days === 0 ? 'Race day' : days === 1 ? '1 day to go' : `${days} days to go`;
    return `
      <button type="button" class="${race.active && !past ? 'card-ice' : 'card'} race-card" data-eid="${esc(race.id || race.name)}">
        <span>
          <span class="eyebrow">${esc(race.raceDate || 'TBD')}</span>
          <span class="race-name">${esc(race.name)}</span>
        </span>
        ${side ? `<span class="countdown-label">${esc(side)}</span>` : ''}
      </button>
    `;
  }

  // The hike being looked at, if any
  const openHike = () => ViewsHikes.findHike(MoveState.getState().openHike);

  function render() {
    const hike = openHike();
    if (hike) return ViewsHikes.renderHike(hike);
    const today = MoveState.getTodayStr();
    const hikes = ViewsHikes.getHikes();
    const comingHikes = hikes.filter(h => ViewsHikes.lastDate(h) >= today)
      .sort((a, b) => ViewsHikes.firstDate(a).localeCompare(ViewsHikes.firstDate(b)));
    const races = getRaces();
    const date = (r) => r.raceDate || '9999-12-31';
    const upcoming = races.filter(r => !isPast(r)).sort((a, b) => date(a).localeCompare(date(b)));
    // Raced races and finished hikes together, newest first
    const past = [
      ...races.filter(isPast).map(r => ({ date: date(r), html: renderCard(r) })),
      ...hikes.filter(h => ViewsHikes.lastDate(h) < today).map(h => ({ date: ViewsHikes.lastDate(h), html: ViewsHikes.renderListCard(h) }))
    ].sort((a, b) => b.date.localeCompare(a.date));

    return `
      <div class="plan-header-row">
        <h1>Plans &amp; Races</h1>
        <div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;">
          ${ViewsCalendar.isWide() ? `
            <button id="template-btn" type="button" class="btn btn-secondary btn-compact-add">Download template</button>
            <button id="upload-plan-btn" type="button" class="btn btn-secondary btn-compact-add">Upload plan</button>` : ''}
          <button id="add-plan-event-btn" type="button" class="btn btn-primary btn-compact-add">+ Add</button>
        </div>
      </div>
      <div class="race-list">${upcoming.map(renderCard).join('')}</div>
      ${ViewsCalendar.isWide() || comingHikes.length ? `
        <div class="plan-header-row" style="margin-top:8px;flex-wrap:wrap;">
          <h2 style="margin:0;">Hikes</h2>
          ${ViewsCalendar.isWide() ? `<div style="display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;">
            <button id="hike-template-btn" type="button" class="btn btn-secondary btn-compact-add">Download template</button>
            <button id="upload-hike-btn" type="button" class="btn btn-secondary btn-compact-add">Upload hike</button>
            <button id="add-hike-btn" type="button" class="btn btn-primary btn-compact-add">+ Add</button>
          </div>` : ''}
        </div>
        <div class="race-list">${comingHikes.map(ViewsHikes.renderListCard).join('')}</div>` : ''}
      ${past.length ? `<p class="eyebrow" style="margin-top:8px;margin-bottom:0;">Past</p><div class="race-list">${past.map(p => p.html).join('')}</div>` : ''}
    `;
  }

  function bindEvents() {
    const hike = openHike();
    if (hike) return ViewsHikes.bindHikeEvents(hike);
    ViewsHikes.bindListEvents();
    document.getElementById('template-btn')?.addEventListener('click', ViewsUpload.downloadTemplate);
    document.getElementById('upload-plan-btn')?.addEventListener('click', ViewsUpload.chooseFile);
    document.getElementById('add-plan-event-btn')?.addEventListener('click', () => openEditor(null));
    document.querySelectorAll('.race-card[data-eid]').forEach(btn => btn.addEventListener('click', () => {
      const race = getRaces().find(r => String(r.id || r.name) === btn.dataset.eid);
      if (race) openDetails(race);
    }));
  }

  return {
    render,
    bindEvents,
    raceGoal,
    addedRaces,
    raceStatus,
    doneKm,
    renderRaceCard,
    bindRaceEvents,
    infoButtons,
    bindInfoButtons
  };
})();
