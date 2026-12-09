import { api } from '../api.js';
import { subscribe } from '../stream.js';
import { CHANNELS, REASONS, STATUS, card, channelBadge, confirmDialog, debounce, emptyState, fmtDateTime, h, sourceBadge, statusBadge, timeAgo, toast } from '../ui.js';

export async function renderActivity(view, ctx) {
  const filters = { channel: '', status: '', q: '' };
  const tbody = h('tbody');
  const wrapper = h('div');

  const matches = (item) =>
    (!filters.channel || item.channel === filters.channel) &&
    (!filters.status || item.status === filters.status) &&
    (!filters.q || `${item.text} ${item.reply ?? ''} ${item.sender?.name ?? ''}`.toLowerCase().includes(filters.q.toLowerCase()));

  const row = (item, flash = false) =>
    h(
      'tr',
      { class: flash ? 'new-flash' : '' },
      h('td', { title: fmtDateTime(item.at), class: 'small muted' }, timeAgo(item.at)),
      h('td', {}, channelBadge(item.channel)),
      h(
        'td',
        { class: 'small', title: item.sender?.id ?? '' },
        item.sender?.name ?? (item.sender?.id ? `User …${String(item.sender.id).slice(-6)}` : '—'),
      ),
      h('td', { class: 'cell-text' }, item.text || h('span', { class: 'muted' }, '(no text)')),
      h(
        'td',
        { class: 'cell-text' },
        item.reply ?? h('span', { class: 'muted small' }, REASONS[item.reason] ?? item.reason ?? '—'),
        item.error ? h('div', { class: 'small', style: { color: 'var(--danger)' } }, item.error) : null,
      ),
      h('td', {}, item.source ? sourceBadge(item.source) : null, item.ruleName ? h('div', { class: 'muted small' }, item.ruleName) : null),
      h('td', {}, statusBadge(item.status)),
    );

  async function load() {
    const params = new URLSearchParams({ limit: '200' });
    for (const [k, val] of Object.entries(filters)) if (val) params.set(k, val);
    const items = await api(`/activity?${params}`);
    tbody.replaceChildren(...items.map((item) => row(item)));
    wrapper.replaceChildren(
      items.length
        ? h('div', { class: 'table-wrap' }, h('table', {}, h('thead', {}, h('tr', {}, ['When', 'Channel', 'From', 'Message', 'Reply', 'Source', 'Status'].map((t) => h('th', {}, t)))), tbody))
        : emptyState('No activity found', 'Incoming comments and messages will appear here in real time.'),
    );
  }

  const select = (key, options, placeholder) =>
    h(
      'select',
      {
        onChange: (e) => {
          filters[key] = e.target.value;
          load();
        },
      },
      h('option', { value: '' }, placeholder),
      Object.entries(options).map(([value, label]) => h('option', { value }, typeof label === 'string' ? label : label.label)),
    );

  view.replaceChildren(
    h(
      'div',
      { class: 'filters' },
      h('input', {
        type: 'search',
        placeholder: 'Search messages, replies, names…',
        onInput: debounce((e) => {
          filters.q = e.target.value.trim();
          load();
        }, 300),
      }),
      select('channel', CHANNELS, 'All channels'),
      select('status', STATUS, 'All statuses'),
    ),
    card({}, wrapper),
  );

  ctx.setActions(
    h(
      'button',
      {
        class: 'btn btn-secondary',
        type: 'button',
        onClick: async () => {
          if (!(await confirmDialog('Clear the entire activity log? Statistics will reset.', { confirmLabel: 'Clear log' }))) return;
          await api('/activity', { method: 'DELETE' });
          toast('Activity log cleared', 'success');
          load();
        },
      },
      'Clear log',
    ),
  );

  await load();
  return subscribe('activity', (item) => {
    if (!matches(item)) return;
    if (!tbody.isConnected) return load();
    tbody.prepend(row(item, true));
  });
}
