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
      <p class="muted" style="margin-bottom:16px;">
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
      <p class="muted" style="margin-bottom:16px;">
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
      <p class="muted" style="margin-bottom:16px;">Currently scheduled for ${workout.day}, ${workout.date}.</p>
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
    const todayWorkout = resolvedAll.find(w => w.effectiveDate === todayStr) || null;
    const currentWeekNum = MoveState.getCurrentWeekNumber();

    const nonRaceWorkouts = resolvedAll.filter(w => w.type !== 'RACE');
    const completedWorkouts = nonRaceWorkouts.filter(w => w.status === 'done');
    const totalPlannedKm = nonRaceWorkouts.reduce((sum, w) => sum + (w.estimatedKm || 0), 0);
    const doneKm = completedWorkouts.reduce((sum, w) => sum + (w.actualDistanceKm || 0), 0);
    const pctKm = totalPlannedKm > 0 ? Math.min(100, Math.round((doneKm / totalPlannedKm) * 100)) : 0;

    let heroHtml = '';
    if (todayWorkout) {
      const badgeClass = todayWorkout.source === 'garmin'
        ? 'badge-sage'
        : todayWorkout.status === 'done'
          ? 'badge-sage'
          : todayWorkout.status === 'skipped'
            ? 'badge-terra'
            : 'badge-ice';
      const badgeText = todayWorkout.source === 'garmin'
        ? 'Garmin Synced'
        : todayWorkout.status === 'done'
          ? 'Done (Manual)'
          : todayWorkout.status === 'skipped'
            ? 'Not Run'
            : `Week ${todayWorkout.week} of ${plan.totalWeeks}`;

      const timeAndDistText = todayWorkout.minutes
        ? `${todayWorkout.minutes} mins · ~${todayWorkout.estimatedKm} km`
        : `${todayWorkout.targetDistanceKm || 21.1} km`;

      heroHtml = `
        <div class="card-ice">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
            <span class="eyebrow" style="margin:0;">Today · ${todayStr}</span>
            <span class="badge ${badgeClass}">${badgeText}</span>
          </div>
          <h1>${todayWorkout.type} Run</h1>
          <p style="font-size:17px;font-weight:600;margin:0 0 8px;">${timeAndDistText}</p>
          ${todayWorkout.details ? `<p class="muted" style="margin-bottom:6px;">${todayWorkout.details}</p>` : ''}
          ${todayWorkout.location ? `<p class="muted" style="font-size:13px;">Location: ${todayWorkout.location}</p>` : ''}

          ${todayWorkout.status === 'done' ? `
            <div class="card" style="margin-top:14px;padding:14px;">
              <p class="eyebrow">Recorded Actual</p>
              <p style="margin:0;font-weight:700;">
                ${todayWorkout.actualDistanceKm ?? '—'} km
                ${todayWorkout.actualDuration ? `· ${todayWorkout.actualDuration}` : ''}
                ${todayWorkout.actualPace ? `· ${todayWorkout.actualPace}` : ''}
              </p>
            </div>
          ` : ''}

          <div class="btn-stack">
            <button id="today-log-btn" class="btn btn-sage" type="button">
              ${todayWorkout.status === 'done' ? 'Edit Manual Log' : 'Mark Run Completed'}
            </button>
            <div class="btn-row">
              <button id="today-move-btn" class="btn btn-secondary" type="button">Move Day</button>
              <button id="today-skip-btn" class="btn btn-secondary" type="button">Not Run</button>
            </div>
          </div>
        </div>
      `;
    } else {
      heroHtml = `
        <div class="card-ice">
          <p class="eyebrow">Today · ${todayStr}</p>
          <h1>No run scheduled</h1>
          <p class="muted">Rest or recovery day. Enjoy the spacing and check Week or Plan anytime.</p>
        </div>
      `;
    }

    return `
      ${heroHtml}

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <p class="eyebrow">${plan.name}</p>
          <span class="muted" style="font-size:13px;">Week ${currentWeekNum}/${plan.totalWeeks}</span>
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
    const todayWorkout = (st.plan?.workouts || [])
      .map(MoveState.resolveWorkout)
      .find(w => w.effectiveDate === todayStr);

    if (!todayWorkout) return;

    const logBtn = document.getElementById('today-log-btn');
    const moveBtn = document.getElementById('today-move-btn');
    const skipBtn = document.getElementById('today-skip-btn');

    if (logBtn) logBtn.addEventListener('click', () => openLogSheet(todayWorkout));
    if (moveBtn) moveBtn.addEventListener('click', () => openMoveSheet(todayWorkout));
    if (skipBtn) {
      skipBtn.addEventListener('click', async () => {
        await MoveState.saveWorkoutLog(todayWorkout, { status: 'skipped' });
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    }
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