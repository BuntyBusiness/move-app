const ViewsPlan = (() => {
  const expandedIds = new Set();
  const esc = (v) => MoveState.escapeHtml(v);

  function parseIsoDateLocal(dateStr) {
    if (!dateStr) return null;
    const parts = dateStr.split('-').map(Number);
    if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }

  function daysUntil(dateStr) {
    const target = parseIsoDateLocal(dateStr);
    if (!target) return null;
    const now = new Date();
    now.setHours(0, 0, 0, 0);
    return Math.round((target - now) / 86400000);
  }

  function formatCountdown(days) {
    if (days === null || Number.isNaN(days)) return '';
    if (days < 0) return 'Completed';
    if (days === 0) return 'Race Day!';
    if (days === 1) return '1 day to go';
    return `${days} days to go`;
  }

  function getDefaultEvents() {
    return [
      {
        id: 'malta-hm-2027',
        name: 'LifeStar Malta Half Marathon',
        raceDate: '2027-02-28',
        location: 'Mdina to Sliema, Malta',
        distance: '21.1 km',
        goalTime: 'Sub 2:05:00',
        notes: 'Net downhill from Mdina bastions to the Sliema waterfront promenade. Watch early quad load on the first 6 km descent.'
      },
      {
        id: 'lago-maggiore-2027',
        name: 'Lago Maggiore Marathon',
        raceDate: '2027-11-07',
        location: 'Arona – Verbania, Italy',
        distance: '42.2 km',
        goalTime: 'Finish Strong',
        notes: 'Fast point-to-point lakeside course along Lake Maggiore via Stresa and Baveno with gentle rolling undulations.'
      }
    ];
  }

  function getPlansList() {
    const st = MoveState.getState();
    if (Array.isArray(st.extraPlans) && st.extraPlans.length) {
      return st.extraPlans;
    }
    return getDefaultEvents();
  }

  function openPlanEditorSheet(item, isPrimary = false) {
    const existing = item || {};
    ViewsToday.openSheet(`
      <p class="eyebrow">${isPrimary ? 'Active Training Plan' : existing.id ? 'Edit Plan / Event' : 'Add Plan / Event'}</p>
      <h2>${existing.id ? `Edit ${esc(existing.name)}` : 'New Plan / Event'}</h2>
      <div class="field-group">
        <label class="field-label" for="ev-name">Plan / Event Name</label>
        <input id="ev-name" class="field-input" type="text" value="${esc(existing.name)}" placeholder="e.g. Zurich Half Marathon" />
      </div>
      <div class="field-group">
        <label class="field-label" for="ev-date">Target / Race Date</label>
        <input id="ev-date" class="field-input" type="date" value="${esc(existing.raceDate)}" />
      </div>
      <div class="field-group">
        <label class="field-label" for="ev-loc">Location</label>
        <input id="ev-loc" class="field-input" type="text" value="${esc(existing.location)}" placeholder="City, Country" />
      </div>
      <div class="field-group">
        <label class="field-label" for="ev-dist">Distance</label>
        <input id="ev-dist" class="field-input" type="text" value="${esc(existing.distance || '21.1 km')}" placeholder="21.1 km or 42.2 km" />
      </div>
      <div class="field-group">
        <label class="field-label" for="ev-goal">Goal Time / Target</label>
        <input id="ev-goal" class="field-input" type="text" value="${esc(existing.goalTime)}" placeholder="e.g. Sub 2:05:00" />
      </div>
      <div class="field-group">
        <label class="field-label" for="ev-notes">Notes</label>
        <input id="ev-notes" class="field-input" type="text" value="${esc(existing.notes)}" placeholder="Course notes, start time, focus..." />
      </div>
      <div class="btn-stack">
        <button id="save-ev-btn" class="btn btn-primary" type="button">Save Plan</button>
        <button id="cancel-ev-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);

    document.getElementById('cancel-ev-btn').addEventListener('click', ViewsToday.closeSheet);
    document.getElementById('save-ev-btn').addEventListener('click', async () => {
      const name = document.getElementById('ev-name').value.trim();
      const raceDate = document.getElementById('ev-date').value;
      if (!name) return;

      const st = MoveState.getState();
      const fields = {
        name,
        raceDate,
        location: document.getElementById('ev-loc').value.trim(),
        distance: document.getElementById('ev-dist').value.trim(),
        goalTime: document.getElementById('ev-goal').value.trim(),
        notes: document.getElementById('ev-notes').value.trim()
      };

      if (isPrimary && st.plan) {
        st.plan = { ...st.plan, ...fields };
        if (typeof MoveState.savePlanMeta === 'function') {
          await MoveState.savePlanMeta(st.plan);
        } else {
          MoveState.saveCache();
        }
      } else {
        const currentList = Array.isArray(st.extraPlans) && st.extraPlans.length
          ? [...st.extraPlans]
          : getDefaultEvents();

        const targetId = existing.id || `event-${Date.now()}`;
        const updatedItem = {
          ...(existing || {}),
          ...fields,
          id: targetId
        };

        const idx = currentList.findIndex(p => (p.id || p.name) === (existing.id || existing.name));
        if (idx >= 0) currentList[idx] = updatedItem;
        else currentList.push(updatedItem);

        st.extraPlans = currentList;
        if (typeof MoveState.saveExtraPlans === 'function') {
          await MoveState.saveExtraPlans(st.extraPlans);
        } else {
          MoveState.saveCache();
        }
      }

      ViewsToday.closeSheet();
      if (window.MoveApp) window.MoveApp.renderCurrentTab();
    });
  }

  function renderEventCard(item, isPrimary = false) {
    const id = item.id || item.name;
    const isOpen = expandedIds.has(id) || isPrimary;
    const countdown = formatCountdown(daysUntil(item.raceDate));

    return `
      <div class="${isPrimary ? 'card-ice' : 'card'}" style="padding:14px;">
        <div class="plan-card-meta-row">
          <div>
            <p class="eyebrow" style="margin:0 0 2px;">${esc(item.raceDate || 'TBD')}${item.location ? ` · ${esc(item.location)}` : ''}</p>
            <h2 style="margin:0;">${esc(item.name)}</h2>
          </div>
          ${countdown ? `<span class="countdown-label">${countdown}</span>` : ''}
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:6px;">
          <p class="muted" style="margin:0;">
            ${esc(item.distance || '21.1 km')}${item.goalTime ? ` · Goal: ${esc(item.goalTime)}` : ''}
          </p>
          <button
            type="button"
            class="plan-text-action edit-plan-btn"
            data-eid="${esc(id)}"
            data-primary="${isPrimary ? '1' : '0'}"
          >
            Edit
          </button>
        </div>

        ${isOpen && item.notes ? `
          <div style="margin-top:10px;padding-top:10px;border-top:1px solid rgba(25,28,26,0.08);">
            <p class="muted" style="margin:0;">${esc(item.notes)}</p>
          </div>
        ` : ''}

        ${!isPrimary && item.notes ? `
          <div style="margin-top:8px;">
            <button type="button" class="plan-text-action toggle-plan-details-btn" data-eid="${esc(id)}">
              ${isOpen ? 'Hide Details ▲' : 'Show Details ▼'}
            </button>
          </div>
        ` : ''}
      </div>
    `;
  }

  function render() {
    const st = MoveState.getState();
    const activePlan = st.plan;
    const extraPlans = getPlansList();

    const primaryItem = activePlan
      ? {
          id: activePlan.id || 'active-plan',
          name: activePlan.name,
          raceDate: activePlan.raceDate,
          location: activePlan.location || 'Official Course',
          distance: activePlan.distance || '21.1 km',
          goalTime: activePlan.goalTime || '',
          notes: activePlan.notes || `${activePlan.totalWeeks}-week structured build with easy aerobic runs, threshold intervals, and progressive long runs.`
        }
      : null;

    return `
      <div class="plan-header-row">
        <h1>Plans &amp; Races</h1>
        <button id="add-plan-event-btn" type="button" class="btn btn-primary btn-compact-add">
          + Add
        </button>
      </div>

      ${primaryItem ? renderEventCard(primaryItem, true) : ''}

      <div style="display:flex;flex-direction:column;gap:10px;">
        ${extraPlans
          // The active plan already has its own card above
          .filter(ev => !activePlan || (ev.id !== activePlan.id && ev.raceDate !== activePlan.raceDate))
          .map(ev => renderEventCard(ev, false)).join('')}
      </div>

      <div class="card" style="padding:14px;">
        <p class="eyebrow" style="margin:0 0 6px;">Reference</p>
        <h3 style="margin:0 0 8px;">Pace &amp; Workout Definitions</h3>
        <ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.55;color:rgba(25,28,26,0.85);">
          <li><strong>EASY:</strong> Conversational aerobic pace (Zone 2), ~6:15–6:45/km.</li>
          <li><strong>TEMPO / THRESHOLD:</strong> Comfortably hard sustained effort, ~5:30–5:50/km.</li>
          <li><strong>INTERVALS:</strong> Short fast repeats (400m–1km) with easy jog recovery.</li>
          <li><strong>LONG RUN:</strong> Endurance builder at relaxed steady effort, fueling every 40–45 min.</li>
        </ul>
      </div>
    `;
  }

  function bindEvents() {
    const addBtn = document.getElementById('add-plan-event-btn');
    if (addBtn) {
      addBtn.addEventListener('click', () => openPlanEditorSheet(null, false));
    }

    document.querySelectorAll('.toggle-plan-details-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.eid;
        if (expandedIds.has(id)) expandedIds.delete(id);
        else expandedIds.add(id);
        if (window.MoveApp) window.MoveApp.renderCurrentTab();
      });
    });

    const st = MoveState.getState();
    const extraPlans = getPlansList();

    document.querySelectorAll('.edit-plan-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const isPrimary = btn.dataset.primary === '1';
        if (isPrimary && st.plan) {
          openPlanEditorSheet({
            id: st.plan.id || 'active-plan',
            name: st.plan.name,
            raceDate: st.plan.raceDate,
            location: st.plan.location || '',
            distance: st.plan.distance || '21.1 km',
            goalTime: st.plan.goalTime || '',
            notes: st.plan.notes || ''
          }, true);
          return;
        }
        const found = extraPlans.find(p => (p.id || p.name) === btn.dataset.eid);
        if (found) openPlanEditorSheet(found, false);
      });
    });
  }

  return {
    render,
    bindEvents
  };
})();