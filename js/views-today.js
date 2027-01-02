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

  const STRENGTH_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 6v12M17 6v12M7 12h10M3.5 9v6M20.5 9v6"></path></svg>';

  const svg = (body) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + body + '</svg>';

  // Everything that can be added by hand, in the order of the Type list.
  // Plan runs have no entry here and get the runner.
  const ACTIVITY_TYPES = {
    run: { label: 'Run', icon: RUN_ICON },
    walk: { label: 'Walk', icon: svg('<circle cx="13" cy="4" r="2"></circle><path d="M12.5 8L11 14l3 3 1 5M11 14l-2 8M12.5 8l-3.500 2.5V14M12.500 8l2 3.500 3 1"></path>') },
    hike: { label: 'Hike', icon: svg('<path d="M2.500 19.500L9 7l4 7 2.500-4 6 9.500z"></path>') },
    bike: { label: 'Bike', icon: svg('<circle cx="5.500" cy="16.500" r="4"></circle><circle cx="18.500" cy="16.500" r="4"></circle><path d="M5.500 16.500L9.500 9H16l2.500 7.500M9.500 9l3 7.500L16 9l-1-3h2.500M8 6.500h3"></path>') },
    swim: { label: 'Swim', icon: svg('<circle cx="16.500" cy="7" r="2"></circle><path d="M5 12l5-4 4 5M2 16.500q2.500-2 5 0t5 0 5 0 5 0M2 20.500q2.500-2 5 0t5 0 5 0 5 0"></path>') },
    strength: { label: 'Strength', icon: STRENGTH_ICON }
  };

  // Type of activity, shown with its icon
  function typeLabel(type, kind) {
    return '<span class="eyebrow type-label">' + (ACTIVITY_TYPES[kind]?.icon || RUN_ICON) + esc(type) + '</span>';
  }

  // Badge colour and words show the status only
  function statusBadge(status) {
    const [cls, text] = status === 'done' ? ['badge-sage', 'Done']
      : status === 'skipped' ? ['badge-terra', 'Not Done']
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
    document.body.classList.add('sheet-open');
    document.body.classList.remove('sheet-detail');
    if (typeof ViewsCalendar !== 'undefined') ViewsCalendar.closeDetail();
  }

  function closeSheet() {
    document.getElementById('sheet-backdrop').classList.add('hidden');
    document.getElementById('bottom-sheet').classList.add('hidden');
    document.body.classList.remove('sheet-open', 'sheet-detail');
    if (typeof ViewsCalendar !== 'undefined') ViewsCalendar.closeDetail();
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
    // A race can still be given its official time
    if (workout.garmin && !workout.isRace) return ViewsGarmin.openLinked(workout.garmin);
    const defaultDist = workout.actualDistanceKm ?? workout.estimatedKm ?? '';
    const defaultTime = workout.actualDuration || (workout.isRace ? '' : formatMinutesToHms(workout.minutes));
    openSheet(
      '<p class="eyebrow">Manual Check-In</p>' +
      '<h2>Log ' + esc(workout.type) + '</h2>' +
      '<div class="field-group"><label class="field-label" for="log-dist">Distance (km)</label>' +
      '<input id="log-dist" class="field-input" type="number" step="0.01" inputmode="decimal" value="' + esc(defaultDist) + '" /></div>' +
      '<div class="field-group"><label class="field-label" for="log-time">Time (HH:MM:SS)</label>' +
      '<input id="log-time" class="field-input" type="text" value="' + esc(defaultTime) + '" /></div>' +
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
    if (workout.garmin) return ViewsGarmin.openLinked(workout.garmin);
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

  const isStrength = (activity) => activity?.type === 'strength';
  const activityNoun = (activity) => isStrength(activity) ? 'Session' : ACTIVITY_TYPES[activity?.type]?.label || 'Run';

  function noteField(value) {
    return '<div class="field-group"><label class="field-label" for="act-note">Note (optional)</label>' +
      '<textarea id="act-note" class="field-input" rows="4">' + esc(value || '') + '</textarea></div>';
  }

  function minutesField(activity) {
    return field('act-time', 'Time in minutes (optional)', activity?.duration || '', 'type="text" placeholder="45"');
  }

  // Empty is allowed for strength; null means the entry could not be read
  function readStrength() {
    const raw = document.getElementById('act-time').value.trim();
    const duration = raw ? parseDuration(raw) : null;
    if (raw && !duration) {
      showError('Time must be a number of minutes, or left empty.');
      return null;
    }
    return { duration, note: document.getElementById('act-note').value.trim() };
  }

  // Walk, hike, bike and swim: everything but the date is optional.
  // Distance is always saved in km; swims are typed and shown in metres.
  function otherFields(type, activity) {
    const km = activity?.distanceKm;
    const distance = km && type === 'swim' ? Math.round(km * 1000) : km ?? '';
    return field('act-time', 'Time (minutes, or h:mm:ss) (optional)', activity?.duration || '', 'type="text"') +
      field('act-dist', 'Distance in ' + (type === 'swim' ? 'metres' : 'km') + ' (optional)', distance, 'type="text" inputmode="decimal"') +
      (type === 'hike' ? field('act-climb', 'Climb in metres (optional)', activity?.climbM ?? '', 'type="text" inputmode="numeric"') : '') +
      field('act-note', 'Note (optional)', activity?.note || '', 'type="text"');
  }

  // Returns null (and shows why) if something typed cannot be read
  function readOther(type) {
    const text = (id) => document.getElementById(id)?.value.trim() || '';
    const number = (id) => text(id) ? Number(text(id).replace(',', '.')) : null;
    const duration = text('act-time') ? parseDuration(text('act-time')) : null;
    const distance = number('act-dist');
    const climbM = number('act-climb');
    if (text('act-time') && !duration) showError('Time must look like 35 or 1:05:00, or be left empty.');
    else if (distance !== null && !(distance > 0)) showError('Distance must be a number, or left empty.');
    else if (climbM !== null && !(climbM >= 0)) showError('Climb must be a number, or left empty.');
    else {
      const distanceKm = distance !== null && type === 'swim' ? distance / 1000 : distance;
      return { duration, distanceKm, note: text('act-note'), ...(type === 'hike' ? { climbM } : {}) };
    }
    return null;
  }

  // Add (no activity given) or edit the details of an added activity
  function openActivitySheet(activity, newType) {
    const todayStr = MoveState.getTodayStr();
    const type = activity?.type || newType || 'run';
    const strength = type === 'strength';
    const noun = activityNoun({ type });
    const options = Object.entries(ACTIVITY_TYPES).map(([value, t]) =>
      '<option value="' + value + '"' + (value === type ? ' selected' : '') + '>' + t.label + '</option>').join('');
    openSheet(
      '<p class="eyebrow">' + (activity ? 'Edit Activity' : 'Add Activity') + '</p>' +
      (activity ? '<h2>' + esc(ACTIVITY_TYPES[type]?.label || type) + '</h2>'
        : '<div class="field-group"><label class="field-label" for="act-type">Type</label>' +
          '<select id="act-type" class="field-input type-select">' + options + '</select></div>') +
      field('act-date', 'Date', activity?.date || todayStr, 'type="date"') +
      (strength
        ? field('act-name', 'Name (optional)', activity?.name || '', 'type="text" placeholder="Legs, Core"') +
          minutesField(activity) + noteField(activity?.note)
        : type === 'run'
          ? timeAndDistanceFields(activity) + field('act-note', 'Note (optional)', activity?.note || '', 'type="text"')
          : otherFields(type, activity)) +
      sheetButtons('Save ' + noun, (activity?.garmin ? '<button id="unlink-btn" class="btn btn-secondary" type="button">Unlink Garmin</button>' : '') +
        (activity ? '<button id="delete-act-btn" class="btn btn-secondary" type="button">Delete ' + noun + '</button>' : ''))
    );

    // Changing type keeps the date, time and note already typed
    document.getElementById('act-type')?.addEventListener('change', (e) => {
      const kept = ['act-date', 'act-time', 'act-note'].map(id => [id, document.getElementById(id).value]);
      openActivitySheet(null, e.target.value);
      kept.forEach(([id, value]) => { document.getElementById(id).value = value; });
    });
    document.getElementById('cancel-act-btn').addEventListener('click', closeSheet);
    document.getElementById('unlink-btn')?.addEventListener('click', () => ViewsGarmin.unlink(activity.garmin.id));
    document.getElementById('delete-act-btn')?.addEventListener('click', () => {
      if (window.confirm('Delete this ' + noun.toLowerCase() + '?')) saveAndRefresh({ id: activity.id, deleted: true });
    });
    document.getElementById('confirm-act-btn').addEventListener('click', async () => {
      const date = document.getElementById('act-date').value;
      if (!date) return showError('Choose a date.');
      const values = strength ? readStrength() : type === 'run' ? readTimeAndDistance() : readOther(type);
      if (!values) return;

      const patch = { date, type, ...values };
      if (strength) patch.name = document.getElementById('act-name').value.trim();
      if (strength || type === 'run') patch.note = document.getElementById('act-note').value.trim();
      if (activity) patch.id = activity.id;
      // Keep the typed date underneath, so unlinking brings it back
      if (activity?.garmin && date === activity.date) delete patch.date;
      // A back-dated new activity has happened; today's and future ones wait for Log
      else patch.status = date < todayStr ? 'done' : 'planned';
      await saveAndRefresh(patch, activity);
    });
  }

  function openActivityLogSheet(activity) {
    if (activity.garmin) return ViewsGarmin.openLinked(activity.garmin);
    const type = activity.type;
    const strength = isStrength(activity);
    const run = type === 'run';
    openSheet(
      '<p class="eyebrow">Manual Check-In</p>' +
      '<h2>Log ' + esc(ACTIVITY_TYPES[type]?.label || type) + '</h2>' +
      (strength ? minutesField(activity) + noteField(activity.note)
        : run ? timeAndDistanceFields(activity) + field('act-pace', 'Avg Pace (optional)', activity.pace || '', 'type="text"')
        : otherFields(type, activity)) +
      sheetButtons('Save ' + activityNoun(activity) + ' as Done')
    );

    document.getElementById('cancel-act-btn').addEventListener('click', closeSheet);
    document.getElementById('confirm-act-btn').addEventListener('click', async () => {
      const values = strength ? readStrength() : run ? readTimeAndDistance() : readOther(type);
      if (!values) return;
      if (run) values.pace = document.getElementById('act-pace').value.trim() || null;
      await saveAndRefresh({ id: activity.id, ...values, status: 'done' }, activity);
    });
  }

  function openActivityMoveSheet(activity) {
    if (activity.garmin) return ViewsGarmin.openLinked(activity.garmin);
    const noun = activityNoun(activity);
    openSheet(
      '<p class="eyebrow">Reschedule ' + noun + '</p>' +
      '<h2>Move ' + noun + '</h2>' +
      field('act-date', 'New Date', activity.date, 'type="date"') +
      sheetButtons('Move ' + noun)
    );

    document.getElementById('cancel-act-btn').addEventListener('click', closeSheet);
    document.getElementById('confirm-act-btn').addEventListener('click', async () => {
      const date = document.getElementById('act-date').value;
      if (!date) return showError('Choose a date.');
      // As for plan runs, a moved activity is unlogged on its new date
      await saveAndRefresh({ id: activity.id, date, status: 'planned' });
    });
  }

  // Shows the change straight away, then again once the upload has finished
  async function saveAndRefresh(patch, original) {
    const saving = MoveState.saveActivity(patch, original);
    closeSheet();
    window.MoveApp?.renderCurrentTab();
    await saving;
    window.MoveApp?.renderCurrentTab();
  }

  // The same four buttons on every run card
  function actionButtons(prefix, idAttr, status, noMove) {
    const button = (action, icon, label, extra) =>
      '<button type="button" class="icon-action-btn ' + (extra || '') + prefix + '-' + action + '-btn" ' + idAttr + '>' +
      icon + '<span>' + label + '</span></button>';
    const skipped = status === 'skipped';
    return '<div class="icon-action-row">' +
      button('log', ICONS.log, 'Log', status === 'done' ? 'is-done ' : '') +
      button('edit', ICONS.edit, 'Edit') +
      (noMove ? '' : button('move', ICONS.move, 'Move')) +
      button('skip', skipped ? ICONS.undo : ICONS.skip, skipped ? 'Undo' : 'Skip', skipped ? 'is-skipped ' : '') +
      '</div>';
  }

  function renderAddedCard(activity, label) {
    const km = activity.distanceKm;
    const summary = [
      !km ? '' : activity.type === 'swim' ? Math.round(km * 1000) + ' m' : km + ' km',
      // Garmin runs show climb on the line below
      activity.climbM && !activity.stats ? activity.climbM + ' m climb' : '',
      activity.duration
    ].filter(Boolean).join(' · ');
    const strength = isStrength(activity);
    return (
      '<div class="card" style="padding:14px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">' +
      '<span class="eyebrow" style="margin:0;">' + esc(label) + '</span>' +
      statusBadge(activity.status) + '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">' +
      typeLabel(strength ? activity.name || 'Strength' : activity.type, activity.type) +
      '<span class="eyebrow" style="margin:0;white-space:nowrap;">' + esc(summary) + '</span></div>' +
      // Strength notes stay behind "View session" to keep the card short
      (!activity.note ? ''
        : strength ? '<button type="button" class="session-open act-view-btn muted" data-aid="' + esc(activity.id) + '">View session ›</button>'
        : '<p class="muted" style="margin:4px 0 0;white-space:pre-line;">' + esc(activity.note) + '</p>') +
      ViewsGarmin.statsLine(activity.stats) +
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
    on('view', a => ViewsStrength.openNoteSheet(a));
    on('edit', openActivitySheet);
    on('move', openActivityMoveSheet);
    on('skip', a => a.garmin ? ViewsGarmin.openLinked(a.garmin) : saveAndRefresh({ id: a.id, status: a.status === 'skipped' ? 'planned' : 'skipped' }));
  }

  function renderTodayActivityCard(workout) {
    const targetSummary = workout.status === 'done'
      ? (workout.actualDistanceKm ?? workout.estimatedKm) + ' km' + (workout.actualDuration ? ' · ' + workout.actualDuration : '')
      : (workout.minutes ? MoveState.formatDuration(workout.minutes) + (workout.isRace ? ' · ' : ' · ~') : '') + workout.estimatedKm + ' km';

    return (
      '<div class="card" style="padding:14px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">' +
      '<span class="eyebrow" style="margin:0;">Today · ' + esc(workout.effectiveDate) + '</span>' +
      statusBadge(workout.source === 'garmin' ? 'done' : workout.status) + '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">' +
      typeLabel(workout.type) +
      '<span class="eyebrow" style="margin:0;white-space:nowrap;">' + esc(targetSummary) + '</span></div>' +
      (workout.details ? '<p class="muted" style="margin:4px 0 0;">' + esc(workout.details) + '</p>' : '') +
      ViewsGarmin.statsLine(workout.garmin) +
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
      (ViewsCalendar.isWide() ? '<button id="garmin-btn" type="button" class="btn btn-secondary btn-compact-add">+ Garmin</button>' : '') +
      '<button id="add-activity-btn" type="button" class="btn btn-primary btn-compact-add">+ Add</button>' +
      '</div>';
    const addedToday = MoveState.getActivities().filter(a => a.date === todayStr);
    const strengthToday = MoveState.getStrengthSessions().filter(s => s.effectiveDate === todayStr);
    const addedHtml = strengthToday.map(s => ViewsStrength.renderCard(s, 'Today · ' + todayStr)).join('') +
      addedToday.map(a => renderAddedCard(a, 'Today · ' + a.date)).join('') +
      ViewsPlan.addedRaces().filter(r => r.raceDate === todayStr)
        .map(r => ViewsPlan.renderRaceCard(r, 'Today · ' + todayStr)).join('') +
      ViewsHikes.allDays().filter(d => d.date === todayStr)
        .map(d => ViewsHikes.renderDayCard(d, 'Today · ' + todayStr)).join('');

    if (!plan || !Array.isArray(plan.workouts)) {
      const setupCard = '<div class="card-ice" style="padding:14px;"><p class="eyebrow">Getting Started</p><h2 style="margin:0 0 6px;">Connect your data repo</h2>' +
        '<div class="btn-stack"><button id="open-setup-cta" class="btn btn-primary" type="button">Connect move-data</button></div></div>';
      return actionRow + setupCard + addedHtml;
    }

    const todayWorkouts = MoveState.getPlanWorkouts().map(MoveState.resolveWorkout).filter(w => w.effectiveDate === todayStr);
    const heroHtml = todayWorkouts.length
      ? todayWorkouts.map(renderTodayActivityCard).join('')
      : addedHtml ? '' : '<div class="card" style="padding:14px;"><span class="eyebrow" style="margin:0 0 4px;">Today · ' + todayStr + '</span><p class="eyebrow" style="margin:0;">Rest Day</p></div>';

    return countdownStrip(plan) + ViewsPlan.infoButtons() + actionRow + heroHtml + addedHtml;
  }

  function bindEvents() {
    document.getElementById('open-setup-cta')?.addEventListener('click', openTokenSheet);
    document.getElementById('countdown-strip')?.addEventListener('click', () => {
      MoveState.getState().activeTab = 'plan';
      MoveState.saveCache();
      window.MoveApp?.renderCurrentTab();
    });

    document.getElementById('add-activity-btn')?.addEventListener('click', () => openActivitySheet());
    document.getElementById('garmin-btn')?.addEventListener('click', ViewsGarmin.chooseFile);
    bindActivityEvents();
    ViewsPlan.bindRaceEvents();
    ViewsPlan.bindInfoButtons();
    ViewsStrength.bindEvents();
    ViewsHikes.bindDayEvents();

    const st = MoveState.getState();
    const todayStr = MoveState.getTodayStr();
    const todayWorkouts = MoveState.getPlanWorkouts().map(MoveState.resolveWorkout).filter(w => w.effectiveDate === todayStr);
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
      if (w.garmin) return ViewsGarmin.openLinked(w.garmin);
      await MoveState.saveWorkoutLog(w, { status: w.status === 'skipped' ? 'planned' : 'skipped' });
      if (window.MoveApp) window.MoveApp.renderCurrentTab();
    }));
  }

  return { render, bindEvents, normalizeHms, openSheet, openActivitySheet, openTokenSheet, openLogSheet, openMoveSheet, closeSheet, actionButtons, openActivityLogSheet, renderAddedCard, bindActivityEvents, parseDuration, typeLabel, statusBadge };
})();