import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDeviceCallPatch,
  buildDeviceCreatePayload,
  clampDeviceName,
  classifyFileKind,
  formatFileSize,
  formatSmsPreview,
  generateRoomCode,
  isSafeHttpUrl,
  isValidPeerId,
  isValidRoomCode,
  pickRemoteAdminRoomCode,
  resolveAdminIncomingAcceptMode,
  resolveAdminOutgoingCallMode,
  sanitizePeerId,
  shouldTriggerIncomingRing,
} from './screenShereRules';

test('generateRoomCode produces valid 6-char codes matching Screen-shere2 rule regex', () => {
  const deterministic = new Uint8Array([0, 1, 5, 10, 20, 31]);
  const code = generateRoomCode(deterministic);
  assert.equal(code.length, 6);
  assert.equal(isValidRoomCode(code), true);
  assert.equal(isValidRoomCode('ABC01I'), false); // 0, 1, I disallowed
  assert.equal(isValidRoomCode('SHORT'), false);
});

test('sanitizePeerId always returns a rule-valid peer ID (8..64 chars)', () => {
  const fromPhone = sanitizePeerId('p_8801711000000');
  assert.equal(fromPhone, 'p_8801711000000');
  assert.equal(isValidPeerId(fromPhone), true);

  const short = sanitizePeerId('a!b');
  assert.equal(isValidPeerId(short), true);
  assert.ok(short.length >= 8 && short.length <= 64);

  const long = sanitizePeerId('x'.repeat(120));
  assert.equal(isValidPeerId(long), true);
  assert.equal(long.length, 64);
});

test('buildDeviceCreatePayload includes exact allowed fields for Firestore rules', () => {
  const sentinel = { __ts: true };
  const payload = buildDeviceCreatePayload('p_8801711000000', '   ', sentinel);
  assert.deepEqual(Object.keys(payload).sort(), [
    'activeRoomId',
    'callId',
    'callState',
    'createdAt',
    'deviceId',
    'isOnline',
    'lastSeenAt',
    'name',
    'scope',
    'updatedAt',
  ]);
  assert.equal(payload.scope, 'chatmeet');
  assert.equal(payload.callState, 'idle');
  assert.equal(payload.name, 'imo User');
});

test('buildDeviceCallPatch clears invalid room codes and clamps names', () => {
  const sentinel = { __ts: true };
  const patch = buildDeviceCallPatch(
    {
      callState: 'calling_web',
      activeRoomId: 'INVALID_01',
      callId: 'call-12345678',
      name: 'A'.repeat(120),
    },
    sentinel
  );
  assert.equal(patch.callState, 'calling_web');
  assert.equal(patch.activeRoomId, '');
  assert.equal(patch.callId, 'call-12345678');
  assert.equal(String(patch.name).length, 80);
  assert.equal(clampDeviceName('  Rafiq  '), 'Rafiq');
});

test('isSafeHttpUrl rejects javascript and data URLs', () => {
  assert.equal(isSafeHttpUrl('https://example.com/offer'), true);
  assert.equal(isSafeHttpUrl('http://example.com'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isSafeHttpUrl(''), false);
});

test('classifyFileKind, formatFileSize, and formatSmsPreview handle media cleanly', () => {
  assert.equal(classifyFileKind('photo.png', ''), 'image');
  assert.equal(classifyFileKind('clip.mp4', 'video/mp4'), 'video');
  assert.equal(classifyFileKind('voice.ogg', 'audio/ogg'), 'audio');
  assert.equal(classifyFileKind('doc.pdf', 'application/pdf'), 'file');
  assert.equal(formatFileSize(1536), '1.5 KB');
  assert.equal(formatFileSize(2 * 1024 * 1024), '2.0 MB');
  assert.equal(formatSmsPreview({ kind: 'text', text: ' Salam ' }), 'Salam');
  assert.equal(formatSmsPreview({ kind: 'image', fileName: 'pic.jpg' }), '📷 pic.jpg');
});

test('shouldTriggerIncomingRing only fires on transition into ringing_device when idle', () => {
  assert.equal(shouldTriggerIncomingRing('idle', 'ringing_device', false), true);
  assert.equal(shouldTriggerIncomingRing('ringing_device', 'ringing_device', false), false);
  assert.equal(shouldTriggerIncomingRing('idle', 'ringing_device', true), false);
  assert.equal(shouldTriggerIncomingRing('idle', 'calling_web', false), false);
});

test('admin video calls always activate screen share mode on outgoing and incoming accept', () => {
  assert.equal(resolveAdminOutgoingCallMode('video'), 'screen');
  assert.equal(resolveAdminOutgoingCallMode('audio'), 'camera');
  assert.equal(resolveAdminIncomingAcceptMode(true), 'screen');
  assert.equal(resolveAdminIncomingAcceptMode(false), 'camera');
});

test('pickRemoteAdminRoomCode extracts valid room code only while ringing_device', () => {
  assert.equal(pickRemoteAdminRoomCode({ callState: 'ringing_device', activeRoomId: 'ab23cd' }), 'AB23CD');
  assert.equal(pickRemoteAdminRoomCode({ callState: 'ringing_device', activeRoomId: 'BAD01I' }), '');
  assert.equal(pickRemoteAdminRoomCode({ callState: 'idle', activeRoomId: 'AB23CD' }), '');
  assert.equal(pickRemoteAdminRoomCode({ callState: 'calling_web', activeRoomId: 'AB23CD' }), '');
});
