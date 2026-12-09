import { api } from '../api.js';
import { subscribe } from '../stream.js';
import { CHANNELS, SOURCES, banner, card, channelBadge, debounce, emptyState, h, initials, sourceBadge, statusBadge, timeAgo, REASONS } from '../ui.js';

function statCard(label, value, sub) {
  return h('div', { class: 'card' }, h('div', { class: 'stat-label' }, label), h('div', { class: 'stat-value' }, value), sub ? h('div', { class: 'stat-sub' }, sub) : null);
}

function dailyChart(daily) {
  const max = Math.max(1, ...daily.map((d) => d.received));
  return h(
    'div',
    {},
    h(
      'div',
      { class: 'bars' },
      daily.map((d) =>
        h(
          'div',
          { class: 'bar-col', title: `${d.date}: ${d.received} received, ${d.replied} replied` },
          h(
            'div',
            { class: 'bar-stack' },
            h('div', { class: 'bar', style: { height: `${(d.received / max) * 100}%` } }),
            h('div', { class: 'bar replied', style: { height: `${(d.replied / max) * 100}%` } }),
          ),
          h('div', { class: 'bar-label' }, new Date(`${d.date}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short' })),
        ),
      ),
    ),
    h('div', { class: 'legend' }, h('span', {}, 'Received'), h('span', { class: 'replied' }, 'Replied')),
  );
}

function breakdown(entries, labels) {
  const total = entries.reduce((sum, [, n]) => sum + n, 0);
  if (total === 0) return h('p', { class: 'muted' }, 'No data yet.');
  return entries.map(([key, n]) =>
    h(
      'div',
      { class: 'hbar' },
      h('div', { class: 'hbar-top' }, h('span', {}, labels[key]?.label ?? labels[key] ?? key), h('span', { class: 'muted' }, `${n}`)),
      h('div', { class: 'hbar-track' }, h('div', { class: 'hbar-fill', style: { width: `${(n / total) * 100}%` } })),
    ),
  );
}

export function activityItem(item) {
  const who = item.sender?.name ? (item.channel.startsWith('instagram') ? `@${item.sender.name}` : item.sender.name) : 'Customer';
  return h(
    'div',
    { class: 'feed-item' },
    h('div', { class: 'avatar' }, initials(item.sender?.name)),
    h(
      'div',
      {},
      h('div', { class: 'meta' }, h('strong', {}, who), channelBadge(item.channel), item.source ? sourceBadge(item.source) : null, h('span', { class: 'muted small' }, timeAgo(item.at))),
      item.text ? h('div', { class: 'bubble' }, item.text) : null,
      item.reply ? h('div', { class: 'bubble reply' }, item.reply) : null,
      item.reason ? h('div', { class: 'muted small' }, REASONS[item.reason] ?? item.reason) : null,
      item.error ? h('div', { class: 'small', style: { color: 'var(--danger)' } }, item.error) : null,
    ),
    h('div', {}, statusBadge(item.status)),
  );
}

function setupChecklist(status) {
  const items = [
    [status.meta.configured, 'Meta Page connected', 'Set META_PAGE_ACCESS_TOKEN and META_PAGE_ID in .env'],
    [status.meta.signatureVerification, 'Webhook signature verification', 'Set META_APP_SECRET in .env'],
    [Boolean(status.meta.instagramAccountId), 'Instagram account linked', 'Set META_IG_ACCOUNT_ID in .env (optional)'],
    [status.ai.available, 'AI provider configured', 'Set AI_PROVIDER / AI_MODEL / AI_API_KEY in .env (optional)'],
    [status.rules.enabled > 0, 'At least one reply rule enabled', 'Create rules on the Reply rules page'],
  ];
  if (items.every(([ok]) => ok)) return null;
  return card(
    { title: 'Setup checklist', subtitle: 'Finish these steps to go live' },
    h(
      'ul',
      { class: 'checklist' },
      items.map(([ok, title, hint]) =>
        h('li', { class: ok ? 'done' : 'todo' }, h('span', { class: 'icon' }, ok ? '✓' : '!'), h('div', {}, h('div', {}, title), ok ? null : h('div', { class: 'muted small' }, hint))),
      ),
    ),
  );
}

export async function renderDashboard(view, ctx) {
  async function load() {
    const [stats, status, recent] = await Promise.all([api('/stats?days=7'), api('/status'), api('/activity?limit=8')]);
    const { totals } = stats;
    const replied = totals.sent + totals.dry_run;

    const banners = [];
    if (!status.botEnabled) banners.push(banner('danger', 'The bot is paused', 'Incoming messages are logged but not answered. Enable it in Settings.'));
    else if (status.dryRun)
      banners.push(
        banner(
          'warning',
          'Dry-run mode',
          status.meta.configured
            ? 'Replies are generated and logged but NOT sent. Turn off dry-run in Settings to go live.'
            : 'Meta credentials are not configured, so replies are only simulated. Add them to .env to go live.',
        ),
      );

    view.replaceChildren(
      ...banners,
      h(
        'div',
        { class: 'cards cards-4' },
        statCard('Messages received', totals.received, 'All time'),
        statCard('Replies', replied, `${stats.replyRate}% reply rate`),
        statCard('Automated answers', `${stats.automationRate}%`, 'Answered by rules or AI'),
        statCard('Failed sends', totals.failed, totals.failed ? 'Check Live logs for details' : 'All good'),
      ),
      h(
        'div',
        { class: 'cards cards-2-1 section-gap' },
        card({ title: 'Last 7 days' }, dailyChart(stats.daily)),
        card({ title: 'By channel' }, breakdown(Object.entries(stats.byChannel), CHANNELS)),
      ),
      h(
        'div',
        { class: 'cards cards-2-1 section-gap' },
        card(
          { title: 'Recent activity', actions: h('a', { href: '#/activity', class: 'btn btn-secondary btn-sm' }, 'View all') },
          recent.length ? h('div', { class: 'feed' }, recent.map(activityItem)) : emptyState('No activity yet', 'Send a test message from the Playground or wait for your first webhook.'),
        ),
        h('div', {}, setupChecklist(status), card({ title: 'Reply sources' }, breakdown(Object.entries(stats.bySource), SOURCES))),
      ),
    );
  }

  await load();
  ctx.setActions(h('a', { class: 'btn btn-primary', href: '#/playground' }, 'Test a message'));
  const reload = debounce(() => load().catch(() => {}), 800);
  return subscribe('activity', reload);
}
