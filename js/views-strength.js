const ViewsStrength = (() => {
  const esc = (v) => MoveState.escapeHtml(v);
  const placeName = (s) => s.place === 'kb' ? 'Kettlebell' : 'Gym';
  const target = (e) => e.sets + ' × ' + e.reps + (e.unit === 'sec' ? ' sec' : '') + (e.each ? ' each side' : '');

  function renderCard(session, label) {
    const summary = session.status === 'done'
      ? session.log.duration || ''
      : session.exercises.length + ' exercises · ' + session.minutes + ' min';
    const id = 'data-sid="' + esc(session.id) + '"';
    return (
      '<div class="card" style="padding:14px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">' +
      '<span class="eyebrow" style="margin:0;">' + esc(label) + '</span>' +
      ViewsToday.statusBadge(session.status) + '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">' +
      ViewsToday.typeLabel(session.name, 'strength') +
      '<span class="eyebrow" style="margin:0;white-space:nowrap;">' + esc(summary) + '</span></div>' +
      '<button type="button" class="session-open muted" ' + id + '>' + placeName(session) + ' · View session ›</button>' +
      ViewsToday.actionButtons('str', id, session.status) +
      '</div>'
    );
  }

  const circle = (key, on, label) =>
    '<button type="button" class="tick' + (on ? ' is-on' : '') + '" data-tick="' + esc(key) +
    '" aria-pressed="' + on + '" aria-label="' + esc(label) + '"></button>';

  const section = (title, time) =>
    '<div class="session-section"><h3>' + title + '</h3><span class="muted">' + time + '</span></div>';

  const tickRow = (name, detail, circles) =>
    '<div class="tick-row"><div class="tick-text"><strong>' + esc(name) + '</strong>' +
    (detail ? '<div class="muted">' + detail + '</div>' : '') +
    '</div><div class="ticks">' + circles + '</div></div>';

  // Shows a session with tick circles; ticks are remembered on this device
  function openTickSheet(id, rows, html, onLog) {
    const st = MoveState.getState();
    const done = () => rows.filter(keys => keys.every(k => st.ticks[id]?.[k])).length;
    ViewsToday.openSheet(html(st.ticks[id] || {}) +
      '<div class="btn-stack"><button id="session-log-btn" class="btn btn-sage" type="button">Finish and log</button>' +
      '<button id="session-close-btn" class="btn btn-ghost" type="button">Close</button></div>');
    document.getElementById('bottom-sheet').scrollTop = 0;
    const count = () => { document.getElementById('session-count').textContent = done() + ' of ' + rows.length + ' done'; };
    count();
    document.querySelectorAll('.tick').forEach(btn => btn.addEventListener('click', () => {
      const on = btn.classList.toggle('is-on');
      btn.setAttribute('aria-pressed', on);
      st.ticks[id] = { ...st.ticks[id], [btn.dataset.tick]: on };
      MoveState.saveCache();
      count();
    }));
    document.getElementById('session-close-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('session-log-btn').addEventListener('click', onLog);
  }

  const header = (eyebrow, title) =>
    '<p class="eyebrow">' + esc(eyebrow) + '</p><div class="session-section"><h2>' + esc(title) +
    '</h2><span id="session-count" class="muted"></span></div>';

  function openSessionSheet(session) {
    const keys = (e) => Array.from({ length: e.sets }, (_, i) => e.key + ':' + i);
    openTickSheet(session.id, session.exercises.map(keys), (ticks) =>
      header(placeName(session) + ' · ' + session.effectiveDate, session.name) +
      section('Warm-up', '10 min') +
      '<p class="muted">Easy cardio, mobility, one light practice set.</p>' +
      section('Exercises', 'about ' + Math.max(session.minutes - 20, 0) + ' min') +
      session.exercises.map(e => tickRow(e.name,
        esc(e.reps + (e.unit === 'sec' ? ' sec' : ' reps') + (e.each ? ' each side' : '')) +
        (e.note ? '<br>' + esc(e.note) : ''),
        keys(e).map((k, i) => circle(k, Boolean(ticks[k]), e.name + ' set ' + (i + 1))).join(''))).join('') +
      section('Cool-down', '10 min') +
      '<p class="muted">Easy walk, stretches, slow breathing.</p>' +
      (session.log?.note ? '<h3>Your note</h3><p class="muted" style="white-space:pre-line;">' + esc(session.log.note) + '</p>' : ''),
      () => openLogSheet(session));
  }

  // A session added by hand: each line of its note can be ticked
  function openNoteSheet(activity) {
    const lines = activity.note.split('\n').map(l => l.trim()).filter(Boolean);
    const keys = lines.map((line, i) => i + ':' + line);
    openTickSheet(activity.id, keys.map(k => [k]), (ticks) =>
      header(activity.date, activity.name || 'Strength') +
      lines.map((line, i) => tickRow(line, '', circle(keys[i], Boolean(ticks[keys[i]]), line))).join(''),
      () => ViewsToday.openActivityLogSheet(activity));
  }

  function editRow(e) {
    const input = (cls, label, value, attrs) =>
      '<label class="field-group ' + cls + '"><span class="field-label">' + label + '</span>' +
      '<input class="field-input" type="text" ' + (attrs || '') + ' value="' + esc(value) + '" /></label>';
    return '<div class="exercise-block edit-row" data-key="' + esc(e.key || '') + '">' +
      input('edit-name', 'Exercise', e.name || '') +
      '<div class="exercise-inputs">' + input('edit-sets', 'Sets', e.sets ?? 2, 'inputmode="numeric"') +
      input('edit-reps', e.unit === 'sec' ? 'Seconds' : 'Reps', e.reps ?? '10') + '</div>' +
      '<button type="button" class="plan-text-action edit-remove">Remove</button></div>';
  }

  // Changes apply to this day only
  function openEditSheet(session) {
    ViewsToday.openSheet(
      '<p class="eyebrow">Edit This Day Only</p><h2>' + esc(session.name) + '</h2>' +
      '<div id="edit-rows">' + session.exercises.map(editRow).join('') + '</div>' +
      '<p id="edit-error" class="muted hidden" role="alert"></p>' +
      '<div class="btn-stack"><button id="edit-add-btn" class="btn btn-secondary" type="button">+ Add exercise</button>' +
      '<button id="edit-save-btn" class="btn btn-sage" type="button">Save Changes</button>' +
      '<button id="edit-cancel-btn" class="btn btn-ghost" type="button">Cancel</button></div>'
    );
    document.getElementById('bottom-sheet').scrollTop = 0;
    const rows = document.getElementById('edit-rows');
    rows.addEventListener('click', (event) => event.target.closest('.edit-remove')?.closest('.edit-row').remove());
    document.getElementById('edit-add-btn').addEventListener('click', () => rows.insertAdjacentHTML('beforeend', editRow({})));
    document.getElementById('edit-cancel-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('edit-save-btn').addEventListener('click', () => {
      const exercisePlan = [];
      let problem = '';
      rows.querySelectorAll('.edit-row').forEach((row, i) => {
        const value = (cls) => row.querySelector('.' + cls + ' input').value.trim();
        const name = value('edit-name');
        const sets = Number(value('edit-sets'));
        const reps = value('edit-reps');
        const old = session.exercises.find(e => e.key === row.dataset.key);
        if (!name || !reps || !Number.isInteger(sets) || sets < 1 || sets > 10) {
          problem = 'Each exercise needs a name, 1 to 10 sets, and reps.';
        }
        // A renamed exercise starts fresh, so it does not inherit another one's weight
        exercisePlan.push(old && old.name === name
          ? { ...old, sets, reps }
          : { key: 'own-' + Date.now().toString(36) + i, name, sets, reps, unit: old?.unit || 'reps', each: old?.each || false, note: '', weight: { hint: 'optional' } });
      });
      if (!exercisePlan.length) problem = 'Keep at least one exercise, or use Skip.';
      if (problem) {
        const error = document.getElementById('edit-error');
        error.textContent = problem;
        error.classList.remove('hidden');
        return;
      }
      save(session, { status: session.log?.status || 'planned', exercisePlan });
    });
  }

  function box(id, label, value, hint) {
    return '<div class="field-group"><label class="field-label" for="' + id + '">' + label + '</label>' +
      '<input id="' + id + '" class="field-input" type="text" inputmode="decimal" value="' + esc(value ?? '') +
      '" placeholder="' + esc(hint || '') + '" /></div>';
  }

  function openLogSheet(session) {
    const blocks = session.exercises.map((e, i) => {
      // This session's own entry if already logged, otherwise the last time
      const saved = (session.log?.exercises || []).find(x => x.key === e.key);
      const prior = saved || MoveState.lastExercise(e.key);
      return '<div class="exercise-block"><strong>' + esc(e.name) + '</strong>' +
        '<div class="muted">' + esc(target(e)) + '</div><div class="exercise-inputs">' +
        (e.weight ? box('ex-kg-' + i, 'kg', prior ? prior.weight : e.weight.default, e.weight.hint) : '') +
        box('ex-reps-' + i, e.unit === 'sec' ? 'Seconds' : 'Reps', prior?.reps, e.reps) +
        '</div></div>';
    }).join('');

    ViewsToday.openSheet(
      '<p class="eyebrow">Manual Check-In</p>' +
      '<h2>Log ' + esc(session.name) + '</h2>' + blocks +
      box('str-time', 'Time in minutes (optional)', (session.log?.duration || '').replace(/^00:(\d\d):00$/, '$1'), String(session.minutes)) +
      '<div class="field-group"><label class="field-label" for="str-note">Note (optional)</label>' +
      '<textarea id="str-note" class="field-input" rows="3">' + esc(session.log?.note || '') + '</textarea></div>' +
      '<div class="btn-stack"><button id="str-save-btn" class="btn btn-sage" type="button">Save Session as Done</button>' +
      '<button id="str-cancel-btn" class="btn btn-ghost" type="button">Cancel</button></div>'
    );
    document.getElementById('bottom-sheet').scrollTop = 0;
    document.getElementById('str-cancel-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('str-save-btn').addEventListener('click', () => {
      const read = (id) => {
        const n = parseFloat((document.getElementById(id)?.value || '').replace(',', '.'));
        return Number.isFinite(n) ? n : null;
      };
      const time = document.getElementById('str-time').value.trim();
      save(session, {
        status: 'done',
        exercises: session.exercises.map((e, i) => ({ key: e.key, weight: read('ex-kg-' + i), reps: read('ex-reps-' + i) })),
        duration: /^\d+$/.test(time) && Number(time) > 0
          ? new Date(Number(time) * 60000).toISOString().slice(11, 19)
          : time || null,
        note: document.getElementById('str-note').value.trim()
      });
    });
  }

  function openMoveSheet(session) {
    ViewsToday.openSheet(
      '<p class="eyebrow">Reschedule Session</p>' +
      '<h2>Move ' + esc(session.name) + '</h2>' +
      '<div class="field-group"><label class="field-label" for="str-date">New Date</label>' +
      '<input id="str-date" class="field-input" type="date" value="' + esc(session.effectiveDate) + '" /></div>' +
      '<div class="btn-stack"><button id="str-move-btn" class="btn btn-primary" type="button">Move Session</button>' +
      '<button id="str-cancel-btn" class="btn btn-ghost" type="button">Cancel</button></div>'
    );
    document.getElementById('str-cancel-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('str-move-btn').addEventListener('click', () => {
      const date = document.getElementById('str-date').value;
      if (date) save(session, { status: 'moved', movedToDate: date });
    });
  }

  // Shows the change straight away, then again once the upload has finished
  async function save(session, patch) {
    const saving = MoveState.saveWorkoutLog(session, patch);
    ViewsToday.closeSheet();
    window.MoveApp?.renderCurrentTab();
    await saving;
    window.MoveApp?.renderCurrentTab();
  }

  function bindEvents() {
    const on = (selector, handler) => document.querySelectorAll(selector).forEach(btn => btn.addEventListener('click', () => {
      const session = MoveState.getStrengthSessions().find(s => s.id === btn.dataset.sid);
      if (session) handler(session);
    }));
    on('.session-open[data-sid]', openSessionSheet);
    on('.str-edit-btn', openEditSheet);
    on('.str-log-btn', openLogSheet);
    on('.str-move-btn', openMoveSheet);
    on('.str-skip-btn', s => save(s, { status: s.status === 'skipped' ? 'planned' : 'skipped' }));
  }

  return { renderCard, bindEvents, openNoteSheet };
})();
