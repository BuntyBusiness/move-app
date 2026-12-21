const ViewsToday = (() => {
  const ICONS = {
    log: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    move: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="17 1 21 5 17 9"></polyline><line x1="3" y1="5" x2="21" y2="5"></line><polyline points="7 23 3 19 7 15"></polyline><line x1="21" y1="19" x2="3" y2="19"></line></svg>',
    skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>'
  };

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
        <button id="save-creds-btn" class="btn btn-primary" type="button">Save &amp; Sync Now</button>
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
      <h2>Log ${workout.type}</h2>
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
      ? 'Garmin'
      : workout.status === 'done'
        ? 'Done'
        : workout.status === 'skipped'
          ? 'Not Run'
          : `W${workout.week}/${planTotalWeeks}`;

    const targetSummary = workout.status === 'done'
      ? `${workout.actualDistanceKm ?? workout.estimatedKm} km${workout.actualDuration ? ` · ${workout.actualDuration}` : ''}`
      : workout.minutes
        ? `${workout.minutes} min · ~${workout.estimatedKm} km`
        : `${workout.targetDistanceKm || 21.1} km`;

    return `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">
          <span class="eyebrow" style="margin:0;">Today · ${workout.effectiveDate}</span>
          <span class="badge ${badgeClass}">${badgeText}</span>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">
          <span class="eyebrow" style="margin:0;">${workout.type}</span>
          <span class="eyebrow" style="margin:0;white-space:nowrap;">${targetSummary}</span>
        </div>
        ${workout.details ? `<p class="muted" style="margin:4px 0 0;">${workout.details}</p>` : ''}
        ${workout.status === 'done' && workout.actualPace ? `<p class="muted" style="margin:4px 0 0;">Avg pace: ${workout.actualPace}</p>` : ''}
        <div class="icon-action-row">
          <button type="button" class="icon-action-btn ${workout.status === 'done' ? 'is-done' : ''} today-log-btn" data-wid="${workout.id}" aria-label="${workout.status === 'done' ? 'Edit log' : 'Log run'}" title="${workout.status === 'done' ? 'Edit Log' : 'Log Run'}">
            ${ICONS.log}
            <span>${workout.status === 'done' ? 'Edit' : 'Log'}</span>
          </button>
          <button type="button" class="icon-action-btn today-move-btn" data-wid="${workout.id}" aria-label="Move day" title="Move">
            ${ICONS.move}
            <span>Move</span>
          </button>
          <button type="button" class="icon-action-btn ${workout.status === 'skipped' ? 'is-skipped' : ''} today-skip-btn" data-wid="${workout.id}" aria-label="${workout.status === 'skipped' ? 'Undo skip' : 'Skip run'}" title="${workout.status === 'skipped' ? 'Undo' : 'Skip'}">
            ${workout.status === 'skipped' ? ICONS.undo : ICONS.skip}
            <span>${workout.status === 'skipped' ? 'Undo' : 'Skip'}</span>
          </button>
        </div>
      </div>
    `;
  }

  function renderGarminCard() {
    return `
      <div class="card" style="padding:14px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
          <div>
            <p class="eyebrow" style="margin:0 0 3px;">Garmin Sync</p>
            <span class="eyebrow" style="margin:0;">Import Garmin Extract</span>
            <p class="muted" style="margin:2px 0 0;">CSV runs override manual logs on matching dates.</p>
          </div>
          <label class="btn btn-secondary" for="garmin-csv-input" style="width:auto;flex:0 0 auto;min-height:38px;padding:6px 12px;font-size:12px;white-space:nowrap;">
            Upload CSV
          </label>
          <input id="garmin-csv-input" type="file" accept=".csv,text/csv" class="hidden" />
        </div>
        <p id="garmin-upload-status" class="muted hidden" style="margin-top:8px;"></p>
      </div>
    `;
  }

  function render() {
    const st = MoveState.getState();
    const todayStr = MoveState.getTodayStr();
    const plan = st.plan;

    if (!plan || !Array.isArray(plan.workouts)) {
      return `
        <div class="card-ice" style="padding:14px;">
          <p class="eyebrow">Getting Started</p>
          <h2 style="margin:0 0 6px;">Connect your data repo</h2>
          <p class="muted">
            Tap <strong>Setup</strong> in the top right to enter your GitHub username, <code>move-data</code> repo, and personal access token.
          </p>
          <div class="btn-stack">
            <button id="open-setup-cta" class="btn btn-primary" type="button">Connect move-data</button>
          </div>
        </div>
        ${renderGarminCard()}
      `;
    }

    const resolvedAll = plan.workouts.map(MoveState.resolveWorkout);
    const todayWorkouts = resolvedAll.filter(w => w.effectiveDate === todayStr);

    const heroHtml = todayWorkouts.length > 0
      ? todayWorkouts.map(w => renderTodayActivityCard(w, plan.totalWeeks)).join('')
      : `
        <div class="card" style="padding:14px;">
          <span class="eyebrow" style="margin:0 0 4px;">Today · ${todayStr}</span>
          <p class="eyebrow" style="margin:0;">Rest Day</p>
          <p class="muted" style="margin:4px 0 0;">No run scheduled today. Check Week or Plan anytime.</p>
        </div>
      `;

    return `${heroHtml}${renderGarminCard()}`;
  }

  function bindEvents() {
    const setupCta = document.getElementById('open-setup-cta');
    if (setupCta) setupCta.addEventListener('click', openTokenSheet);

    const csvInput = document.getElementById('garmin-csv-input');
    const statusEl = document.getElementById('garmin-upload-status');
    if (csvInput) {
      csvInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (statusEl) {
          statusEl.classList.remove('hidden');
          statusEl.textContent = 'Reading Garmin CSV…';
        }
        try {
          const text = await file.text();
          const parser = typeof GarminParser !== 'undefined' ? GarminParser : null;
          const parseFn = parser && (typeof parser.parseCsv === 'function' ? parser.parseCsv : parser.parse);
          if (typeof parseFn === 'function') {
            const parsed = parseFn.call(parser, text);
            if (typeof MoveState.importGarminActivities === 'function') {
              await MoveState.importGarminActivities(parsed);
            } else {
              const st = MoveState.getState();
              st.garminActivities = parsed;
              MoveState.saveCache();
            }
            if (statusEl) statusEl.textContent = `Imported ${Array.isArray(parsed) ? parsed.length : 0} runs from ${file.name}.`;
          } else if (statusEl) {
            statusEl.textContent = 'GarminParser method not found; confirm js/garmin-parser.js export.';
          }
          if (window.MoveApp) window.MoveApp.renderCurrentTab();
        } catch (err) {
          console.error('Garmin CSV import failed:', err);
          if (statusEl) statusEl.textContent = `Upload failed: ${err.message}`;
        } finally {
          e.target.value = '';
        }
      });
    }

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
```[cite: 13]