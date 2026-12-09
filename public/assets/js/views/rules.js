import { api } from '../api.js';
import { CHANNELS, card, confirmDialog, emptyState, field, h, openModal, toast, toggle } from '../ui.js';

const MATCH_TYPES = {
  any: 'Any keyword (recommended)',
  all: 'All keywords',
  exact: 'Exact message',
  regex: 'Regular expression',
};

const splitKeywords = (text) =>
  text
    .split(/[\n,]/)
    .map((k) => k.trim())
    .filter(Boolean);

function toInput(rule) {
  return {
    name: rule.name,
    enabled: rule.enabled,
    priority: rule.priority,
    matchType: rule.matchType,
    keywords: rule.keywords,
    responses: rule.responses,
    channels: rule.channels,
  };
}

function ruleForm(rule, onSaved) {
  const form = h('form', { novalidate: true });
  const error = h('p', { class: 'form-error', hidden: true });

  const name = h('input', { type: 'text', name: 'name', value: rule?.name ?? '', maxlength: 80, required: true, placeholder: 'e.g. Shipping question' });
  const matchType = h('select', { name: 'matchType' }, Object.entries(MATCH_TYPES).map(([value, label]) => h('option', { value, selected: (rule?.matchType ?? 'any') === value }, label)));
  const priority = h('input', { type: 'number', name: 'priority', value: rule?.priority ?? 0, min: -100, max: 100, step: 1 });
  const keywords = h('textarea', { name: 'keywords', rows: 3, placeholder: 'shipping, delivery, kargo\nwhere is my order' }, (rule?.keywords ?? []).join('\n'));

  const responseList = h('div', { class: 'response-list' });
  const addResponse = (value = '') => {
    const row = h(
      'div',
      { class: 'response-row' },
      h('textarea', { rows: 2, placeholder: 'Reply text… use {name} to greet the customer by name' }, value),
      h('button', { class: 'btn btn-icon', type: 'button', title: 'Remove variant', onClick: () => responseList.children.length > 1 && row.remove() }, '✕'),
    );
    responseList.append(row);
  };
  (rule?.responses?.length ? rule.responses : ['']).forEach(addResponse);

  const channelChecks = h(
    'div',
    { class: 'checks' },
    Object.entries(CHANNELS).map(([value, label]) =>
      h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'channels', value, checked: rule?.channels?.includes(value) }), label),
    ),
  );
  const enabled = toggle({ name: 'enabled', checked: rule?.enabled ?? true, title: 'Enabled' });

  form.append(
    field('Name', name),
    h('div', { class: 'grid-2' }, field('Match type', matchType), field('Priority', priority, 'Higher priority wins when several rules match.')),
    field('Keywords', keywords, 'One per line or comma-separated. Case, accents and Turkish characters are ignored; "kargo" also matches "kargom".'),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Responses'), responseList, h('button', { class: 'btn btn-secondary btn-sm', type: 'button', onClick: () => addResponse() }, '+ Add variant'), h('span', { class: 'field-hint' }, 'With several variants a random one is used, so replies look less robotic.')),
    h('div', { class: 'field' }, h('span', { class: 'field-label' }, 'Channels'), channelChecks, h('span', { class: 'field-hint' }, 'Leave all unchecked to use this rule everywhere.')),
    enabled,
    error,
  );

  const submit = async ({ close }) => {
    const body = {
      name: name.value,
      matchType: matchType.value,
      priority: Number(priority.value || 0),
      enabled: enabled.querySelector('input').checked,
      keywords: splitKeywords(keywords.value),
      responses: [...responseList.querySelectorAll('textarea')].map((t) => t.value.trim()).filter(Boolean),
      channels: [...channelChecks.querySelectorAll('input:checked')].map((c) => c.value),
    };
    error.hidden = true;
    try {
      await api(rule ? `/rules/${rule.id}` : '/rules', { method: rule ? 'PUT' : 'POST', body });
      toast(rule ? 'Rule updated' : 'Rule created', 'success');
      close();
      onSaved();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
    }
  };

  form.addEventListener('submit', (e) => e.preventDefault());
  return { form, submit };
}

