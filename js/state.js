const MoveState = (() => {
  const CACHE_KEY = 'move_cache_v1';
  const PLAN_PATH = 'plans/palm-drive-hm-2026.json';
  const EXTRA_PLANS_PATH = 'plans/extra-plans.json';
  const GARMIN_PATH = 'garmin/activities.json';

  let state = loadCache() || {
    plan: null,
    extraPlans: [],
    garminActivities: [],
    logsByWeek: {},     // e.g. { "2026-W47": { isoWeek, entries: [...] } }
    selectedDate: getTodayStr(),
    selectedWeek: null,
    activeTab: 'today',
    lastSyncedAt: null
  };

  if (!Array.isArray(state.extraPlans)) {
    state.extraPlans = [];
  }

  function getTodayStr() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getIsoWeekKey(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dayNum = dt.getUTCDay() || 7;
    dt.setUTCDate(dt.getUTCDate() + 4 - dayNum);
    const yearStart = new Date(Date.UTC(dt.getUTCFullYear(), 0, 1));
    const weekNo = Math.ceil((((dt - yearStart) / 86400000) + 1) / 7);
    return `${dt.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
  }

  function daysUntil(dateStr) {
    if (!dateStr) return null;
    const todayParts = getTodayStr().split('-').map(Number);
    const targetParts = dateStr.split('-').map(Number);
    const todayUtc = Date.UTC(todayParts[0], todayParts[1] - 1, todayParts[2]);
    const targetUtc = Date.UTC(targetParts[0], targetParts[1] - 1, targetParts[2]);
    return Math.round((targetUtc - todayUtc) / 86400000);
  }

  function getUpcomingEventPlans() {
    const st = getState();
    const list = [];

    if (st.plan) {
      list.push(st.plan);
    }

    const extra = Array.isArray(st.extraPlans) ? st.extraPlans : [];
    const hasMalta = extra.some(p => p.id === 'malta-hm-2027') || st.plan?.id === 'malta-hm-2027';
    const hasLago = extra.some(p => p.id === 'lago-maggiore-2027') || st.plan?.id === 'lago-maggiore-2027';

    if (!hasMalta) {
      list.push({
        id: 'malta-hm-2027',
        name: 'LifeStar Malta Half Marathon',
        kind: 'race',
        raceDate: '2027-02-28',
        raceDistanceKm: 21.097,
        totalWeeks: null,
        workouts: [],
        eventMeta: {
          registrationStatus: 'registered',
          entryId: '2282635',
          raceNumber: null,
          location: 'Mdina to Sliema, Malta',
          url: 'https://maltamarathon.com/malta-marathon/',
          notes: 'Official organised half marathon. Confirm race bib number closer to event date.'
        }
      });
    }

    if (!hasLago) {
      list.push({
        id: 'lago-maggiore-2027',
        name: 'Lago Maggiore Marathon',
        kind: 'race',
        raceDate: '2027-11-07',
        raceDistanceKm: 42.195,
        totalWeeks: null,
        workouts: [],
        eventMeta: {
          registrationStatus: 'not_registered',
          entryId: null,
          raceNumber: null,
          location: 'Arona to Verbania-Pallanza, Lake Maggiore, Italy',
          url: 'https://lagomaggioremarathon.it/en/maratona/',
          notes: 'Planned autumn marathon in Italy; registration not completed yet.'
        }
      });
    }

    extra.forEach(p => {
      if (p && p.id !== st.plan?.id) {
        list.push(p);
      }
    });

    return list.sort((a, b) => (a.raceDate || '9999-12-31').localeCompare(b.raceDate || '9999-12-31'));
  }

  function buildGeneratedWorkouts(planId, startDateStr, weeksCount, paces) {
    if (!startDateStr || !weeksCount || weeksCount < 1) return [];
    const [y, m, d] = startDateStr.split('-').map(Number);
    const startDt = new Date(Date.UTC(y, m - 1, d));
    const dayOfWeek = startDt.getUTCDay(); // 0=Sun..6=Sat
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const week1Mon = new Date(startDt.getTime());
    week1Mon.setUTCDate(startDt.getUTCDate() + diffToMon);

    const dayOffsets = [
      { offset: 1, day: 'Tue', type: 'Easy', minutes: 35 },
      { offset: 3, day: 'Thu', type: 'Steady', minutes: 40 },
      { offset: 6, day: 'Sun', type: 'Long', minutes: 60 }
    ];

    const workouts = [];
    for (let w = 1; w <= weeksCount; w++) {
      const isRecovery = weeksCount >= 5 && w === 5;
      const isTaper = w > weeksCount - 2 && weeksCount >= 4;
      const mult = isTaper ? 0.7 : isRecovery ? 0.85 : 1.0;

      dayOffsets.forEach((slot, idx) => {
        const dt = new Date(week1Mon.getTime());
        dt.setUTCDate(week1Mon.getUTCDate() + (w - 1) * 7 + slot.offset);
        const isoDate = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
        const mins = Math.max(20, Math.round(slot.minutes * mult));
        const dummyWorkout = { type: slot.type, minutes: mins };
        const estKm = estimateDistanceKm(dummyWorkout, paces);

        workouts.push({
          id: `${planId.slice(0, 8)}_w${String(w).padStart(2, '0')}_${idx + 1}`,
          week: w,
          date: isoDate,
          day: slot.day,
          type: slot.type,
          minutes: mins,
          targetDistanceKm: estKm,
          details: isRecovery ? 'Recovery week — keep effort relaxed' : isTaper ? 'Taper — keep legs fresh' : `${slot.type} session`,
          location: ''
        });
      });
    }
    return workouts;
  }

  async function saveExtraPlans(plansList) {
    const st = getState();
    const normalized = Array.isArray(plansList) ? plansList : [];
    st.extraPlans = normalized;
    saveCache();

    if (GitHubSync.getCreds()?.token) {
      const updated = await GitHubSync.patchWithRetry(
        EXTRA_PLANS_PATH,
        () => ({ plans: normalized }),
        'Save extra plans/events'
      );
      st.extraPlans = Array.isArray(updated?.plans) ? updated.plans : normalized;
      st.lastSyncedAt = new Date().toISOString();
      saveCache();
    }
  }

  async function saveExtraPlan(planObj) {
    const st = getState();
    const list = Array.isArray(st.extraPlans) ? [...st.extraPlans] : [];
    const idx = list.findIndex(p => p.id === planObj.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...planObj };
    } else {
      list.push(planObj);
    }
    await saveExtraPlans(list);
  }

  async function savePlanMeta(planMeta) {
    const st = getState();
    const nextPlan = { ...(st.plan || {}), ...(planMeta || {}) };
    st.plan = nextPlan;
    saveCache();

    if (GitHubSync.getCreds()?.token) {
      const updated = await GitHubSync.patchWithRetry(
        PLAN_PATH,
        (fresh) => ({
          ...(fresh || {}),
          ...nextPlan,
          workouts: Array.isArray(nextPlan.workouts)
            ? nextPlan.workouts
            : (Array.isArray(fresh?.workouts) ? fresh.workouts : [])
        }),
        `Update plan metadata (${nextPlan.id || nextPlan.name || 'active'})`
      );
      st.plan = updated || nextPlan;
      st.lastSyncedAt = new Date().toISOString();
      saveCache();
    }
  }

  async function savePlanWorkouts(workouts) {
    const st = getState();
    const nextWorkouts = Array.isArray(workouts) ? workouts : [];
    if (st.plan) {
      st.plan = { ...st.plan, workouts: nextWorkouts };
    }
    saveCache();

    if (GitHubSync.getCreds()?.token) {
      const updated = await GitHubSync.patchWithRetry(
        PLAN_PATH,
        (fresh) => ({
          ...(fresh || st.plan || {}),
          workouts: nextWorkouts
        }),
        'Update planned workouts'
      );
      st.plan = updated || st.plan;
      st.lastSyncedAt = new Date().toISOString();
      saveCache();
    }
  }

  async function importGarminActivities(activities) {
    const incoming = Array.isArray(activities) ? activities : [];
    const st = getState();
    const existing = Array.isArray(st.garminActivities) ? [...st.garminActivities] : [];

    incoming.forEach(item => {
      if (!item || !item.date) return;
      const idx = existing.findIndex(g =>
        (item.id && g.id === item.id) ||
        (g.date === item.date && (g.title || '') === (item.title || ''))
      );
      if (idx >= 0) existing[idx] = { ...existing[idx], ...item };
      else existing.push(item);
    });

    existing.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    st.garminActivities = existing;
    saveCache();

    if (GitHubSync.getCreds()?.token) {
      const updated = await GitHubSync.patchWithRetry(
        GARMIN_PATH,
        (fresh) => {
          const base = Array.isArray(fresh?.activities) ? [...fresh.activities] : [];
          incoming.forEach(item => {
            if (!item || !item.date) return;
            const idx = base.findIndex(g =>
              (item.id && g.id === item.id) ||
              (g.date === item.date && (g.title || '') === (item.title || ''))
            );
            if (idx >= 0) base[idx] = { ...base[idx], ...item };
            else base.push(item);
          });
          base.sort((a, b) => (a.date || '').localeCompare(b.date || ''));
          return { ...(fresh || {}), activities: base };
        },
        `Import ${incoming.length} Garmin activities`
      );
      if (updated && Array.isArray(updated.activities)) {
        st.garminActivities = updated.activities;
      }
      st.lastSyncedAt = new Date().toISOString();
      saveCache();
    }
  }

  function loadCache() {
    try {
      return JSON.parse(localStorage.getItem(CACHE_KEY));
    } catch {
      return null;
    }
  }

  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota issues; GitHub remains source of truth
    }
  }

  function getState() {
    return state;
  }

  function estimateDistanceKm(workout, paces) {
    if (!workout) return 0;
    if (workout.type === 'RACE') return workout.targetDistanceKm || 21.1;
    if (!workout.minutes) return workout.targetDistanceKm || 0;
    const p = paces || (state.plan && state.plan.paces) || { easyMinPerKm: 6.0, steadyMinPerKm: 5.75 };
    const t = (workout.type || '').toLowerCase();
    const pace = t.includes('steady') || t.includes('hard') ? p.steadyMinPerKm : p.easyMinPerKm;
    return Number((workout.minutes / pace).toFixed(2));
  }

  function formatPaceFromMinutes(mins) {
    if (!mins || Number.isNaN(Number(mins))) return '—';
    const wholeMin = Math.floor(mins);
    const sec = Math.round((mins - wholeMin) * 60);
    return `${String(wholeMin).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}/km`;
  }

  function getAllLogEntries() {
    const entries = [];
    Object.values(state.logsByWeek || {}).forEach(weekObj => {
      if (weekObj && Array.isArray(weekObj.entries)) {
        entries.push(...weekObj.entries);
      }
    });
    return entries;
  }

  /**
   * Resolves a planned workout with any manual log (done/moved/skipped)
   * and any Garmin activity (Garmin always overrides manual actuals).
   */
  function resolveWorkout(workout) {
    const entries = getAllLogEntries();
    const log = entries.find(e => e.workoutId === workout.id) || null;
    const effectiveDate = (log && log.status === 'moved' && log.movedToDate)
      ? log.movedToDate
      : workout.date;

    const garminMatch = (state.garminActivities || []).find(g => g.date === effectiveDate) || null;
    const estimatedKm = estimateDistanceKm(workout);

    let status = 'planned';
    let source = 'planned';
    let actualDistanceKm = null;
    let actualDuration = null;
    let actualPace = null;

    if (log && log.status === 'skipped') {
      status = 'skipped';
      source = 'manual';
    } else if (log && log.status === 'done') {
      status = 'done';
      source = 'manual';
      actualDistanceKm = log.distanceKm ?? estimatedKm;
      actualDuration = log.duration || (workout.minutes ? `${workout.minutes}:00` : null);
      actualPace = log.pace || null;
    }

    // Garmin always overrides manual completion/actuals when present on the effective date
    if (garminMatch) {
      status = 'done';
      source = 'garmin';
      actualDistanceKm = garminMatch.distanceKm;
      actualDuration = garminMatch.duration;
      actualPace = garminMatch.avgPace ? `${garminMatch.avgPace}/km` : null;
    }

    return {
      ...workout,
      effectiveDate,
      log,
      garmin: garminMatch,
      estimatedKm,
      status,
      source,
      actualDistanceKm,
      actualDuration,
      actualPace
    };
  }

  function getCurrentWeekNumber() {
    if (!state.plan || !state.plan.workouts.length) return 1;
    const today = getTodayStr();
    const match = state.plan.workouts.find(w => w.date >= today);
    if (match) return match.week;
    return state.plan.totalWeeks || 10;
  }

  async function syncFromGitHub() {
    const creds = GitHubSync.getCreds();
    if (!creds || !creds.token) return false;

    const [planRes, garminRes] = await Promise.all([
      GitHubSync.readJson(PLAN_PATH),
      GitHubSync.readJson(GARMIN_PATH)
    ]);

    if (planRes.data) {
      state.plan = planRes.data;
    }
    if (garminRes.data && Array.isArray(garminRes.data.activities)) {
      state.garminActivities = garminRes.data.activities;
    }

    try {
      const extraRes = await GitHubSync.readJson(EXTRA_PLANS_PATH);
      if (extraRes.data && Array.isArray(extraRes.data.plans)) {
        state.extraPlans = extraRes.data.plans;
      }
    } catch {
      // Keep cached extra plans if not created yet
    }

    // Load weekly log files referenced by workouts
    const weekKeys = new Set();
    (state.plan?.workouts || []).forEach(w => {
      weekKeys.add(getIsoWeekKey(w.date));
    });
    weekKeys.add(getIsoWeekKey(getTodayStr()));

    await Promise.all(Array.from(weekKeys).map(async (wkKey) => {
      try {
        const res = await GitHubSync.readJson(`logs/${wkKey}.json`);
        if (res.data) {
          state.logsByWeek[wkKey] = res.data;
        }
      } catch {
        // Keep cached week log if offline or missing
      }
    }));

    if (!state.selectedWeek) {
      state.selectedWeek = getCurrentWeekNumber();
    }
    state.lastSyncedAt = new Date().toISOString();
    saveCache();
    return true;
  }

  /**
   * Saves a single manual log entry (done, moved, skipped) by ID
   * to its ISO week JSON file using conflict-safe retry.
   */
  async function saveWorkoutLog(workout, patch) {
    const weekKey = getIsoWeekKey(workout.date);
    const logPath = `logs/${weekKey}.json`;
    const entryId = patch.id || `log_${workout.id}`;

    const newEntry = {
      id: entryId,
      workoutId: workout.id,
      updatedAt: new Date().toISOString(),
      ...patch
    };

    // Optimistic local update first so UI responds immediately
    const currentWeek = state.logsByWeek[weekKey] || { isoWeek: weekKey, entries: [] };
    const idx = currentWeek.entries.findIndex(e => e.id === entryId || e.workoutId === workout.id);
    if (idx >= 0) {
      currentWeek.entries[idx] = { ...currentWeek.entries[idx], ...newEntry };
    } else {
      currentWeek.entries.push(newEntry);
    }
    state.logsByWeek[weekKey] = currentWeek;
    saveCache();

    // Persist to private GitHub repo with fresh read + retry
    if (GitHubSync.getCreds()?.token) {
      const updatedWeek = await GitHubSync.patchWithRetry(
        logPath,
        (fresh) => {
          const base = fresh && Array.isArray(fresh.entries)
            ? fresh
            : { isoWeek: weekKey, entries: [] };
          const found = base.entries.findIndex(e => e.id === entryId || e.workoutId === workout.id);
          if (found >= 0) {
            base.entries[found] = { ...base.entries[found], ...newEntry };
          } else {
            base.entries.push(newEntry);
          }
          return base;
        },
        `Log ${workout.id} (${newEntry.status})`
      );
      state.logsByWeek[weekKey] = updatedWeek;
      state.lastSyncedAt = new Date().toISOString();
      saveCache();
    }
  }

  return {
    getState,
    getTodayStr,
    getIsoWeekKey,
    daysUntil,
    getUpcomingEventPlans,
    buildGeneratedWorkouts,
    saveExtraPlan,
    saveExtraPlans,
    savePlanMeta,
    savePlanWorkouts,
    importGarminActivities,
    saveCache,
    estimateDistanceKm,
    formatPaceFromMinutes,
    resolveWorkout,
    getCurrentWeekNumber,
    syncFromGitHub,
    saveWorkoutLog
  };
})();