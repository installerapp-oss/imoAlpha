import type {
  ChatMessage,
  MyFileItem,
  SavedAccountEntry,
  UserProfile,
  UserSettings,
} from '../../shared/types';

export const DEFAULT_USER_SETTINGS: UserSettings = {
  theme: 'light',
  darkModePref: 'light',
  localeCode: 'en',
  lastSeenVisibility: 'everyone',
  readReceipts: true,
  screenshotGuard: false,
  appLockEnabled: false,
  loginProtection: true,
  passkeyEnabled: false,
  inactivityMonths: 12,
  autoDownloadMedia: 'wifi',
  notificationPreview: true,
  notifQuickMode: 'all',
  notifCalls: true,
  notifFriendMessages: true,
  notifGroupMessages: true,
  notifFriendsActivity: true,
  notifVoiceClub: true,
  notifStory: true,
  notifServiceChannel: true,
  notifTrending: true,
  showCallsTab: true,
  showVoiceClub: true,
  showPlanet: true,
  pressEnterToSend: false,
  peopleYouMayKnow: true,
  callerTune: 'Default imo Tone',
  autoSaveReceive: true,
  autoSaveSend: false,
  multiDevice: true,
  iBubbleEnabled: true,
  soundEnabled: true,
};

export interface LanguageOption {
  code: string;
  nativeName: string;
  englishName: string;
  rtl?: boolean;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', nativeName: 'English', englishName: 'System language' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic', rtl: true },
  { code: 'am', nativeName: 'አማርኛ', englishName: 'Amharic' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali' },
  { code: 'my', nativeName: 'မြန်မာ', englishName: 'Burmese' },
  { code: 'zh', nativeName: '中文', englishName: 'Chinese' },
  { code: 'fr', nativeName: 'Français', englishName: 'French' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German' },
  { code: 'gu', nativeName: 'ગુજરાતી', englishName: 'Gujarati' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi' },
  { code: 'id', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese' },
];

export const CALLER_TUNES: string[] = [
  'Default imo Tone',
  'Classic Chime',
  'Ocean Breeze',
  'Soft Acoustic',
  'Evening Echo',
  'Silent Ring',
];

export const PROFILE_BACKGROUNDS: Array<{ id: string; label: string; css: string }> = [
  { id: 'sky', label: 'Sky Blue', css: 'linear-gradient(135deg,#e0f2fe 0%,#bae6fd 100%)' },
  { id: 'ocean', label: 'Deep Ocean', css: 'linear-gradient(135deg,#0ea5e9 0%,#2563eb 100%)' },
  { id: 'sunset', label: 'Sunset', css: 'linear-gradient(135deg,#fb923c 0%,#ec4899 100%)' },
  { id: 'emerald', label: 'Emerald', css: 'linear-gradient(135deg,#10b981 0%,#0d9488 100%)' },
  { id: 'midnight', label: 'Midnight', css: 'linear-gradient(135deg,#1e293b 0%,#0f172a 100%)' },
  { id: 'clean', label: 'Pure White', css: '#ffffff' },
];

export const DECORATION_FRAMES: Array<{ id: string; label: string; ringClass: string }> = [
  { id: 'none', label: 'None', ringClass: '' },
  { id: 'gold', label: 'Royal Gold', ringClass: 'ring-4 ring-amber-400' },
  { id: 'sky', label: 'imo Blue', ringClass: 'ring-4 ring-[#1E96FC]' },
  { id: 'emerald', label: 'Verified Green', ringClass: 'ring-4 ring-emerald-400' },
];

export function formatImoId(uid: string, existingImoId?: string): string {
  if (existingImoId && /^imoid_[a-zA-Z0-9]{6,18}$/.test(existingImoId)) {
    return existingImoId;
  }
  const alphabet = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < uid.length; i++) {
    const ch = uid.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
  }
  let code = '';
  let seed = (BigInt(h1) << 32n) | BigInt(h2);
  for (let i = 0; i < 10; i++) {
    const idx = Number(seed % BigInt(alphabet.length));
    code += alphabet[idx];
    seed = seed / BigInt(alphabet.length) + BigInt((h1 + i * 31) & 0xff);
  }
  return `imoid_${code}`;
}

export function sanitizeUserSettings(input: unknown): UserSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ...DEFAULT_USER_SETTINGS };
  }
  const d = input as Record<string, unknown>;
  const vis = d.lastSeenVisibility;
  const dl = d.autoDownloadMedia;
  const dm = d.darkModePref;
  const nq = d.notifQuickMode;
  const inact = d.inactivityMonths;
  const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  return {
    theme: d.theme === 'dark' ? 'dark' : 'light',
    darkModePref: dm === 'dark' || dm === 'system' ? dm : 'light',
    localeCode:
      typeof d.localeCode === 'string' && SUPPORTED_LANGUAGES.some((l) => l.code === d.localeCode)
        ? d.localeCode
        : 'en',
    lastSeenVisibility: vis === 'contacts' || vis === 'nobody' ? vis : 'everyone',
    readReceipts: bool(d.readReceipts, true),
    screenshotGuard: bool(d.screenshotGuard, false),
    appLockEnabled: bool(d.appLockEnabled, false),
    appLockPinHash:
      typeof d.appLockPinHash === 'string' && d.appLockPinHash.length >= 16
        ? d.appLockPinHash
        : undefined,
    loginProtection: bool(d.loginProtection, true),
    passkeyEnabled: bool(d.passkeyEnabled, false),
    familyGuardPhone:
      typeof d.familyGuardPhone === 'string' && d.familyGuardPhone.trim()
        ? d.familyGuardPhone.trim().slice(0, 24)
        : undefined,
    inactivityMonths: inact === 3 || inact === 6 || inact === 24 ? inact : 12,
    autoDownloadMedia: dl === 'always' || dl === 'never' ? dl : 'wifi',
    notificationPreview: bool(d.notificationPreview, true),
    notifQuickMode: nq === 'communication' || nq === 'none' ? nq : 'all',
    notifCalls: bool(d.notifCalls, true),
    notifFriendMessages: bool(d.notifFriendMessages, true),
    notifGroupMessages: bool(d.notifGroupMessages, true),
    notifFriendsActivity: bool(d.notifFriendsActivity, true),
    notifVoiceClub: bool(d.notifVoiceClub, true),
    notifStory: bool(d.notifStory, true),
    notifServiceChannel: bool(d.notifServiceChannel, true),
    notifTrending: bool(d.notifTrending, true),
    showCallsTab: bool(d.showCallsTab, true),
    showVoiceClub: bool(d.showVoiceClub, true),
    showPlanet: bool(d.showPlanet, true),
    pressEnterToSend: bool(d.pressEnterToSend, false),
    peopleYouMayKnow: bool(d.peopleYouMayKnow, true),
    callerTune:
      typeof d.callerTune === 'string' && d.callerTune.trim()
        ? d.callerTune.trim().slice(0, 48)
        : 'Default imo Tone',
    autoSaveReceive: bool(d.autoSaveReceive, true),
    autoSaveSend: bool(d.autoSaveSend, false),
    multiDevice: bool(d.multiDevice, true),
    iBubbleEnabled: bool(d.iBubbleEnabled, true),
    soundEnabled: bool(d.soundEnabled, true),
    lastBackupAt: typeof d.lastBackupAt === 'number' ? d.lastBackupAt : undefined,
    lastTaskClaimDate:
      typeof d.lastTaskClaimDate === 'string' ? d.lastTaskClaimDate : undefined,
    updatedAt: typeof d.updatedAt === 'number' ? d.updatedAt : undefined,
  };
}

