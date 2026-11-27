const ViewsPlan = (() => {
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

  function render() {
    const st = MoveState.getState();
    const plan = st.plan;
    if (!plan || !Array.isArray(plan.workouts)) {
      return `
        <div class="card-ice">
          <p class="eyebrow">Plan Overview</p>
          <h1>No plan loaded</h1>
          <p class="muted">Tap <strong>Setup</strong> in the top right to connect your private repo.</p>
        </div>
      `;
    }

    const resolvedAll = plan.workouts.map(MoveState.resolveWorkout);
    const totalWeeks = plan.totalWeeks || 10;

    let completedWeeks = 0;
    for (let w = 1; w <= totalWeeks; w++) {
      const wkItems = resolvedAll.filter(item => item.week === w);
      if (wkItems.length > 0 && wkItems.every(item => item.status === 'done' || item.status === 'skipped')) {
        completedWeeks++;
      }
    }
    const weeksLeft = Math.max(0, totalWeeks - completedWeeks);

    const allWorkouts = resolvedAll;
    const totalKm = allWorkouts.reduce((s, w) => s + (w.estimatedKm || 0), 0);
    const doneKm = allWorkouts.reduce((s, w) => s + (w.status === 'done' ? (w.actualDistanceKm || 0) : 0), 0);
    const leftKm = Math.max(0, totalKm - doneKm);
    const pctKm = totalKm > 0 ? Math.min(100, Math.round((doneKm / totalKm) * 100)) : 0;

    const easyPace = plan.paces?.easyMinPerKm ?? 6.0;
    const steadyPace = plan.paces?.steadyMinPerKm ?? 5.75;

    return `
      <div class="card-ice">
        <p class="eyebrow">Race Target · ${plan.raceDate}</p>
        <h1>${plan.name}</h1>
        <p class="muted">Goal distance: ${plan.raceDistanceKm} km Half Marathon</p>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;">
        <div class="card">
          <p class="eyebrow">Weeks</p>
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
        <p class="eyebrow">Pace Guidance (min/km)</p>
        <p class="muted" style="font-size:13px;margin-bottom:14px;">
          Adjusting your decimal pace updates estimated distances across upcoming runs.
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