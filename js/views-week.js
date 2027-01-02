const ViewsWeek = (() => {
  const esc = (v) => MoveState.escapeHtml(v);

  const ICONS = {
    log: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="16 3 21 8 8 21 3 21 3 16 16 3"></polygon></svg>',
    move: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="17 1 21 5 17 9"></polyline><line x1="3" y1="5" x2="21" y2="5"></line><polyline points="7 23 3 19 7 15"></polyline><line x1="21" y1="19" x2="3" y2="19"></line></svg>',
    skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>'
  };

  const BACK_ICON = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"></path><path d="M4 9h10a6 6 0 0 1 0 12h-3"></path></svg>';

  function parseIsoDateLocal(dateStr) {
    if (!dateStr) return null;
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function getMondayOfWeek(dateObj) {
    const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
    const diffFromMonday = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - diffFromMonday);
    return d;
  }

  function getMondayWeekNumber(plan, workout) {
    const effStr = workout.effectiveDate || workout.date;
    const effDate = parseIsoDateLocal(effStr);
    const startStr = plan?.startDate || plan?.workouts?.[0]?.date;
    const startDate = parseIsoDateLocal(startStr);

    if (effDate && startDate) {
      const planWeek1Monday = getMondayOfWeek(startDate);
      const effWeekMonday = getMondayOfWeek(effDate);
      const weekDiff = Math.round((effWeekMonday - planWeek1Monday) / (7 * 86400000)) + 1;
      return weekDiff; // may fall before or after the plan
    }

    return workout.week || 1;
  }

  // Monday of a plan week, as YYYY-MM-DD
  function getWeekStart(plan, weekNo) {
    const d = getMondayOfWeek(parseIsoDateLocal(plan.startDate || plan.workouts[0].date));
    d.setDate(d.getDate() + (weekNo - 1) * 7);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  // "4–10 Jan", or "28 Dec – 3 Jan" across two months
  function getWeekRangeLabel(plan, weekNo) {
    const start = getMondayOfWeek(parseIsoDateLocal(plan.startDate || plan.workouts[0].date));
    start.setDate(start.getDate() + (weekNo - 1) * 7);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    const fmt = (d) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    return start.getMonth() === end.getMonth()
      ? `${start.getDate()}–${fmt(end)}`
      : `${fmt(start)} – ${fmt(end)}`;
  }

  function getDayNameMonToSun(dateStr, fallbackDay) {
    const d = parseIsoDateLocal(dateStr);
    if (!d) return fallbackDay || '';
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return names[d.getDay()];
  }

  function daysUntil(dateStr) {
    const target = parseIsoDateLocal(dateStr);
    if (!target) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.round((target - now) / 86400000);
  }

  function openEditPlanWorkoutSheet(workout) {
    const currentType = workout.type || 'EASY';
    const currentTime = MoveState.formatDuration(workout.minutes);
    const currentKm = workout.estimatedKm ?? workout.targetDistanceKm ?? '';
    const currentDate = workout.effectiveDate || workout.date || '';
    const currentDetails = workout.details || '';

    ViewsToday.openSheet(`
      <p class="eyebrow">Edit Planned Session</p>
      <h2>Edit ${esc(currentType)}</h2>
      <div class="field-group">
        <label class="field-label" for="edit-w-type">Workout Type</label>
        <input id="edit-w-type" class="field-input" type="text" value="${esc(currentType)}" placeholder="EASY, TEMPO, INTERVALS, LONG RUN" />
      </div>
      <div class="field-group">
        <label class="field-label" for="edit-w-date">Scheduled Date</label>
        <input id="edit-w-date" class="field-input" type="date" value="${esc(currentDate)}" />
      </div>
      <div class="field-group">
        <label class="field-label" for="edit-w-time">Planned Duration (h:mm:ss)</label>
        <input id="edit-w-time" class="field-input" type="text" value="${esc(currentTime)}" placeholder="${workout.isRace ? 'No goal time set' : '0:45:00'}" ${workout.isRace ? 'readonly style="opacity:0.6;"' : ''} />
        ${workout.isRace ? '<p class="muted" style="margin:4px 0 0;">From your goal time. Change it on the Plan tab.</p>' : ''}
      </div>
      <div class="field-group">
        <label class="field-label" for="edit-w-km">Estimated Distance (km)</label>
        <input id="edit-w-km" class="field-input" type="number" step="0.1" min="0" value="${esc(currentKm)}" placeholder="7.5" />
      </div>
      <div class="field-group">
        <label class="field-label" for="edit-w-details">Session Notes / Structure</label>
        <input id="edit-w-details" class="field-input" type="text" value="${esc(currentDetails)}" placeholder="Warm-up, paces, cues..." />
      </div>
      <p id="edit-w-error" class="muted hidden" role="alert">Enter the time as h:mm:ss, for example 0:45:00, or minutes, for example 45.</p>
      <div class="btn-stack">
        <button id="save-edit-w-btn" class="btn btn-primary" type="button">Save Changes</button>
        ${workout.garmin ? '<button id="unlink-btn" class="btn btn-secondary" type="button">Unlink Garmin</button>' : ''}
        ${workout.addedByHand && ViewsCalendar.isWide() ? '<button id="delete-w-btn" class="btn btn-secondary" type="button">Delete Run</button>' : ''}
        <button id="cancel-edit-w-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);

    document.getElementById('unlink-btn')?.addEventListener('click', () => ViewsGarmin.unlink(workout.garmin.id));
    document.getElementById('delete-w-btn')?.addEventListener('click', async () => {
      if (!window.confirm('Delete this run?')) return;
      const source = MoveState.findPlanOf(workout.id);
      if (!source) return;
      const saving = MoveState.deleteWorkout(source.path, workout.id);
      ViewsToday.closeSheet();
      window.MoveApp?.renderCurrentTab();
      await saving;
      window.MoveApp?.renderCurrentTab();
    });

    document.getElementById('cancel-edit-w-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('save-edit-w-btn').addEventListener('click', async () => {
      const nextType = document.getElementById('edit-w-type').value.trim().toUpperCase() || currentType;
      const nextDate = document.getElementById('edit-w-date').value || currentDate;
      const timeRaw = document.getElementById('edit-w-time').value.trim();
      const timeChanged = !workout.isRace && timeRaw !== currentTime;
      if (timeChanged && timeRaw && !/^(\d+|\d{1,2}:[0-5]\d:[0-5]\d)$/.test(timeRaw)) {
        document.getElementById('edit-w-error').classList.remove('hidden');
        return;
      }
      const kmRaw = document.getElementById('edit-w-km').value;
      const kmVal = parseFloat(kmRaw);
      const kmChanged = kmRaw !== String(currentKm);
      const nextDetails = document.getElementById('edit-w-details').value.trim();

      // Only the details that were altered are saved
      const source = MoveState.findPlanOf(workout.id);
      const changes = {};
      if (nextType !== currentType) changes.type = nextType;
      // Only rewrite the planned date if it was actually changed
      if (nextDate !== currentDate) {
        changes.date = nextDate;
        changes.day = getDayNameMonToSun(nextDate, workout.day);
      }
      if (timeChanged) {
        const parts = timeRaw.split(':').map(Number);
        changes.minutes = !timeRaw ? null : parts.length === 3 ? parts[0] * 60 + parts[1] + parts[2] / 60 : parts[0];
      }
      // A typed distance stays; a cleared one is worked out again (B5)
      if (kmChanged) {
        changes.distanceKm = kmVal > 0 ? kmVal : null;
        changes.estimatedKm = null;
      }
      if (nextDetails !== currentDetails.trim()) changes.details = nextDetails;

      // A new planned date replaces any earlier move
      if (nextDate !== currentDate && workout.log?.movedToDate) {
        await MoveState.saveWorkoutLog(workout, { movedToDate: null });
      }

      if (source && Object.keys(changes).length) {
        await MoveState.saveWorkout(source.path, workout.id, changes);
      }

      ViewsToday.closeSheet();
      if (window.MoveApp) window.MoveApp.renderCurrentTab();
    });
  }

  function renderPlanProgressHero(plan, resolvedAll, totalWeeks, currentWeek, selectedWeek) {
    const nonRace = resolvedAll.filter(w => w.type !== 'RACE');
    const completed = nonRace.filter(w => w.status === 'done');
    const totalPlannedKm = nonRace.reduce((sum, w) => sum + (w.estimatedKm || 0), 0);
    const doneKm = completed.reduce((sum, w) => sum + (w.actualDistanceKm || 0), 0);
    const pctKm = totalPlannedKm > 0 ? Math.min(100, Math.round((doneKm / totalPlannedKm) * 100)) : 0;
    const daysLeft = daysUntil(plan.raceDate);
    const subtitleParts = [];
    const goal = ViewsPlan.raceGoal(plan);
    if (goal) subtitleParts.push(`Target ${goal}`);
    if (plan.location) subtitleParts.push(plan.location);
    if (!subtitleParts.length) subtitleParts.push(`Week ${Math.min(Math.max(selectedWeek >= 1 && selectedWeek <= totalWeeks ? selectedWeek : currentWeek, 1), totalWeeks)} of ${totalWeeks}`);

    const segments = [];
    for (let w = 1; w <= totalWeeks; w++) {
      let stateClass = 'is-future';
      if (w < currentWeek) stateClass = 'is-done';
      else if (w === currentWeek) stateClass = 'is-active';
      const selectedClass = w === selectedWeek ? 'is-selected' : '';

      segments.push(`
        <button type="button" class="week-seg ${stateClass} ${selectedClass}" data-week="${w}" aria-label="Week ${w}">
          <span class="week-seg-line"></span>
          <span class="week-seg-label">W${w}</span>
        </button>
      `);
    }

    return `
      <div class="week-hero-card">
        <div class="week-hero-top">
          <div class="week-hero-header">
            <div>
              <h1 class="week-hero-title">${esc(plan.name)}</h1>
              <p class="week-hero-sub">${esc(subtitleParts.join(' · '))}</p>
            </div>
            ${daysLeft !== null && daysLeft >= 0 ? `
              <div class="week-countdown">
                <div class="week-countdown-num">${daysLeft || 'Race'}</div>
                <div class="week-countdown-label">${daysLeft === 0 ? 'Day' : daysLeft === 1 ? 'Day to go' : 'Days to go'}</div>
              </div>
            ` : ''}
          </div>

          <div class="week-hero-bar" role="progressbar" aria-valuenow="${pctKm}" aria-valuemin="0" aria-valuemax="100">
            <div class="week-hero-bar-fill" style="width:${pctKm}%;"></div>
          </div>

          <div class="week-hero-stats">
            <span>${doneKm.toFixed(1)} km done</span>
            <span>${pctKm}% complete</span>
            <span>${completed.length} / ${nonRace.length} sessions</span>
          </div>
        </div>

        <div class="week-hero-volume">
          <p class="week-volume-title">Weekly Volume</p>
          <div class="week-strip" role="group" aria-label="Weeks progress">
            ${segments.join('')}
          </div>
        </div>
      </div>
    `;
  }

  // "00:45:00" or "45:00" in seconds
  const seconds = (duration) => String(duration || '').split(':').reduce((sum, part) => sum * 60 + (Number(part) || 0), 0);

  // Everything marked done in the week: time, distance on foot and climb
  function allActivityLine(workouts, sessions, activities, races, hikeDays) {
    const done = [
      ...workouts.filter(w => w.status === 'done')
        .map(w => ({ secs: seconds(w.actualDuration), km: w.actualDistanceKm, climb: w.garmin?.ascentM })),
      // A time typed on the session beats its set minutes
      ...sessions.filter(s => s.status === 'done')
        .map(s => ({ secs: seconds(s.log?.duration) || (s.minutes || 0) * 60 })),
      ...activities.filter(a => a.status === 'done').map(a => ({
        secs: seconds(a.duration),
        km: ['bike', 'swim', 'strength'].includes(a.type) ? 0 : a.distanceKm,
        climb: a.climbM
      })),
      ...races.filter(r => ViewsPlan.raceStatus(r) === 'done')
        .map(r => ({ secs: seconds(r.finishTime), km: ViewsPlan.doneKm(r), climb: r.garmin?.ascentM })),
      // Your own time, otherwise the planned moving time
      ...hikeDays.filter(d => d.kind === 'hike' && d.status === 'done')
        .map(d => ({ secs: (d.actual || d.moving || 0) * 60, km: d.km, climb: d.up, drop: d.down }))
    ];
    const total = (key) => done.reduce((sum, item) => sum + (Number(item[key]) || 0), 0);
    const mins = Math.round(total('secs') / 60);
    const km = total('km');
    const climb = Math.round(total('climb'));
    const drop = Math.round(total('drop'));
    const parts = [
      mins ? (mins >= 60 ? `${Math.floor(mins / 60)} h ` : '') + `${mins % 60} min` : '',
      km ? `${km.toFixed(1)} km on foot` : '',
      climb ? `${climb} m ascent` : '',
      drop ? `${drop} m descent` : ''
    ].filter(Boolean);
    // Always there, so the header does not shift from week to week
    return `<p class="muted" style="margin:0;padding-left:8px;">All activity: ${parts.join(' · ') || '–'}</p>`;
  }

  function renderWorkoutRow(w) {
    const dayLabel = getDayNameMonToSun(w.effectiveDate, w.day);

    const actualOrTarget = w.status === 'done'
      ? `${w.actualDistanceKm ?? w.estimatedKm} km${w.actualDuration ? ` · ${w.actualDuration}` : ''}`
      : `${w.minutes ? `${MoveState.formatDuration(w.minutes)} · ${w.isRace ? '' : '~'}` : ''}${w.estimatedKm} km`;

    return `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
          <span class="eyebrow" style="margin:0;">${esc(dayLabel)} · ${esc(w.effectiveDate)}</span>
          ${ViewsToday.statusBadge(w.source === 'garmin' ? 'done' : w.status)}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
          ${ViewsToday.typeLabel(w.type)}
          <span class="eyebrow" style="margin:0;white-space:nowrap;">${esc(actualOrTarget)}</span>
        </div>
        ${w.details ? `<p class="muted" style="margin:4px 0 0;">${esc(w.details)}</p>` : ''}
        ${ViewsGarmin.statsLine(w.garmin)}

        <div class="icon-action-row">
          <button type="button" class="icon-action-btn ${w.status === 'done' ? 'is-done' : ''} week-log-btn" data-wid="${esc(w.id)}" aria-label="${w.status === 'done' ? 'Edit log' : 'Log run'}" title="${w.status === 'done' ? 'Edit Log' : 'Log Run'}">
            ${ICONS.log}
            <span>Log</span>
          </button>
          <button type="button" class="icon-action-btn week-edit-plan-btn" data-wid="${esc(w.id)}" aria-label="Edit planned workout" title="Edit">
            ${ICONS.edit}
            <span>Edit</span>
          </button>
          <button type="button" class="icon-action-btn week-move-btn" data-wid="${esc(w.id)}" aria-label="Move day" title="Move">
            ${ICONS.move}
            <span>Move</span>
          </button>
          <button type="button" class="icon-action-btn ${w.status === 'skipped' ? 'is-skipped' : ''} week-skip-btn" data-wid="${esc(w.id)}" aria-label="${w.status === 'skipped' ? 'Undo skip' : 'Skip run'}" title="${w.status === 'skipped' ? 'Undo' : 'Skip'}">
            ${w.status === 'skipped' ? ICONS.undo : ICONS.skip}
            <span>${w.status === 'skipped' ? 'Undo' : 'Skip'}</span>
          </button>
        </div>
      </div>
    `;
  }

  function render() {
    const st = MoveState.getState();
    const plan = st.plan;

    if (!plan || !Array.isArray(plan.workouts)) {
      return `
        <div class="card-ice">
          <p class="eyebrow">Week View</p>
          <h1>No training plan loaded</h1>
          <p class="muted">Connect <code>move-data</code> via <strong>Setup</strong> in the top right.</p>
        </div>
      `;
    }

    const totalWeeks = plan.totalWeeks || 10;
    const currentWeek = getMondayWeekNumber(plan, { effectiveDate: MoveState.getTodayStr() });
    const selectedWeek = st.selectedWeek ?? currentWeek;
    const activities = MoveState.getActivities().map(a => ({ ...a, week: getMondayWeekNumber(plan, { effectiveDate: a.date }) }));
    const strength = MoveState.getStrengthSessions()
      .map(s => ({ ...s, week: getMondayWeekNumber(plan, s) }));
    const resolvedAll = MoveState.getPlanWorkouts().map(raw => {
      const resolved = MoveState.resolveWorkout(raw);
      return {
        ...resolved,
        week: getMondayWeekNumber(plan, resolved)
      };
    });

    const races = ViewsPlan.addedRaces()
      .map(r => ({ ...r, week: getMondayWeekNumber(plan, { effectiveDate: r.raceDate }) }));

    const hikeDays = ViewsHikes.allDays()
      .map(d => ({ ...d, week: getMondayWeekNumber(plan, { effectiveDate: d.date }) }));

    const usedWeeks = [currentWeek, ...hikeDays.map(d => d.week), ...resolvedAll.map(w => w.week), ...activities.map(a => a.week), ...strength.map(s => s.week), ...races.map(r => r.week)];
    const firstWeek = Math.min(1, ...usedWeeks);
    const lastWeek = Math.max(totalWeeks, ...usedWeeks);
    const inPlan = selectedWeek >= 1 && selectedWeek <= totalWeeks;
    const arrow = (step, symbol, label) => {
      const target = selectedWeek + step;
      const off = target < firstWeek || target > lastWeek;
      return `<button type="button" class="week-arrow" data-week="${target}" aria-label="${label}" ${off ? 'disabled' : ''} style="width:32px;height:44px;padding:0;border:0;background:none;color:inherit;font-size:24px;${off ? 'opacity:0.35;' : ''}">${symbol}</button>`;
    };

    // Fixed width, so the arrows stay put. Away from this week, the date leads back to it.
    const rangeLabel = esc(getWeekRangeLabel(plan, selectedWeek));
    const dateStyle = 'width:148px;height:44px;margin:0;padding:0;display:flex;align-items:center;justify-content:center;gap:6px;font-size:18px;font-weight:700;white-space:nowrap;';
    const dateControl = selectedWeek === currentWeek
      ? `<h2 style="${dateStyle}">${rangeLabel}</h2>`
      : `<button type="button" class="week-home" aria-label="${rangeLabel}. Back to this week" style="${dateStyle}border:0;background:none;color:inherit;font-family:inherit;">${rangeLabel}${BACK_ICON}</button>`;

    const weekWorkouts = resolvedAll.filter(w => w.week === selectedWeek);
    const weekEstKm = weekWorkouts.reduce((sum, w) => sum + (w.estimatedKm || 0), 0);
    const weekDoneKm = weekWorkouts.reduce((sum, w) => sum + (w.status === 'done' ? (w.actualDistanceKm || 0) : 0), 0);

    const rows = [
      ...weekWorkouts.map(w => ({ date: w.effectiveDate, html: renderWorkoutRow(w) })),
      ...strength.filter(s => s.week === selectedWeek).map(s => ({
        date: s.effectiveDate,
        html: ViewsStrength.renderCard(s, `${getDayNameMonToSun(s.effectiveDate)} · ${s.effectiveDate}`)
      })),
      ...activities.filter(a => a.week === selectedWeek).map(a => ({
        date: a.date,
        html: ViewsToday.renderAddedCard(a, `${getDayNameMonToSun(a.date)} · ${a.date}`)
      })),
      ...races.filter(r => r.week === selectedWeek).map(r => ({
        date: r.raceDate,
        html: ViewsPlan.renderRaceCard(r, `${getDayNameMonToSun(r.raceDate)} · ${r.raceDate}`)
      })),
      ...hikeDays.filter(d => d.week === selectedWeek).map(d => ({
        date: d.date,
        html: ViewsHikes.renderDayCard(d, ViewsHikes.dayLabel(d.date))
      }))
    ].sort((a, b) => a.date.localeCompare(b.date));

    return `
      ${renderPlanProgressHero(plan, resolvedAll.filter(w => plan.workouts.some(p => p.id === w.id)), totalWeeks, currentWeek, selectedWeek)}

      <div style="padding:0 2px;">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
        <div style="display:flex;align-items:center;">
          ${arrow(-1, '‹', 'Previous week')}${dateControl}${arrow(1, '›', 'Next week')}
        </div>
        ${inPlan || weekWorkouts.length ? `<span class="muted">${weekDoneKm.toFixed(1)} / ${weekEstKm.toFixed(1)} km</span>` : ''}
      </div>
      ${allActivityLine(weekWorkouts, strength.filter(s => s.week === selectedWeek), activities.filter(a => a.week === selectedWeek), races.filter(r => r.week === selectedWeek), hikeDays.filter(d => d.week === selectedWeek))}
      </div>

      ${ViewsCalendar.isWide() ? ViewsCalendar.weekColumns(getWeekStart(plan, selectedWeek)) : `
      <div style="display:flex;flex-direction:column;gap:10px;">
        ${rows.length
          ? rows.map(r => r.html).join('')
          : '<div class="card"><p class="muted" style="margin:0;">No sessions scheduled for this week.</p></div>'}
      </div>`}
    `;
  }

  function bindEvents() {
    // On a wide window the buttons live in the side panel, which binds its own
    if (ViewsCalendar.isWide()) ViewsCalendar.bindGrid();
    else {
      ViewsToday.bindActivityEvents();
      ViewsStrength.bindEvents();
      ViewsPlan.bindRaceEvents();
      ViewsHikes.bindDayEvents();
      bindWorkoutEvents();
    }

    document.querySelectorAll('.week-seg, .week-arrow').forEach(btn => {
      btn.addEventListener('click', () => {
        const wk = parseInt(btn.dataset.week, 10);
        if (!Number.isFinite(wk)) return;
        const st = MoveState.getState();
        st.selectedWeek = wk;
        MoveState.saveCache();
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    });

    document.querySelector('.week-home')?.addEventListener('click', () => {
      MoveState.getState().selectedWeek = null;
      MoveState.saveCache();
      window.MoveApp?.renderCurrentTab();
    });
  }

  function bindWorkoutEvents() {
    const st = MoveState.getState();
    const resolvedAll = MoveState.getPlanWorkouts().map(raw => {
      const resolved = MoveState.resolveWorkout(raw);
      return {
        ...resolved,
        week: getMondayWeekNumber(st.plan, resolved)
      };
    });
    const findWorkout = (id) => resolvedAll.find(w => w.id === id);

    document.querySelectorAll('.week-log-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = findWorkout(btn.dataset.wid);
        if (w) ViewsToday.openLogSheet(w);
      });
    });

    document.querySelectorAll('.week-edit-plan-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = findWorkout(btn.dataset.wid);
        if (w) openEditPlanWorkoutSheet(w);
      });
    });

    document.querySelectorAll('.week-move-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = findWorkout(btn.dataset.wid);
        if (w) ViewsToday.openMoveSheet(w);
      });
    });

    document.querySelectorAll('.week-skip-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const w = findWorkout(btn.dataset.wid);
        if (!w) return;
        if (w.garmin) return ViewsGarmin.openLinked(w.garmin);
        const nextStatus = w.status === 'skipped' ? 'planned' : 'skipped';
        await MoveState.saveWorkoutLog(w, { status: nextStatus });
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    });
  }

  return {
    render,
    bindEvents,
    openEditPlanWorkoutSheet,
    renderWorkoutRow,
    bindWorkoutEvents,
    getMondayWeekNumber
  };
})();