export function upsertSavedAccount(
  existing: SavedAccountEntry[],
  user: UserProfile,
  now = Date.now()
): SavedAccountEntry[] {
  const entry: SavedAccountEntry = {
    id: user.id,
    phone: user.phone,
    displayName: user.displayName,
    avatarColor: user.avatarColor,
    avatarUrl: user.avatarUrl,
    verified: user.verified !== false,
    lastUsedAt: now,
  };
  const next = existing.filter((item) => item.id !== user.id);
  next.unshift(entry);
  return next.sort((a, b) => b.lastUsedAt - a.lastUsedAt).slice(0, 15);
}

export function removeSavedAccount(
  existing: SavedAccountEntry[],
  userId: string
): SavedAccountEntry[] {
  return existing.filter((item) => item.id !== userId);
}

export function isValidPinCode(pin: string): boolean {
  return /^\d{4}$/.test(pin.trim());
}

export function isSafeMediaUrl(url?: string): boolean {
  if (!url) return false;
  return (
    /^\/api\/uploads\/[a-f0-9]{24}\.[a-z0-9]+$/i.test(url) ||
    /^https:\/\//i.test(url) ||
    /^http:\/\//i.test(url)
  );
}

export function extractMyFilesFromMessages(
  messages: ChatMessage[],
  myUid: string
): MyFileItem[] {
  const items: MyFileItem[] = [];
  for (const m of messages) {
    if (m.deletedForEveryone) continue;
    if (m.deletedFor && m.deletedFor[myUid] === true) continue;
    if (m.kind !== 'image' && m.kind !== 'voice' && m.kind !== 'file') continue;
    if (!m.mediaUrl || !isSafeMediaUrl(m.mediaUrl)) continue;
    const peerId = m.senderId === myUid ? m.receiverId : m.senderId;
    const defaultName =
      m.kind === 'image'
        ? 'Photo'
        : m.kind === 'voice'
          ? `Voice message (${m.mediaDuration || 0}s)`
          : 'Attachment';
    items.push({
      id: m.id,
      conversationId: m.conversationId,
      peerId,
      kind: m.kind,
      url: m.mediaUrl,
      fileName: m.fileName || defaultName,
      fileSize: m.fileSize,
      fileMime: m.fileMime,
      mediaDuration: m.mediaDuration,
      senderId: m.senderId,
      createdAt: m.createdAt,
    });
  }
  return items.sort((a, b) => b.createdAt - a.createdAt);
}

