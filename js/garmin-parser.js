const GarminParser = (() => {
  function splitCsvLine(line) {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function durationToMinutes(timeStr) {
    if (!timeStr) return 0;
    const parts = timeStr.split(':').map(Number);
    if (parts.length === 3) {
      return Number((parts[0] * 60 + parts[1] + parts[2] / 60).toFixed(2));
    }
    if (parts.length === 2) {
      return Number((parts[0] + parts[1] / 60).toFixed(2));
    }
    return 0;
  }

  function cleanPace(paceStr) {
    if (!paceStr) return '';
    const parts = paceStr.split(':');
    if (parts.length === 3 && parts[2] === '00') {
      return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
    }
    return paceStr;
  }

  // Garmin's time as hh:mm:ss, like a typed one
  function cleanDuration(timeStr) {
    const total = Math.round(durationToMinutes(timeStr) * 60);
    return total ? [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60]
      .map(n => String(n).padStart(2, '0')).join(':') : '';
  }

  function parseCsv(csvText) {
    const lines = csvText.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (lines.length < 2) return [];

    const headers = splitCsvLine(lines[0]);
    const idxOf = (name) => headers.findIndex(h => h.toLowerCase() === name.toLowerCase());

    const iType = idxOf('Activity Type');
    const iDate = idxOf('Date');
    const iTitle = idxOf('Title');
    const iDist = idxOf('Distance');
    const iTime = idxOf('Time');
    const iPace = idxOf('Avg Pace');
    const iAvgHr = idxOf('Avg HR');
    const iMaxHr = idxOf('Max HR');
    const iCad = idxOf('Avg Run Cadence');
    const iAsc = idxOf('Total Ascent');
    const iCal = idxOf('Calories');
    const iTe = idxOf('Aerobic TE');

    const activities = [];
    for (let r = 1; r < lines.length; r++) {
      const cols = splitCsvLine(lines[r]);
      const actType = iType >= 0 ? cols[iType] : 'Running';
      if (actType && !actType.toLowerCase().includes('run')) continue;

      const rawDate = iDate >= 0 ? cols[iDate] : '';
      if (!rawDate) continue;
      const dateOnly = rawDate.slice(0, 10);
      const timePart = rawDate.length >= 16 ? rawDate.slice(11, 16).replace(':', '') : '0000';
      const id = `gmn_${dateOnly.replace(/-/g, '')}_${timePart}`;

      const rawTime = iTime >= 0 ? cols[iTime] : '';
      activities.push({
        id,
        date: dateOnly,
        timestamp: rawDate.replace(' ', 'T'),
        title: (iTitle >= 0 && cols[iTitle]) ? cols[iTitle] : 'Running',
        distanceKm: Number(parseFloat(cols[iDist] || '0').toFixed(2)),
        duration: cleanDuration(rawTime),
        minutes: durationToMinutes(rawTime),
        avgPace: cleanPace(iPace >= 0 ? cols[iPace] : '').replace(/^0(?=\d:)|^--$/, ''),
        avgHr: iAvgHr >= 0 ? parseInt(cols[iAvgHr], 10) || null : null,
        maxHr: iMaxHr >= 0 ? parseInt(cols[iMaxHr], 10) || null : null,
        avgCadence: iCad >= 0 ? parseInt(cols[iCad], 10) || null : null,
        ascentM: iAsc >= 0 ? parseInt(cols[iAsc].replace(/,/g, ''), 10) || null : null,
        calories: iCal >= 0 ? parseInt(cols[iCal], 10) || null : null,
        aerobicTe: iTe >= 0 ? parseFloat(cols[iTe]) || null : null,
        source: 'garmin'
      });
    }
    return activities;
  }

  return { parseCsv };
})();

// The upload preview: which Garmin run belongs to which planned run
const ViewsGarmin = (() => {
  const esc = (v) => MoveState.escapeHtml(v);

  const dayNumber = (date) => Date.parse(date + 'T00:00:00Z') / 86400000;
  const shortDate = (date) => new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

  // Runs that can take a Garmin run: planned runs, runs added by hand and hand-added races
  function targets() {
    const st = MoveState.getState();
    const plans = [...Object.values(st.pastPlans).flatMap(p => p.workouts || []), ...MoveState.getPlanWorkouts()];
    const planned = [...new Map(plans.map(w => [w.id, w])).values()].map(MoveState.resolveWorkout)
      .filter(w => !w.garmin)
      .map(w => ({ key: 'plan:' + w.id, date: w.effectiveDate, name: w.type }));
    const added = MoveState.getActivities()
      .filter(a => a.type === 'run' && !a.garmin && !a.garminId)
      .map(a => ({ key: 'added:' + a.id, date: a.date, name: 'your added run' }));
    const races = ViewsPlan.addedRaces()
      .filter(r => !r.garmin)
      .map(r => ({ key: 'race:' + (r.id || r.name), date: r.raceDate, name: r.name }));
    return [...planned, ...added, ...races];
  }

  // A run stays saved only while what it was saved to still exists
  function isSaved(record) {
    const link = record?.link;
    if (!link) return false;
    if (link.kind === 'plan') return Boolean(MoveState.findPlanOf(link.id));
    if (link.kind === 'race') return ViewsPlan.addedRaces().some(r => r.id === link.id || r.name === link.id);
    return MoveState.getActivities().some(a => a.id === link.id);
  }

  // One row per run in the file, each with its suggested choice
  function buildRows(runs) {
    const known = new Map(MoveState.getState().garminActivities.map(g => [g.id, g]));
    const all = targets();
    const rows = [...new Map(runs.map(r => [r.id, r])).values()]
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp))
      .map(run => {
        const before = known.get(run.id);
        const saved = isSaved(before);
        const ignored = !saved && Boolean(before?.ignored || before?.link);
        return { run, saved, ignored, options: [], choice: '' };
      });
    const fresh = rows.filter(r => !r.saved && !r.ignored);
    const taken = new Set();

    // Same day, one run and one place for it: matched without asking
    fresh.forEach(row => {
      const sameDay = all.filter(t => t.date === row.run.date);
      if (sameDay.length === 1 && fresh.filter(r => r.run.date === row.run.date).length === 1) {
        row.choice = sameDay[0].key;
        taken.add(sameDay[0].key);
      }
    });

    rows.filter(r => !r.saved).forEach(row => {
      const gap = (t) => Math.abs(dayNumber(t.date) - dayNumber(row.run.date));
      row.options = all
        .filter(t => gap(t) <= 2 && (!taken.has(t.key) || t.key === row.choice))
        .sort((a, b) => gap(a) - gap(b) || a.date.localeCompare(b.date));
      if (row.ignored) row.choice = 'ignore';
      else if (!row.choice && !row.options.length) row.choice = 'extra';
    });
    return rows;
  }

  function control(row, i) {
    if (row.saved) return '<div class="muted">Already saved</div>';
    if (!row.options.length) {
      return `<label class="muted" style="display:flex;align-items:center;gap:8px;min-height:32px;">
        <input type="checkbox" data-row="${i}" ${row.choice === 'extra' ? 'checked' : ''} />
        Save as extra run${row.ignored ? ' (ignored before)' : ''}</label>`;
    }
    const option = (value, text) => `<option value="${esc(value)}"${row.choice === value ? ' selected' : ''}>${esc(text)}</option>`;
    return `<select class="field-input type-select" data-row="${i}" aria-label="What is this run?">
      ${option('', 'Choose…')}
      ${row.options.map(t => option(t.key, `Same run: ${t.name}, ${shortDate(t.date)}`)).join('')}
      ${option('extra', 'Extra run')}
      ${option('ignore', 'Ignore')}
    </select>`;
  }

  function openPreview(runs) {
    const rows = buildRows(runs);
    const dates = rows.map(r => r.run.date).sort();
    const dateField = (id, label, value) =>
      `<div class="field-group" style="flex:1;min-width:0;"><label class="field-label" for="${id}">${label}</label>
        <input id="${id}" class="field-input" type="date" value="${esc(value)}" /></div>`;

    ViewsToday.openSheet(`
      <p class="eyebrow">Garmin Upload</p>
      <h2>Check before saving</h2>
      <div style="display:flex;gap:8px;">${dateField('gm-from', 'From', dates[0])}${dateField('gm-to', 'To', dates[dates.length - 1])}</div>
      <p id="gm-summary" class="muted"></p>
      <div id="gm-list"></div>
      <p id="gm-error" class="muted hidden" role="alert"></p>
      <div class="btn-stack">
        <button id="gm-save-btn" class="btn btn-sage" type="button">Save</button>
        <button id="gm-cancel-btn" class="btn btn-ghost" type="button">Cancel</button>
      </div>
    `);
    const el = (id) => document.getElementById(id);
    const inRange = (row) => (!el('gm-from').value || row.run.date >= el('gm-from').value) &&
      (!el('gm-to').value || row.run.date <= el('gm-to').value);

    function check() {
      const shown = rows.filter(r => inRange(r) && !r.saved);
      const matches = shown.map(r => r.choice).filter(c => c.includes(':'));
      const unanswered = shown.filter(r => !r.choice).length;
      const message = new Set(matches).size < matches.length ? 'Two runs are set to the same planned run. Change one.'
        : unanswered ? `Still to choose: ${unanswered}.` : '';
      el('gm-summary').textContent = `${matches.length} matched · ${shown.filter(r => r.choice === 'extra').length} extra · ${rows.filter(r => inRange(r) && r.saved).length} already saved`;
      el('gm-error').textContent = message;
      el('gm-error').classList.toggle('hidden', !message);
      el('gm-save-btn').disabled = Boolean(message) || !shown.length;
      el('gm-save-btn').style.opacity = el('gm-save-btn').disabled ? '0.45' : '';
    }

    function list() {
      el('gm-list').innerHTML = rows.map((row, i) => !inRange(row) ? '' : `
        <div style="padding:10px 0;border-top:1px solid var(--border-light);">
          <strong>${esc(shortDate(row.run.date))}</strong>
          <div class="muted" style="margin-bottom:6px;">${esc([row.run.distanceKm + ' km', row.run.duration, row.run.title].filter(Boolean).join(' · '))}</div>
          ${control(row, i)}
        </div>`).join('') || '<p class="muted">No runs between these dates.</p>';
      el('gm-list').querySelectorAll('[data-row]').forEach(input => input.addEventListener('change', () => {
        rows[input.dataset.row].choice = input.type === 'checkbox' ? (input.checked ? 'extra' : 'ignore') : input.value;
        check();
      }));
      check();
    }

    el('gm-from').addEventListener('change', list);
    el('gm-to').addEventListener('change', list);
    el('gm-cancel-btn').addEventListener('click', ViewsToday.closeSheet);
    el('gm-save-btn').addEventListener('click', async () => {
      const chosen = rows.filter(r => inRange(r) && !r.saved).map(r => ({ run: r.run, choice: r.choice }));
      const saving = MoveState.saveGarminImport(chosen);
      ViewsToday.closeSheet();
      window.MoveApp?.renderCurrentTab();
      await saving;
      window.MoveApp?.renderCurrentTab();
    });
    list();
  }

  // Asks for the CSV file, then shows the preview
  function chooseFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (!file) return;
      const runs = GarminParser.parseCsv(await file.text());
      if (!runs.length) return window.alert('No runs found in that file.');
      openPreview(runs);
    });
    input.click();
  }

  // The second line of a card: pace, heart rate and climb
  function statsLine(g) {
    const parts = !g ? [] : [
      g.avgPace ? g.avgPace + '/km' : '',
      g.avgHr ? 'Avg HR ' + g.avgHr : '',
      g.ascentM ? g.ascentM + ' m climb' : ''
    ].filter(Boolean);
    return parts.length ? `<p class="muted" style="margin:4px 0 0;">${esc(parts.join(' · '))}</p>` : '';
  }

  async function unlink(garminId) {
    if (!window.confirm('Unlink this Garmin run? It will be kept as an extra run.')) return;
    const saving = MoveState.unlinkGarmin(garminId);
    ViewsToday.closeSheet();
    window.MoveApp?.renderCurrentTab();
    await saving;
    window.MoveApp?.renderCurrentTab();
  }

  // Shown instead of Log, Move or Skip while a run has Garmin's numbers
  function openLinked(record) {
    ViewsToday.openSheet(`
      <p class="eyebrow">Garmin</p>
      <h2>Linked to a Garmin run</h2>
      <p class="muted">To log, move or skip this by hand, unlink it first.</p>
      <div class="btn-stack">
        <button id="unlink-btn" class="btn btn-secondary" type="button">Unlink Garmin</button>
        <button id="linked-close-btn" class="btn btn-ghost" type="button">Close</button>
      </div>
    `);
    document.getElementById('unlink-btn').addEventListener('click', () => unlink(record.id));
    document.getElementById('linked-close-btn').addEventListener('click', ViewsToday.closeSheet);
  }

  return { chooseFile, openPreview, openLinked, unlink, statsLine };
})();
