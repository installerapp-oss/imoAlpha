import assert from 'node:assert/strict';
import test from 'node:test';
import type { ChatMessage, UserProfile } from '../../shared/types';
import {
  buildAccountExportJson,
  computeAchievementTitle,
  DEFAULT_USER_SETTINGS,
  extractMyFilesFromMessages,
  formatImoId,
  generateRoomCode6,
  isSafeMediaUrl,
  isValidPinCode,
  removeSavedAccount,
  sanitizeUserSettings,
  SUPPORTED_LANGUAGES,
  upsertSavedAccount,
} from './profileHelpers';

const sampleUser: UserProfile = {
  id: 'u_abc123',
  phone: '+9621780102623',
  countryCode: 'JO',
  dialCode: '+962',
  localNumber: '1780102623',
  displayName: 'Nusrat',
  about: 'Available',
  avatarColor: '#1E96FC',
  lastSeen: 1000,
  createdAt: 1000,
  verified: true,
};

test('formatImoId is deterministic and preserves valid existing imoId', () => {
  const id1 = formatImoId('user_999');
  const id2 = formatImoId('user_999');
  assert.equal(id1, id2);
  assert.match(id1, /^imoid_[a-zA-Z0-9]{10}$/);
  assert.equal(formatImoId('user_999', 'imoid_t19OyLcyYE'), 'imoid_t19OyLcyYE');
});

test('sanitizeUserSettings defaults safely and preserves extended overrides', () => {
  assert.deepEqual(sanitizeUserSettings(null), DEFAULT_USER_SETTINGS);
  const parsed = sanitizeUserSettings({
    theme: 'dark',
    darkModePref: 'system',
    localeCode: 'ar',
    lastSeenVisibility: 'nobody',
    readReceipts: false,
    autoDownloadMedia: 'never',
    notifQuickMode: 'communication',
    pressEnterToSend: true,
    showCallsTab: false,
    inactivityMonths: 6,
    multiDevice: false,
    iBubbleEnabled: false,
    appLockEnabled: true,
    appLockPinHash: '0123456789abcdef',
  });
  assert.equal(parsed.theme, 'dark');
  assert.equal(parsed.darkModePref, 'system');
  assert.equal(parsed.localeCode, 'ar');
  assert.equal(parsed.lastSeenVisibility, 'nobody');
  assert.equal(parsed.readReceipts, false);
  assert.equal(parsed.autoDownloadMedia, 'never');
  assert.equal(parsed.notifQuickMode, 'communication');
  assert.equal(parsed.pressEnterToSend, true);
  assert.equal(parsed.showCallsTab, false);
  assert.equal(parsed.inactivityMonths, 6);
  assert.equal(parsed.multiDevice, false);
  assert.equal(parsed.iBubbleEnabled, false);
  assert.equal(parsed.appLockEnabled, true);
  assert.equal(SUPPORTED_LANGUAGES.length >= 13, true);
});

test('upsertSavedAccount deduplicates, sorts by recency, and removeSavedAccount removes entry', () => {
  const u2: UserProfile = {
    ...sampleUser,
    id: 'u_second',
    displayName: 'Laboni',
    phone: '+9621721815747',
  };
  const list1 = upsertSavedAccount([], sampleUser, 100);
  const list2 = upsertSavedAccount(list1, u2, 200);
  const list3 = upsertSavedAccount(list2, { ...sampleUser, displayName: 'Nusrat Jahan' }, 300);
  assert.equal(list3.length, 2);
  assert.equal(list3[0].id, 'u_abc123');
  assert.equal(list3[0].displayName, 'Nusrat Jahan');
  assert.equal(removeSavedAccount(list3, 'u_abc123').length, 1);
});

test('isValidPinCode enforces exactly 4 digits', () => {
  assert.equal(isValidPinCode('1234'), true);
  assert.equal(isValidPinCode('0000'), true);
  assert.equal(isValidPinCode('123'), false);
  assert.equal(isValidPinCode('12ab'), false);
  assert.equal(isValidPinCode('12345'), false);
});

test('extractMyFilesFromMessages excludes deleted messages and unsafe URLs', () => {
  const msgs: ChatMessage[] = [
    {
      id: 'm1',
      conversationId: 'c1',
      senderId: 'me',
      receiverId: 'p1',
      kind: 'file',
      text: '',
      mediaUrl: '/api/uploads/0123456789abcdef01234567.pdf',
      fileName: 'report.pdf',
      fileSize: 2048,
      status: 'sent',
      createdAt: 500,
    },
    {
      id: 'm2',
      conversationId: 'c1',
      senderId: 'p1',
      receiverId: 'me',
      kind: 'image',
      text: '',
      mediaUrl: 'https://example.com/photo.jpg',
      deletedFor: { me: true },
      status: 'read',
      createdAt: 600,
    },
    {
      id: 'm3',
      conversationId: 'c1',
      senderId: 'me',
      receiverId: 'p1',
      kind: 'voice',
      text: '',
      mediaUrl: '/api/uploads/fedcba9876543210fedcba98.webm',
      mediaDuration: 12,
      status: 'read',
      createdAt: 700,
    },
    {
      id: 'm4',
      conversationId: 'c1',
      senderId: 'me',
      receiverId: 'p1',
      kind: 'file',
      text: '',
      mediaUrl: 'javascript:alert(1)',
      status: 'sent',
      createdAt: 800,
    },
  ];
  const files = extractMyFilesFromMessages(msgs, 'me');
  assert.equal(files.length, 2);
  assert.equal(files[0].id, 'm3');
  assert.equal(files[1].id, 'm1');
  assert.equal(isSafeMediaUrl('javascript:alert(1)'), false);
  assert.match(generateRoomCode6(), /^[A-Z0-9]{6}$/);
});

test('computeAchievementTitle and buildAccountExportJson return expected data', () => {
  assert.equal(computeAchievementTitle(0, 0, 0), 'Apprentice');
  assert.equal(computeAchievementTitle(50, 0, 0), 'Explorer');
  assert.equal(computeAchievementTitle(120, 0, 0), 'Rising Star');
  assert.equal(computeAchievementTitle(600, 0, 0), 'Legend');
  const json = JSON.parse(
    buildAccountExportJson({
      profile: sampleUser,
      settings: DEFAULT_USER_SETTINGS,
      contactsCount: 3,
      filesCount: 2,
    })
  ) as { app: string; summary: { contactsCount: number; sharedFilesCount: number } };
  assert.equal(json.app, 'imo alpha');
  assert.equal(json.summary.contactsCount, 3);
  assert.equal(json.summary.sharedFilesCount, 2);
});