export function generateRoomCode6(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function computeAchievementTitle(diamonds = 0, filesCount = 0, roomsCount = 0): string {
  const score = diamonds + filesCount * 10 + roomsCount * 25;
  if (score >= 500) return 'Legend';
  if (score >= 250) return 'Champion';
  if (score >= 100) return 'Rising Star';
  if (score >= 30) return 'Explorer';
  return 'Apprentice';
}

export function buildAccountExportJson(params: {
  profile: UserProfile;
  settings: UserSettings;
  contactsCount: number;
  filesCount: number;
}): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'imo alpha',
      account: {
        id: params.profile.id,
        imoId: formatImoId(params.profile.id, params.profile.imoId),
        displayName: params.profile.displayName,
        phone: params.profile.phone,
        email: params.profile.email || '',
        about: params.profile.about,
        verified: Boolean(params.profile.verified),
        diamonds: params.profile.diamonds || 0,
        premiumActive: Boolean(params.profile.premiumActive),
        createdAt: new Date(params.profile.createdAt).toISOString(),
      },
      summary: {
        contactsCount: params.contactsCount,
        sharedFilesCount: params.filesCount,
      },
      preferences: {
        localeCode: params.settings.localeCode,
        darkModePref: params.settings.darkModePref,
        lastSeenVisibility: params.settings.lastSeenVisibility,
        readReceipts: params.settings.readReceipts,
        autoDownloadMedia: params.settings.autoDownloadMedia,
        inactivityMonths: params.settings.inactivityMonths,
        multiDevice: params.settings.multiDevice,
      },
    },
    null,
    2
  );
}
