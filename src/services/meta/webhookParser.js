import { CHANNELS } from '../../domain/channels.js';

/**
 * Normalized event shape produced by the parser:
 * {
 *   id: string,            // comment id or message mid (used for de-duplication)
 *   channel: string,       // one of CHANNELS
 *   text: string,
 *   sender: { id, name },
 *   postId: string|null,
 *   isReply: boolean,      // comment that replies to another comment
 *   hasAttachments: boolean,
 *   timestamp: ISO string
 * }
 */

const toIso = (t) => {
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return new Date().toISOString();
  return new Date(n > 1e12 ? n : n * 1000).toISOString(); // Meta mixes seconds and milliseconds
};

export function parseWebhook(body, { pageId, igAccountId } = {}) {
  const events = [];
  const ignored = [];

  if (!body || typeof body !== 'object' || !Array.isArray(body.entry)) {
    ignored.push({ reason: 'invalid_payload' });
    return { events, ignored };
  }

  const isInstagram = body.object === 'instagram';
  const isPage = body.object === 'page';
  if (!isInstagram && !isPage) {
    ignored.push({ reason: 'unsupported_object', object: body.object });
    return { events, ignored };
  }

  for (const entry of body.entry) {
    // Anything authored by our own page / IG account must never trigger a reply (prevents loops).
    const ownIds = new Set([pageId, igAccountId, entry?.id].filter(Boolean).map(String));

    for (const item of entry?.messaging ?? []) {
      const msg = item.message;
      if (!msg) {
        ignored.push({ reason: 'not_a_message' });
        continue;
      }
      if (msg.is_echo) {
        ignored.push({ reason: 'echo', id: msg.mid });
        continue;
      }
      if (msg.is_deleted || msg.is_unsupported) {
        ignored.push({ reason: 'unsupported_message', id: msg.mid });
        continue;
      }
      const senderId = String(item.sender?.id ?? '');
      if (!senderId || ownIds.has(senderId)) {
        ignored.push({ reason: 'own_message', id: msg.mid });
        continue;
      }
      events.push({
        id: String(msg.mid),
        channel: isInstagram ? CHANNELS.INSTAGRAM_DM : CHANNELS.MESSENGER,
        text: typeof msg.text === 'string' ? msg.text : '',
        sender: { id: senderId, name: null },
        postId: null,
        isReply: false,
        hasAttachments: Array.isArray(msg.attachments) && msg.attachments.length > 0,
        timestamp: toIso(item.timestamp),
      });
    }

    for (const change of entry?.changes ?? []) {
      const value = change.value ?? {};

      if (isInstagram && change.field === 'comments') {
        const fromId = String(value.from?.id ?? '');
        if (fromId && ownIds.has(fromId)) {
          ignored.push({ reason: 'own_comment', id: value.id });
          continue;
        }
        events.push({
          id: String(value.id),
          channel: CHANNELS.INSTAGRAM_COMMENT,
          text: typeof value.text === 'string' ? value.text : '',
          sender: { id: fromId || null, name: value.from?.username ?? null },
          postId: value.media?.id ?? null,
          isReply: Boolean(value.parent_id),
          hasAttachments: false,
          timestamp: toIso(entry.time),
        });
        continue;
      }

      if (isPage && change.field === 'feed' && value.item === 'comment') {
        if (value.verb !== 'add') {
          ignored.push({ reason: `comment_${value.verb ?? 'unknown'}`, id: value.comment_id });
          continue;
        }
        const fromId = String(value.from?.id ?? '');
        if (fromId && ownIds.has(fromId)) {
          ignored.push({ reason: 'own_comment', id: value.comment_id });
          continue;
        }
        events.push({
          id: String(value.comment_id),
          channel: CHANNELS.FACEBOOK_COMMENT,
          text: typeof value.message === 'string' ? value.message : '',
          sender: { id: fromId || null, name: value.from?.name ?? null },
          postId: value.post_id ?? null,
          // Top-level comments have parent_id === post_id.
          isReply: Boolean(value.parent_id && value.parent_id !== value.post_id),
          hasAttachments: Boolean(value.photo || value.video),
          timestamp: toIso(value.created_time ?? entry.time),
        });
        continue;
      }

      ignored.push({ reason: 'unsupported_field', field: change.field });
    }
  }

  return { events, ignored };
}
