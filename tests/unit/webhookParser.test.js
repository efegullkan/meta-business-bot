import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseWebhook } from '../../src/services/meta/webhookParser.js';
import { fixture } from '../helpers.js';

const ids = { pageId: '100000000000001', igAccountId: '17841400000000000' };

describe('webhookParser', () => {
  it('parses Instagram comments', async () => {
    const { events } = parseWebhook(await fixture('instagram-comment'), ids);
    assert.equal(events.length, 1);
    assert.equal(events[0].channel, 'instagram_comment');
    assert.equal(events[0].sender.name, 'jane.doe');
    assert.equal(events[0].isReply, false);
  });

  it('parses Instagram DMs and Messenger messages', async () => {
    const ig = parseWebhook(await fixture('instagram-dm'), ids).events[0];
    const fb = parseWebhook(await fixture('messenger-message'), ids).events[0];
    assert.equal(ig.channel, 'instagram_dm');
    assert.equal(fb.channel, 'messenger');
    assert.equal(fb.sender.id, '770000000000001');
  });

  it('parses Facebook page comments (feed) as top-level comments', async () => {
    const { events } = parseWebhook(await fixture('facebook-comment'), ids);
    assert.equal(events[0].channel, 'facebook_comment');
    assert.equal(events[0].id, '100000000000001_200000000000001');
    assert.equal(events[0].isReply, false);
  });

  it('ignores echoes of our own messages (prevents reply loops)', async () => {
    const { events, ignored } = parseWebhook(await fixture('echo-message'), ids);
    assert.equal(events.length, 0);
    assert.equal(ignored[0].reason, 'echo');
  });

  it('ignores comments authored by our own Instagram account', async () => {
    const payload = await fixture('instagram-comment');
    payload.entry[0].changes[0].value.from.id = ids.igAccountId;
    const { events, ignored } = parseWebhook(payload, ids);
    assert.equal(events.length, 0);
    assert.equal(ignored[0].reason, 'own_comment');
  });

  it('ignores edits/removals and unsupported payloads', () => {
    const edit = {
      object: 'page',
      entry: [{ id: '1', changes: [{ field: 'feed', value: { item: 'comment', verb: 'edited', comment_id: 'x' } }] }],
    };
    assert.equal(parseWebhook(edit, ids).events.length, 0);
    assert.equal(parseWebhook({ object: 'whatsapp_business_account', entry: [] }, ids).ignored[0].reason, 'unsupported_object');
    assert.equal(parseWebhook(null, ids).ignored[0].reason, 'invalid_payload');
  });
});
