import { api } from '../api.js';
import { CHANNELS, card, emptyState, field, h, sourceBadge } from '../ui.js';

export async function renderPlayground(view) {
  const history = [];
  const chat = h('div', { class: 'chat' });

  const channel = h('select', {}, Object.entries(CHANNELS).map(([value, label]) => h('option', { value }, label)));
  const senderName = h('input', { type: 'text', placeholder: 'Optional, e.g. jane.doe', maxlength: 80 });
  const message = h('textarea', { rows: 4, placeholder: 'Type a customer message, e.g. "How much is shipping to Berlin?"', maxlength: 2000, required: true });
  const button = h('button', { class: 'btn btn-primary', type: 'submit' }, 'Get reply');
  const error = h('p', { class: 'form-error', hidden: true });

  const renderChat = () => {
    if (history.length === 0) {
      chat.replaceChildren(emptyState('Nothing tested yet', 'Messages you test here are never sent to Meta.'));
      return;
    }
    chat.replaceChildren(
      ...history.flatMap(({ input, result }) => [
        h('div', { class: 'chat-msg in' }, input.text),
        result.reply ? h('div', { class: 'chat-msg out' }, result.reply) : h('div', { class: 'chat-msg none' }, 'No reply — no rule matched and fallbacks are disabled for this channel.'),
        h('div', { class: 'chat-meta' }, CHANNELS[input.channel], sourceBadge(result.source), result.ruleName ? `· ${result.ruleName}` : null, result.model ? `· ${result.model}` : null, `· ${result.ms} ms`),
      ]),
    );
  };

  const form = h(
    'form',
    {
      onSubmit: async (event) => {
        event.preventDefault();
        if (!message.value.trim()) return;
        error.hidden = true;
        button.disabled = true;
        button.textContent = 'Thinking…';
        const input = { text: message.value.trim(), channel: channel.value, senderName: senderName.value.trim() };
        try {
          const result = await api('/playground', { method: 'POST', body: input });
          history.push({ input, result });
          renderChat();
          message.value = '';
          message.focus();
        } catch (err) {
          error.textContent = err.message;
          error.hidden = false;
        } finally {
          button.disabled = false;
          button.textContent = 'Get reply';
        }
      },
    },
    h('div', { class: 'grid-2' }, field('Channel', channel), field('Customer name', senderName, 'Fills the {name} placeholder.')),
    field('Message', message),
    error,
    button,
  );

  message.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) form.requestSubmit();
  });

  renderChat();
  view.replaceChildren(
    h(
      'div',
      { class: 'cards cards-2' },
      card({ title: 'Simulate a customer message', subtitle: 'Runs the full reply pipeline (rules → business hours → AI → fallback) without sending anything. Ctrl+Enter to send.' }, form),
      card({ title: 'Conversation' }, chat),
    ),
  );
}
