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

  async function refreshAll() {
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

    refreshAll();
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    renderCurrentTab,
    refreshAll
  };
})();