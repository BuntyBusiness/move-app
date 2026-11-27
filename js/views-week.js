const ViewsWeek = (() => {
  const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const expandedGarminIds = new Set();

  function getMondayOfWeek(workoutsInWeek) {
    if (!workoutsInWeek || !workoutsInWeek.length) return null;
    const first = workoutsInWeek[0].date;
    const [y, m, d] = first.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const day = dt.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = day === 0 ? -6 : 1 - day;
    dt.setUTCDate(dt.getUTCDate() + diffToMon);
    return dt;
  }

  function formatIsoDate(dt) {
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatShortDate(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  }

  function render() {
    const st = MoveState.getState();
    const plan = st.plan;
    if (!plan || !Array.isArray(plan.workouts)) {
      return `
        <div class="card-ice">
          <p class="eyebrow">Week View</p>
          <h1>No plan loaded</h1>
          <p class="muted">Connect your <code>move-data</code> repo in Setup first.</p>
        </div>
      `;
    }

    const totalWeeks = plan.totalWeeks || 10;
    const activeWeek = st.selectedWeek || MoveState.getCurrentWeekNumber();
    const resolvedAll = plan.workouts.map(MoveState.resolveWorkout);

    // Week selector pills (W1 .. W10)
    let pillsHtml = '';
    for (let w = 1; w <= totalWeeks; w++) {
      const wkWorkouts = resolvedAll.filter(item => item.week === w);
      const isWeekDone = wkWorkouts.length > 0 && wkWorkouts.every(item => item.status === 'done' || item.status === 'skipped');
      const isSelected = w === activeWeek;
      const bg = isSelected
        ? 'background:var(--color-terracotta);color:var(--color-white);border-color:var(--color-terracotta);'
        : isWeekDone
          ? 'background:var(--color-sage-soft);border-color:var(--color-sage-border);'
          : 'background:var(--color-white);';

      pillsHtml += `
        <button
          type="button"
          class="week-pill-btn"
          data-week="${w}"
          style="flex:0 0 auto;min-height:42px;padding:8px 14px;border-radius:var(--radius-pill);border:1px solid var(--border-light);font-weight:700;font-size:13px;cursor:pointer;${bg}"
        >
          W${w}${isWeekDone ? ' ✓' : ''}
        </button>
      `;
    }

    const weekWorkouts = resolvedAll.filter(w => w.week === activeWeek);
    const mondayDt = getMondayOfWeek(weekWorkouts);
    const isCompleteWeek = weekWorkouts.length > 0 && weekWorkouts.every(w => w.status === 'done' || w.status === 'skipped');

    const plannedKm = weekWorkouts.reduce((s, w) => s + (w.estimatedKm || 0), 0);
    const actualKm = weekWorkouts.reduce((s, w) => s + (w.status === 'done' ? (w.actualDistanceKm || 0) : 0), 0);

    // Build 7-day Mon–Sun list (non-run days appear as clean blank cards)
    let daysHtml = '';
    for (let i = 0; i < 7; i++) {
      const dayDt = new Date(mondayDt.getTime());
      dayDt.setUTCDate(mondayDt.getUTCDate() + i);
      const dateStr = formatIsoDate(dayDt);
      const dayLabel = DAY_NAMES[i];

      // Match workout whose effectiveDate falls on this day
      const w = resolvedAll.find(item => item.effectiveDate === dateStr);
      // Also check if a workout originally scheduled on this day was moved elsewhere
      const movedAway = !w ? weekWorkouts.find(item => item.date === dateStr && item.effectiveDate !== dateStr) : null;

      if (!w) {
        daysHtml += `
          <div class="card" style="padding:14px 18px;opacity:0.72;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span style="font-weight:700;font-size:14px;">${dayLabel} · ${formatShortDate(dateStr)}</span>
              <span class="muted" style="font-size:13px;">${movedAway ? `Moved to ${formatShortDate(movedAway.effectiveDate)}` : ''}</span>
            </div>
          </div>
        `;
        continue;
      }

      const isDone = w.status === 'done';
      const isSkipped = w.status === 'skipped';
      const isGarmin = w.source === 'garmin';
      const cardClass = isDone ? 'card-sage' : 'card-ice';
      const isExpanded = expandedGarminIds.has(w.id);

      daysHtml += `
        <div class="${cardClass}" style="padding:18px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
            <span class="eyebrow" style="margin:0;">${dayLabel} · ${formatShortDate(dateStr)}</span>
            ${isGarmin
              ? '<span class="badge badge-sage">Garmin ✓</span>'
              : isDone
                ? '<span class="badge badge-sage">Done ✓</span>'
                : isSkipped
                  ? '<span class="badge badge-terra">Not Run</span>'
                  : `<span class="badge badge-ice">${w.minutes ? `${w.minutes} min` : 'Race'}</span>`
            }
          </div>

          <h2 style="margin-bottom:4px;">${w.type}</h2>
          <p class="muted" style="font-size:14px;">
            Planned: ${w.minutes ? `${w.minutes} min · ~${w.estimatedKm} km` : `${w.targetDistanceKm} km`}
            ${w.location ? ` · ${w.location}` : ''}
          </p>
          ${w.details ? `<p class="muted" style="font-size:13px;margin-top:4px;">${w.details}</p>` : ''}

          ${isDone ? `
            <div class="card" style="margin-top:12px;padding:12px 14px;">
              <p class="eyebrow" style="margin-bottom:4px;">Actual vs Planned</p>
              <p style="margin:0;font-weight:700;font-size:15px;">
                ${w.actualDistanceKm ?? '—'} km
                ${w.actualDuration ? `· ${w.actualDuration}` : ''}
                ${w.actualPace ? `· ${w.actualPace}` : ''}
              </p>
            </div>
          ` : ''}

          ${w.garmin ? `
            <div style="margin-top:10px;">
              <button type="button" class="btn btn-secondary garmin-toggle-btn" data-wid="${w.id}" style="min-height:40px;font-size:13px;">
                ${isExpanded ? 'Hide Garmin Details' : 'View Garmin Details'}
              </button>
              ${isExpanded ? `
                <div class="card" style="margin-top:10px;padding:14px;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;font-size:13px;">
                  <div><span class="muted">Avg HR</span><br><strong>${w.garmin.avgHr ?? '—'} bpm</strong></div>
                  <div><span class="muted">Max HR</span><br><strong>${w.garmin.maxHr ?? '—'} bpm</strong></div>
                  <div><span class="muted">Cadence</span><br><strong>${w.garmin.avgCadence ?? '—'} spm</strong></div>
                  <div><span class="muted">Ascent</span><br><strong>${w.garmin.ascentM ?? '—'} m</strong></div>
                  <div><span class="muted">Calories</span><br><strong>${w.garmin.calories ?? '—'} kcal</strong></div>
                  <div><span class="muted">Aerobic TE</span><br><strong>${w.garmin.aerobicTe ?? '—'}</strong></div>
                </div>
              ` : ''}
            </div>
          ` : ''}

          ${!isDone ? `
            <div class="btn-row" style="margin-top:12px;">
              <button type="button" class="btn btn-sage wk-log-btn" data-wid="${w.id}" style="min-height:42px;font-size:14px;">Log</button>
              <button type="button" class="btn btn-secondary wk-move-btn" data-wid="${w.id}" style="min-height:42px;font-size:14px;">Move</button>
              <button type="button" class="btn btn-secondary wk-skip-btn" data-wid="${w.id}" style="min-height:42px;font-size:14px;">Skip</button>
            </div>
          ` : ''}
        </div>
      `;
    }

    return `
      <div style="display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;">
        ${pillsHtml}
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <p class="eyebrow">Week ${activeWeek} of ${totalWeeks}</p>
          <span class="badge ${isCompleteWeek ? 'badge-sage' : 'badge-ice'}">
            ${isCompleteWeek ? 'Week Complete ✓' : 'Upcoming / Active'}
          </span>
        </div>
        <h2>${actualKm.toFixed(1)} / ${plannedKm.toFixed(1)} km</h2>
        <p class="muted">${weekWorkouts.filter(w => w.status === 'done').length} of ${weekWorkouts.length} runs completed</p>
      </div>

      <div style="display:flex;flex-direction:column;gap:12px;">
        ${daysHtml}
      </div>
    `;
  }

  function bindEvents() {
    const st = MoveState.getState();
    const resolvedAll = (st.plan?.workouts || []).map(MoveState.resolveWorkout);

    document.querySelectorAll('.week-pill-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        st.selectedWeek = Number(btn.dataset.week);
        MoveState.saveCache();
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    });

    document.querySelectorAll('.garmin-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const wid = btn.dataset.wid;
        if (expandedGarminIds.has(wid)) expandedGarminIds.delete(wid);
        else expandedGarminIds.add(wid);
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    });

    document.querySelectorAll('.wk-log-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = resolvedAll.find(item => item.id === btn.dataset.wid);
        if (w) ViewsToday.openLogSheet(w);
      });
    });

    document.querySelectorAll('.wk-move-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = resolvedAll.find(item => item.id === btn.dataset.wid);
        if (w) ViewsToday.openMoveSheet(w);
      });
    });

    document.querySelectorAll('.wk-skip-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const w = resolvedAll.find(item => item.id === btn.dataset.wid);
        if (!w) return;
        await MoveState.saveWorkoutLog(w, { status: 'skipped' });
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    });
  }

  return {
    render,
    bindEvents
  };
})();