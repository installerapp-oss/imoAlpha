import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeCallEvent,
  filterConversationsByQuery,
  formatBadgeCount,
  formatCompactChatDate,
  formatShortStoryName,
  getDemoSeedConversations,
  getTotalUnreadCount,
} from './chatListHelpers';

test('formatCompactChatDate formats today, yesterday, weekday, and older month-year', () => {
  const now = new Date('2026-12-31T15:30:00Z').getTime();
  const today = new Date('2026-12-31T10:15:00Z').getTime();
  const yesterday = new Date('2026-12-30T18:00:00Z').getTime();
  const threeDaysAgo = new Date('2026-12-28T12:00:00Z').getTime();
  const older = new Date('2026-10-12T12:00:00Z').getTime();

  const todayOut = formatCompactChatDate(today, 'Yesterday', now, 'en-US');
  assert.ok(todayOut.length > 0 && todayOut !== 'Yesterday');

  assert.equal(formatCompactChatDate(yesterday, 'Yesterday', now, 'en-US'), 'Yesterday');
  assert.equal(formatCompactChatDate(threeDaysAgo, 'Yesterday', now, 'en-US'), 'Mon');
  assert.equal(formatCompactChatDate(older, 'Yesterday', now, 'en-US'), 'Oct 2026');
});

test('getTotalUnreadCount and formatBadgeCount aggregate and cap properly', () => {
  assert.equal(
    getTotalUnreadCount([{ unreadCount: 5 }, { unreadCount: 0 }, { unreadCount: 12 }]),
    17
  );
  assert.equal(formatBadgeCount(0), '');
  assert.equal(formatBadgeCount(69), '69');
  assert.equal(formatBadgeCount(125), '99+');
});

test('describeCallEvent marks missed, declined, busy calls as alerts', () => {
  const labels = {
    audioCall: 'Audio Call',
    videoCall: 'Video Call',
    missedAudio: 'Missed Audio Call',
    missedVideo: 'Missed Video Call',
    declinedAudio: 'Declined Audio Call',
    declinedVideo: 'Declined Video Call',
    busyAudio: 'Busy Audio Call',
    busyVideo: 'Busy Video Call',
  };

  const missedAudio = describeCallEvent('audio', 'missed', 0, labels);
  assert.equal(missedAudio.isAlert, true);
  assert.equal(missedAudio.iconKind, 'audio_missed');
  assert.equal(missedAudio.label, 'Missed Audio Call');

  const declinedVideo = describeCallEvent('video', 'declined', 0, labels);
  assert.equal(declinedVideo.isAlert, true);
  assert.equal(declinedVideo.iconKind, 'video_missed');
  assert.equal(declinedVideo.label, 'Declined Video Call');

  const answeredAudio = describeCallEvent('audio', 'answered', 75, labels);
  assert.equal(answeredAudio.isAlert, false);
  assert.equal(answeredAudio.iconKind, 'audio_normal');
  assert.equal(answeredAudio.label, 'Audio Call · 01:15');
});

test('formatShortStoryName truncates long names cleanly', () => {
  assert.equal(formatShortStoryName('Nasir Uddin', 12), 'Nasir Uddin');
  assert.equal(formatShortStoryName('Marketplace-Sobuj', 12), 'Marketplace…');
});

test('filterConversationsByQuery matches displayName, phone, and message text', () => {
  const { conversations } = getDemoSeedConversations(Date.now());
  assert.equal(filterConversationsByQuery(conversations, '').length, conversations.length);
  assert.equal(filterConversationsByQuery(conversations, 'Rafiq').length, 1);
  assert.equal(filterConversationsByQuery(conversations, 'হ্যালো').length, 1);
  assert.equal(filterConversationsByQuery(conversations, '000044').length, 1);
  assert.equal(filterConversationsByQuery(conversations, 'nonexistent_xyz').length, 0);
});
