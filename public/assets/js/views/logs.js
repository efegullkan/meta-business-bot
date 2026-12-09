import { api } from '../api.js';
import { subscribe } from '../stream.js';
import { h } from '../ui.js';

const LEVELS = ['debug', 'info', 'warn', 'error'];
const MAX_LINES = 1000;

function line(entry) {
  const { time, level, msg, scope, ...rest } = entry;
  const meta = Object.keys(rest).length ? ` ${JSON.stringify(rest)}` : '';
  return h(
    'div',
    { class: `log-line log-${level}`, dataset: { level } },
    h('span', { class: 'log-time' }, `${new Date(time).toLocaleTimeString()} `),
    h('span', { class: 'log-level' }, level.toUpperCase()),
    scope ? h('span', { class: 'log-scope' }, `[${scope}] `) : null,
    msg,
    meta ? h('span', { class: 'log-meta' }, meta) : null,
  );
}

export async function renderLogs(view, ctx) {
  let minLevel = 'debug';
  let follow = true;
  const terminal = h('div', { class: 'terminal', role: 'log' });

  const visible = (level) => LEVELS.indexOf(level) >= LEVELS.indexOf(minLevel);
  const applyFilter = () => {
    for (const el of terminal.children) el.hidden = !visible(el.dataset.level);
  };
  const add = (entry) => {
    const el = line(entry);
    el.hidden = !visible(entry.level);
    terminal.append(el);
    while (terminal.children.length > MAX_LINES) terminal.firstChild.remove();
    if (follow) terminal.scrollTop = terminal.scrollHeight;
  };

  const entries = await api('/logs?limit=300');
  view.replaceChildren(terminal);
  entries.forEach(add);
  terminal.scrollTop = terminal.scrollHeight;

  terminal.addEventListener('scroll', () => {
    follow = terminal.scrollHeight - terminal.scrollTop - terminal.clientHeight < 40;
  });

  ctx.setActions(
    h(
      'select',
      {
        style: { width: 'auto' },
        onChange: (e) => {
          minLevel = e.target.value;
          applyFilter();
        },
      },
      LEVELS.map((lvl) => h('option', { value: lvl }, lvl === 'debug' ? 'All levels' : `${lvl} and above`)),
    ),
    h('button', { class: 'btn btn-secondary', type: 'button', onClick: () => terminal.replaceChildren() }, 'Clear view'),
  );

  return subscribe('log', add);
}
