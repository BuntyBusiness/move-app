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

      const duration = iTime >= 0 ? cols[iTime] : '00:00:00';
      activities.push({
        id,
        date: dateOnly,
        timestamp: rawDate.replace(' ', 'T'),
        title: (iTitle >= 0 && cols[iTitle]) ? cols[iTitle] : 'Running',
        distanceKm: Number(parseFloat(cols[iDist] || '0').toFixed(2)),
        duration,
        minutes: durationToMinutes(duration),
        avgPace: cleanPace(iPace >= 0 ? cols[iPace] : ''),
        avgHr: iAvgHr >= 0 ? parseInt(cols[iAvgHr], 10) || null : null,
        maxHr: iMaxHr >= 0 ? parseInt(cols[iMaxHr], 10) || null : null,
        avgCadence: iCad >= 0 ? parseInt(cols[iCad], 10) || null : null,
        ascentM: iAsc >= 0 ? parseInt(cols[iAsc], 10) || null : null,
        calories: iCal >= 0 ? parseInt(cols[iCal], 10) || null : null,
        aerobicTe: iTe >= 0 ? parseFloat(cols[iTe]) || null : null,
        source: 'garmin'
      });
    }
    return activities;
  }

  async function importCsvText(csvText) {
    const incoming = parseCsv(csvText);
    if (!incoming.length) {
      throw new Error('No running activities found in that CSV.');
    }

    const st = MoveState.getState();
    const map = new Map();
    (st.garminActivities || []).forEach(a => map.set(a.id, a));
    incoming.forEach(a => map.set(a.id, a));

    const merged = Array.from(map.values()).sort((a, b) => b.date.localeCompare(a.date));
    st.garminActivities = merged;
    MoveState.saveCache();

    if (GitHubSync.getCreds()?.token) {
      const updated = await GitHubSync.patchWithRetry(
        'garmin/activities.json',
        (fresh) => {
          const freshMap = new Map();
          (fresh?.activities || []).forEach(a => freshMap.set(a.id, a));
          incoming.forEach(a => freshMap.set(a.id, a));
          return {
            activities: Array.from(freshMap.values()).sort((a, b) => b.date.localeCompare(a.date))
          };
        },
        `Sync ${incoming.length} Garmin activities`
      );
      st.garminActivities = updated.activities;
      st.lastSyncedAt = new Date().toISOString();
      MoveState.saveCache();
    }

    return incoming.length;
  }

  return {
    parseCsv,
    importCsvText
  };
})();