const ViewsWeek = (() => {
  const ICONS = {
    log: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="16 3 21 8 8 21 3 21 3 16 16 3"></polygon></svg>',
    move: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="17 1 21 5 17 9"></polyline><line x1="3" y1="5" x2="21" y2="5"></line><polyline points="7 23 3 19 7 15"></polyline><line x1="21" y1="19" x2="3" y2="19"></line></svg>',
    skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>'
  };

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
      return Math.max(1, Math.min(plan?.totalWeeks || 52, weekDiff));
    }

    return workout.week || 1;
  }

  function getDayNameMonToSun(dateStr, fallbackDay) {
    const d = parseIsoDateLocal(dateStr);
    if (!d) return fallbackDay || '';
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return names[d.getDay()];
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const target = parseIsoDateLocal(dateStr);
    if (!target) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.max(0, Math.round((target - now) / 86400000));
  }

  function openEditPlanWorkoutSheet(workout) {
    const currentType = workout.type || 'EASY';
    const currentMinutes = workout.minutes ?? '';
    const currentKm = workout.estimatedKm ?? workout.targetDistanceKm ?? '';
    const currentDate = workout.effectiveDate || workout.date || '';
    const currentDetails = workout.details || '';

    ViewsToday.openSheet(`
      <p class="eyebrow">Edit Planned Session</p>
      <h2>Edit ${currentType}</h2>
      <div class="field-group">
        <label class="field-label" for="edit-w-type">Workout Type</label>
        <input id="edit-w-type" class="field-input" type="text" value="${currentType}" placeholder="EASY, TEMPO, INTERVALS, LONG RUN" />
      </div>
      <div class="field-group">
        <label class="field-label" for="edit-w-date">Scheduled Date</label>
        <input id="edit-w-date" class="field-input" type="date" value="${currentDate}" />
      </div>
      <div class="field-group">
        <label class="field-label" for="edit-w-mins">Planned Duration (mins)</label>
        <input id="edit-w-mins" class="field-input" type="number" step="1" min="0" value="${currentMinutes}" placeholder="45" />
      </div>
      <div class="field-group">
        <label class="field-label" for="edit-w-km">Estimated Distance (km)</label>
        <input id="edit-w-km" class="field-input" type="number" step="0.1" min="0" value="${currentKm}" placeholder="7.5" />
      </div>
      <div class="field-group">
        <label class="field-label" for="edit-w-details">Session Notes / Structure</label>
        <input id="edit-w-details" class="field-input" type="text" value="${currentDetails}" placeholder="Warm-up, paces, cues..." />
      </div>
      <div class="btn-stack">
        <button id="save-edit-w-btn" class="btn btn-primary" type="button">Save Changes</button>
        <button id="cancel-edit-w-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);

    document.getElementById('cancel-edit-w-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('save-edit-w-btn').addEventListener('click', async () => {
      const nextType = document.getElementById('edit-w-type').value.trim().toUpperCase() || currentType;
      const nextDate = document.getElementById('edit-w-date').value || currentDate;
      const minsVal = parseFloat(document.getElementById('edit-w-mins').value);
      const kmVal = parseFloat(document.getElementById('edit-w-km').value);
      const nextDetails = document.getElementById('edit-w-details').value.trim();

      const st = MoveState.getState();
      const rawWorkouts = st.plan?.workouts || [];
      const target = rawWorkouts.find(item => item.id === workout.id);

      if (target) {
        target.type = nextType;
        target.date = nextDate;
        target.day = getDayNameMonToSun(nextDate, target.day);
        target.minutes = Number.isFinite(minsVal) ? minsVal : null;
        target.estimatedKm = Number.isFinite(kmVal) ? kmVal : target.estimatedKm;
        if (target.type === 'RACE') {
          target.targetDistanceKm = Number.isFinite(kmVal) ? kmVal : target.targetDistanceKm;
        }
        target.details = nextDetails;
      }

      if (workout.log?.status === 'moved' && nextDate !== workout.effectiveDate) {
        await MoveState.saveWorkoutLog(workout, {
          status: 'moved',
          movedToDate: nextDate
        });
      }

      if (typeof MoveState.savePlanWorkouts === 'function') {
        await MoveState.savePlanWorkouts(st.plan.workouts);
      } else {
        MoveState.saveCache();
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
    if (plan.goalTime) subtitleParts.push(`Target ${plan.goalTime}`);
    if (plan.location) subtitleParts.push(plan.location);
    if (!subtitleParts.length) subtitleParts.push(`Week ${selectedWeek} of ${totalWeeks}`);

    const segments = [];
    const pills = [];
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

      const weekHasDone = resolvedAll.some(x => x.week === w && x.status === 'done');
      pills.push(`
        <button type="button" class="week-pill-btn ${weekHasDone ? 'is-done' : ''} ${selectedClass}" data-week="${w}">
          <span>W${w}</span>
          <span class="week-pill-dot"></span>
        </button>
      `);
    }

    return `
      <div class="week-hero-card">
        <div class="week-hero-top">
          <div class="week-hero-header">
            <div>
              <h1 class="week-hero-title">${plan.name}</h1>
              <p class="week-hero-sub">${subtitleParts.join(' · ')}</p>
            </div>
            ${daysLeft !== null ? `
              <div class="week-countdown">
                <div class="week-countdown-num">${daysLeft}</div>
                <div class="week-countdown-label">Days to go</div>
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
          <div class="week-pill-strip" aria-label="Select week">
            ${pills.join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderWorkoutRow(w) {
    const statusBadge = w.source === 'garmin'
      ? '<span class="badge badge-sage">Garmin</span>'
      : w.status === 'done'
        ? '<span class="badge badge-sage">Done</span>'
        : w.status === 'skipped'
          ? '<span class="badge badge-terra">Not Run</span>'
          : '<span class="badge badge-ice">Planned</span>';

    const movedNote = w.log?.status === 'moved' && w.log?.movedToDate
      ? `<span class="muted" style="font-size:12px;"> · Moved</span>`
      : '';

    const dayLabel = getDayNameMonToSun(w.effectiveDate, w.day);

    const actualOrTarget = w.status === 'done'
      ? `${w.actualDistanceKm ?? w.estimatedKm} km${w.actualDuration ? ` · ${w.actualDuration}` : ''}`
      : w.minutes
        ? `${w.minutes} min · ~${w.estimatedKm} km`
        : `${w.targetDistanceKm || 21.1} km`;

    return `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
          <span class="eyebrow" style="margin:0;">${dayLabel} · ${w.effectiveDate}${movedNote}</span>
          ${statusBadge}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
          <h3 style="margin:0;">${w.type}</h3>
          <span style="font-size:14px;font-weight:600;white-space:nowrap;">${actualOrTarget}</span>
        </div>
        ${w.details ? `<p class="muted" style="margin:4px 0 0;">${w.details}</p>` : ''}

        <div class="icon-action-row">
          <button type="button" class="icon-action-btn ${w.status === 'done' ? 'is-done' : ''} week-log-btn" data-wid="${w.id}" aria-label="${w.status === 'done' ? 'Edit log' : 'Log run'}" title="${w.status === 'done' ? 'Edit Log' : 'Log Run'}">
            ${ICONS.log}
            <span>Log</span>
          </button>
          <button type="button" class="icon-action-btn week-edit-plan-btn" data-wid="${w.id}" aria-label="Edit planned workout" title="Edit">
            ${ICONS.edit}
            <span>Edit</span>
          </button>
          <button type="button" class="icon-action-btn week-move-btn" data-wid="${w.id}" aria-label="Move day" title="Move">
            ${ICONS.move}
            <span>Move</span>
          </button>
          <button type="button" class="icon-action-btn ${w.status === 'skipped' ? 'is-skipped' : ''} week-skip-btn" data-wid="${w.id}" aria-label="${w.status === 'skipped' ? 'Undo skip' : 'Skip run'}" title="${w.status === 'skipped' ? 'Undo' : 'Skip'}">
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
    const currentWeek = MoveState.getCurrentWeekNumber
      ? Math.max(1, Math.min(totalWeeks, getMondayWeekNumber(plan, { effectiveDate: MoveState.getTodayStr() })))
      : 1;
    const selectedWeek = st.selectedWeek || currentWeek;

    const resolvedAll = plan.workouts.map(raw => {
      const resolved = MoveState.resolveWorkout(raw);
      return {
        ...resolved,
        week: getMondayWeekNumber(plan, resolved)
      };
    });

    const weekWorkouts = resolvedAll.filter(w => w.week === selectedWeek);
    const weekEstKm = weekWorkouts.reduce((sum, w) => sum + (w.estimatedKm || 0), 0);
    const weekDoneKm = weekWorkouts.reduce((sum, w) => sum + (w.status === 'done' ? (w.actualDistanceKm || 0) : 0), 0);

    return `
      ${renderPlanProgressHero(plan, resolvedAll, totalWeeks, currentWeek, selectedWeek)}

      <div style="display:flex;justify-content:space-between;align-items:baseline;padding:0 2px;">
        <h2 style="margin:0;">Week ${selectedWeek}</h2>
        <span class="muted">${weekDoneKm.toFixed(1)} / ${weekEstKm.toFixed(1)} km</span>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;">
        ${weekWorkouts.length
          ? weekWorkouts.map(renderWorkoutRow).join('')
          : '<div class="card"><p class="muted" style="margin:0;">No sessions scheduled for this week.</p></div>'}
      </div>
    `;
  }

  function bindEvents() {
    document.querySelectorAll('.week-seg, .week-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const wk = parseInt(btn.dataset.week, 10);
        if (!Number.isFinite(wk)) return;
        const st = MoveState.getState();
        st.selectedWeek = wk;
        MoveState.saveCache();
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    });

    const st = MoveState.getState();
    const resolvedAll = (st.plan?.workouts || []).map(raw => {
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
        const nextStatus = w.status === 'skipped' ? 'planned' : 'skipped';
        await MoveState.saveWorkoutLog(w, { status: nextStatus });
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    });
  }

  return {
    render,
    bindEvents
  };
})();