export async function renderRules(view, ctx) {
  let rules = [];
  let filter = '';

  const openEditor = (rule) => {
    const { form, submit } = ruleForm(rule, load);
    openModal({
      title: rule ? 'Edit rule' : 'New rule',
      body: form,
      actions: [
        { label: 'Cancel', onClick: ({ close }) => close() },
        { label: rule ? 'Save changes' : 'Create rule', variant: 'btn-primary', onClick: submit },
      ],
    });
  };

  const setEnabled = async (rule, enabled) => {
    try {
      await api(`/rules/${rule.id}`, { method: 'PUT', body: { ...toInput(rule), enabled } });
      toast(enabled ? 'Rule enabled' : 'Rule disabled', 'success');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const remove = async (rule) => {
    if (!(await confirmDialog(`Delete the rule "${rule.name}"? This cannot be undone.`))) return;
    try {
      await api(`/rules/${rule.id}`, { method: 'DELETE' });
      toast('Rule deleted', 'success');
      await load();
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  function render() {
    const needle = filter.toLowerCase();
    const visible = rules.filter((r) => !needle || `${r.name} ${r.keywords.join(' ')} ${r.responses.join(' ')}`.toLowerCase().includes(needle));

    const table = visible.length
      ? h(
          'div',
          { class: 'table-wrap' },
          h(
            'table',
            {},
            h('thead', {}, h('tr', {}, ['On', 'Rule', 'Keywords', 'Match', 'Channels', 'Priority', 'Hits', ''].map((t) => h('th', {}, t)))),
            h(
              'tbody',
              {},
              visible.map((rule) =>
                h(
                  'tr',
                  { class: rule.enabled ? '' : 'disabled' },
                  h('td', {}, toggle({ checked: rule.enabled, compact: true, onChange: (e) => setEnabled(rule, e.target.checked) })),
                  h('td', { class: 'cell-text' }, h('strong', {}, rule.name), h('div', { class: 'muted small' }, rule.responses[0]), rule.responses.length > 1 ? h('div', { class: 'muted small' }, `+${rule.responses.length - 1} variant(s)`) : null),
                  h('td', {}, h('div', { class: 'chips' }, rule.keywords.slice(0, 6).map((k) => h('span', { class: 'chip' }, k)), rule.keywords.length > 6 ? h('span', { class: 'chip' }, `+${rule.keywords.length - 6}`) : null)),
                  h('td', { class: 'muted' }, rule.matchType),
                  h('td', { class: 'small' }, rule.channels.length ? rule.channels.map((c) => CHANNELS[c]).join(', ') : 'All channels'),
                  h('td', {}, String(rule.priority)),
                  h('td', {}, String(rule.hits ?? 0)),
                  h(
                    'td',
                    { class: 'cell-actions' },
                    h('button', { class: 'btn btn-icon', title: 'Edit', type: 'button', onClick: () => openEditor(rule) }, '✎'),
                    h('button', { class: 'btn btn-icon', title: 'Delete', type: 'button', onClick: () => remove(rule) }, '🗑'),
                  ),
                ),
              ),
            ),
          ),
        )
      : emptyState(rules.length ? 'No rules match your search' : 'No rules yet', rules.length ? null : 'Create your first rule to answer common questions automatically.');

    view.replaceChildren(
      card(
        {
          title: `${rules.length} rule${rules.length === 1 ? '' : 's'}`,
          subtitle: 'Rules are checked first, by priority. If none matches, the bot uses AI (if enabled) or the fallback message.',
          actions: h('input', {
            type: 'search',
            placeholder: 'Search rules…',
            value: filter,
            style: { maxWidth: '260px' },
            onInput: (e) => {
              filter = e.target.value;
              render();
              view.querySelector('input[type="search"]')?.focus();
            },
          }),
        },
        table,
      ),
    );
  }

  async function load() {
    rules = await api('/rules');
    render();
  }

  ctx.setActions(h('button', { class: 'btn btn-primary', type: 'button', onClick: () => openEditor(null) }, '+ New rule'));
  await load();
}
