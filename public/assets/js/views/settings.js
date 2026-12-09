import { api } from '../api.js';
import { CHANNELS, badge, banner, card, field, h, toast, toggle } from '../ui.js';

const DAYS = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [0, 'Sun'],
];
const TONES = ['friendly', 'professional', 'casual', 'enthusiastic'];

const timeZones = () => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return ['UTC', 'Europe/Istanbul', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Los_Angeles', 'Asia/Dubai'];
  }
};

export async function renderSettings(view, ctx) {
  const [settings, status] = await Promise.all([api('/settings'), api('/status')]);
  const s = structuredClone(settings);
  let dirty = false;

  const saveBtn = h('button', { class: 'btn btn-primary', type: 'button', disabled: true }, 'Save changes');
  const markDirty = () => {
    dirty = true;
    saveBtn.disabled = false;
  };

  // Binding helpers: each control writes straight into `s`.
  const bindToggle = (obj, key, title, hint) =>
    toggle({
      checked: obj[key],
      title,
      hint,
      onChange: (e) => {
        obj[key] = e.target.checked;
        markDirty();
      },
    });

  const bindInput = (obj, key, attrs = {}) =>
    h('input', {
      type: 'text',
      value: obj[key],
      ...attrs,
      onInput: (e) => {
        obj[key] = attrs.type === 'number' ? Number(e.target.value) : e.target.value;
        markDirty();
      },
    });

  const bindTextarea = (obj, key, attrs = {}) =>
    h(
      'textarea',
      {
        ...attrs,
        onInput: (e) => {
          obj[key] = e.target.value;
          markDirty();
        },
      },
      obj[key],
    );

  const bindSelect = (obj, key, options) =>
    h(
      'select',
      {
        onChange: (e) => {
          obj[key] = e.target.value;
          markDirty();
        },
      },
      options.map(([value, label]) => h('option', { value, selected: obj[key] === value }, label)),
    );

  // --- Sections -------------------------------------------------------------

  const general = card(
    { title: 'General' },
    bindToggle(s.bot, 'enabled', 'Bot enabled', 'When off, incoming messages are logged but never answered.'),
    bindToggle(s.bot, 'dryRun', 'Dry-run mode', 'Generate and log replies without sending them — perfect for testing rules on a live account.'),
    h('div', { class: 'section-gap' }, h('div', { class: 'field-label' }, 'Active channels')),
    Object.entries(CHANNELS).map(([key, label]) => bindToggle(s.channels, key, label)),
  );

  const behavior = card(
    { title: 'Anti-spam & behaviour', subtitle: 'Keeps replies human-like and protects your account from rate limits.' },
    h(
      'div',
      { class: 'grid-3' },
      field('Reply delay (ms)', bindInput(s.behavior, 'replyDelayMs', { type: 'number', min: 0, max: 60000, step: 250 }), 'Wait before replying.'),
      field('Per-user cooldown (s)', bindInput(s.behavior, 'userCooldownSeconds', { type: 'number', min: 0, max: 86400 }), 'Min. time between two replies to the same person.'),
      field('Max replies / user / hour', bindInput(s.behavior, 'maxRepliesPerUserPerHour', { type: 'number', min: 1, max: 1000 })),
    ),
    bindToggle(s.behavior, 'replyToCommentReplies', 'Reply inside comment threads', 'Off: only top-level comments are answered (avoids reply chains).'),
  );

  const fallbacks = card(
    { title: 'Fallback messages', subtitle: 'Used when no rule matches and AI is off or fails. Supports {name}.' },
    bindToggle(s.messages, 'dmFallbackEnabled', 'Fallback for direct messages'),
    field('DM fallback', bindTextarea(s.messages, 'dmFallback', { rows: 2, maxlength: 1000 })),
    bindToggle(s.messages, 'commentFallbackEnabled', 'Fallback for public comments', 'Usually best left off so the bot does not reply to every comment.'),
    field('Comment fallback', bindTextarea(s.messages, 'commentFallback', { rows: 2, maxlength: 1000 })),
  );

  const tzList = h('datalist', { id: 'tz-list' }, timeZones().map((tz) => h('option', { value: tz })));
  const hours = card(
    { title: 'Business hours', subtitle: 'Outside these hours, DMs without a matching rule get the away message.' },
    bindToggle(s.businessHours, 'enabled', 'Use business hours'),
    h(
      'div',
      { class: 'grid-3' },
      field('Time zone', bindInput(s.businessHours, 'timezone', { list: 'tz-list' }), tzList),
      field('Opens', bindInput(s.businessHours, 'start', { type: 'time' })),
      field('Closes', bindInput(s.businessHours, 'end', { type: 'time' })),
    ),
    h(
      'div',
      { class: 'field' },
      h('span', { class: 'field-label' }, 'Open days'),
      h(
        'div',
        { class: 'checks' },
        DAYS.map(([num, label]) =>
          h(
            'label',
            { class: 'check' },
            h('input', {
              type: 'checkbox',
              checked: s.businessHours.days.includes(num),
              onChange: (e) => {
                const set = new Set(s.businessHours.days);
                if (e.target.checked) set.add(num);
                else set.delete(num);
                s.businessHours.days = [...set].sort();
                markDirty();
              },
            }),
            label,
          ),
        ),
      ),
    ),
    field('Away message', bindTextarea(s.businessHours, 'awayMessage', { rows: 2, maxlength: 1000 })),
  );

  const ai = card(
    {
      title: 'AI replies',
      subtitle: 'Answers questions that no rule covers, grounded in your business information.',
      actions: status.ai.available ? badge(`${status.ai.provider} · ${status.ai.model}`, 'success') : badge('Not configured', 'warning'),
    },
    status.ai.available
      ? null
      : banner('info', 'No AI provider configured', 'Set AI_PROVIDER, AI_MODEL and AI_API_KEY in .env (OpenAI-compatible APIs or Anthropic) and restart the bot.'),
    bindToggle(s.ai, 'enabled', 'Enable AI replies'),
    h(
      'div',
      { class: 'grid-3' },
      field('Business name', bindInput(s.ai, 'businessName', { maxlength: 120, placeholder: 'Acme Coffee Roasters' })),
      field('Tone', bindSelect(s.ai, 'tone', TONES.map((t) => [t, t[0].toUpperCase() + t.slice(1)]))),
      field('Language', bindInput(s.ai, 'language', { maxlength: 40 }), '"auto" = reply in the customer\'s language.'),
    ),
    field(
      'Business information',
      bindTextarea(s.ai, 'businessContext', {
        rows: 8,
        maxlength: 8000,
        placeholder: 'Opening hours, prices, shipping & return policy, FAQs, contact details… The AI only uses facts written here.',
      }),
    ),
    field('Max reply length (characters)', bindInput(s.ai, 'maxReplyChars', { type: 'number', min: 50, max: 2000 })),
  );

  const webhookUrl = status.webhookUrl ?? `${location.origin}/webhook`;
  const metaResult = h('div', { class: 'section-gap' });
  const connection = card(
    {
      title: 'Meta connection',
      subtitle: 'Credentials are read from environment variables and never shown here.',
      actions: h(
        'button',
        {
          class: 'btn btn-secondary btn-sm',
          type: 'button',
          onClick: async (e) => {
            e.target.disabled = true;
            metaResult.replaceChildren(h('span', { class: 'muted' }, 'Checking…'));
            try {
              const r = await api('/status/meta');
              metaResult.replaceChildren(
                r.connected
                  ? banner('info', `Connected to "${r.page?.name ?? r.page?.id}"`, r.instagram ? (r.instagram.username ? `Instagram: @${r.instagram.username}` : `Instagram error: ${r.instagram.error}`) : 'No Instagram account configured.')
                  : banner('danger', 'Not connected', r.reason),
              );
            } finally {
              e.target.disabled = false;
            }
          },
        },
        'Test connection',
      ),
    },
    h(
      'dl',
      { class: 'kv' },
      h('dt', {}, 'Page ID'),
      h('dd', {}, status.meta.pageId ?? '—'),
      h('dt', {}, 'Instagram account ID'),
      h('dd', {}, status.meta.instagramAccountId ?? '—'),
      h('dt', {}, 'Graph API version'),
      h('dd', {}, status.meta.graphVersion),
      h('dt', {}, 'Signature verification'),
      h('dd', {}, status.meta.signatureVerification ? badge('Enabled', 'success') : badge('Disabled — set META_APP_SECRET', 'warning')),
    ),
    h(
      'div',
      { class: 'field section-gap' },
      h('span', { class: 'field-label' }, 'Webhook callback URL'),
      h(
        'div',
        { class: 'copy-row' },
        h('input', { type: 'text', value: webhookUrl, readonly: true }),
        h(
          'button',
          {
            class: 'btn btn-secondary',
            type: 'button',
            onClick: async () => {
              await navigator.clipboard.writeText(webhookUrl).catch(() => {});
              toast('Copied to clipboard', 'success');
            },
          },
          'Copy',
        ),
      ),
      h('span', { class: 'field-hint' }, 'Must be publicly reachable over HTTPS (use TUNNEL=ngrok or PUBLIC_URL when deployed).'),
    ),
    metaResult,
  );

  const fileInput = h('input', {
    type: 'file',
    accept: 'application/json',
    hidden: true,
    onChange: async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const backup = JSON.parse(await file.text());
        await api('/backup/restore', { method: 'POST', body: { settings: backup.settings, rules: backup.rules } });
        toast('Backup restored', 'success');
        renderSettings(view, ctx);
      } catch (err) {
        toast(`Restore failed: ${err.message}`, 'error', 6000);
      } finally {
        e.target.value = '';
      }
    },
  });
  const backup = card(
    { title: 'Backup & restore', subtitle: 'Export your rules and settings as JSON, or restore them on another server.' },
    h(
      'div',
      { class: 'copy-row' },
      h('a', { class: 'btn btn-secondary', href: '/api/backup', download: 'meta-business-bot-backup.json' }, 'Download backup'),
      h('button', { class: 'btn btn-secondary', type: 'button', onClick: () => fileInput.click() }, 'Restore from file…'),
      fileInput,
    ),
  );

  saveBtn.addEventListener('click', async () => {
    saveBtn.disabled = true;
    try {
      const saved = await api('/settings', { method: 'PATCH', body: s });
      Object.assign(s, saved);
      dirty = false;
      toast('Settings saved', 'success');
      ctx.refreshStatus();
    } catch (err) {
      saveBtn.disabled = false;
      toast(err.message, 'error', 6000);
    }
  });

  const beforeUnload = (e) => {
    if (dirty) e.preventDefault();
  };
  window.addEventListener('beforeunload', beforeUnload);

  ctx.setActions(saveBtn);
  view.replaceChildren(
    h('div', { class: 'cards cards-2' }, h('div', {}, general, behavior, fallbacks), h('div', {}, ai, hours)),
    h('div', { class: 'cards cards-2 section-gap' }, connection, backup),
  );

  return () => window.removeEventListener('beforeunload', beforeUnload);
}
