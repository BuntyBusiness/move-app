const MoveState = (() => {
  const CACHE_KEY = 'move_cache_v1';
  const PLAN_PATH = 'plans/palm-drive-hm-2026.json';
  // Plans in date order. Each takes over the day after the one before has been raced.
  // The list lives in move-data once a plan has been uploaded; until then it is this one.
  const PLAN_LIST_PATH = 'plans/index.json';
  const FIRST_PLANS = [
    { path: PLAN_PATH, raceDate: '2026-12-30' },
    { path: 'plans/malta-hm-2027.json', raceDate: '2027-02-28' }
  ];
  const EXTRA_PLANS_PATH = 'plans/extra-plans.json';
  const STRENGTH_PATH = 'plans/strength.json';
  const GARMIN_PATH = 'garmin/activities.json';
  const HIKES_PATH = 'plans/hikes.json';
  // Race-day details, one entry per race date
  const RACE_INFO_PATH = 'plans/race-info.json';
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
    state.pending = { logs: {} };
  }

  if (!Array.isArray(state.activities)) state.activities = [];
  if (!state.pending.garmin) state.pending.garmin = {};
  if (!state.pending.activities) state.pending.activities = {};
  // Sets ticked off during a session, kept on this device only
  if (!state.ticks) state.ticks = {};
  // Training plans already raced, keyed by file, and edits to them not yet uploaded
  if (!state.pastPlans) state.pastPlans = {};
  // Edits to plan files (by file) and to hand-saved races (by race), not yet uploaded
  if (!state.pending.plans) state.pending.plans = {};
  if (!state.pending.races) state.pending.races = {};
  // Training plans that start after the active one, keyed by file
  if (!state.laterPlans) state.laterPlans = {};

  if (!Array.isArray(state.hikes)) state.hikes = [];
  if (!state.pending.hikes) state.pending.hikes = {};
  if (!state.raceInfo) state.raceInfo = {};
  if (!state.pending.raceInfo) state.pending.raceInfo = {};

  // The Week tab opens on the current week each time the app starts, Plan on its list
  state.selectedWeek = null;
  state.openHike = null;

  // Changes queued by the version before this one, which saved whole records
  function upgradePending() {
    const p = state.pending;
    const queuePlan = (path, data) => {
      const fields = { ...data };
      const workouts = {};
      (fields.workouts || []).forEach(w => { workouts[w.id] = w; });
      delete fields.workouts;
      p.plans[path] = mergePlanChange(p.plans[path], { fields, workouts });
    };
    if (p.plan && state.plan) queuePlan(state.planPath || PLAN_PATH, state.plan);
    Object.entries(p.pastPlans || {}).forEach(([path, data]) => queuePlan(path, data));
    if (p.extraPlans) {
      (state.extraPlans || []).forEach(item => {
        const key = raceKey(item);
        p.races[key] = { item, changes: item };
      });
    }
    delete p.plan;
    delete p.pastPlans;
    delete p.extraPlans;
    Object.entries(p.activities).forEach(([id, a]) => {
      if (!a.changes) p.activities[id] = { item: a, changes: a, updatedAt: a.updatedAt };
    });
  }

  const getPlanList = () => [...(state.planList || FIRST_PLANS)].sort((a, b) => a.raceDate.localeCompare(b.raceDate));

  function forgetPlan(path) {
    delete state.pastPlans[path];
    delete state.laterPlans[path];
    if (state.planPath === path) {
      state.plan = null;
      state.planPath = null;
    }
    saveCache();
  }

  // Counts saves, so that a sync which overlaps one is run again
  let saveCount = 0;

  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => (
      { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
    ));
  }

  function hasPending() {
    const p = state.pending;
    return [p.logs, p.activities, p.plans, p.races, p.garmin, p.hikes, p.raceInfo].some(queue => Object.keys(queue).length);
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

  const raceKey = (race) => race.id || race.name;

  // Applies one race's change to a list without touching the other races
  function applyRaceChange(list, key, change) {
    const next = Array.isArray(list) ? [...list] : [];
    const idx = next.findIndex(r => raceKey(r) === key);
    if (change.deleted) {
      if (idx >= 0) next.splice(idx, 1);
    } else if (idx >= 0) {
      next[idx] = { ...next[idx], ...change.changes };
    } else {
      next.push({ ...change.item });
    }
    return next;
  }

  const applyPendingRaces = (list) =>
    Object.entries(state.pending.races).reduce((acc, [key, change]) => applyRaceChange(acc, key, change), list);

  async function pushRace(key) {
    const change = state.pending.races[key];
    if (!change) return;
    try {
      const updated = await GitHubSync.patchWithRetry(
        EXTRA_PLANS_PATH,
        // With no file yet, start from the whole list on this device
        (fresh) => ({ ...(fresh || {}), plans: applyRaceChange(Array.isArray(fresh?.plans) ? fresh.plans : state.extraPlans, key, change) }),
        change.deleted ? 'Delete race' : 'Save race'
      );
      if (state.pending.races[key] === change) delete state.pending.races[key];
      state.extraPlans = applyPendingRaces(updated.plans);
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Race not synced:', err.message);
    }
    saveCache();
  }

  async function storeRace(list, key, change) {
    saveCount++;
    state.extraPlans = list;
    // An empty list now means "all deleted", not "never saved"
    state.extraPlansStored = true;
    const online = Boolean(GitHubSync.getCreds()?.token);
    if (online) {
      const queued = state.pending.races[key];
      state.pending.races[key] = change.deleted || !queued || queued.deleted
        ? change
        : { item: change.item, changes: { ...queued.changes, ...change.changes } };
    }
    saveCache();
    if (online) await pushRace(key);
  }

  // list is what the screen shows; changes holds only the details that were altered
  async function saveRace(list, original, changes) {
    const key = original ? raceKey(original) : changes.id;
    const item = { ...original, ...changes };
    const next = applyRaceChange(list, key, { item, changes });
    await storeRace(next, key, { item, changes });
  }

  async function deleteRace(list, race) {
    const key = raceKey(race);
    await storeRace(applyRaceChange(list, key, { deleted: true }), key, { deleted: true });
  }

  // A hike change: { hike } for a new one, { deleted }, or { name, days: { id: {changed details} } }.
  // A day of null is removed; _add marks a day that is new.
  function applyHikeChange(list, id, change) {
    const next = [...(list || [])];
    const idx = next.findIndex(h => h.id === id);
    if (change.deleted) return next.filter(h => h.id !== id);
    if (change.hike) {
      if (idx >= 0) next[idx] = change.hike;
      else next.push(change.hike);
      return next;
    }
    // Deleted on the other device: a late change does not bring it back
    if (idx < 0) return next;
    const patches = change.days || {};
    const days = next[idx].days
      .filter(d => patches[d.id] !== null)
      .map(d => ({ ...d, ...patches[d.id] }));
    Object.entries(patches).forEach(([dayId, d]) => {
      if (d?._add && !days.some(x => x.id === dayId)) days.push({ ...d });
    });
    days.forEach(d => { delete d._add; });
    days.sort((a, b) => a.date.localeCompare(b.date));
    next[idx] = { ...next[idx], ...(change.name ? { name: change.name } : {}), days };
    return next;
  }

  function mergeHikeChange(id, queued, change) {
    if (!queued || queued.deleted || change.deleted || change.hike) return change;
    // Not uploaded yet: the new hike simply takes the change in
    if (queued.hike) return { hike: applyHikeChange([queued.hike], id, change)[0] };
    const days = { ...queued.days };
    Object.entries(change.days || {}).forEach(([dayId, d]) => {
      days[dayId] = d === null ? null : { ...days[dayId], ...d };
    });
    return { name: change.name || queued.name, days };
  }

  const applyPendingHikes = (list) =>
    Object.entries(state.pending.hikes).reduce((acc, [id, change]) => applyHikeChange(acc, id, change), list || []);

  async function pushHike(id) {
    const change = state.pending.hikes[id];
    if (!change) return;
    try {
      const updated = await GitHubSync.patchWithRetry(
        HIKES_PATH,
        (fresh) => ({ ...(fresh || {}), hikes: applyHikeChange(fresh?.hikes, id, change) }),
        change.deleted ? 'Delete hike' : 'Save hike'
      );
      if (state.pending.hikes[id] === change) delete state.pending.hikes[id];
      state.hikes = applyPendingHikes(updated.hikes);
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Hike not synced:', err.message);
    }
    saveCache();
  }

  // Hike uploads take turns, as the Mac table can save several boxes in quick succession
  let hikeUpload = Promise.resolve();

  async function saveHike(id, change) {
    saveCount++;
    state.hikes = applyHikeChange(state.hikes, id, change);
    const online = Boolean(GitHubSync.getCreds()?.token);
    if (online) state.pending.hikes[id] = mergeHikeChange(id, state.pending.hikes[id], change);
    saveCache();
    if (!online) return;
    hikeUpload = hikeUpload.then(() => pushHike(id));
    await hikeUpload;
  }

  // A race-info change: { changes } or { deleted }; replace drops what was there before
  function applyRaceInfoChange(all, date, change) {
    const next = { ...all };
    if (change.deleted) delete next[date];
    else next[date] = { ...(change.replace ? {} : next[date]), ...change.changes };
    return next;
  }

  const applyPendingRaceInfo = (all) => Object.entries(state.pending.raceInfo)
    .reduce((acc, [date, change]) => applyRaceInfoChange(acc, date, change), all || {});

  async function pushRaceInfo(date) {
    const change = state.pending.raceInfo[date];
    if (!change) return;
    try {
      const updated = await GitHubSync.patchWithRetry(
        RACE_INFO_PATH,
        (fresh) => ({ ...(fresh || {}), races: applyRaceInfoChange(fresh?.races, date, change) }),
        'Save race info'
      );
      if (state.pending.raceInfo[date] === change) delete state.pending.raceInfo[date];
      state.raceInfo = applyPendingRaceInfo(updated.races);
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Race info not synced:', err.message);
    }
    saveCache();
  }

  // Uploads take turns: a change of race date saves two entries in the same file
  let raceInfoUpload = Promise.resolve();

  async function saveRaceInfo(date, change) {
    saveCount++;
    state.raceInfo = applyRaceInfoChange(state.raceInfo, date, change);
    const online = Boolean(GitHubSync.getCreds()?.token);
    if (online) {
      const queued = state.pending.raceInfo[date];
      state.pending.raceInfo[date] = change.deleted || !queued ? change
        : { replace: Boolean(queued.deleted || queued.replace), changes: { ...queued.changes, ...change.changes } };
    }
    saveCache();
    if (!online) return;
    raceInfoUpload = raceInfoUpload.then(() => pushRaceInfo(date));
    await raceInfoUpload;
  }

  // A plan change: { fields: {...}, workouts: { id: {changed details} } }; null removes a detail
  function mergePlanChange(a, b) {
    const workouts = { ...a?.workouts };
    Object.entries(b.workouts || {}).forEach(([id, w]) => {
      workouts[id] = w._delete ? w : { ...workouts[id], ...w };
    });
    return { fields: { ...a?.fields, ...b.fields }, workouts };
  }

  function applyPlanChange(plan, change) {
    if (!change) return plan;
    const next = { ...plan, ...change.fields };
    if (Array.isArray(plan?.workouts)) {
      // Runs added by hand join the list; deleted ones leave it
      const present = new Set(plan.workouts.map(w => w.id));
      const added = Object.values(change.workouts).filter(w => w._add && !present.has(w.id));
      next.workouts = [...plan.workouts, ...added]
        .filter(w => !change.workouts[w.id]?._delete)
        .map(w => {
          if (!change.workouts[w.id]) return w;
          const merged = { ...w, ...change.workouts[w.id] };
          delete merged._add;
          Object.keys(merged).forEach(k => { if (merged[k] === null) delete merged[k]; });
          return merged;
        });
      if (added.length) next.workouts.sort((a, b) => a.date.localeCompare(b.date));
    }
    return next;
  }

  async function pushPlanFile(path) {
    const change = state.pending.plans[path];
    if (!change) return;
    try {
      await GitHubSync.patchWithRetry(path, (fresh) => {
        // Never write a plan file made of the changes alone
        if (!fresh) throw new Error('Plan file is missing');
        return applyPlanChange(fresh, change);
      }, 'Update training plan');
      if (state.pending.plans[path] === change) delete state.pending.plans[path];
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Plan not synced:', err.message);
    }
    saveCache();
  }

  // path is null for the active plan
  async function savePlanChange(path, change) {
    saveCount++;
    const file = path || state.planPath || PLAN_PATH;
    if (file === (state.planPath || PLAN_PATH)) state.plan = applyPlanChange(state.plan, change);
    ['pastPlans', 'laterPlans'].forEach(store => {
      if (state[store][file]) state[store][file] = applyPlanChange(state[store][file], change);
    });
    const online = Boolean(GitHubSync.getCreds()?.token);
    if (online) state.pending.plans[file] = mergePlanChange(state.pending.plans[file], change);
    saveCache();
    if (online) await pushPlanFile(file);
  }

  const savePlanFields = (path, fields) => savePlanChange(path, { fields, workouts: {} });
  const saveWorkout = (path, id, changes) => savePlanChange(path, { fields: {}, workouts: { [id]: changes } });

  const addWorkout = (path, workout) => saveWorkout(path, workout.id, { ...workout, _add: true });
  const deleteWorkout = (path, id) => saveWorkout(path, id, { _delete: true });

  // The saved Garmin run that belongs to one run or race
  const garminFor = (kind, ...ids) => (state.garminActivities || [])
    .find(g => g.link?.kind === kind && ids.includes(g.link.id)) || null;

  // Lays queued Garmin changes (by run) over a list of runs
  function applyGarmin(list, changes) {
    return Object.values(changes).reduce((acc, change) => {
      const existing = acc.find(g => g.id === change.id);
      return upsertById(acc, { ...existing, ...change });
    }, list || []).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  }

  async function pushGarmin() {
    const changes = { ...state.pending.garmin };
    if (!Object.keys(changes).length) return;
    try {
      const updated = await GitHubSync.patchWithRetry(
        GARMIN_PATH,
        (fresh) => ({ ...(fresh || {}), activities: applyGarmin(fresh?.activities, changes) }),
        'Save Garmin runs'
      );
      Object.entries(changes).forEach(([id, c]) => {
        if (state.pending.garmin[id] === c) delete state.pending.garmin[id];
      });
      state.garminActivities = applyGarmin(updated.activities, state.pending.garmin);
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Garmin not synced:', err.message);
    }
    saveCache();
  }

  // All queued added activities in one upload
  async function pushActivities() {
    const changes = { ...state.pending.activities };
    if (!Object.keys(changes).length) return;
    try {
      const updated = await GitHubSync.patchWithRetry(
        ACTIVITIES_PATH,
        (fresh) => ({ ...(fresh || {}), activities: Object.values(changes).reduce(applyActivity, fresh?.activities || []) }),
        'Save activities'
      );
      Object.entries(changes).forEach(([id, c]) => {
        if (state.pending.activities[id] === c) delete state.pending.activities[id];
      });
      state.activities = Object.values(state.pending.activities).reduce(applyActivity, updated.activities);
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Activities not synced:', err.message);
    }
    saveCache();
  }

  // A Garmin run kept as an added activity of its own
  function queueExtraRun(run) {
    const now = new Date().toISOString();
    const item = {
      id: `act_${run.id}`,
      type: 'run',
      date: run.date,
      status: 'done',
      duration: run.duration,
      distanceKm: run.distanceKm,
      pace: run.avgPace || null,
      climbM: run.ascentM,
      garminId: run.id,
      deleted: false,
      createdAt: run.timestamp,
      updatedAt: now
    };
    state.activities = upsertById(state.activities, item);
    state.pending.activities[item.id] = { item, changes: item };
    return { kind: 'extra', id: item.id };
  }

  function queueGarmin(change) {
    state.garminActivities = applyGarmin(state.garminActivities, { [change.id]: change });
    state.pending.garmin[change.id] = { ...state.pending.garmin[change.id], ...change };
  }

  async function uploadGarmin() {
    saveCache();
    if (!GitHubSync.getCreds()?.token) return;
    await pushActivities();
    await pushGarmin();
  }

  // choices: [{ run, choice }], choice being "extra", "ignore" or "kind:id"
  async function saveGarminImport(choices) {
    saveCount++;
    choices.forEach(({ run, choice }) => {
      const [kind, ...id] = choice.split(':');
      const link = choice === 'ignore' ? null
        : choice === 'extra' ? queueExtraRun(run)
        : { kind, id: id.join(':') };
      queueGarmin({ ...run, link, ignored: choice === 'ignore' });
    });
    await uploadGarmin();
  }

  // The planned run goes back to how it was; the Garmin run becomes an extra run
  async function unlinkGarmin(garminId) {
    const run = state.garminActivities.find(g => g.id === garminId);
    if (!run) return;
    saveCount++;
    queueGarmin({ id: run.id, link: queueExtraRun(run) });
    await uploadGarmin();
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

  // Runs of every plan: raced, active and still to come
  function getPlanWorkouts() {
    const past = Object.entries(state.pastPlans)
      .filter(([path]) => path !== state.planPath && !state.laterPlans[path]);
    return [state.plan, ...[...past, ...getLaterPlanEntries()].map(([, plan]) => plan)]
      .flatMap(plan => plan?.workouts || []);
  }

  // The plan a run belongs to; path is null for the active plan
  function findPlanOf(workoutId) {
    const has = (plan) => (plan?.workouts || []).some(w => w.id === workoutId);
    if (has(state.plan)) return { plan: state.plan, path: null };
    const found = getLaterPlanEntries().find(([, plan]) => has(plan))
      || Object.entries(state.pastPlans).find(([, plan]) => has(plan));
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

  // Planned time as h:mm:ss
  function formatDuration(mins) {
    if (!mins) return '';
    const total = Math.round(mins * 60);
    const pad = (n) => String(n).padStart(2, '0');
    return `${Math.floor(total / 3600)}:${pad(Math.floor(total / 60) % 60)}:${pad(total % 60)}`;
  }

  // Minutes in a goal such as "Sub 2:05:00". "2:05" is hours, "55:00" minutes. No time: null.
  function goalMinutes(text) {
    const m = String(text || '').match(/(\d{1,2}):([0-5]\d)(?::([0-5]\d))?/);
    if (!m) return null;
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (m[3] !== undefined) return a * 60 + b + Number(m[3]) / 60;
    return a < 10 ? a * 60 + b : a + b / 60;
  }

  function isRaceRun(workout) {
    if (workout.type === 'RACE') return true;
    const plan = findPlanOf(workout.id)?.plan;
    return Boolean(plan?.raceDate) && workout.date === plan.raceDate;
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
    // The race run takes its planned time from the race goal
    const isRace = isRaceRun(workout);
    const racePlan = isRace ? findPlanOf(workout.id)?.plan : null;
    const minutes = racePlan ? goalMinutes(ViewsPlan.raceGoal(racePlan)) : workout.minutes;
    // A linked Garmin run puts the run on the day it was done; otherwise a
    // moved date stays in force after the run is logged or skipped
    const garminMatch = garminFor('plan', workout.id);
    const effectiveDate = garminMatch?.date || log?.movedToDate || workout.date;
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
      // A goal time is never counted as the race result
      actualDuration = log.duration || (!isRace && minutes ? formatDuration(minutes) : null);
      actualPace = log.pace || null;
    }

    // Garmin replaces typed values, but never an official race finish time
    if (garminMatch) {
      const official = isRace && log?.status === 'done' && log.duration;
      status = 'done';
      source = 'garmin';
      actualDistanceKm = garminMatch.distanceKm;
      actualDuration = official || garminMatch.duration;
      actualPace = garminMatch.avgPace ? `${garminMatch.avgPace}/km` : null;
    }

    return {
      ...workout,
      minutes,
      isRace,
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
      .map(a => {
        const garmin = garminFor('added', a.id);
        if (garmin) {
          return { ...a, garmin, stats: garmin, date: garmin.date, status: 'done', duration: garmin.duration,
            distanceKm: garmin.distanceKm, pace: garmin.avgPace || null, climbM: garmin.ascentM };
        }
        const stats = a.garminId && state.garminActivities.find(g => g.id === a.garminId);
        return stats ? { ...a, stats } : a;
      })
      .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt || '').localeCompare(b.createdAt || ''));
  }

  // Lays a queued change over a list of activities
  function applyActivity(list, { item, changes }) {
    const existing = (list || []).find(a => a.id === item.id);
    return upsertById(list, existing ? { ...existing, ...changes } : item);
  }

  async function pushActivity(id) {
    const change = state.pending.activities[id];
    if (!change) return;
    const { item } = change;
    try {
      const updated = await GitHubSync.patchWithRetry(
        ACTIVITIES_PATH,
        (fresh) => ({ ...(fresh || {}), activities: applyActivity(fresh?.activities, change) }),
        item.deleted ? 'Delete activity' : `Save ${item.type} ${item.date}`
      );
      // Keep it queued if a newer change was made while this one was uploading
      if (state.pending.activities[id] === change) delete state.pending.activities[id];
      state.activities = Object.values(state.pending.activities).reduce(applyActivity, updated.activities);
      state.lastSyncedAt = new Date().toISOString();
    } catch (err) {
      console.warn('Activity not synced:', err.message);
    }
    saveCache();
  }

  const isBlank = (v) => v === undefined || v === null || v === '';

  /**
   * Adds, changes or (with deleted: true) removes an activity. original is the
   * activity as the form showed it; only what differs from it is saved.
   */
  async function saveActivity(patch, original) {
    saveCount++;
    const now = new Date().toISOString();
    const existing = state.activities.find(a => a.id === patch.id);
    const changed = !original ? patch : Object.fromEntries(Object.entries(patch).filter(([k, v]) =>
      // Status and date are always a deliberate choice
      k === 'id' || k === 'status' || k === 'date' ||
      !(isBlank(v) && isBlank(original[k])) && v !== original[k]));
    const item = {
      id: `act_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      type: 'run',
      createdAt: now,
      ...existing,
      ...changed,
      updatedAt: now
    };
    state.activities = upsertById(state.activities, item);
    // Always queued, so anything added before Setup is uploaded once connected
    const queued = state.pending.activities[item.id];
    state.pending.activities[item.id] = {
      item,
      changes: { ...queued?.changes, ...(existing ? changed : item), updatedAt: now }
    };
    saveCache();
    if (GitHubSync.getCreds()?.token) await pushActivity(item.id);
  }

  async function pushPending() {
    await pushGarmin();
    for (const date of Object.keys(state.pending.raceInfo)) {
      await pushRaceInfo(date);
    }
    for (const id of Object.keys(state.pending.hikes)) {
      await pushHike(id);
    }
    for (const id of Object.keys(state.pending.activities)) {
      await pushActivity(id);
    }
    for (const path of Object.keys(state.pending.plans)) {
      await pushPlanFile(path);
    }
    for (const key of Object.keys(state.pending.races)) {
      await pushRace(key);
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

  async function readFromGitHub() {
    const creds = GitHubSync.getCreds();
    if (!creds || !creds.token) return false;

    // Upload anything left over from a failed save before reading
    await pushPending();

    const today = getTodayStr();
    try {
      const listRes = await GitHubSync.readJson(PLAN_LIST_PATH);
      if (listRes.data?.plans?.length) state.planList = listRes.data.plans;
    } catch {
      // Keep the cached list if offline
    }
    const plans = getPlanList();
    const due = plans.find(p => p.raceDate >= today) || plans[plans.length - 1];
    const [planRes, garminRes] = await Promise.all([
      GitHubSync.readJson(due.path),
      GitHubSync.readJson(GARMIN_PATH)
    ]);

    // A missing file keeps the plan already loaded
    if (planRes.data) {
      // Edits not yet uploaded stay on top
      state.plan = applyPlanChange(planRes.data, state.pending.plans[due.path]);
      state.planPath = due.path;
    }
    if (!state.plan && due.path !== PLAN_PATH) {
      state.plan = (await GitHubSync.readJson(PLAN_PATH)).data;
    }
    if (garminRes.data && Array.isArray(garminRes.data.activities)) {
      state.garminActivities = applyGarmin(garminRes.data.activities, state.pending.garmin);
    }

    try {
      const extraRes = await GitHubSync.readJson(EXTRA_PLANS_PATH);
      if (Array.isArray(extraRes.data?.plans)) {
        state.extraPlans = applyPendingRaces(extraRes.data.plans);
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
      const infoRes = await GitHubSync.readJson(RACE_INFO_PATH);
      if (infoRes.data?.races) state.raceInfo = applyPendingRaceInfo(infoRes.data.races);
    } catch {
      // Keep cached race info if offline
    }

    try {
      const hikeRes = await GitHubSync.readJson(HIKES_PATH);
      if (Array.isArray(hikeRes.data?.hikes)) state.hikes = applyPendingHikes(hikeRes.data.hikes);
    } catch {
      // Keep cached hikes if offline
    }

    try {
      const actRes = await GitHubSync.readJson(ACTIVITIES_PATH);
      if (Array.isArray(actRes.data?.activities)) {
        state.activities = Object.values(state.pending.activities).reduce(applyActivity, actRes.data.activities);
      }
    } catch {
      // Keep cached activities if offline
    }

    // Plans already raced stay readable on the Plan tab
    await Promise.all(plans.filter(p => p.raceDate < today && p.path !== due.path).map(async (p) => {
      try {
        const res = await GitHubSync.readJson(p.path);
        if (res.data) state.pastPlans[p.path] = applyPlanChange(res.data, state.pending.plans[p.path]);
      } catch {
        // Keep the cached copy if offline
      }
    }));

    // Plans still to come show ahead on the Week tab
    const later = {};
    await Promise.all(plans.filter(p => p.raceDate > due.raceDate).map(async (p) => {
      let plan = state.laterPlans[p.path];
      try {
        const res = await GitHubSync.readJson(p.path);
        if (res.data) plan = applyPlanChange(res.data, state.pending.plans[p.path]);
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

  // A save made while reading could be hidden by older data, so read again
  async function syncFromGitHub() {
    let result = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const before = saveCount;
      result = await readFromGitHub();
      if (before === saveCount) break;
    }
    return result;
  }

  upgradePending();

  /**
   * Saves a manual log entry (done, moved, skipped). It stays in one week file:
   * the one that already holds it, otherwise the week of the planned date.
   */
  async function saveWorkoutLog(workout, patch) {
    const existing = findLogEntries(workout.id);
    const weekKey = existing.length
      ? existing[existing.length - 1].weekKey
      : getIsoWeekKey(workout.date);
    saveCount++;
    // Only what changed is uploaded, so other details saved elsewhere survive
    const entry = {
      id: `log_${workout.id}`,
      workoutId: workout.id,
      ...patch,
      updatedAt: new Date().toISOString()
    };

    // Save on the device first so the screen responds immediately
    state.logsByWeek[weekKey] = upsertEntry(state.logsByWeek[weekKey], weekKey, entry);
    const online = Boolean(GitHubSync.getCreds()?.token);
    if (online) state.pending.logs[workout.id] = { weekKey, entry: { ...state.pending.logs[workout.id]?.entry, ...entry } };
    saveCache();
    if (online) await pushLog(workout.id);
  }

  return {
    PLAN_LIST_PATH,
    getPlanList,
    forgetPlan,
    savePlanFields,
    saveWorkout,
    addWorkout,
    deleteWorkout,
    getPlanWorkouts,
    findPlanOf,
    getState,
    getTodayStr,
    getIsoWeekKey,
    daysUntil,
    buildGeneratedWorkouts,
    saveRace,
    deleteRace,
    saveGarminImport,
    unlinkGarmin,
    garminFor,
    saveCache,
    estimateDistanceKm,
    formatPaceFromMinutes,
    formatDuration,
    resolveWorkout,
    getCurrentWeekNumber,
    syncFromGitHub,
    saveWorkoutLog,
    saveHike,
    saveRaceInfo,
    getLog,
    getActivities,
    getStrengthSessions,
    lastExercise,
    saveActivity,
    hasPending,
    escapeHtml
  };
})();