/**
 * Tiny DOM helpers. Every piece of user content is inserted as a text node,
 * which makes the dashboard immune to XSS by construction (no innerHTML).
 */

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'style') Object.assign(el.style, value); // CSSOM — allowed by our strict CSP
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
    else if (['value', 'checked', 'selected', 'disabled', 'hidden', 'required', 'multiple'].includes(key)) el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export const $ = (selector, root = document) => root.querySelector(selector);

// --- Labels ---------------------------------------------------------------

export const CHANNELS = {
  instagram_comment: 'Instagram comment',
  instagram_dm: 'Instagram DM',
  facebook_comment: 'Facebook comment',
  messenger: 'Messenger',
};

export const STATUS = {
  sent: { label: 'Sent', variant: 'success' },
  dry_run: { label: 'Dry-run', variant: 'info' },
  failed: { label: 'Failed', variant: 'danger' },
  skipped: { label: 'Skipped', variant: '' },
};

export const SOURCES = {
  rule: { label: 'Rule', variant: 'primary' },
  ai: { label: 'AI', variant: 'primary' },
  away: { label: 'Away message', variant: 'warning' },
  fallback: { label: 'Fallback', variant: '' },
  none: { label: 'No reply', variant: '' },
};

export const REASONS = {
  bot_disabled: 'Bot is disabled',
  channel_disabled: 'Channel is disabled',
  empty_message: 'Empty message',
  attachment_only: 'Attachment without text',
  comment_thread_reply: 'Reply inside a comment thread',
  user_cooldown: 'User cooldown active',
  hourly_limit: 'Hourly limit reached for this user',
  no_reply_configured: 'No rule matched and no fallback enabled',
};

// --- Components -----------------------------------------------------------

export const badge = (text, variant = '') => h('span', { class: `badge ${variant ? `badge-${variant}` : ''}` }, text);

export const channelBadge = (channel) => {
  const variant = channel?.startsWith('instagram') ? 'primary' : 'info';
  return badge(CHANNELS[channel] ?? channel, variant);
};

export const statusBadge = (status) => {
  const s = STATUS[status] ?? { label: status, variant: '' };
  return badge(s.label, s.variant);
};

export const sourceBadge = (source) => {
  const s = SOURCES[source] ?? { label: source, variant: '' };
  return badge(s.label, s.variant);
};

export function field(label, control, hint) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control, hint ? h('span', { class: 'field-hint' }, hint) : null);
}

export function toggle({ name, checked, title, hint, onChange, compact = false }) {
  const input = h('input', { type: 'checkbox', name, checked: Boolean(checked), onChange });
  return h(
    'label',
    { class: `toggle ${compact ? 'compact' : ''}` },
    input,
    h('span', { class: 'track' }),
    title || hint ? h('span', { class: 'toggle-text' }, title ? h('span', { class: 'toggle-title' }, title) : null, hint ? h('span', { class: 'toggle-hint' }, hint) : null) : null,
  );
}

export function emptyState(title, text) {
  return h('div', { class: 'empty' }, h('strong', {}, title), text ? h('span', {}, text) : null);
}

export function banner(variant, title, text) {
  return h('div', { class: `banner banner-${variant}` }, h('div', {}, h('strong', {}, title), text ? h('p', {}, text) : null));
}

export function card({ title, subtitle, actions } = {}, ...children) {
  return h(
    'div',
    { class: 'card' },
    title ? h('div', { class: 'card-header' }, h('div', {}, h('h2', {}, title), subtitle ? h('p', {}, subtitle) : null), actions ?? null) : null,
    ...children,
  );
}

// --- Toasts ---------------------------------------------------------------

export function toast(message, type = 'info', timeout = 3500) {
  const el = h('div', { class: `toast toast-${type}`, role: 'status' }, message);
  $('#toasts').append(el);
  setTimeout(() => el.remove(), timeout);
}

// --- Modal ----------------------------------------------------------------

export function openModal({ title, body, actions = [] }) {
  const dialog = $('#modal');
  const close = () => dialog.close();
  dialog.replaceChildren(
    h('div', { class: 'modal-header' }, h('h2', {}, title), h('button', { class: 'btn btn-icon', type: 'button', 'aria-label': 'Close', onClick: close }, '✕')),
    h('div', { class: 'modal-body' }, body),
    h(
      'div',
      { class: 'modal-footer' },
      actions.map((a) =>
        h('button', { class: `btn ${a.variant ?? 'btn-secondary'}`, type: 'button', onClick: () => a.onClick?.({ close }) }, a.label),
      ),
    ),
  );
  dialog.showModal();
  return { close, dialog };
}

export function confirmDialog(message, { title = 'Are you sure?', confirmLabel = 'Delete', danger = true } = {}) {
  return new Promise((resolve) => {
    let answered = false;
    const { dialog } = openModal({
      title,
      body: h('p', {}, message),
      actions: [
        { label: 'Cancel', onClick: ({ close }) => close() },
        {
          label: confirmLabel,
          variant: danger ? 'btn-danger' : 'btn-primary',
          onClick: ({ close }) => {
            answered = true;
            close();
            resolve(true);
          },
        },
      ],
    });
    dialog.addEventListener('close', () => !answered && resolve(false), { once: true });
  });
}

// --- Formatting -----------------------------------------------------------

export function timeAgo(iso) {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(iso).toLocaleDateString();
}

export const fmtDateTime = (iso) => new Date(iso).toLocaleString();

export function initials(name) {
  return (name || '?').replace(/^@/, '').slice(0, 2).toUpperCase();
}

export function debounce(fn, ms = 300) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
