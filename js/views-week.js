const ViewsWeek = (() => {
  function parseIsoDateLocal(dateStr) {
    if (!dateStr) return null;
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function getMondayOfWeek(dateObj) {
    const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate());
    // JS getDay(): Sun=0, Mon=1 ... Sat=6 -> offset from Monday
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
        <h3 style="margin:0 0 2px;">${w.type}</h3>
        <p style="margin:0 0 4px;font-size:14px;font-weight:500;">${actualOrTarget}</p>
        ${w.details ? `<p class="muted" style="margin:0 0 10px;">${w.details}</p>` : '<div style="height:8px;"></div>'}

        <div class="btn-row" style="flex-wrap:wrap;">
          <button type="button" class="btn btn-secondary week-log-btn" data-wid="${w.id}" style="min-height:36px;padding:6px 10px;font-size:12px;">
            ${w.status === 'done' ? 'Edit Log' : 'Log Run'}
          </button>
          <button type="button" class="btn btn-secondary week-edit-plan-btn" data-wid="${w.id}" style="min-height:36px;padding:6px 10px;font-size:12px;">
            Edit Plan
          </button>
          <button type="button" class="btn btn-secondary week-move-btn" data-wid="${w.id}" style="min-height:36px;padding:6px 10px;font-size:12px;">
            Move
          </button>
          <button type="button" class="btn btn-secondary week-skip-btn" data-wid="${w.id}" style="min-height:36px;padding:6px 10px;font-size:12px;">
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