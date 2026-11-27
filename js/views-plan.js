const ViewsPlan = (() => {
  const expandedPlanIds = new Set();
  let showPaceGuide = false;

  const PACE_AND_WORKOUT_DEFINITIONS = [
    {
      term: 'Easy',
      summary: 'Conversational pace where you can speak in full sentences without gasping. Builds aerobic endurance with low fatigue.'
    },
    {
      term: 'Steady',
      summary: 'Comfortably hard rhythm (roughly marathon to half-marathon effort). Controlled breathing; you can manage short phrases.'
    },
    {
      term: 'Hard',
      summary: 'Strong, focused effort above steady pace, held cleanly without sprinting out of control.'
    },
    {
      term: 'Strides',
      summary: '4–6 short pickups of ~20 seconds at quick, relaxed speed with plenty of walk or easy jog recovery between reps to wake up leg turnover.'
    },
    {
      term: 'Long',
      summary: 'Extended aerobic run at an easy, sustainable pace to build stamina and time on feet; optional gentle finish only if feeling fresh.'
    },
    {
      term: 'Shakeout',
      summary: 'Short, light 15–20 minute easy run (often before a race) to stay loose without adding fatigue.'
    }
  ];

  async function savePaces(easyVal, steadyVal) {
    const st = MoveState.getState();
    if (!st.plan) return;

    const easyMin = parseFloat(easyVal);
    const steadyMin = parseFloat(steadyVal);
    if (!Number.isFinite(easyMin) || !Number.isFinite(steadyMin)) return;

    st.plan.paces = {
      easyMinPerKm: easyMin,
      steadyMinPerKm: steadyMin
    };
    st.plan.workouts = st.plan.workouts.map(w => ({
      ...w,
      targetDistanceKm: MoveState.estimateDistanceKm(w, st.plan.paces)
    }));
    MoveState.saveCache();

    if (GitHubSync.getCreds()?.token) {
      const updatedPlan = await GitHubSync.patchWithRetry(
        'plans/palm-drive-hm-2026.json',
        (fresh) => {
          const base = fresh || st.plan;
          base.paces = { easyMinPerKm: easyMin, steadyMinPerKm: steadyMin };
          base.workouts = base.workouts.map(w => ({
            ...w,
            targetDistanceKm: MoveState.estimateDistanceKm(w, base.paces)
          }));
          return base;
        },
        `Update target paces (Easy ${easyMin}, Steady ${steadyMin})`
      );
      st.plan = updatedPlan;
      st.lastSyncedAt = new Date().toISOString();
      MoveState.saveCache();
    }
  }

  function exportFullBackup() {
    const st = MoveState.getState();
    const payload = {
      exportedAt: new Date().toISOString(),
      plan: st.plan,
      extraPlans: st.extraPlans || [],
      logsByWeek: st.logsByWeek,
      garminActivities: st.garminActivities
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `move-backup-${MoveState.getTodayStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function formatCountdownBadge(raceDate) {
    const days = MoveState.daysUntil(raceDate);
    if (days === null) return 'Date TBD';
    if (days > 1) return `${days} days left`;
    if (days === 1) return 'Tomorrow';
    if (days === 0) return 'Race Day';
    return `${Math.abs(days)}d ago`;
  }

  function renderPlanCard(item, isPrimaryActivePlan, resolvedAll) {
    const isOpen = expandedPlanIds.has(item.id);
    const countdownText = formatCountdownBadge(item.raceDate);
    const meta = item.eventMeta || {};
    const hasStructuredPlan = Array.isArray(item.workouts) && item.workouts.length > 0 && item.totalWeeks;

    let progressSummary = 'Event milestone saved';
    if (hasStructuredPlan) {
      const totalWeeks = item.totalWeeks;
      const currentWeek = MoveState.getCurrentWeekNumber();
      const completedWeeks = Math.max(0, currentWeek - 1);
      const weeksLeft = Math.max(0, totalWeeks - completedWeeks);
      progressSummary = `Week ${currentWeek}/${totalWeeks} · ${completedWeeks} done, ${weeksLeft} left`;
    } else if (meta.registrationStatus === 'registered') {
      progressSummary = 'Registered · Training plan not added yet';
    } else if (meta.registrationStatus === 'not_registered') {
      progressSummary = 'Planned event · Not signed up yet';
    }

    const statusBadge = isPrimaryActivePlan
      ? '<span class="badge badge-sage">Active Plan</span>'
      : meta.registrationStatus === 'registered'
        ? '<span class="badge badge-sage">Registered</span>'
        : '<span class="badge badge-ice">Planned</span>';

    const easyVal = item.paces?.easyMinPerKm ?? MoveState.getState().plan?.paces?.easyMinPerKm ?? 6.0;
    const steadyVal = item.paces?.steadyMinPerKm ?? MoveState.getState().plan?.paces?.steadyMinPerKm ?? 5.75;

    return `
      <div class="${isPrimaryActivePlan ? 'card-ice' : 'card'}" style="padding:18px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">
          <span class="eyebrow" style="margin:0;">${item.raceDate || 'TBD'} · ${countdownText}</span>
          ${statusBadge}
        </div>
        <h2 style="margin-bottom:4px;">${item.name}</h2>
        <p class="muted" style="font-size:14px;">
          ${item.raceDistanceKm ? `${item.raceDistanceKm} km` : ''}${item.raceDistanceKm && progressSummary ? ' · ' : ''}${progressSummary}
        </p>

        <div class="btn-stack" style="margin-top:12px;">
          <button type="button" class="btn btn-secondary plan-toggle-btn" data-pid="${item.id}" style="min-height:42px;font-size:14px;">
            ${isOpen ? 'Hide Details' : 'View Details & Paces'}
          </button>
        </div>

        ${isOpen ? `
          <div class="card" style="margin-top:12px;padding:14px;background:var(--color-white);">
            ${meta.location ? `<p style="margin:0 0 6px;font-size:14px;"><strong>Course:</strong> ${meta.location}</p>` : ''}
            ${meta.entryId ? `<p style="margin:0 0 6px;font-size:14px;"><strong>Entry ID:</strong> ${meta.entryId}</p>` : ''}
            <p style="margin:0 0 6px;font-size:14px;">
              <strong>Race Number:</strong> ${meta.raceNumber ? meta.raceNumber : 'Not assigned yet'}
            </p>
            ${item.paces ? `
              <p style="margin:0 0 6px;font-size:14px;">
                <strong>Target Paces:</strong> Easy ${MoveState.formatPaceFromMinutes(easyVal)} · Steady ${MoveState.formatPaceFromMinutes(steadyVal)}
              </p>
            ` : `
              <p class="muted" style="margin:0 0 6px;font-size:13px;">
                Plan paces not set yet—you can attach a training block closer to race window.
              </p>
            `}
            ${meta.notes ? `<p class="muted" style="margin:6px 0 0;font-size:13px;">${meta.notes}</p>` : ''}
            ${meta.url ? `
              <p style="margin:10px 0 0;font-size:13px;">
                <a href="${meta.url}" target="_blank" rel="noopener" style="color:var(--color-terracotta);font-weight:600;">Official Event Page →</a>
              </p>
            ` : ''}
            ${hasStructuredPlan && resolvedAll ? `
              <p class="muted" style="margin:10px 0 0;font-size:13px;">
                Scheduled sessions: ${resolvedAll.length} (${resolvedAll.filter(w => w.status === 'done').length} completed)
              </p>
            ` : ''}
          </div>
        ` : ''}
      </div>
    `;
  }

  function render() {
    const st = MoveState.getState();
    const plan = st.plan;
    const allPlans = MoveState.getUpcomingEventPlans();

    if (!plan && !allPlans.length) {
      return `
        <div class="card-ice">
          <p class="eyebrow">Plan Overview</p>
          <h1>No plan loaded</h1>
          <p class="muted">Tap <strong>Setup</strong> in the top right to connect your private repo.</p>
        </div>
      `;
    }

    const resolvedAll = plan && Array.isArray(plan.workouts) ? plan.workouts.map(MoveState.resolveWorkout) : [];
    const totalKm = resolvedAll.reduce((s, w) => s + (w.estimatedKm || 0), 0);
    const doneKm = resolvedAll.reduce((s, w) => s + (w.status === 'done' ? (w.actualDistanceKm || 0) : 0), 0);
    const leftKm = Math.max(0, totalKm - doneKm);
    const pctKm = totalKm > 0 ? Math.min(100, Math.round((doneKm / totalKm) * 100)) : 0;

    const totalWeeks = plan?.totalWeeks || 10;
    const currentWeek = MoveState.getCurrentWeekNumber();
    const completedWeeks = Math.max(0, currentWeek - 1);
    const weeksLeft = Math.max(0, totalWeeks - completedWeeks);

    const easyPace = plan?.paces?.easyMinPerKm ?? 6.0;
    const steadyPace = plan?.paces?.steadyMinPerKm ?? 5.75;

    const planCardsHtml = allPlans
      .map(item => renderPlanCard(item, item.id === plan?.id, resolvedAll))
      .join('');

    const guideRowsHtml = PACE_AND_WORKOUT_DEFINITIONS.map(row => `
      <div style="padding:10px 0;border-bottom:1px solid var(--border-light);">
        <p style="margin:0 0 2px;font-weight:700;font-size:14px;">${row.term}</p>
        <p class="muted" style="margin:0;font-size:13px;">${row.summary}</p>
      </div>
    `).join('');

    return `
      <div>
        <p class="eyebrow" style="margin-bottom:8px;">Upcoming Races & Plans (${allPlans.length})</p>
        <div style="display:flex;flex-direction:column;gap:12px;">
          ${planCardsHtml}
        </div>
      </div>

      ${plan ? `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
          <div class="card">
            <p class="eyebrow">Weeks (In W${currentWeek})</p>
            <h2>${completedWeeks} / ${totalWeeks}</h2>
            <p class="muted">${weeksLeft} left to go</p>
          </div>
          <div class="card">
            <p class="eyebrow">Distance</p>
            <h2>${doneKm.toFixed(1)} km</h2>
            <p class="muted">${leftKm.toFixed(1)} km left (${pctKm}%)</p>
          </div>
        </div>

        <div class="card">
          <p class="eyebrow">Active Plan Paces (min/km)</p>
          <p class="muted" style="font-size:13px;margin-bottom:14px;">
            Each plan holds its own target paces; updating here adjusts distance estimates for the active plan.
          </p>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
            <div class="field-group" style="margin-bottom:0;">
              <label class="field-label" for="pace-easy">Easy (${MoveState.formatPaceFromMinutes(easyPace)})</label>
              <input id="pace-easy" class="field-input" type="number" step="0.05" inputmode="decimal" value="${easyPace}" />
            </div>
            <div class="field-group" style="margin-bottom:0;">
              <label class="field-label" for="pace-steady">Steady (${MoveState.formatPaceFromMinutes(steadyPace)})</label>
              <input id="pace-steady" class="field-input" type="number" step="0.05" inputmode="decimal" value="${steadyPace}" />
            </div>
          </div>
          <div class="btn-stack">
            <button id="save-paces-btn" class="btn btn-primary" type="button">Update Target Paces</button>
          </div>
        </div>
      ` : ''}

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <div>
            <p class="eyebrow" style="margin-bottom:2px;">Shared Reference</p>
            <h2 style="margin:0;font-size:17px;">Pace & Workout Definitions</h2>
          </div>
          <button id="toggle-pace-guide-btn" class="btn btn-secondary" type="button" style="width:auto;min-height:38px;padding:6px 14px;font-size:13px;">
            ${showPaceGuide ? 'Hide' : 'Show'}
          </button>
        </div>
        ${showPaceGuide ? `
          <div style="margin-top:10px;">
            ${guideRowsHtml}
          </div>
        ` : `
          <p class="muted" style="font-size:13px;margin-top:8px;">
            What Easy, Steady, Hard, Strides, Long, and Shakeout mean across your plans.
          </p>
        `}
      </div>

      <div class="card">
        <p class="eyebrow">Garmin Sync & Backup</p>
        <p class="muted" style="font-size:13px;margin-bottom:14px;">
          Upload a Garmin CSV extract anytime—matching runs will automatically override manual logs.
        </p>
        <input id="garmin-csv-input" type="file" accept=".csv,text/csv" class="hidden" />
        <div class="btn-stack" style="margin-top:0;">
          <button id="upload-garmin-btn" class="btn btn-sage" type="button">Import Garmin CSV</button>
          <button id="export-json-btn" class="btn btn-secondary" type="button">Export Full JSON Backup</button>
        </div>
        <p id="garmin-import-status" class="muted" style="font-size:13px;margin-top:10px;"></p>
      </div>
    `;
  }

  function bindEvents() {
    document.querySelectorAll('.plan-toggle-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.pid;
        if (expandedPlanIds.has(pid)) expandedPlanIds.delete(pid);
        else expandedPlanIds.add(pid);
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    });

    const guideBtn = document.getElementById('toggle-pace-guide-btn');
    if (guideBtn) {
      guideBtn.addEventListener('click', () => {
        showPaceGuide = !showPaceGuide;
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    }

    const savePacesBtn = document.getElementById('save-paces-btn');
    if (savePacesBtn) {
      savePacesBtn.addEventListener('click', async () => {
        const easyVal = document.getElementById('pace-easy').value;
        const steadyVal = document.getElementById('pace-steady').value;
        savePacesBtn.textContent = 'Saving…';
        await savePaces(easyVal, steadyVal);
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    }

    const uploadBtn = document.getElementById('upload-garmin-btn');
    const fileInput = document.getElementById('garmin-csv-input');
    const statusEl = document.getElementById('garmin-import-status');

    if (uploadBtn && fileInput) {
      uploadBtn.addEventListener('click', () => fileInput.click());
      fileInput.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          statusEl.textContent = 'Importing Garmin activities…';
          const text = await file.text();
          const count = await GarminParser.importCsvText(text);
          statusEl.textContent = `Synced ${count} Garmin runs and updated actuals.`;
          if (window.MoveApp) window.MoveApp.renderCurrentTab();
        } catch (err) {
          statusEl.textContent = err.message;
        }
      });
    }

    const exportBtn = document.getElementById('export-json-btn');
    if (exportBtn) {
      exportBtn.addEventListener('click', exportFullBackup);
    }
  }

  return {
    render,
    bindEvents
  };
})();