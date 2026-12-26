const ViewsStrength = (() => {
  const esc = (v) => MoveState.escapeHtml(v);
  const placeName = (s) => s.place === 'kb' ? 'Kettlebell' : 'Gym';
  const target = (e) => e.sets + ' × ' + e.reps + (e.unit === 'sec' ? ' sec' : '') + (e.each ? ' each side' : '');

  function renderCard(session, label) {
    const summary = session.status === 'done'
      ? session.log.duration || ''
      : session.exercises.length + ' exercises · ' + session.minutes + ' min';
    const id = 'data-sid="' + esc(session.id) + '"';
    // The same buttons as a run, without Edit
    const buttons = ViewsToday.actionButtons('str', id, session.status)
      .replace(/<button type="button" class="icon-action-btn str-edit-btn".*?<\/button>/, '');
    return (
      '<div class="card" style="padding:14px;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">' +
      '<span class="eyebrow" style="margin:0;">' + esc(label) + '</span>' +
      ViewsToday.statusBadge(session.status) + '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;">' +
      ViewsToday.typeLabel(session.name, 'strength') +
      '<span class="eyebrow" style="margin:0;white-space:nowrap;">' + esc(summary) + '</span></div>' +
      '<button type="button" class="session-open muted" ' + id + '>' + placeName(session) + ' · View session ›</button>' +
      (session.log?.note ? '<p class="muted" style="margin:4px 0 0;white-space:pre-line;">' + esc(session.log.note) + '</p>' : '') +
      buttons +
      '</div>'
    );
  }

  const list = (items) => '<ul class="session-list">' + items.map(i => '<li>' + i + '</li>').join('') + '</ul>';

  function openSessionSheet(session) {
    const plan = MoveState.getState().strength;
    ViewsToday.openSheet(
      '<p class="eyebrow">' + placeName(session) + ' · ' + esc(session.effectiveDate) + '</p>' +
      '<h2>' + esc(session.name) + '</h2>' +
      '<h3>Warm-up (10 min)</h3>' + list(plan.warmup.map(esc)) +
      '<h3>Exercises</h3>' + list(session.exercises.map(e =>
        '<strong>' + esc(e.name) + '</strong> · ' + esc(target(e)) +
        (e.note ? '<br><span class="muted">' + esc(e.note) + '</span>' : ''))) +
      '<h3>Cool-down (8–10 min)</h3>' + list(plan.cooldown.map(esc)) +
      '<h3>Tips</h3>' + list(plan.tips.map(esc)) +
      '<div class="btn-stack"><button id="session-log-btn" class="btn btn-sage" type="button">Log Session</button>' +
      '<button id="session-close-btn" class="btn btn-ghost" type="button">Close</button></div>'
    );
    document.getElementById('bottom-sheet').scrollTop = 0;
    document.getElementById('session-close-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('session-log-btn').addEventListener('click', () => openLogSheet(session));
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
    on('.session-open', openSessionSheet);
    on('.str-log-btn', openLogSheet);
    on('.str-move-btn', openMoveSheet);
    on('.str-skip-btn', s => save(s, { status: s.status === 'skipped' ? 'planned' : 'skipped' }));
  }

  return { renderCard, bindEvents };
})();
