'use strict';

const ICONS = {
  'shiur-player': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4m4-7v10m4-13v16m4-13v10m4-7v4"/></svg>',
  ktav: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4l11-11a2.1 2.1 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/></svg>',
  'otzar-seforim': '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 5.5c3.7-1.3 6.8-.7 9 1.8v12c-2.2-2.5-5.3-3.1-9-1.8v-12Z"/><path d="M20.5 5.5c-3.7-1.3-6.8-.7-9 1.8v12c2.2-2.5 5.3-3.1 9-1.8v-12Z"/><path d="M12.5 7.3v12"/></svg>',
};

let currentState = null;
let toastTimer = null;

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
}

function appCard(app) {
  const installed = Boolean(app.installed);
  const stateLabel = installed ? 'Connected' : 'Not connected';
  const pathLine = installed && app.locationSource === 'saved'
    ? '<span class="app-row-path" title="' + escapeHtml(app.executablePath) + '">' + escapeHtml(app.executablePath) + '</span>'
    : '';
  return `
    <article class="app-card">
      <div class="app-card-top">
        <div class="app-icon icon-${escapeHtml(app.id)}">${ICONS[app.id] || ''}</div>
        <span class="app-state ${installed ? 'connected' : ''}">${stateLabel}</span>
      </div>
      <div class="app-name-row"><h3>${escapeHtml(app.name)}</h3><span class="app-hebrew" dir="rtl">${escapeHtml(app.hebrew)}</span></div>
      <p class="app-description">${escapeHtml(app.description)}</p>
      <div class="app-actions">
        <button class="primary-button" type="button" data-launch="${escapeHtml(app.id)}" ${installed ? '' : 'disabled'}>${installed ? 'Open application' : 'Not connected'}</button>
        <button class="link-button" type="button" data-locate="${escapeHtml(app.id)}">${installed ? 'Change location' : 'Locate app'}</button>
      </div>
    </article>
  `;
}

function appRow(app) {
  const installed = Boolean(app.installed);
  return `
    <article class="app-row">
      <div class="app-icon icon-${escapeHtml(app.id)}">${ICONS[app.id] || ''}</div>
      <div class="app-row-main">
        <div class="app-row-heading"><h3>${escapeHtml(app.name)}</h3><span class="app-hebrew" dir="rtl">${escapeHtml(app.hebrew)}</span></div>
        <p>${escapeHtml(app.description)}</p>
        ${installed ? '<span class="app-row-path" title="' + escapeHtml(app.executablePath) + '">' + escapeHtml(app.executablePath) + '</span>' : '<span class="app-row-path">No application location saved or detected yet.</span>'}
      </div>
      <span class="app-state ${installed ? 'connected' : ''}">${installed ? 'Connected' : 'Not connected'}</span>
      <div class="app-row-actions">
        <button class="primary-button" type="button" data-launch="${escapeHtml(app.id)}" ${installed ? '' : 'disabled'}>${installed ? 'Open' : 'Unavailable'}</button>
        <button class="secondary-button" type="button" data-locate="${escapeHtml(app.id)}">${installed ? 'Change' : 'Locate'}</button>
      </div>
    </article>
  `;
}

function showToast(message, isError = false) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.classList.add('visible');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove('visible'), 3200);
}

function render(state) {
  currentState = state;
  document.documentElement.dataset.theme = state.theme === 'dark' ? 'dark' : 'light';

  const apps = Array.isArray(state.apps) ? state.apps : [];
  const count = Number(state.installedCount) || 0;
  const total = Number(state.totalCount) || 3;

  document.getElementById('home-app-grid').innerHTML = apps.map(appCard).join('');
  document.getElementById('apps-list').innerHTML = apps.map(appRow).join('');
  document.getElementById('nav-app-count').textContent = count + '/' + total;
  document.getElementById('ready-number').innerHTML = count + '<span>/' + total + '</span>';
  document.getElementById('footer-status').textContent = count === total
    ? 'All applications connected'
    : count === 0
      ? 'Connect your installed applications'
      : count + ' of ' + total + ' applications connected';
  document.getElementById('suite-version').textContent = 'Version ' + (state.suiteVersion || '0.1.0');
  document.getElementById('config-location').textContent = state.configLocation || 'Stored locally on this computer.';
  document.querySelectorAll('[data-theme-choice]').forEach((button) => {
    button.classList.toggle('selected', button.dataset.themeChoice === state.theme);
  });
}

function setView(viewName) {
  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('active', view.id === 'view-' + viewName);
  });
  document.querySelectorAll('.nav-item[data-view]').forEach((button) => {
    button.classList.toggle('active', button.dataset.view === viewName);
  });
  const main = document.querySelector('.main-content');
  if (main) main.scrollTop = 0;
}

async function refreshState() {
  const state = await window.suiteAPI.getState();
  render(state);
  return state;
}

async function launchApp(appId) {
  try {
    await window.suiteAPI.launchApp(appId);
    const app = currentState?.apps?.find((item) => item.id === appId);
    showToast('Opening ' + (app?.name || 'application') + '…');
  } catch (error) {
    showToast(error?.message || 'The application could not be opened.', true);
  }
}

async function locateApp(appId) {
  try {
    const state = await window.suiteAPI.locateApp(appId);
    render(state);
    const app = state.apps.find((item) => item.id === appId);
    if (app?.installed) showToast(app.name + ' is connected.');
  } catch (error) {
    showToast(error?.message || 'The application location could not be saved.', true);
  }
}

document.addEventListener('click', async (event) => {
  const navButton = event.target.closest('[data-view]');
  if (navButton) {
    setView(navButton.dataset.view);
    return;
  }

  const goButton = event.target.closest('[data-go]');
  if (goButton) {
    setView(goButton.dataset.go);
    return;
  }

  const launchButton = event.target.closest('[data-launch]');
  if (launchButton) {
    await launchApp(launchButton.dataset.launch);
    return;
  }

  const locateButton = event.target.closest('[data-locate]');
  if (locateButton) {
    await locateApp(locateButton.dataset.locate);
    return;
  }

  const themeChoice = event.target.closest('[data-theme-choice]');
  if (themeChoice) {
    try {
      render(await window.suiteAPI.setTheme(themeChoice.dataset.themeChoice));
    } catch (error) {
      showToast(error?.message || 'The appearance could not be changed.', true);
    }
    return;
  }

  if (event.target.closest('#theme-toggle')) {
    const nextTheme = currentState?.theme === 'dark' ? 'light' : 'dark';
    try {
      render(await window.suiteAPI.setTheme(nextTheme));
    } catch (error) {
      showToast(error?.message || 'The appearance could not be changed.', true);
    }
    return;
  }

  if (event.target.closest('#reset-locations')) {
    const confirmed = window.confirm('Forget the saved locations for all three applications? You can connect them again at any time. Your documents, recordings and app settings will not be touched.');
    if (!confirmed) return;
    try {
      for (const app of (currentState?.apps || [])) {
        await window.suiteAPI.forgetApp(app.id);
      }
      await refreshState();
      showToast('Application locations were reset. Your files were not changed.');
    } catch (error) {
      showToast(error?.message || 'The locations could not be reset.', true);
    }
  }
});

window.suiteAPI.onStateChanged((state) => render(state));

refreshState().catch((error) => {
  showToast(error?.message || 'Suite Home could not load its settings.', true);
  document.getElementById('footer-status').textContent = 'Unable to load local settings';
});
