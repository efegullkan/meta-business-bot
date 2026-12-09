/** The four conversation surfaces the bot can reply on. */
export const CHANNELS = Object.freeze({
  INSTAGRAM_COMMENT: 'instagram_comment',
  INSTAGRAM_DM: 'instagram_dm',
  FACEBOOK_COMMENT: 'facebook_comment',
  MESSENGER: 'messenger',
});

export const CHANNEL_LIST = Object.freeze(Object.values(CHANNELS));

export const CHANNEL_LABELS = Object.freeze({
  [CHANNELS.INSTAGRAM_COMMENT]: 'Instagram comment',
  [CHANNELS.INSTAGRAM_DM]: 'Instagram DM',
  [CHANNELS.FACEBOOK_COMMENT]: 'Facebook comment',
  [CHANNELS.MESSENGER]: 'Messenger',
});

/** Public comments vs. private direct messages behave differently (tone, away messages, fallbacks). */
export const isCommentChannel = (channel) => channel === CHANNELS.INSTAGRAM_COMMENT || channel === CHANNELS.FACEBOOK_COMMENT;

export const platformOf = (channel) => (channel.startsWith('instagram') ? 'Instagram' : 'Facebook');
