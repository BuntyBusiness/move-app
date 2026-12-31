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

    document.querySelectorAll('.nav-tab').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.tab === st.activeTab);
    });

    if (st.activeTab === 'today') {
      container.innerHTML = ViewsToday.render();
      ViewsToday.bindEvents();
    } else if (st.activeTab === 'week') {
      container.innerHTML = typeof ViewsWeek !== 'undefined'
        ? ViewsWeek.render()
        : '<div class="card"><h2>Week View</h2><p class="muted">Coming in Step 3C.</p></div>';
      if (typeof ViewsWeek !== 'undefined' && ViewsWeek.bindEvents) ViewsWeek.bindEvents();
    } else if (st.activeTab === 'plan') {
      container.innerHTML = typeof ViewsPlan !== 'undefined'
        ? ViewsPlan.render()
        : '<div class="card"><h2>Plan View</h2><p class="muted">Coming in Step 3C.</p></div>';
      if (typeof ViewsPlan !== 'undefined' && ViewsPlan.bindEvents) ViewsPlan.bindEvents();
    }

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

  const sheetOpen = () => !document.getElementById('bottom-sheet').classList.contains('hidden');

  // Fetch the latest when the app is brought back; an open form is left alone until closed
  function refreshOnReturn() {
    if (document.visibilityState !== 'visible') return;
    if (sheetOpen()) refreshWaiting = true;
    else refreshAll();
  }

  function watchForReturn() {
    document.addEventListener('visibilitychange', refreshOnReturn);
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
        MoveState.getState().activeTab = btn.dataset.tab;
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

    watchForReturn();
    refreshAll();
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    renderCurrentTab,
    refreshAll
  };
})();