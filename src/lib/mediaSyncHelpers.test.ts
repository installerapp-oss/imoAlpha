import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildSyncedFileName,
  buildWebMessageFallbackText,
  isLocalUploadUrl,
  isPrivateOriginUrl,
  mapChatKindToDeviceKind,
  mapDeviceKindToChatKind,
  resolveSafeSyncedMime,
  shouldSyncMediaInlineToWeb,
} from './mediaSyncHelpers';

test('mapDeviceKindToChatKind maps website kinds to chat kinds', () => {
  assert.equal(mapDeviceKindToChatKind('image'), 'image');
  assert.equal(mapDeviceKindToChatKind('audio'), 'voice');
  assert.equal(mapDeviceKindToChatKind('video'), 'file');
  assert.equal(mapDeviceKindToChatKind('file'), 'file');
  assert.equal(mapDeviceKindToChatKind('text'), 'text');
});

test('mapChatKindToDeviceKind maps app chat kinds to Screen-shere2 kinds', () => {
  assert.equal(mapChatKindToDeviceKind('image'), 'image');
  assert.equal(mapChatKindToDeviceKind('voice'), 'audio');
  assert.equal(mapChatKindToDeviceKind('text'), 'text');
  assert.equal(mapChatKindToDeviceKind('file', 'clip.mp4', 'video/mp4'), 'video');
  assert.equal(mapChatKindToDeviceKind('file', 'app.apk', 'application/vnd.android.package-archive'), 'file');
  assert.equal(mapChatKindToDeviceKind('file', 'doc.pdf', 'application/pdf'), 'file');
  assert.equal(mapChatKindToDeviceKind('file', 'song.mp3', 'audio/mpeg'), 'audio');
});

test('isLocalUploadUrl and isPrivateOriginUrl detect local and dev preview origins', () => {
  assert.equal(isLocalUploadUrl('/api/uploads/0123456789abcdef01234567.jpg'), true);
  assert.equal(
    isLocalUploadUrl('https://ais-dev-abc.asia-southeast1.run.app/api/uploads/0123456789abcdef01234567.jpg'),
    true
  );
  assert.equal(isLocalUploadUrl('https://drive.google.com/uc?export=download&id=123'), false);

  assert.equal(isPrivateOriginUrl('/api/uploads/0123456789abcdef01234567.jpg'), true);
  assert.equal(isPrivateOriginUrl('https://ais-dev-abc.asia-southeast1.run.app/api/uploads/0123456789abcdef01234567.jpg'), true);
  assert.equal(isPrivateOriginUrl('http://localhost:3000/api/uploads/0123456789abcdef01234567.jpg'), true);
  assert.equal(isPrivateOriginUrl('https://cdn.example.com/photo.jpg'), false);
});

test('shouldSyncMediaInlineToWeb keeps public stream links out of Firestore chunks', () => {
  const cap = 20 * 1024 * 1024;
  assert.equal(shouldSyncMediaInlineToWeb('/api/uploads/0123456789abcdef01234567.jpg', 500_000, cap), true);
  assert.equal(shouldSyncMediaInlineToWeb('/api/uploads/0123456789abcdef01234567.mp4', cap + 1, cap), false);
  assert.equal(shouldSyncMediaInlineToWeb('https://cdn.example.com/video.mp4', 500_000, cap), false);
  assert.equal(shouldSyncMediaInlineToWeb('https://drive.google.com/uc?export=download&id=abc', 1000, cap), false);
});

test('buildSyncedFileName and resolveSafeSyncedMime preserve extensions', () => {
  assert.equal(buildSyncedFileName('image', 'Screenshot_20270101-115320.jpg', 'image/jpeg'), 'Screenshot_20270101-115320.jpg');
  assert.equal(buildSyncedFileName('voice', undefined, 'audio/webm;codecs=opus'), 'voice-message.webm');
  assert.equal(buildSyncedFileName('voice', undefined, 'audio/mp4'), 'voice-message.m4a');
  assert.equal(buildSyncedFileName('image', undefined, undefined, '/api/uploads/0123456789abcdef01234567.png'), 'photo.png');
  assert.equal(buildSyncedFileName('video', 'clip', 'video/mp4'), 'clip.mp4');

  assert.equal(resolveSafeSyncedMime('voice-message.webm', 'audio/webm;codecs=opus', 'voice'), 'audio/webm');
  assert.equal(resolveSafeSyncedMime('photo', '', 'image'), 'image/jpeg');
  assert.equal(resolveSafeSyncedMime('app.apk', 'application/octet-stream', 'file'), 'application/vnd.android.package-archive');
});

test('buildWebMessageFallbackText keeps caption or bracketed label', () => {
  assert.equal(buildWebMessageFallbackText({ kind: 'image', text: 'Look here', fileName: 'a.jpg' }), 'Look here');
  assert.equal(buildWebMessageFallbackText({ kind: 'image', fileName: 'a.jpg' }), '[image: a.jpg]');
  assert.equal(buildWebMessageFallbackText({ kind: 'audio' }), '[audio]');
});
