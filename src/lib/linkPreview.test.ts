import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyChatPrefsAndPartition,
  buildFallbackLinkPreview,
  detectLinkPlatform,
  extractFirstUrl,
  formatBytesCompact,
  isMessageVisibleForUser,
  sanitizeLinkPreview,
} from './linkPreview';
import type { ChatMessage, ConversationSummary } from '../../shared/types';

test('extractFirstUrl finds https and bare Facebook/TikTok links and rejects javascript URLs', () => {
  assert.equal(extractFirstUrl('Check this out https://www.facebook.com/watch/?v=12345!'), 'https://www.facebook.com/watch/?v=12345');
  assert.equal(extractFirstUrl('Look fb.watch/abc123XYZ'), 'https://fb.watch/abc123XYZ');
  assert.equal(extractFirstUrl('Funny vm.tiktok.com/ZM8xyz/'), 'https://vm.tiktok.com/ZM8xyz/');
  assert.equal(extractFirstUrl('javascript:alert(1)'), null);
  assert.equal(extractFirstUrl('hello world no link'), null);
});

test('detectLinkPlatform identifies Facebook, TikTok, YouTube, Instagram, and web links', () => {
  assert.equal(detectLinkPlatform('https://www.facebook.com/reel/999'), 'facebook');
  assert.equal(detectLinkPlatform('https://fb.watch/xyz/'), 'facebook');
  assert.equal(detectLinkPlatform('https://www.tiktok.com/@user/video/123456'), 'tiktok');
  assert.equal(detectLinkPlatform('https://vt.tiktok.com/ZS2abc/'), 'tiktok');
  assert.equal(detectLinkPlatform('https://youtu.be/dQw4w9WgXcQ'), 'youtube');
  assert.equal(detectLinkPlatform('https://www.instagram.com/reel/abc/'), 'instagram');
  assert.equal(detectLinkPlatform('https://example.org/article'), 'web');
});

test('buildFallbackLinkPreview and sanitizeLinkPreview enforce safe URLs', () => {
  const fb = buildFallbackLinkPreview('https://www.facebook.com/reel/12345');
  assert.ok(fb);
  assert.equal(fb.platform, 'facebook');
  assert.equal(fb.title, 'Facebook Reel');

  const tt = buildFallbackLinkPreview('https://www.tiktok.com/@demo/video/98765');
  assert.ok(tt);
  assert.equal(tt.platform, 'tiktok');
  assert.equal(tt.siteName, 'TikTok');

  const sanitized = sanitizeLinkPreview({
    url: 'https://www.tiktok.com/@demo/video/98765',
    title: 'Nice Video',
    imageUrl: 'javascript:alert(1)',
  });
  assert.ok(sanitized);
  assert.equal(sanitized.imageUrl, undefined);
  assert.equal(sanitized.title, 'Nice Video');
});

test('isMessageVisibleForUser respects per-user delete-for-me flags', () => {
  const msg: ChatMessage = {
    id: 'm1',
    conversationId: 'a__b',
    senderId: 'a',
    receiverId: 'b',
    kind: 'text',
    text: 'hi',
    status: 'sent',
    createdAt: 100,
    deletedFor: { a: true },
  };
  assert.equal(isMessageVisibleForUser(msg, 'a'), false);
  assert.equal(isMessageVisibleForUser(msg, 'b'), true);
});

test('applyChatPrefsAndPartition handles pin sorting, archive separation, and delete-until-new-message', () => {
  const mkConv = (id: string, ts: number): ConversationSummary => ({
    conversationId: id,
    peer: {
      id,
      phone: '',
      countryCode: 'JO',
      dialCode: '+962',
      localNumber: '',
      displayName: id,
      about: '',
      avatarColor: '#1E96FC',
      lastSeen: ts,
      createdAt: ts,
    },
    unreadCount: 0,
    lastMessage: {
      id: `m_${id}`,
      conversationId: id,
      senderId: id,
      receiverId: 'me',
      kind: 'text',
      text: 'msg',
      status: 'delivered',
      createdAt: ts,
    },
  });

  const list = [mkConv('c1', 100), mkConv('c2', 300), mkConv('c3', 200), mkConv('c4', 400)];
  const { active, archived } = applyChatPrefsAndPartition(list, {
    c1: { conversationId: 'c1', pinned: true, pinnedAt: 500 },
    c3: { conversationId: 'c3', archived: true, archivedAt: 600 },
    c4: { conversationId: 'c4', deletedAt: 400 },
  });

  assert.deepEqual(
    active.map((c) => c.conversationId),
    ['c1', 'c2']
  );
  assert.deepEqual(
    archived.map((c) => c.conversationId),
    ['c3']
  );

  // When c4 receives a newer message (ts 450 > deletedAt 400), it reappears
  const { active: activeAfter } = applyChatPrefsAndPartition(
    [mkConv('c4', 450)],
    { c4: { conversationId: 'c4', deletedAt: 400 } }
  );
  assert.equal(activeAfter.length, 1);
  assert.equal(formatBytesCompact(2048), '2.0 KB');
});
