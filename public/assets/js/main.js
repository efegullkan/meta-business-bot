import { api, onUnauthorized } from './api.js';
import { $, h, toast } from './ui.js';
import { connectStream, disconnectStream } from './stream.js';
import { renderDashboard } from './views/dashboard.js';
import { renderRules } from './views/rules.js';
import { renderPlayground } from './views/playground.js';
import { renderActivity } from './views/activity.js';
import { renderLogs } from './views/logs.js';
import { renderSettings } from './views/settings.js';

const ROUTES = {
  dashboard: { title: 'Dashboard', render: renderDashboard },
  rules: { title: 'Reply rules', render: renderRules },
  playground: { title: 'Playground', render: renderPlayground },
  activity: { title: 'Activity', render: renderActivity },
  logs: { title: 'Live logs', render: renderLogs },
  settings: { title: 'Settings', render: renderSettings },
};

let cleanup = null;
let statusTimer = null;

const ctx = {
  setActions(...nodes) {
    $('#topbar-actions').replaceChildren(...nodes);
  },
  refreshStatus: () => refreshStatus(),
};

// --- Auth -------------------------------------------------------------------

function showLogin() {
  disconnectStream();
  clearInterval(statusTimer);
  cleanup?.();
  cleanup = null;
  $('#app').hidden = true;
  $('#login-view').hidden = false;
  $('#login-password').value = '';
  $('#login-password').focus();
}

async function showApp() {
  $('#login-view').hidden = true;
  $('#app').hidden = false;
  connectStream();
  await refreshStatus();
  clearInterval(statusTimer);
  statusTimer = setInterval(refreshStatus, 30_000);
  await navigate();
}

$('#login-form').addEventListener('submit', async (event) => {
  event.preventDefault();
  const error = $('#login-error');
  const button = event.submitter;
  error.hidden = true;
  button.disabled = true;
  try {
    await api('/auth/login', { method: 'POST', body: { password: $('#login-password').value } });
    await showApp();
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
});

$('#logout-btn').addEventListener('click', async () => {
  await api('/auth/logout', { method: 'POST' }).catch(() => {});
  showLogin();
});

onUnauthorized(() => {
  if (!$('#app').hidden) toast('Your session expired. Please sign in again.', 'error');
  showLogin();
});

// --- Status pill --------------------------------------------------------------

async function refreshStatus() {
  try {
    const status = await api('/status');
    const pill = $('#status-pill');
    let cls = 'ok';
    let label = 'Live — replying';
    if (!status.botEnabled) [cls, label] = ['off', 'Bot paused'];
    else if (status.dryRun) [cls, label] = ['warn', 'Dry-run mode'];
    pill.className = `status-pill ${cls}`;
    pill.querySelector('.label').textContent = label;
    $('#version').textContent = `v${status.version}`;
    return status;
  } catch {
    return null;
  }
}

// --- Router -------------------------------------------------------------------

async function navigate() {
  if ($('#app').hidden) return;
  const name = location.hash.replace(/^#\/?/, '') || 'dashboard';
  const route = ROUTES[name] ?? ROUTES.dashboard;

  for (const link of document.querySelectorAll('#nav a')) {
    link.classList.toggle('active', link.dataset.route === name);
  }
  $('#page-title').textContent = route.title;
  document.title = `${route.title} · Meta Business Bot`;

  cleanup?.();
  cleanup = null;
  ctx.setActions();
  const view = $('#view');
  view.replaceChildren(h('div', { class: 'loading' }, 'Loading…'));
  try {
    cleanup = (await route.render(view, ctx)) ?? null;
  } catch (err) {
    if (err.status === 401) return;
    view.replaceChildren(h('div', { class: 'banner banner-danger' }, h('div', {}, h('strong', {}, 'Could not load this page'), h('p', {}, err.message))));
  }
}

window.addEventListener('hashchange', navigate);

// --- Boot ---------------------------------------------------------------------

(async function boot() {
  try {
    await api('/auth/session');
    await showApp();
  } catch {
    showLogin();
  }
})();
