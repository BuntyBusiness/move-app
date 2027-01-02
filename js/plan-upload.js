// M3: a race training plan uploaded as a spreadsheet (CSV), Mac only
const ViewsUpload = (() => {
  const esc = (v) => MoveState.escapeHtml(v);

  const TEMPLATE = [
    'Race name,',
    'Race date (dd.mm.yyyy),',
    'Place,',
    'Distance (km),',
    'Goal time (h:mm:ss),',
    'Easy pace (min per km),',
    'Steady pace (min per km),',
    ',',
    'Date (dd.mm.yyyy),Type (Easy / Steady / Long / your own),Duration (h:mm:ss or minutes),Distance (km),Description'
  ].join('\r\n') + '\r\n';

  // Excel on a Mac saves either UTF-8 or the older Mac encoding
  function decode(buffer) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      return new TextDecoder('macintosh').decode(buffer);
    }
  }

  // Rows of cells. The separator is the one that follows "Race name". An older
  // template left a ";" stuck to that label in Excel, which is stepped over.
  function parseCsv(text) {
    const clean = text.replace(/^\uFEFF/, '');
    const sep = clean.match(/^"?(?:Race|Hike) name;?"?([;,\t])/im)?.[1] || ',';
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < clean.length; i++) {
      const c = clean[i];
      if (quoted) {
        if (c !== '"') cell += c;
        else if (clean[i + 1] === '"') { cell += '"'; i++; }
        else quoted = false;
      } else if (c === '"' && !cell) quoted = true;
      else if (c === sep) { row.push(cell.trim()); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && clean[i + 1] === '\n') i++;
        row.push(cell.trim());
        rows.push(row);
        row = [];
        cell = '';
      } else cell += c;
    }
    if (cell || row.length) rows.push([...row, cell.trim()]);
    return rows;
  }

  // 04.01.2027, 4/1/27 (day first) or 2027-01-04
  function parseDate(raw) {
    const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    const local = raw.match(/^(\d{1,2})[./](\d{1,2})[./](\d{2}|\d{4})$/);
    if (!iso && !local) return null;
    const [y, m, d] = (iso ? [iso[1], iso[2], iso[3]] : [local[3], local[2], local[1]]).map(Number);
    const year = y < 100 ? 2000 + y : y;
    const date = new Date(Date.UTC(year, m - 1, d));
    return date.getUTCMonth() === m - 1 && date.getUTCDate() === d ? date.toISOString().slice(0, 10) : null;
  }

  // Minutes from "45", "0:45:00", "0:45" (hours) or "45:00" (minutes); null if unreadable
  function parseMinutes(raw) {
    const text = raw.replace(/\s*min(utes)?$/i, '');
    if (/^\d+$/.test(text)) return Number(text) || null;
    const m = text.match(/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/);
    if (!m) return null;
    const a = Number(m[1]);
    const b = Number(m[2]);
    const mins = m[3] !== undefined ? a * 60 + b + Number(m[3]) / 60 : a < 10 ? a * 60 + b : a + b / 60;
    return mins || null;
  }

  // "6:00" per km; Excel may have made it "06:00" or "06:00:00"
  function parsePace(raw) {
    const m = raw.replace(/\s*(\/\s*km)?$/i, '').match(/^0?(\d{1,2}):([0-5]\d)(?::00)?$/);
    return m && Number(m[1]) ? Number(m[1]) + Number(m[2]) / 60 : null;
  }

  function parseKm(raw) {
    const text = raw.replace(/\s*km$/i, '').replace(',', '.');
    return /^\d+(\.\d+)?$/.test(text) && Number(text) > 0 ? Number(text) : null;
  }

  function parsePlan(text) {
    const rows = parseCsv(text);
    const problems = [];
    const head = rows.findIndex(r => /^date\b/i.test(r[0] || '') && /\btype\b/i.test(r.join(' ')));
    if (head < 0) return { problems: ['This is not the Move template: the line with Date and Type is missing.'], runs: [] };
    // A hint left over from the older template is not a value
    const value = (label) => {
      const cell = rows.slice(0, head).find(r => (r[0] || '').toLowerCase().startsWith(label))?.[1] || '';
      return /^e\.g\./i.test(cell) ? '' : cell;
    };

    const plan = {
      name: value('race name'),
      raceDate: parseDate(value('race date')),
      location: value('place'),
      raceDistanceKm: parseKm(value('distance')),
      goalTime: value('goal'),
      paces: {}
    };
    if (!plan.name) problems.push('Race name is missing.');
    if (!plan.raceDate) problems.push('Race date is missing or not like 07.11.2027.');
    else if (plan.raceDate < MoveState.getTodayStr()) problems.push('Race date is in the past.');
    if (!plan.raceDistanceKm) problems.push('Distance (km) of the race is missing or not a number.');
    [['easy pace', 'easyMinPerKm'], ['steady pace', 'steadyMinPerKm']].forEach(([label, key]) => {
      const raw = value(label);
      const pace = raw ? parsePace(raw) : null;
      if (pace) plan.paces[key] = pace;
      else if (raw) problems.push(`The ${label} "${raw}" is not like 6:00.`);
    });

    const runs = [];
    rows.slice(head + 1).forEach((cells, i) => {
      const [date = '', type = '', duration = '', km = '', ...rest] = cells;
      if (!cells.some(Boolean)) return;
      // A rest day has nothing to plan
      if (/^rest( day)?$/i.test(type) && !duration && !km) return;
      const line = `Line ${head + i + 2}`;
      const run = { date: parseDate(date), type: type.toUpperCase(), details: rest.filter(Boolean).join(' ') };
      const add = (text) => problems.push(`${line}: ${text}`);
      if (!run.date) add(date ? `"${date}" is not a date like 04.01.2027.` : 'the date is missing.');
      else if (plan.raceDate && run.date === plan.raceDate) add('race day is added for you, so delete this line.');
      else if (plan.raceDate && run.date > plan.raceDate) add('this run is after the race.');
      if (!run.type) add('the type is missing.');
      if (run.type === 'RACE') add('"Race" is only for race day, which is added for you.');
      if (duration) {
        run.minutes = parseMinutes(duration);
        if (!run.minutes) add(`"${duration}" is not a duration like 0:45:00 or 45.`);
      }
      if (km) {
        run.distanceKm = parseKm(km);
        if (!run.distanceKm) add(`"${km}" is not a distance in km.`);
      }
      if (!duration && !km) add('enter a duration or a distance.');
      const paceKey = /steady|hard/i.test(run.type) ? 'steadyMinPerKm' : 'easyMinPerKm';
      if (!km && run.minutes && !plan.paces[paceKey]) {
        add(`enter the ${paceKey === 'easyMinPerKm' ? 'easy' : 'steady'} pace at the top, or a distance here.`);
      }
      runs.push(run);
    });
    if (!runs.length) problems.push('There are no runs under the Date line.');
    return { ...plan, runs, problems };
  }

  // A run that has been logged, moved or matched to Garmin
  function isLogged(workout) {
    const log = MoveState.getLog(workout.id);
    return Boolean(log?.status === 'done' || log?.status === 'skipped' || log?.movedToDate ||
      MoveState.garminFor('plan', workout.id));
  }

  const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const mondayOf = (date) => addDays(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
  const dayName = (date) => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
  const slugOf = (parsed) => `${parsed.name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'race'}-${parsed.raceDate.slice(0, 4)}`;

  /**
   * The plan file to save. existing is the plan already listed for this race date:
   * its past and logged runs stay, the rest is replaced by the uploaded runs.
   */
  function buildPlan(parsed, existing, slug, stamp) {
    const today = MoveState.getTodayStr();
    const old = existing?.workouts || [];
    const kept = old.filter(w => w.date < today || isLogged(w) || (existing && w.type === 'RACE'));
    const rows = parsed.runs.filter(r => !existing ||
      (r.date >= today && !kept.some(w => w.date === r.date && String(w.type).toUpperCase() === r.type)));

    const added = rows.map((r, i) => ({
      id: `${slug}-${stamp}-${i + 1}`,
      date: r.date,
      day: dayName(r.date),
      type: r.type,
      details: r.details,
      ...(r.minutes ? { minutes: r.minutes } : {}),
      ...(r.distanceKm ? { distanceKm: r.distanceKm } : {})
    }));
    const race = kept.find(w => w.type === 'RACE');
    if (!race) {
      added.push({ id: `${slug}-${stamp}-race`, date: parsed.raceDate, day: dayName(parsed.raceDate), type: 'RACE',
        details: 'Race day', distanceKm: parsed.raceDistanceKm });
    }

    const all = [...kept.map(w => w === race ? { ...w, distanceKm: parsed.raceDistanceKm } : w), ...added]
      .sort((a, b) => a.date.localeCompare(b.date));
    const startDate = mondayOf(all[0].date);
    const week = (date) => Math.round((Date.parse(mondayOf(date)) - Date.parse(startDate)) / (7 * 86400000)) + 1;

    const plan = {
      ...(existing || { id: slug, uploaded: true }),
      name: parsed.name,
      raceDate: parsed.raceDate,
      raceDistanceKm: parsed.raceDistanceKm,
      startDate,
      totalWeeks: week(parsed.raceDate),
      paces: { ...existing?.paces, ...parsed.paces },
      workouts: all.map(w => ({ ...w, week: week(w.date) }))
    };
    if (parsed.location) plan.location = parsed.location;
    if (parsed.goalTime) plan.goalTime = parsed.goalTime;
    return { plan, added, removed: old.filter(w => !kept.includes(w)), kept };
  }

  const shortDate = (date) => date.split('-').reverse().join('.');

  // A new plan must not share days with the plans either side of it
  async function overlapProblems(parsed, list) {
    const problems = [];
    const before = list.filter(p => p.raceDate < parsed.raceDate).pop();
    const early = before && parsed.runs.find(r => r.date && r.date <= before.raceDate);
    if (early) {
      problems.push(`Runs must start after your race on ${shortDate(before.raceDate)}; the file has one on ${shortDate(early.date)}.`);
    }
    for (const later of list.filter(p => p.raceDate > parsed.raceDate)) {
      const { data } = await GitHubSync.readJson(later.path);
      const first = (data?.workouts || []).map(w => w.date).sort()[0];
      if (first && first <= parsed.raceDate) {
        problems.push(`This race falls inside the plan for ${data.name}, which starts on ${shortDate(first)}.`);
      }
    }
    return problems;
  }

  function showMessage(title, lines) {
    ViewsToday.openSheet(`
      <p class="eyebrow">Upload plan</p>
      <h2>${esc(title)}</h2>
      ${lines.map(line => `<p class="muted" style="margin:4px 0;">${esc(line)}</p>`).join('')}
      <div class="btn-stack"><button id="up-close-btn" class="btn btn-ghost" type="button">Close</button></div>
    `);
    document.getElementById('up-close-btn').addEventListener('click', ViewsToday.closeSheet);
  }

  // Fresh data first, with nothing waiting to upload
  async function syncFirst() {
    if (!GitHubSync.getCreds()?.token) throw new Error('Connect move-data first (Setup, top right).');
    await MoveState.syncFromGitHub();
    if (MoveState.hasPending()) throw new Error('Some changes are not synced yet. Try again once the dot is green.');
  }

  async function preview(file) {
    showMessage('Checking the file…', []);
    try {
      const parsed = parsePlan(decode(await file.arrayBuffer()));
      if (!parsed.raceDate || !parsed.name) return showMessage('Nothing saved', parsed.problems);
      await syncFirst();

      const list = MoveState.getPlanList();
      const entry = list.find(p => p.raceDate === parsed.raceDate);
      let slug = slugOf(parsed);
      if (!entry && list.some(p => p.path === `plans/${slug}.json`)) slug += `-${parsed.raceDate.slice(5)}`;
      const path = entry?.path || `plans/${slug}.json`;
      const existing = entry ? (await GitHubSync.readJson(path)).data : null;
      const problems = [...parsed.problems, ...await overlapProblems(parsed, list)];
      if (problems.length) {
        return showMessage('Nothing saved', [...problems.slice(0, 20),
          ...(problems.length > 20 ? [`…and ${problems.length - 20} more.`] : []),
          'Correct the file and upload it again.']);
      }

      const stamp = Date.now().toString(36);
      const result = buildPlan(parsed, existing, slug, stamp);
      const runs = result.plan.workouts.filter(w => w.type !== 'RACE');
      const km = runs.reduce((sum, w) => sum + MoveState.estimateDistanceKm(w, result.plan.paces), 0);
      const lines = [
        `Race day ${shortDate(parsed.raceDate)}, ${parsed.raceDistanceKm} km`,
        `${result.plan.totalWeeks} weeks from ${shortDate(result.plan.startDate)}`,
        `${runs.length} ${runs.length === 1 ? 'run' : 'runs'}, ${km.toFixed(1)} km in total (race not included)`
      ];
      if (existing) {
        const ignored = parsed.runs.filter(r => r.date < MoveState.getTodayStr()).length;
        const replaced = result.removed.length;
        lines.push(`This updates your ${existing.name} plan: upcoming runs replaced: ${replaced}, new runs added: ${result.added.length}. Past and logged runs stay.`);
        if (ignored) lines.push(`${ignored} lines dated before today are left out.`);
      }

      ViewsToday.openSheet(`
        <p class="eyebrow">Check before saving</p>
        <h2>${esc(parsed.name)}</h2>
        ${lines.map(line => `<p class="muted" style="margin:4px 0;">${esc(line)}</p>`).join('')}
        <p id="up-error" class="muted hidden" role="alert"></p>
        <div class="btn-stack">
          <button id="up-save-btn" class="btn btn-primary" type="button">Save Plan</button>
          <button id="up-close-btn" class="btn btn-ghost" type="button">Cancel</button>
        </div>
      `);
      document.getElementById('up-close-btn').addEventListener('click', ViewsToday.closeSheet);
      document.getElementById('up-save-btn').addEventListener('click', async (event) => {
        event.target.disabled = true;
        try {
          // The plan first, then the list, so the list never points at nothing
          await GitHubSync.patchWithRetry(path,
            (fresh) => buildPlan(parsed, entry ? fresh : null, slug, stamp).plan, `Upload plan: ${parsed.name}`);
          await GitHubSync.patchWithRetry(MoveState.PLAN_LIST_PATH, (fresh) => {
            const plans = (fresh?.plans || list).filter(p => p.raceDate !== parsed.raceDate);
            return { plans: [...plans, { path, raceDate: parsed.raceDate }] };
          }, `List plan: ${parsed.name}`);
          ViewsToday.closeSheet();
          await window.MoveApp.refreshAll();
        } catch (err) {
          console.warn('Plan not uploaded:', err.message);
          event.target.disabled = false;
          const el = document.getElementById('up-error');
          el.textContent = 'Not saved. Check your connection and press Save Plan again.';
          el.classList.remove('hidden');
        }
      });
    } catch (err) {
      showMessage('Nothing saved', [err.message.startsWith('GitHub') || err.name === 'TypeError'
        ? 'Could not reach GitHub. Check your connection and try again.' : err.message]);
    }
  }

  function chooseFile() {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.csv,text/csv';
    input.addEventListener('change', () => { if (input.files[0]) preview(input.files[0]); });
    input.click();
  }

  function downloadTemplate() {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\uFEFF' + TEMPLATE], { type: 'text/csv;charset=utf-8' }));
    link.download = 'Move plan template.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }

  // Only an uploaded plan with nothing logged can be taken away again
  const canRemove = (plan) => Boolean(plan?.uploaded) && !(plan.workouts || []).some(isLogged);

  async function removePlan(raceDate) {
    if (!window.confirm('Remove this training plan? The race stays only if you had added it by hand.')) return;
    showMessage('Removing…', []);
    try {
      await syncFirst();
      const list = MoveState.getPlanList();
      const entry = list.find(p => p.raceDate === raceDate);
      if (!entry) return ViewsToday.closeSheet();
      const { data } = await GitHubSync.readJson(entry.path);
      if (!canRemove(data)) return showMessage('Not removed', ['A run of this plan has been logged.']);
      // The file stays in move-data; it is only taken off the list
      await GitHubSync.patchWithRetry(MoveState.PLAN_LIST_PATH,
        (fresh) => ({ plans: (fresh?.plans || list).filter(p => p.path !== entry.path) }), 'Remove plan');
      MoveState.forgetPlan(entry.path);
      ViewsToday.closeSheet();
      await window.MoveApp.refreshAll();
    } catch (err) {
      showMessage('Not removed', ['Check your connection and try again.']);
    }
  }

  return { chooseFile, downloadTemplate, canRemove, removePlan, parsePlan, parseCsv, parseDate, decode, syncFirst };
})();
