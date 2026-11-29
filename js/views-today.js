const ViewsToday = (() => {
  function openSheet(html) {
    const backdrop = document.getElementById('sheet-backdrop');
    const sheet = document.getElementById('bottom-sheet');
    const content = document.getElementById('sheet-content');
    content.innerHTML = html;
    backdrop.classList.remove('hidden');
    sheet.classList.remove('hidden');
  }

  function closeSheet() {
    document.getElementById('sheet-backdrop').classList.add('hidden');
    document.getElementById('bottom-sheet').classList.add('hidden');
  }

  function openTokenSheet() {
    const creds = GitHubSync.getCreds() || { owner: '', repo: 'move-data', token: '', branch: 'main' };
    openSheet(`
      <p class="eyebrow">Private GitHub Data Store</p>
      <h2>Connect move-data</h2>
      <p class="muted" style="margin-bottom:14px;">
        Stored only on this device. Uses a fine-grained token scoped to your private data repo.
      </p>
      <div class="field-group">
        <label class="field-label" for="gh-owner">GitHub Username / Owner</label>
        <input id="gh-owner" class="field-input" type="text" value="${creds.owner}" placeholder="e.g. your-username" />
      </div>
      <div class="field-group">
        <label class="field-label" for="gh-repo">Private Data Repo Name</label>
        <input id="gh-repo" class="field-input" type="text" value="${creds.repo}" placeholder="move-data" />
      </div>
      <div class="field-group">
        <label class="field-label" for="gh-token">Fine-Grained Personal Access Token</label>
        <input id="gh-token" class="field-input" type="password" value="${creds.token}" placeholder="github_pat_..." />
      </div>
      <div class="btn-stack">
        <button id="save-creds-btn" class="btn btn-primary" type="button">Save & Sync Now</button>
        <button id="close-sheet-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);

    document.getElementById('close-sheet-btn').addEventListener('click', closeSheet);
    document.getElementById('save-creds-btn').addEventListener('click', async () => {
      const owner = document.getElementById('gh-owner').value;
      const repo = document.getElementById('gh-repo').value;
      const token = document.getElementById('gh-token').value;
      GitHubSync.saveCreds({ owner, repo, token, branch: 'main' });
      closeSheet();
      if (window.MoveApp) await window.MoveApp.refreshAll();
    });
  }

  function formatMinutesToHms(mins) {
    if (!mins || !Number.isFinite(Number(mins))) return '';
    const totalSec = Math.round(Number(mins) * 60);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  function normalizeHms(raw) {
    const clean = (raw || '').trim();
    if (!clean) return null;
    const parts = clean.split(':').map(p => p.trim());
    if (parts.length === 3) {
      return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}:${parts[2].padStart(2, '0')}`;
    }
    if (parts.length === 2) {
      return `00:${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
    }
    const mins = parseFloat(clean);
    return Number.isFinite(mins) ? formatMinutesToHms(mins) : clean;
  }

  function openLogSheet(workout) {
    const defaultDist = workout.actualDistanceKm ?? workout.estimatedKm ?? '';
    const defaultTime = workout.actualDuration || formatMinutesToHms(workout.minutes);
    openSheet(`
      <p class="eyebrow">Manual Check-In</p>
      <h2>Log ${workout.type} Run</h2>
      <p class="muted" style="margin-bottom:14px;">
        Garmin uploads will automatically override manual actuals when synced.
      </p>
      <div class="field-group">
        <label class="field-label" for="log-dist">Distance (km)</label>
        <input id="log-dist" class="field-input" type="number" step="0.01" inputmode="decimal" value="${defaultDist}" />
      </div>
      <div class="field-group">
        <label class="field-label" for="log-time">Time (HH:MM:SS)</label>
        <input id="log-time" class="field-input" type="text" inputmode="numeric" value="${defaultTime}" placeholder="00:35:00" />
      </div>
      <div class="field-group">
        <label class="field-label" for="log-pace">Avg Pace (optional, e.g. 05:55)</label>
        <input id="log-pace" class="field-input" type="text" value="${workout.garmin?.avgPace || ''}" placeholder="05:55" />
      </div>
      <div class="btn-stack">
        <button id="confirm-log-btn" class="btn btn-sage" type="button">Save Run as Done</button>
        <button id="cancel-log-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);

    document.getElementById('cancel-log-btn').addEventListener('click', closeSheet);
    document.getElementById('confirm-log-btn').addEventListener('click', async () => {
      const dist = parseFloat(document.getElementById('log-dist').value);
      const timeFormatted = normalizeHms(document.getElementById('log-time').value);
      const paceRaw = document.getElementById('log-pace').value.trim();

      await MoveState.saveWorkoutLog(workout, {
        status: 'done',
        distanceKm: Number.isFinite(dist) ? dist : workout.estimatedKm,
        duration: timeFormatted,
        pace: paceRaw ? `${paceRaw}/km` : null
      });
      closeSheet();
      if (window.MoveApp) window.MoveApp.renderCurrentTab();
    });
  }

  function openMoveSheet(workout) {
    openSheet(`
      <p class="eyebrow">Reschedule Run</p>
      <h2>Move ${workout.type} (${workout.minutes ? workout.minutes + ' min' : 'Race'})</h2>
      <p class="muted" style="margin-bottom:14px;">Select a new date for this session.</p>
      <div class="field-group">
        <label class="field-label" for="move-date">New Date</label>
        <input id="move-date" class="field-input" type="date" value="${workout.effectiveDate}" />
      </div>
      <div class="btn-stack">
        <button id="confirm-move-btn" class="btn btn-primary" type="button">Move Run</button>
        <button id="cancel-move-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);

    document.getElementById('cancel-move-btn').addEventListener('click', closeSheet);
    document.getElementById('confirm-move-btn').addEventListener('click', async () => {
      const newDate = document.getElementById('move-date').value;
      if (!newDate) return;
      await MoveState.saveWorkoutLog(workout, {
        status: 'moved',
        movedToDate: newDate
      });
      closeSheet();
      if (window.MoveApp) window.MoveApp.renderCurrentTab();
    });
  }

  function renderTodayActivityCard(workout, planTotalWeeks) {
    const badgeClass = workout.source === 'garmin'
      ? 'badge-sage'
      : workout.status === 'done'
        ? 'badge-sage'
        : workout.status === 'skipped'
          ? 'badge-terra'
          : 'badge-ice';

    const badgeText = workout.source === 'garmin'
      ? 'Garmin Synced'
      : workout.status === 'done'
        ? 'Done'
        : workout.status === 'skipped'
          ? 'Not Run'
          : `Week ${workout.week} of ${planTotalWeeks}`;

    const targetSummary = workout.minutes
      ? `${workout.minutes} mins · ~${workout.estimatedKm} km`
      : `${workout.targetDistanceKm || 21.1} km`;

    return `
      <div class="card-ice">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:6px;">
          <h1 style="margin:0;">${workout.type} Run</h1>
          <span class="badge ${badgeClass}">${badgeText}</span>
        </div>

        <p style="font-size:15px;font-weight:500;margin:0 0 6px;">${targetSummary}</p>
        ${workout.details ? `<p class="muted" style="margin:0;">${workout.details}</p>` : ''}

        ${workout.status === 'done' ? `
          <div class="card" style="margin-top:12px;padding:12px;background:var(--color-white);">
            <p class="eyebrow" style="margin-bottom:4px;">Recorded Actual</p>
            <p style="margin:0;font-size:14px;font-weight:600;">
              ${workout.actualDistanceKm ?? '—'} km
              ${workout.actualDuration ? `· ${workout.actualDuration}` : ''}
              ${workout.actualPace ? `· ${workout.actualPace}` : ''}
            </p>
          </div>
        ` : ''}

        <div class="btn-stack" style="margin-top:14px;">
          <button class="btn btn-sage today-log-btn" data-wid="${workout.id}" type="button">
            ${workout.status === 'done' ? 'Edit Manual Log' : 'Mark Run Completed'}
          </button>
          <div class="btn-row">
            <button class="btn btn-secondary today-move-btn" data-wid="${workout.id}" type="button">Move Day</button>
            <button class="btn btn-secondary today-skip-btn" data-wid="${workout.id}" type="button">Not Run</button>
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    const st = MoveState.getState();
    const todayStr = MoveState.getTodayStr();
    const plan = st.plan;

    if (!plan || !Array.isArray(plan.workouts)) {
      return `
        <div class="card-ice">
          <p class="eyebrow">Getting Started</p>
          <h1>Connect your data repo</h1>
          <p class="muted">
            Tap <strong>Setup</strong> in the top right to enter your GitHub username, <code>move-data</code> repo, and personal access token.
          </p>
          <div class="btn-stack">
            <button id="open-setup-cta" class="btn btn-primary" type="button">Connect move-data</button>
          </div>
        </div>
      `;
    }

    const resolvedAll = plan.workouts.map(MoveState.resolveWorkout);
    const todayWorkouts = resolvedAll.filter(w => w.effectiveDate === todayStr);
    const currentWeekNum = MoveState.getCurrentWeekNumber();

    const nonRaceWorkouts = resolvedAll.filter(w => w.type !== 'RACE');
    const completedWorkouts = nonRaceWorkouts.filter(w => w.status === 'done');
    const totalPlannedKm = nonRaceWorkouts.reduce((sum, w) => sum + (w.estimatedKm || 0), 0);
    const doneKm = completedWorkouts.reduce((sum, w) => sum + (w.actualDistanceKm || 0), 0);
    const pctKm = totalPlannedKm > 0 ? Math.min(100, Math.round((doneKm / totalPlannedKm) * 100)) : 0;

    const heroHtml = todayWorkouts.length > 0
      ? todayWorkouts.map(w => renderTodayActivityCard(w, plan.totalWeeks)).join('')
      : `
        <div class="card-ice">
          <h1>Rest Day</h1>
          <p class="muted" style="margin:0;">No run scheduled today. Check Week or Plan anytime.</p>
        </div>
      `;

    return `
      ${heroHtml}

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px;">
          <p class="eyebrow" style="margin:0;">${plan.name}</p>
          <span class="muted">Week ${currentWeekNum}/${plan.totalWeeks}</span>
        </div>
        <h2>${doneKm.toFixed(1)} / ${totalPlannedKm.toFixed(1)} km</h2>
        <p class="muted">${completedWorkouts.length} of ${nonRaceWorkouts.length} training runs logged</p>
        <div class="progress-track">
          <div class="progress-fill" style="width:${pctKm}%;"></div>
        </div>
      </div>
    `;
  }

  function bindEvents() {
    const setupCta = document.getElementById('open-setup-cta');
    if (setupCta) setupCta.addEventListener('click', openTokenSheet);

    const st = MoveState.getState();
    const todayStr = MoveState.getTodayStr();
    const todayWorkouts = (st.plan?.workouts || [])
      .map(MoveState.resolveWorkout)
      .filter(w => w.effectiveDate === todayStr);

    if (!todayWorkouts.length) return;

    const findWorkout = (id) => todayWorkouts.find(w => w.id === id);

    document.querySelectorAll('.today-log-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = findWorkout(btn.dataset.wid);
        if (w) openLogSheet(w);
      });
    });

    document.querySelectorAll('.today-move-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const w = findWorkout(btn.dataset.wid);
        if (w) openMoveSheet(w);
      });
    });

    document.querySelectorAll('.today-skip-btn').forEach(btn => {
      btn.addEventListener('click', async () => {
        const w = findWorkout(btn.dataset.wid);
        if (!w) return;
        await MoveState.saveWorkoutLog(w, { status: 'skipped' });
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
```[cite: 2]

---

### 2. Complete `js/views-week.js`

```javascript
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