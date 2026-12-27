const MoveState = (() => {
  const CACHE_KEY = 'move_cache_v1';
  const PLAN_PATH = 'plans/palm-drive-hm-2026.json';
  // Plans in date order. Each takes over the day after the one before has been raced.
  const PLAN_SCHEDULE = [
    { path: PLAN_PATH, raceDate: '2026-12-30' },
    { path: 'plans/malta-hm-2027.json', raceDate: '2027-02-28' }
  ];
  const EXTRA_PLANS_PATH = 'plans/extra-plans.json';
  const STRENGTH_PATH = 'plans/strength.json';
  const GARMIN_PATH = 'garmin/activities.json';
  // Activities added by hand (not part of a training plan)
  const ACTIVITIES_PATH = 'activities/added.json';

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

  // Changes saved on this device that have not reached GitHub yet
  if (!state.pending) {
    state.pending = { logs: {}, plan: false, extraPlans: false };
  }

  if (!Array.isArray(state.activities)) state.activities = [];
  if (!state.pending.activities) state.pending.activities = {};
  // Sets ticked off during a session, kept on this device only
  if (!state.ticks) state.ticks = {};
  // Training plans already raced, keyed by file, and edits to them not yet uploaded
  if (!state.pastPlans) state.pastPlans = {};
  if (!state.pending.pastPlans) state.pending.pastPlans = {};
  // Training plans that start after the active one, keyed by file
  if (!state.laterPlans) state.laterPlans = {};

  // The Week tab opens on the current week each time the app starts
  state.selectedWeek = null;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function hasPending() {
    const p = state.pending;
    return Boolean(p.plan || p.extraPlans || Object.keys(p.logs).length || Object.keys(p.activities).length || Object.keys(p.pastPlans).length);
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

  async function pushExtraPlans() {
    try {
      const plans = state.extraPlans;
      await GitHubSync.patchWithRetry(EXTRA_PLANS_PATH, () => ({ plans }), 'Save extra plans/events');
      state.pending.extraPlans = false;
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Extra plans not synced:', err.message);
    }
    saveCache();
  }

  async function saveExtraPlans(plansList) {
    state.extraPlans = Array.isArray(plansList) ? plansList : [];
    // An empty list now means "all deleted", not "never saved"
    state.extraPlansStored = true;
    const online = Boolean(GitHubSync.getCreds()?.token);
    if (online) state.pending.extraPlans = true;
    saveCache();
    if (online) await pushExtraPlans();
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

  async function pushPlan() {
    try {
      const plan = state.plan;
      await GitHubSync.patchWithRetry(
        // The file this plan was read from
        state.planPath || PLAN_PATH,
        (fresh) => ({ ...(fresh || {}), ...plan }),
        'Update training plan'
      );
      state.pending.plan = false;
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Plan not synced:', err.message);
    }
    saveCache();
  }

  async function savePlan(changes) {
    state.plan = { ...(state.plan || {}), ...changes };
    const online = Boolean(GitHubSync.getCreds()?.token);
    if (online) state.pending.plan = true;
    saveCache();
    if (online) await pushPlan();
  }

  async function savePlanMeta(planMeta) {
    await savePlan(planMeta || {});
  }

  async function savePlanWorkouts(workouts) {
    await savePlan({ workouts: Array.isArray(workouts) ? workouts : [] });
  }

  async function pushPastPlan(path) {
    const changes = state.pending.pastPlans[path];
    if (!changes) return;
    try {
      await GitHubSync.patchWithRetry(path, (fresh) => ({ ...(fresh || {}), ...changes }), 'Update plan file');
      if (state.pending.pastPlans[path] === changes) delete state.pending.pastPlans[path];
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Plan file not synced:', err.message);
    }
    saveCache();
  }

  // store is 'pastPlans' or 'laterPlans'
  async function savePlanFile(store, path, changes) {
    state[store][path] = { ...state[store][path], ...changes };
    const online = Boolean(GitHubSync.getCreds()?.token);
    if (online) state.pending.pastPlans[path] = { ...state.pending.pastPlans[path], ...changes };
    saveCache();
    if (online) await pushPastPlan(path);
  }

  const savePastPlan = (path, changes) => savePlanFile('pastPlans', path, changes);
  const saveLaterPlan = (path, changes) => savePlanFile('laterPlans', path, changes);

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

  function getLaterPlanEntries() {
    return Object.entries(state.laterPlans).filter(([path]) => path !== state.planPath);
  }

  // Runs of the active plan and of every plan after it
  function getPlanWorkouts() {
    return [state.plan, ...getLaterPlanEntries().map(([, plan]) => plan)]
      .flatMap(plan => plan?.workouts || []);
  }

  // The plan a run belongs to; path is null for the active plan
  function findPlanOf(workoutId) {
    const has = (plan) => (plan?.workouts || []).some(w => w.id === workoutId);
    if (has(state.plan)) return { plan: state.plan, path: null };
    const found = getLaterPlanEntries().find(([, plan]) => has(plan));
    return found ? { path: found[0], plan: found[1] } : null;
  }

  function estimateDistanceKm(workout, paces) {
    if (!workout) return 0;
    // A distance written in the plan beats one worked out from the minutes
    if (workout.distanceKm) return workout.distanceKm;
    if (workout.type === 'RACE') return workout.targetDistanceKm || 21.1;
    if (!workout.minutes) return workout.targetDistanceKm || 0;
    const p = paces || findPlanOf(workout.id)?.plan.paces || (state.plan && state.plan.paces) || { easyMinPerKm: 6.0, steadyMinPerKm: 5.75 };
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

  // All saved entries for one workout, oldest first, with the week file each lives in
  function findLogEntries(workoutId) {
    const found = [];
    Object.entries(state.logsByWeek || {}).forEach(([weekKey, weekObj]) => {
      (weekObj?.entries || []).forEach(entry => {
        if (entry.workoutId === workoutId) found.push({ weekKey, entry });
      });
    });
    return found.sort((a, b) => (a.entry.updatedAt || '').localeCompare(b.entry.updatedAt || ''));
  }

  function getLog(workoutId) {
    const found = findLogEntries(workoutId);
    return found.length ? Object.assign({}, ...found.map(f => f.entry)) : null;
  }

  /**
   * Resolves a planned workout with any manual log (done/moved/skipped)
   * and any Garmin activity (Garmin always overrides manual actuals).
   */
  function resolveWorkout(workout) {
    const log = getLog(workout.id);
    // A moved date stays in force after the run is logged or skipped
    const effectiveDate = log?.movedToDate || workout.date;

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

  // Planned strength sessions. Gym or kettlebell, and the set count, follow the day it is done.
  function getStrengthSessions() {
    const plan = state.strength;
    if (!plan || !Array.isArray(plan.sessions)) return [];
    return plan.sessions.map(session => {
      const log = getLog(session.id);
      const effectiveDate = log?.movedToDate || session.date;
      const place = effectiveDate >= plan.kettlebellFrom ? 'kb' : 'gym';
      const buildSets = plan.buildSets[effectiveDate >= plan.fullSetsFrom ? 1 : 0];
      return {
        ...session,
        name: `Strength ${session.routine.toUpperCase()}`,
        effectiveDate,
        place,
        minutes: plan.minutes,
        status: log?.status === 'done' || log?.status === 'skipped' ? log.status : 'planned',
        log,
        // Exercises edited for this day replace the routine
        exercises: log?.exercisePlan || (plan.routines[`${place}-${session.routine}`] || [])
          .map(e => ({ ...e, sets: e.sets === 'build' ? buildSets : e.sets }))
      };
    });
  }

  // What was entered for an exercise the last time it was done
  function lastExercise(key) {
    let best = null;
    getStrengthSessions().forEach(s => {
      if (s.status !== 'done') return;
      const found = (s.log.exercises || []).find(e => e.key === key);
      if (found && (!best || s.effectiveDate >= best.date)) best = { ...found, date: s.effectiveDate };
    });
    return best;
  }

  function getCurrentWeekNumber() {
    if (!state.plan || !state.plan.workouts.length) return 1;
    const today = getTodayStr();
    const match = state.plan.workouts.find(w => w.date >= today);
    if (match) return match.week;
    return state.plan.totalWeeks || 10;
  }

  function upsertEntry(weekObj, weekKey, entry) {
    const week = weekObj && Array.isArray(weekObj.entries) ? weekObj : { isoWeek: weekKey, entries: [] };
    const idx = week.entries.findIndex(e => e.workoutId === entry.workoutId);
    if (idx >= 0) week.entries[idx] = { ...week.entries[idx], ...entry };
    else week.entries.push(entry);
    return week;
  }

  async function pushLog(workoutId) {
    const item = state.pending.logs[workoutId];
    if (!item) return;
    const { weekKey, entry } = item;
    try {
      const updatedWeek = await GitHubSync.patchWithRetry(
        `logs/${weekKey}.json`,
        (fresh) => upsertEntry(fresh, weekKey, entry),
        `Log ${workoutId} (${entry.status})`
      );
      // Keep it queued if a newer change was made while this one was uploading
      if (state.pending.logs[workoutId]?.entry.updatedAt === entry.updatedAt) {
        delete state.pending.logs[workoutId];
        state.logsByWeek[weekKey] = updatedWeek;
      }
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Log not synced:', err.message);
    }
    saveCache();
  }

  function upsertById(list, item) {
    const next = Array.isArray(list) ? [...list] : [];
    const idx = next.findIndex(a => a.id === item.id);
    if (idx >= 0) next[idx] = item;
    else next.push(item);
    return next;
  }

  function localDate(iso) {
    const d = new Date(iso);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getActivities() {
    return state.activities
      .filter(a => !a.deleted)
      // Runs saved before statuses existed: done only if they were back-dated when added
      .map(a => a.status ? a : { ...a, status: a.createdAt && a.date < localDate(a.createdAt) ? 'done' : 'planned' })
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
  }

  async function pushActivity(id) {
    const item = state.pending.activities[id];
    if (!item) return;
    try {
      const updated = await GitHubSync.patchWithRetry(
        ACTIVITIES_PATH,
        (fresh) => ({ ...(fresh || {}), activities: upsertById(fresh?.activities, item) }),
        item.deleted ? 'Delete activity' : `Save ${item.type} ${item.date}`
      );
      // Keep it queued if a newer change was made while this one was uploading
      if (state.pending.activities[id]?.updatedAt === item.updatedAt) {
        delete state.pending.activities[id];
      }
      state.activities = updated.activities;
      Object.values(state.pending.activities).forEach(p => { state.activities = upsertById(state.activities, p); });
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Activity not synced:', err.message);
    }
    saveCache();
  }

  /** Adds, changes or (with deleted: true) removes an activity. */
  async function saveActivity(patch) {
    const now = new Date().toISOString();
    const existing = state.activities.find(a => a.id === patch.id);
    const item = {
      id: `act_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      type: 'run',
      createdAt: now,
      ...existing,
      ...patch,
      updatedAt: now
    };
    state.activities = upsertById(state.activities, item);
    // Always queued, so anything added before Setup is uploaded once connected
    state.pending.activities[item.id] = item;
    saveCache();
    if (GitHubSync.getCreds()?.token) await pushActivity(item.id);
  }

  async function pushPending() {
    for (const id of Object.keys(state.pending.activities)) {
      await pushActivity(id);
    }
    if (state.pending.plan) await pushPlan();
    if (state.pending.extraPlans) await pushExtraPlans();
    for (const path of Object.keys(state.pending.pastPlans)) {
      await pushPastPlan(path);
    }
    for (const workoutId of Object.keys(state.pending.logs)) {
      await pushLog(workoutId);
    }
  }

  // Every week of the plan, plus today's week
  function getLogWeekKeys() {
    const keys = new Set([getIsoWeekKey(getTodayStr())]);
    const dates = (state.plan?.workouts || []).map(w => w.date).filter(Boolean);
    const strengthDates = (state.strength?.sessions || []).map(s => s.date);
    strengthDates.forEach(d => keys.add(getIsoWeekKey(d)));
    [...Object.values(state.pastPlans), ...Object.values(state.laterPlans)].forEach(plan =>
      (plan.workouts || []).forEach(w => { if (w.date) keys.add(getIsoWeekKey(w.date)); }));
    if (state.plan?.startDate) dates.push(state.plan.startDate);
    if (state.plan?.raceDate) dates.push(state.plan.raceDate);
    if (dates.length) {
      dates.sort();
      const day = new Date(`${dates[0]}T12:00:00Z`);
      const last = getIsoWeekKey(dates[dates.length - 1]);
      for (let i = 0; i < 60; i++) {
        const key = getIsoWeekKey(day.toISOString().slice(0, 10));
        keys.add(key);
        if (key >= last) break;
        day.setUTCDate(day.getUTCDate() + 7);
      }
    }
    return Array.from(keys);
  }

  async function syncFromGitHub() {
    const creds = GitHubSync.getCreds();
    if (!creds || !creds.token) return false;

    // Upload anything left over from a failed save before reading
    await pushPending();

    const today = getTodayStr();
    const due = PLAN_SCHEDULE.find(p => p.raceDate >= today) || PLAN_SCHEDULE[PLAN_SCHEDULE.length - 1];
    const [planRes, garminRes] = await Promise.all([
      GitHubSync.readJson(due.path),
      GitHubSync.readJson(GARMIN_PATH)
    ]);

    // A missing file keeps the plan already loaded
    if (planRes.data && !state.pending.plan) {
      // Edits made while it was still a later plan stay on top
      state.plan = { ...planRes.data, ...state.pending.pastPlans[due.path] };
      state.planPath = due.path;
    }
    if (!state.plan && due.path !== PLAN_PATH) {
      state.plan = (await GitHubSync.readJson(PLAN_PATH)).data;
    }
    if (garminRes.data && Array.isArray(garminRes.data.activities)) {
      state.garminActivities = garminRes.data.activities;
    }

    try {
      const extraRes = await GitHubSync.readJson(EXTRA_PLANS_PATH);
      if (!state.pending.extraPlans && Array.isArray(extraRes.data?.plans)) {
        state.extraPlans = extraRes.data.plans;
        state.extraPlansStored = true;
      }
    } catch {
      // Keep cached extra plans if not created yet
    }

    try {
      const strengthRes = await GitHubSync.readJson(STRENGTH_PATH);
      if (strengthRes.data?.sessions) state.strength = strengthRes.data;
    } catch {
      // Keep the cached strength plan if offline
    }

    try {
      const actRes = await GitHubSync.readJson(ACTIVITIES_PATH);
      if (Array.isArray(actRes.data?.activities)) {
        state.activities = actRes.data.activities;
        Object.values(state.pending.activities).forEach(p => { state.activities = upsertById(state.activities, p); });
      }
    } catch {
      // Keep cached activities if offline
    }

    // Plans already raced stay readable on the Plan tab
    await Promise.all(PLAN_SCHEDULE.filter(p => p.raceDate < today && p.path !== due.path).map(async (p) => {
      try {
        const res = await GitHubSync.readJson(p.path);
        if (res.data) state.pastPlans[p.path] = { ...res.data, ...state.pending.pastPlans[p.path] };
      } catch {
        // Keep the cached copy if offline
      }
    }));

    // Plans still to come show ahead on the Week tab
    const later = {};
    await Promise.all(PLAN_SCHEDULE.filter(p => p.raceDate > due.raceDate).map(async (p) => {
      let plan = state.laterPlans[p.path];
      try {
        const res = await GitHubSync.readJson(p.path);
        if (res.data) plan = { ...res.data, ...state.pending.pastPlans[p.path] };
      } catch {
        // Keep the cached copy if offline
      }
      if (plan) later[p.path] = plan;
    }));
    state.laterPlans = later;

    // Load weekly log files
    await Promise.all(getLogWeekKeys().map(async (wkKey) => {
      try {
        const res = await GitHubSync.readJson(`logs/${wkKey}.json`);
        if (res.data) {
          state.logsByWeek[wkKey] = res.data;
        }
      } catch {
        // Keep cached week log if offline or missing
      }
    }));

    // Still-unsynced changes stay on top of what GitHub returned
    Object.values(state.pending.logs).forEach(({ weekKey, entry }) => {
      state.logsByWeek[weekKey] = upsertEntry(state.logsByWeek[weekKey], weekKey, entry);
    });

    state.lastSyncedAt = new Date().toISOString();
    saveCache();
    return true;
  }

  /**
   * Saves a manual log entry (done, moved, skipped). It stays in one week file:
   * the one that already holds it, otherwise the week of the planned date.
   */
  async function saveWorkoutLog(workout, patch) {
    const existing = findLogEntries(workout.id);
    const weekKey = existing.length
      ? existing[existing.length - 1].weekKey
      : getIsoWeekKey(workout.date);
    const entry = {
      ...(getLog(workout.id) || {}),
      id: `log_${workout.id}`,
      workoutId: workout.id,
      ...patch,
      updatedAt: new Date().toISOString()
    };

    // Save on the device first so the screen responds immediately
    state.logsByWeek[weekKey] = upsertEntry(state.logsByWeek[weekKey], weekKey, entry);
    const online = Boolean(GitHubSync.getCreds()?.token);
    if (online) state.pending.logs[workout.id] = { weekKey, entry };
    saveCache();
    if (online) await pushLog(workout.id);
  }

  return {
    PLAN_SCHEDULE,
    savePastPlan,
    saveLaterPlan,
    getPlanWorkouts,
    findPlanOf,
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
    saveWorkoutLog,
    getLog,
    getActivities,
    getStrengthSessions,
    lastExercise,
    saveActivity,
    hasPending,
    escapeHtml
  };
})();