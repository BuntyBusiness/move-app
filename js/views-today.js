const ViewsToday = (() => {
  const esc = (v) => MoveState.escapeHtml(v);

  const ICONS = {
    log: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="16 3 21 8 8 21 3 21 3 16 16 3"></polygon></svg>',
    move: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="17 1 21 5 17 9"></polyline><line x1="3" y1="5" x2="21" y2="5"></line><polyline points="7 23 3 19 7 15"></polyline><line x1="21" y1="19" x2="3" y2="19"></line></svg>',
    skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
    undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path></svg>'
  };

  const RUN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="14.5" cy="4.5" r="2"></circle><path d="M6 10.5l3.5-2.5 4 .5 2.5 4 3.5 1"></path><path d="M13.5 8.5l-3 6 4 3 -1 5"></path><path d="M10.5 14.5l-2.5 3.5H4"></path></svg>';

  // Type of activity, shown with its icon. Only runs exist so far.
  function typeLabel(type) {
    return '<span class="eyebrow type-label">' + RUN_ICON + esc(type) + '</span>';
  }

  // Badge colour and words show the status only
  function statusBadge(status) {
    const [cls, text] = status === 'done' ? ['badge-sage', 'Done']
      : status === 'skipped' ? ['badge-terra', 'Not Run']
      : ['badge-ice', 'Planned'];
    return '<span class="badge ' + cls + '">' + text + '</span>';
  }

  // Slim next-race line at the top of Today
  function countdownStrip(plan) {
    const days = plan?.raceDate ? MoveState.daysUntil(plan.raceDate) : null;
    if (days === null || days < 0) return '';
    const when = days === 0 ? 'Race day' : days === 1 ? '1 day to go' : days + ' days to go';
    const week = ViewsWeek.getMondayWeekNumber(plan, { effectiveDate: MoveState.getTodayStr() });
    const weekText = week >= 1 && week <= plan.totalWeeks ? 'Week ' + week + ' of ' + plan.totalWeeks : '';
    return '<button id="countdown-strip" type="button" class="countdown-strip">' +
      '<span class="countdown-race"><span class="countdown-name">' + esc(plan.name) + '</span>' +
      '<span class="countdown-days">&nbsp;· ' + when + '</span></span>' +
      (weekText ? '<span class="countdown-week">' + weekText + '</span>' : '') +
      '</button>';
  }

  function openSheet(html) {
    document.getElementById('sheet-content').innerHTML = html;
    document.getElementById('sheet-backdrop').classList.remove('hidden');
    document.getElementById('bottom-sheet').classList.remove('hidden');
  }

  function closeSheet() {
    document.getElementById('sheet-backdrop').classList.add('hidden');
    document.getElementById('bottom-sheet').classList.add('hidden');
  }

  function openTokenSheet() {
    const creds = GitHubSync.getCreds() || { owner: '', repo: 'move-data', token: '', branch: 'main' };
    openSheet(
      '<p class="eyebrow">Private GitHub Data Store</p>' +
      '<h2>Connect move-data</h2>' +
      '<p class="muted" style="margin-bottom:14px;">Stored only on this device.</p>' +
      '<div class="field-group"><label class="field-label" for="gh-owner">GitHub Username / Owner</label>' +
      '<input id="gh-owner" class="field-input" type="text" value="' + esc(creds.owner) + '" /></div>' +
      '<div class="field-group"><label class="field-label" for="gh-repo">Private Data Repo Name</label>' +
      '<input id="gh-repo" class="field-input" type="text" value="' + esc(creds.repo) + '" /></div>' +
      '<div class="field-group"><label class="field-label" for="gh-token">Fine-Grained Personal Access Token</label>' +
      '<input id="gh-token" class="field-input" type="password" value="' + esc(creds.token) + '" /></div>' +
      '<div class="btn-stack"><button id="save-creds-btn" class="btn btn-primary" type="button">Save & Sync Now</button>' +
      '<button id="close-sheet-btn" class="btn btn-ghost" type="button">Cancel</button></div>'
    );

    document.getElementById('close-sheet-btn').addEventListener('click', closeSheet);
    document.getElementById('save-creds-btn').addEventListener('click', async () => {
      GitHubSync.saveCreds({
        owner: document.getElementById('gh-owner').value,
        repo: document.getElementById('gh-repo').value,
        token: document.getElementById('gh-token').value,
        branch: 'main'
      });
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
    return [h, m, s].map(v => String(v).padStart(2, '0')).join(':');
  }

  function normalizeHms(raw) {
    const clean = (raw || '').trim();
    if (!clean) return null;
    const parts = clean.split(':').map(p => p.trim());
    if (parts.length === 3) return parts.map(p => p.padStart(2, '0')).join(':');
    if (parts.length === 2) return '00:' + parts.map(p => p.padStart(2, '0')).join(':');
    const mins = parseFloat(clean);
    return Number.isFinite(mins) ? formatMinutesToHms(mins) : clean;
  }

  function openLogSheet(workout) {
    const defaultDist = workout.actualDistanceKm ?? workout.estimatedKm ?? '';
    const defaultTime = workout.actualDuration || formatMinutesToHms(workout.minutes);
    openSheet(
      '<p class="eyebrow">Manual Check-In</p>' +
      '<h2>Log ' + esc(workout.type) + '</h2>' +
      '<div class="field-group"><label class="field-label" for="log-dist">Distance (km)</label>' +
      '<input id="log-dist" class="field-input" type="number" step="0.01" inputmode="decimal" value="' + esc(defaultDist) + '" /></div>' +
      '<div class="field-group"><label class="field-label" for="log-time">Time (HH:MM:SS)</label>' +
      '<input id="log-time" class="field-input" type="text" inputmode="numeric" value="' + esc(defaultTime) + '" /></div>' +
      '<div class="field-group"><label class="field-label" for="log-pace">Avg Pace (optional)</label>' +
      '<input id="log-pace" class="field-input" type="text" value="' + esc(workout.garmin?.avgPace || (workout.log?.pace || '').replace('/km', '')) + '" /></div>' +
      '<div class="btn-stack"><button id="confirm-log-btn" class="btn btn-sage" type="button">Save Run as Done</button>' +
      '<button id="cancel-log-btn" class="btn btn-ghost" type="button">Cancel</button></div>'
    );

    document.getElementById('cancel-log-btn').addEventListener('click', closeSheet);
    document.getElementById('confirm-log-btn').addEventListener('click', async () => {
      const dist = parseFloat(document.getElementById('log-dist').value);
      const timeFormatted = normalizeHms(document.getElementById('log-time').value);
      const paceRaw = document.getElementById('log-pace').value.trim();
      await MoveState.saveWorkoutLog(workout, {
        status: 'done',
        distanceKm: Number.isFinite(dist) ? dist : workout.estimatedKm,
        duration: timeFormatted,
        pace: paceRaw ? paceRaw + '/km' : null
      });
      closeSheet();
      if (window.MoveApp) window.MoveApp.renderCurrentTab();
    });
  }

  function openMoveSheet(workout) {
    openSheet(
      '<p class="eyebrow">Reschedule Run</p>' +
      '<h2>Move ' + esc(workout.type) + '</h2>' +
      '<div class="field-group"><label class="field-label" for="move-date">New Date</label>' +
      '<input id="move-date" class="field-input" type="date" value="' + esc(workout.effectiveDate) + '" /></div>' +
      '<div class="btn-stack"><button id="confirm-move-btn" class="btn btn-primary" type="button">Move Run</button>' +
      '<button id="cancel-move-btn" class="btn btn-ghost" type="button">Cancel</button></div>'
    );

    document.getElementById('cancel-move-btn').addEventListener('click', closeSheet);
    document.getElementById('confirm-move-btn').addEventListener('click', async () => {
      const newDate = document.getElementById('move-date').value;
      if (!newDate) return;
      await MoveState.saveWorkoutLog(workout, { status: 'moved', movedToDate: newDate });
      closeSheet();
      if (window.MoveApp) window.MoveApp.renderCurrentTab();
    });
  }

  let notice = null; // short message that survives a re-render

  // Accepts 35, 35.5, 35:00 (min:sec) or 1:05:00
  function parseDuration(raw) {
    const clean = (raw || '').trim().replace(',', '.');
    if (!/^(\d+(\.\d+)?|(\d+:)?\d{1,3}:[0-5]\d)$/.test(clean)) return null;
    const out = normalizeHms(clean);
    return out && out !== '00:00:00' ? out : null;
  }

  function field(id, label, value, attrs) {
    return '<div class="field-group"><label class="field-label" for="' + id + '">' + label + '</label>' +
      '<input id="' + id + '" class="field-input" ' + attrs + ' value="' + esc(value) + '" /></div>';
  }

  function sheetButtons(saveLabel, extra) {
    return '<p id="act-error" class="muted hidden" role="alert"></p>' +
      '<div class="btn-stack"><button id="confirm-act-btn" class="btn btn-sage" type="button">' + saveLabel + '</button>' +
      (extra || '') +
      '<button id="cancel-act-btn" class="btn btn-ghost" type="button">Cancel</button></div>';
  }

  function showError(message) {
    const el = document.getElementById('act-error');
    el.textContent = message;
    el.classList.remove('hidden');
  }

  function timeAndDistanceFields(activity) {
    return field('act-time', 'Time (minutes, or h:mm:ss)', activity?.duration || '', 'type="text" placeholder="35 or 1:05:00"') +
      field('act-dist', 'Distance in km (optional)', activity?.distanceKm ?? '', 'type="text" inputmode="decimal"');
  }

  // Returns null (and shows why) if the time or distance cannot be read
  function readTimeAndDistance() {
    const duration = parseDuration(document.getElementById('act-time').value);
    const distRaw = document.getElementById('act-dist').value.trim().replace(',', '.');
    const distanceKm = distRaw ? Number(distRaw) : null;
    if (!duration) showError('Enter the time, for example 35 or 1:05:00.');
    else if (distanceKm !== null && !(distanceKm > 0)) showError('Distance must be a number, or left empty.');
    else return { duration, distanceKm };
    return null;
  }

  // Add (no activity given) or edit the details of an added run
  function openActivitySheet(activity) {
    const todayStr = MoveState.getTodayStr();
    openSheet(
      '<p class="eyebrow">' + (activity ? 'Edit Activity' : 'Add Activity') + '</p>' +
      '<h2>Run</h2>' +
      field('act-date', 'Date', activity?.date || todayStr, 'type="date"') +
      timeAndDistanceFields(activity) +
      field('act-note', 'Note (optional)', activity?.note || '', 'type="text"') +
      sheetButtons('Save Run', activity ? '<button id="delete-act-btn" class="btn btn-secondary" type="button">Delete Run</button>' : '')
    );

    document.getElementById('cancel-act-btn').addEventListener('click', closeSheet);
    document.getElementById('delete-act-btn')?.addEventListener('click', () => {
      if (window.confirm('Delete this run?')) saveAndRefresh({ id: activity.id, deleted: true });
    });
    document.getElementById('confirm-act-btn').addEventListener('click', async () => {
      const date = document.getElementById('act-date').value;
      if (!date) return showError('Choose a date.');
      const values = readTimeAndDistance();
      if (!values) return;

      const patch = { date, ...values, note: document.getElementById('act-note').value.trim() };
      if (activity) patch.id = activity.id;
      // A back-dated new run has happened; today's and future ones wait for Log
      else patch.status = date < todayStr ? 'done' : 'planned';
      await saveAndRefresh(patch);
    });
  }

  function openActivityLogSheet(activity) {
    openSheet(
      '<p class="eyebrow">Manual Check-In</p>' +
      '<h2>Log Run</h2>' +
      timeAndDistanceFields(activity) +
      field('act-pace', 'Avg Pace (optional)', activity.pace || '', 'type="text"') +
      sheetButtons('Save Run as Done')
    );

    document.getElementById('cancel-act-btn').addEventListener('click', closeSheet);
    document.getElementById('confirm-act-btn').addEventListener('click', async () => {
      const values = readTimeAndDistance();
      if (!values) return;
      const pace = document.getElementById('act-pace').value.trim();
      await saveAndRefresh({ id: activity.id, ...values, pace: pace || null, status: 'done' });
    });
  }

  function openActivityMoveSheet(activity) {
    openSheet(
      '<p class="eyebrow">Reschedule Run</p>' +
      '<h2>Move Run</h2>' +
      field('act-date', 'New Date', activity.date, 'type="date"') +
      sheetButtons('Move Run')
    );

    document.getElementById('cancel-act-btn').addEventListener('click', closeSheet);
    document.getElementById('confirm-act-btn').addEventListener('click', async () => {
      const date = document.getElementById('act-date').value;
      if (!date) return showError('Choose a date.');
      // As for plan runs, a moved run is unlogged on its new date
      await saveAndRefresh({ id: activity.id, date, status: 'planned' });
    });
  }

  // Shows the change straight away, then again once the upload has finished
  async function saveAndRefresh(patch) {
    const saving = MoveState.saveActivity(patch);
    closeSheet();
    window.MoveApp?.renderCurrentTab();
    await saving;
    window.MoveApp?.renderCurrentTab();
  }

  // The same four buttons on every run card
  function actionButtons(prefix, idAttr, status) {
    const button = (action, icon, label, extra) =>
      '<button type="button" class="icon-action-btn ' + (extra || '') + prefix + '-' + action + '-btn" ' + idAttr + '>' +
      icon + '<span>' + label + '</span></button>';
    const skipped = status === 'skipped';
    return '<div class="icon-action-row">' +
      button('log', ICONS.log, 'Log', status === 'done' ? 'is-done ' : '') +
      button('edit', ICONS.edit, 'Edit') +
      button('move', ICONS.move, 'Move') +
      button('skip', skipped ? ICONS.undo : ICONS.skip, skipped ? 'Undo' : 'Skip', skipped ? 'is-skipped ' : '') +
      '</div>';
  }

  function renderAddedCard(activity, label) {
    const summary = (activity.distanceKm ? activity.distanceKm + ' km · ' : '') + activity.duration;
    return (
      '<div class="card" style="padding:14px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">' +
      '<span class="eyebrow" style="margin:0;">' + esc(label) + '</span>' +
      statusBadge(activity.status) + '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">' +
      typeLabel(activity.type) +
      '<span class="eyebrow" style="margin:0;white-space:nowrap;">' + esc(summary) + '</span></div>' +
      (activity.note ? '<p class="muted" style="margin:4px 0 0;">' + esc(activity.note) + '</p>' : '') +
      actionButtons('act', 'data-aid="' + esc(activity.id) + '"', activity.status) +
      '</div>'
    );
  }

  function bindActivityEvents() {
    const on = (action, handler) => document.querySelectorAll('.act-' + action + '-btn').forEach(btn => btn.addEventListener('click', () => {
      const a = MoveState.getActivities().find(x => x.id === btn.dataset.aid);
      if (a) handler(a);
    }));
    on('log', openActivityLogSheet);
    on('edit', openActivitySheet);
    on('move', openActivityMoveSheet);
    on('skip', a => saveAndRefresh({ id: a.id, status: a.status === 'skipped' ? 'planned' : 'skipped' }));
  }

  function renderTodayActivityCard(workout) {
    const targetSummary = workout.status === 'done'
      ? (workout.actualDistanceKm ?? workout.estimatedKm) + ' km' + (workout.actualDuration ? ' · ' + workout.actualDuration : '')
      : workout.minutes ? workout.minutes + ' min · ~' + workout.estimatedKm + ' km' : (workout.targetDistanceKm || 21.1) + ' km';

    return (
      '<div class="card" style="padding:14px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">' +
      '<span class="eyebrow" style="margin:0;">Today · ' + esc(workout.effectiveDate) + '</span>' +
      statusBadge(workout.source === 'garmin' ? 'done' : workout.status) + '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">' +
      typeLabel(workout.type) +
      '<span class="eyebrow" style="margin:0;white-space:nowrap;">' + esc(targetSummary) + '</span></div>' +
      (workout.details ? '<p class="muted" style="margin:4px 0 0;">' + esc(workout.details) + '</p>' : '') +
      actionButtons('today', 'data-wid="' + esc(workout.id) + '"', workout.status) +
      '</div>'
    );
  }

  function render() {
    const st = MoveState.getState();
    const todayStr = MoveState.getTodayStr();
    const plan = st.plan;
    const actionRow =
      '<div style="display:flex;justify-content:flex-end;gap:8px;">' +
      '<button id="add-activity-btn" type="button" class="btn btn-primary btn-compact-add">+ Add</button>' +
      '</div>';
    // Garmin upload is hidden until it is redesigned (G1)
    const addedToday = MoveState.getActivities().filter(a => a.date === todayStr);
    const addedHtml = addedToday.map(a => renderAddedCard(a, 'Today · ' + a.date)).join('');

    if (!plan || !Array.isArray(plan.workouts)) {
      const setupCard = '<div class="card-ice" style="padding:14px;"><p class="eyebrow">Getting Started</p><h2 style="margin:0 0 6px;">Connect your data repo</h2>' +
        '<div class="btn-stack"><button id="open-setup-cta" class="btn btn-primary" type="button">Connect move-data</button></div></div>';
      return actionRow + setupCard + addedHtml;
    }

    const todayWorkouts = plan.workouts.map(MoveState.resolveWorkout).filter(w => w.effectiveDate === todayStr);
    const heroHtml = todayWorkouts.length
      ? todayWorkouts.map(renderTodayActivityCard).join('')
      : addedToday.length ? '' : '<div class="card" style="padding:14px;"><span class="eyebrow" style="margin:0 0 4px;">Today · ' + todayStr + '</span><p class="eyebrow" style="margin:0;">Rest Day</p></div>';

    return countdownStrip(plan) + actionRow + heroHtml + addedHtml;
  }

  function bindEvents() {
    document.getElementById('open-setup-cta')?.addEventListener('click', openTokenSheet);
    document.getElementById('countdown-strip')?.addEventListener('click', () => {
      MoveState.getState().activeTab = 'plan';
      MoveState.saveCache();
      window.MoveApp?.renderCurrentTab();
    });

    document.getElementById('add-activity-btn')?.addEventListener('click', () => openActivitySheet());
    bindActivityEvents();

    const csvInput = document.getElementById('garmin-csv-input');
    const statusEl = document.getElementById('garmin-upload-status');
    csvInput?.addEventListener('change', async (e) => {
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
          if (typeof MoveState.importGarminActivities === 'function') await MoveState.importGarminActivities(parsed);
          else {
            MoveState.getState().garminActivities = parsed;
            MoveState.saveCache();
          }
          notice = { text: 'Imported ' + (Array.isArray(parsed) ? parsed.length : 0) + ' runs.', at: Date.now() };
        }
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      } catch (err) {
        if (statusEl) statusEl.textContent = 'Upload failed: ' + err.message;
      } finally {
        e.target.value = '';
      }
    });

    const st = MoveState.getState();
    const todayStr = MoveState.getTodayStr();
    const todayWorkouts = (st.plan?.workouts || []).map(MoveState.resolveWorkout).filter(w => w.effectiveDate === todayStr);
    const findWorkout = (id) => todayWorkouts.find(w => w.id === id);

    document.querySelectorAll('.today-log-btn').forEach(btn => btn.addEventListener('click', () => {
      const w = findWorkout(btn.dataset.wid);
      if (w) openLogSheet(w);
    }));
    document.querySelectorAll('.today-edit-btn').forEach(btn => btn.addEventListener('click', () => {
      const w = findWorkout(btn.dataset.wid);
      if (w) ViewsWeek.openEditPlanWorkoutSheet(w);
    }));
    document.querySelectorAll('.today-move-btn').forEach(btn => btn.addEventListener('click', () => {
      const w = findWorkout(btn.dataset.wid);
      if (w) openMoveSheet(w);
    }));
    document.querySelectorAll('.today-skip-btn').forEach(btn => btn.addEventListener('click', async () => {
      const w = findWorkout(btn.dataset.wid);
      if (!w) return;
      await MoveState.saveWorkoutLog(w, { status: w.status === 'skipped' ? 'planned' : 'skipped' });
      if (window.MoveApp) window.MoveApp.renderCurrentTab();
    }));
  }

  return { render, bindEvents, openSheet, openTokenSheet, openLogSheet, openMoveSheet, closeSheet, renderAddedCard, bindActivityEvents, typeLabel, statusBadge };
})();