const ViewsWeek = (() => {
  function renderWeekStrip(totalWeeks, currentWeek, selectedWeek) {
    const segments = [];
    for (let w = 1; w <= totalWeeks; w++) {
      let stateClass = 'is-future';
      if (w < currentWeek) stateClass = 'is-done';
      else if (w === currentWeek) stateClass = 'is-active';

      const selectedClass = w === selectedWeek ? 'is-selected' : '';
      segments.push(`
        <button
          type="button"
          class="week-seg ${stateClass} ${selectedClass}"
          data-week="${w}"
          aria-label="Week ${w}"
        >
          <span class="week-seg-line"></span>
          <span class="week-seg-label">${w}</span>
        </button>
      `);
    }

    return `
      <div class="card week-strip" role="group" aria-label="Weeks progress">
        ${segments.join('')}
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
      ? `<span class="muted" style="font-size:12px;"> · Moved to ${w.log.movedToDate}</span>`
      : '';

    const actualOrTarget = w.status === 'done'
      ? `${w.actualDistanceKm ?? w.estimatedKm} km${w.actualDuration ? ` · ${w.actualDuration}` : ''}`
      : w.minutes
        ? `${w.minutes} min · ~${w.estimatedKm} km`
        : `${w.targetDistanceKm || 21.1} km`;

    return `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
          <span class="eyebrow" style="margin:0;">${w.day} · ${w.effectiveDate}${movedNote}</span>
          ${statusBadge}
        </div>
        <h3 style="margin:0 0 2px;">${w.type}</h3>
        <p style="margin:0 0 4px;font-size:14px;font-weight:500;">${actualOrTarget}</p>
        ${w.details ? `<p class="muted" style="margin:0 0 10px;">${w.details}</p>` : '<div style="height:8px;"></div>'}

        <div class="btn-row">
          <button type="button" class="btn btn-secondary week-log-btn" data-wid="${w.id}" style="min-height:38px;padding:6px 10px;font-size:13px;">
            ${w.status === 'done' ? 'Edit Log' : 'Log Run'}
          </button>
          <button type="button" class="btn btn-secondary week-move-btn" data-wid="${w.id}" style="min-height:38px;padding:6px 10px;font-size:13px;">
            Move
          </button>
          <button type="button" class="btn btn-secondary week-skip-btn" data-wid="${w.id}" style="min-height:38px;padding:6px 10px;font-size:13px;">
            ${w.status === 'skipped' ? 'Undo Skip' : 'Skip'}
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
    const currentWeek = MoveState.getCurrentWeekNumber();
    const selectedWeek = st.selectedWeek || currentWeek;

    const resolvedAll = plan.workouts.map(MoveState.resolveWorkout);
    const weekWorkouts = resolvedAll.filter(w => w.week === selectedWeek);
    const weekEstKm = weekWorkouts.reduce((sum, w) => sum + (w.estimatedKm || 0), 0);
    const weekDoneKm = weekWorkouts.reduce((sum, w) => sum + (w.status === 'done' ? (w.actualDistanceKm || 0) : 0), 0);

    return `
      ${renderWeekStrip(totalWeeks, currentWeek, selectedWeek)}

      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <h2 style="margin:0;">Week ${selectedWeek} of ${totalWeeks}</h2>
          <span class="muted">${weekDoneKm.toFixed(1)} / ${weekEstKm.toFixed(1)} km</span>
        </div>
      </div>

      <div style="display:flex;flex-direction:column;gap:10px;">
        ${weekWorkouts.length
          ? weekWorkouts.map(renderWorkoutRow).join('')
          : '<div class="card"><p class="muted" style="margin:0;">No sessions scheduled for this week.</p></div>'}
      </div>
    `;
  }

  function bindEvents() {
    document.querySelectorAll('.week-seg').forEach(btn => {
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
    const resolvedAll = (st.plan?.workouts || []).map(MoveState.resolveWorkout);
    const findWorkout = (id) => resolvedAll.find(w => w.id === id);

    document.querySelectorAll('.week-log-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = findWorkout(btn.dataset.wid);
        if (w) ViewsToday.openLogSheet(w);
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
    bindEvents,
    openSheet,
    openTokenSheet,
    openLogSheet,
    openMoveSheet,
    closeSheet
  };
})();