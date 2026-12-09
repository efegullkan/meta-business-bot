import { CHANNELS } from '../../domain/channels.js';
import { truncate } from '../../utils/object.js';

// Platform text limits.
const LIMITS = {
  [CHANNELS.MESSENGER]: 2000,
  [CHANNELS.INSTAGRAM_DM]: 1000,
  [CHANNELS.INSTAGRAM_COMMENT]: 2200,
  [CHANNELS.FACEBOOK_COMMENT]: 8000,
};

/** Sends replies through the right Graph API endpoint for each channel. */
export class MetaService {
  constructor({ graph, pageId, igAccountId, logger }) {
    this.graph = graph;
    this.pageId = pageId;
    this.igAccountId = igAccountId;
    this.logger = logger;
  }

  get isConfigured() {
    return Boolean(this.graph.isConfigured && this.pageId);
  }

  async reply(event, text) {
    const message = truncate(text, LIMITS[event.channel] ?? 1000);
    switch (event.channel) {
      case CHANNELS.MESSENGER:
        return this.graph.post(`${this.pageId}/messages`, {
          recipient: { id: event.sender.id },
          messaging_type: 'RESPONSE',
          message: { text: message },
        });
      case CHANNELS.INSTAGRAM_DM:
        return this.graph.post(`${this.pageId}/messages`, {
          recipient: { id: event.sender.id },
          message: { text: message },
        });
      case CHANNELS.INSTAGRAM_COMMENT:
        return this.graph.post(`${event.id}/replies`, { message });
      case CHANNELS.FACEBOOK_COMMENT:
        return this.graph.post(`${event.id}/comments`, { message });
      default:
        throw new Error(`Unsupported channel: ${event.channel}`);
    }
  }

  /** Live connectivity check used by the dashboard. */
  async getStatus() {
    if (!this.graph.isConfigured) return { connected: false, reason: 'META_PAGE_ACCESS_TOKEN is not set' };
    try {
      const page = await this.graph.get('me', { fields: 'id,name' });
      let instagram = null;
      if (this.igAccountId) {
        try {
          instagram = await this.graph.get(this.igAccountId, { fields: 'id,username' });
        } catch (err) {
          instagram = { error: err.message };
        }
      }
      return { connected: true, page, instagram };
    } catch (err) {
      return { connected: false, reason: err.message };
    }
  }
}
