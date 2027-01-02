window.MoveApp = (() => {
  function updateSyncBadge() {
    const dot = document.getElementById('sync-dot');
    const label = document.getElementById('sync-label');
    const creds = GitHubSync.getCreds();
    const st = MoveState.getState();

    if (!creds || !creds.token) {
      dot.classList.remove('connected');
      label.textContent = 'Setup';
      return;
    }
    if (MoveState.hasPending()) {
      dot.classList.remove('connected');
      label.textContent = 'Not synced';
      return;
    }
    dot.classList.add('connected');
    label.textContent = st.lastSyncedAt ? 'Synced' : 'Cached';
  }

  function renderCurrentTab() {
    const st = MoveState.getState();
    const container = document.getElementById('screen-container');

    // The Calendar exists on wide windows only; a narrow one shows Week instead
    const tab = st.activeTab === 'calendar' && !ViewsCalendar.isWide() ? 'week' : st.activeTab;
    // A box being typed in on the hike table is not redrawn under the cursor
    if (tab === 'plan' && document.activeElement?.closest('.hike-wide input, .hike-wide select')) {
      updateSyncBadge();
      return;
    }
    document.body.dataset.tab = tab;
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });

    if (tab === 'calendar') {
      container.innerHTML = ViewsCalendar.render();
      ViewsCalendar.bindGrid();
    } else if (tab === 'today') {
      container.innerHTML = ViewsToday.render();
      ViewsToday.bindEvents();
    } else if (tab === 'week') {
      container.innerHTML = typeof ViewsWeek !== 'undefined'
        ? ViewsWeek.render()
        : '<div class="card"><h2>Week View</h2><p class="muted">Coming in Step 3C.</p></div>';
      if (typeof ViewsWeek !== 'undefined' && ViewsWeek.bindEvents) ViewsWeek.bindEvents();
    } else if (tab === 'plan') {
      container.innerHTML = typeof ViewsPlan !== 'undefined'
        ? ViewsPlan.render()
        : '<div class="card"><h2>Plan View</h2><p class="muted">Coming in Step 3C.</p></div>';
      if (typeof ViewsPlan !== 'undefined' && ViewsPlan.bindEvents) ViewsPlan.bindEvents();
    }

    ViewsCalendar.refreshDetail();
    updateSyncBadge();
  }

  let refreshing = Promise.resolve();
  let refreshWaiting = false;

  async function runRefresh() {
    updateSyncBadge();
    renderCurrentTab();
    try {
      await MoveState.syncFromGitHub();
      renderCurrentTab();
    } catch (err) {
      if (err.message !== 'NO_CREDENTIALS') {
        console.warn('Sync warning:', err.message);
        updateSyncBadge();
      }
    }
  }

  // One sync at a time; a second request runs after the first
  function refreshAll() {
    refreshing = refreshing.then(runRefresh);
    return refreshing;
  }

  const sheetOpen = () => !document.getElementById('bottom-sheet').classList.contains('hidden') &&
    !document.body.classList.contains('sheet-detail');

  // Fetch the latest when the app is brought back; an open form is left alone until closed
  function refreshOnReturn() {
    if (document.visibilityState !== 'visible') return;
    if (sheetOpen()) refreshWaiting = true;
    else refreshAll();
  }

  function watchForReturn() {
    document.addEventListener('visibilitychange', refreshOnReturn);
    // On a Mac, switching back to the window does not change its visibility
    let lastFocus = Date.now();
    window.addEventListener('focus', () => {
      if (!ViewsCalendar.isWide() || Date.now() - lastFocus < 60000) return;
      lastFocus = Date.now();
      refreshOnReturn();
    });
    new MutationObserver(() => {
      // Wait a moment so a save made by closing the form is queued first
      if (refreshWaiting && !sheetOpen()) {
        refreshWaiting = false;
        setTimeout(refreshAll, 0);
      }
    }).observe(document.getElementById('bottom-sheet'), { attributes: true, attributeFilter: ['class'] });
  }

  function init() {
    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.addEventListener('click', () => {
        ViewsToday.closeSheet();
        ViewsCalendar.scrollToToday();
        MoveState.getState().activeTab = btn.dataset.tab;
        MoveState.getState().openHike = null;
        MoveState.saveCache();
        renderCurrentTab();
      });
    });

    document.getElementById('sync-status-btn').addEventListener('click', () => {
      ViewsToday.openTokenSheet();
    });

    document.getElementById('sheet-backdrop').addEventListener('click', () => {
      ViewsToday.closeSheet();
    });

    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') ViewsToday.closeSheet();
    });
    ViewsCalendar.wideQuery.addEventListener('change', () => {
      ViewsToday.closeSheet();
      renderCurrentTab();
    });

    watchForReturn();
    refreshAll();
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    renderCurrentTab,
    refreshAll
  };
})();