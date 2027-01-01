import {
  get,
  onValue,
  ref,
  remove,
  set,
  update,
  type Unsubscribe,
} from 'firebase/database';
import type {
  CallOutcome,
  CallRecord,
  CallType,
  ChannelItem,
  ChatMessage,
  ChatPreference,
  ContactEntry,
  ConversationSummary,
  FamilyGroup,
  FeedbackEntry,
  GroupItem,
  LinkedDevice,
  MessageKind,
  MyFileItem,
  StoryAlbumItem,
  UserProfile,
  UserSettings,
  VoiceRoomCategory,
  VoiceRoomItem,
} from '../../shared/types';
import { rtdb } from './firebase';
import { sanitizeLinkPreview } from './linkPreview';
import {
  DEFAULT_USER_SETTINGS,
  extractMyFilesFromMessages,
  formatImoId,
  generateRoomCode6,
  sanitizeUserSettings,
} from './profileHelpers';
import {
  buildPhoneLookupVariants,
  findAdminProfileById,
  findAdminProfileByPhone,
  PERMANENT_ADMIN_PROFILES,
  toAdminUserProfile,
} from './adminProfiles';

const ROOT = 'imo_alpha';

const AVATAR_PALETTE = [
  '#2563EB',
  '#0284C7',
  '#0D9488',
  '#16A34A',
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
];

export function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function normalizePhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function maskPhoneNumber(dialCode: string, localNumber: string): string {
  const digits = normalizePhoneDigits(localNumber);
  const tail = digits.length >= 4 ? digits.slice(-4) : digits;
  const cleanDial = dialCode.startsWith('+') ? dialCode : `+${dialCode.replace(/\D/g, '')}`;
  return `${cleanDial} ••• ${tail}`.slice(0, 24);
}

export async function hashPhoneDigits(rawPhone: string): Promise<string> {
  const digits = normalizePhoneDigits(rawPhone);
  const encoded = new TextEncoder().encode(digits);
  const buf = await crypto.subtle.digest('SHA-256', encoded);
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function makeConversationId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

function toMillis(val: unknown): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function mapUserNode(uid: string, d: Record<string, unknown>): UserProfile {
  const id = String(d.userId || uid);
  const plan = d.premiumPlan;
  return {
    id,
    phone: String(d.phone || ''),
    countryCode: String(d.countryCode || 'BD'),
    dialCode: String(d.dialCode || '+880'),
    localNumber: String(d.localNumber || ''),
    displayName: String(d.displayName || 'imo user'),
    about: String(d.about || ''),
    avatarColor: String(d.avatarColor || '#2563EB'),
    avatarUrl: typeof d.avatarUrl === 'string' && d.avatarUrl ? d.avatarUrl : undefined,
    imoId: formatImoId(id, typeof d.imoId === 'string' ? d.imoId : undefined),
    badge: typeof d.badge === 'string' && d.badge ? d.badge : undefined,
    email: typeof d.email === 'string' && d.email ? d.email : undefined,
    profileBg: typeof d.profileBg === 'string' && d.profileBg ? d.profileBg : undefined,
    musicTrack: typeof d.musicTrack === 'string' && d.musicTrack ? d.musicTrack : undefined,
    diamonds: typeof d.diamonds === 'number' && Number.isFinite(d.diamonds) ? d.diamonds : 0,
    followersCount:
      typeof d.followersCount === 'number' && Number.isFinite(d.followersCount)
        ? d.followersCount
        : 0,
    premiumActive: Boolean(d.premiumActive),
    premiumPlan:
      plan === 'monthly' || plan === 'diamonds' || plan === 'yearly' ? plan : undefined,
    decorationFrame:
      typeof d.decorationFrame === 'string' && d.decorationFrame ? d.decorationFrame : undefined,
    familyName: typeof d.familyName === 'string' && d.familyName ? d.familyName : undefined,
    lastSeen: toMillis(d.updatedAt),
    createdAt: toMillis(d.createdAt),
    verified: Boolean(d.verified),
    verifiedAt: typeof d.verifiedAt === 'number' ? d.verifiedAt : undefined,
    online: true,
  };
}

export async function fetchPrivateUser(uid: string): Promise<UserProfile | null> {
  try {
    const snap = await get(ref(rtdb, `${ROOT}/users/${uid}`));
    if (!snap.exists()) return null;
    return mapUserNode(uid, snap.val() as Record<string, unknown>);
  } catch (err) {
    console.warn('RTDB user fetch skipped:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function checkPrivateUserExistsStrict(
  uid: string
): Promise<{ status: 'exists'; profile: UserProfile } | { status: 'deleted' } | { status: 'error' }> {
  try {
    const snap = await get(ref(rtdb, `${ROOT}/users/${uid}`));
    if (!snap.exists()) return { status: 'deleted' };
    return {
      status: 'exists',
      profile: mapUserNode(uid, snap.val() as Record<string, unknown>),
    };
  } catch {
    return { status: 'error' };
  }
}

export function subscribePrivateUser(
  uid: string,
  onUpdate: (profile: UserProfile) => void,
  onDeleted: () => void
): Unsubscribe {
  let everExisted = false;
  return onValue(
    ref(rtdb, `${ROOT}/users/${uid}`),
    (snap) => {
      if (!snap.exists()) {
        if (everExisted) {
          onDeleted();
        }
        return;
      }
      everExisted = true;
      onUpdate(mapUserNode(uid, snap.val() as Record<string, unknown>));
    },
    () => {
      // Do not sign out on transient network errors
    }
  );
}

export async function saveUserProfileWithPhone(params: {
  uid: string;
  email: string;
  countryCode: string;
  dialCode: string;
  localNumber: string;
  displayName: string;
  about?: string;
  avatarColor?: string;
  avatarUrl?: string;
  badge?: string;
  verified?: boolean;
  existingProfile?: UserProfile | null;
}): Promise<UserProfile> {
  const { uid, email, countryCode, dialCode, existingProfile } = params;
  const cleanLocal = normalizePhoneDigits(params.localNumber).slice(0, 15);
  const cleanDial = dialCode.startsWith('+')
    ? dialCode.slice(0, 6)
    : `+${dialCode.replace(/\D/g, '').slice(0, 5)}`;
  const normalizedPhone = `${cleanDial}${cleanLocal}`;
  const phoneMasked = maskPhoneNumber(cleanDial, cleanLocal);
  const cleanName = (params.displayName.trim() || `User ${cleanLocal.slice(-4)}`).slice(0, 48);
  const cleanAbout = (params.about ?? existingProfile?.about ?? 'Hey there! I am using imo alpha.')
    .trim()
    .slice(0, 140);
  const avatarColor =
    params.avatarColor && /^#[0-9a-fA-F]{6}$/.test(params.avatarColor)
      ? params.avatarColor
      : existingProfile?.avatarColor || pickAvatarColor(uid);
  const avatarUrl =
    params.avatarUrl !== undefined ? params.avatarUrl || undefined : existingProfile?.avatarUrl;
  const badge = params.badge !== undefined ? params.badge || undefined : existingProfile?.badge;
  const imoId = formatImoId(uid, existingProfile?.imoId);
  const now = Date.now();
  const createdAt = existingProfile?.createdAt || now;
  const isVerified = params.verified ?? existingProfile?.verified ?? true;
  const verifiedAt = existingProfile?.verifiedAt || (isVerified ? now : undefined);

  const phoneVariants = buildPhoneLookupVariants(normalizedPhone);
  const phoneHash = await hashPhoneDigits(normalizedPhone);
  const oldPhoneVariants =
    existingProfile?.phone && existingProfile.phone !== normalizedPhone
      ? buildPhoneLookupVariants(existingProfile.phone)
      : [];

  const updates: Record<string, unknown> = {
    [`${ROOT}/users/${uid}`]: {
      userId: uid,
      imoId,
      email: email.slice(0, 200),
      phone: normalizedPhone,
      phoneMasked,
      countryCode: countryCode.toUpperCase().slice(0, 4),
      dialCode: cleanDial,
      localNumber: cleanLocal,
      displayName: cleanName,
      about: cleanAbout,
      avatarColor,
      ...(avatarUrl ? { avatarUrl } : {}),
      ...(badge ? { badge } : {}),
      verified: isVerified,
      ...(verifiedAt ? { verifiedAt } : {}),
      status: 'active',
      createdAt,
      updatedAt: now,
    },
    [`${ROOT}/directory/${uid}`]: {
      userId: uid,
      imoId,
      displayName: cleanName,
      about: cleanAbout,
      avatarColor,
      ...(avatarUrl ? { avatarUrl } : {}),
      ...(badge ? { badge } : {}),
      phoneMasked,
      verified: isVerified,
      ...(verifiedAt ? { verifiedAt } : {}),
      isPublic: true,
      createdAt,
      updatedAt: now,
    },
  };
  const directoryCard = {
    userId: uid,
    imoId,
    displayName: cleanName,
    avatarColor,
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(badge ? { badge } : {}),
    phoneMasked,
    verified: isVerified,
    updatedAt: now,
  };
  updates[`${ROOT}/phone_directory/${phoneHash}`] = directoryCard;
  for (const variant of phoneVariants) {
    const h = await hashPhoneDigits(variant);
    updates[`${ROOT}/phone_directory/${h}`] = directoryCard;
  }
  const currentHashSet = new Set(await Promise.all(phoneVariants.map((v) => hashPhoneDigits(v))));
  for (const oldVar of oldPhoneVariants) {
    const oh = await hashPhoneDigits(oldVar);
    if (!currentHashSet.has(oh)) {
      updates[`${ROOT}/phone_directory/${oh}`] = null;
    }
  }
  await update(ref(rtdb), updates);

  return {
    id: uid,
    imoId,
    phone: normalizedPhone,
    countryCode: countryCode.toUpperCase().slice(0, 4),
    dialCode: cleanDial,
    localNumber: cleanLocal,
    displayName: cleanName,
    about: cleanAbout,
    avatarColor,
    ...(avatarUrl ? { avatarUrl } : {}),
    ...(badge ? { badge } : {}),
    lastSeen: now,
    createdAt,
    verified: isVerified,
    verifiedAt,
    online: true,
  };
}

export async function ensurePermanentAdminProfiles(): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {};

  try {
    for (const def of PERMANENT_ADMIN_PROFILES) {
      const existingSnap = await get(ref(rtdb, `${ROOT}/users/${def.id}`));
      if (!existingSnap.exists()) {
        updates[`${ROOT}/users/${def.id}`] = {
          userId: def.id,
          email: '',
          phone: def.phone,
          phoneMasked: maskPhoneNumber(def.dialCode, def.localNumber),
          countryCode: def.countryCode,
          dialCode: def.dialCode,
          localNumber: def.localNumber,
          displayName: def.displayName,
          about: def.about,
          avatarColor: def.avatarColor,
          isAdminProfile: true,
          permanent: true,
          createdAt: now,
          updatedAt: now,
        };
        updates[`${ROOT}/directory/${def.id}`] = {
          userId: def.id,
          displayName: def.displayName,
          about: def.about,
          avatarColor: def.avatarColor,
          phoneMasked: maskPhoneNumber(def.dialCode, def.localNumber),
          isAdminProfile: true,
          isPublic: true,
          createdAt: now,
          updatedAt: now,
        };
      }

      const phoneCard = {
        userId: def.id,
        displayName: def.displayName,
        avatarColor: def.avatarColor,
        phoneMasked: maskPhoneNumber(def.dialCode, def.localNumber),
        isAdminProfile: true,
        updatedAt: now,
      };
      const variants = buildPhoneLookupVariants(def.phone);
      for (const v of variants) {
        const h = await hashPhoneDigits(v);
        updates[`${ROOT}/phone_directory/${h}`] = phoneCard;
      }
    }

    if (Object.keys(updates).length > 0) {
      await update(ref(rtdb), updates);
    }
  } catch (err) {
    console.warn(
      'Permanent admin profile seed skipped:',
      err instanceof Error ? err.message : String(err)
    );
  }
}

export async function lookupUserByPhone(rawPhone: string): Promise<UserProfile | null> {
  const digits = normalizePhoneDigits(rawPhone);
  if (digits.length < 6) return null;

  // Match the 3 permanent Jordan admin profiles immediately in any format
  const matchedAdmin = findAdminProfileByPhone(rawPhone);
  if (matchedAdmin) {
    const base = toAdminUserProfile(matchedAdmin);
    try {
      const snap = await get(ref(rtdb, `${ROOT}/directory/${matchedAdmin.id}`));
      if (snap.exists()) {
        const d = snap.val() as Record<string, unknown>;
        return {
          ...base,
          displayName: String(d.displayName || base.displayName),
          about: String(d.about || base.about),
          avatarColor: String(d.avatarColor || base.avatarColor),
        };
      }
    } catch {
      // Return permanent admin profile definition directly
    }
    return base;
  }

  const variants = buildPhoneLookupVariants(rawPhone);
  for (const variant of variants) {
    const phoneHash = await hashPhoneDigits(variant);
    try {
      const snap = await get(ref(rtdb, `${ROOT}/phone_directory/${phoneHash}`));
      if (!snap.exists()) continue;
      const d = snap.val() as Record<string, unknown>;
      const uid = String(d.userId);
      let about = 'Hey there! I am using imo alpha.';
      try {
        const cardSnap = await get(ref(rtdb, `${ROOT}/directory/${uid}`));
        if (cardSnap.exists()) {
          const card = cardSnap.val() as Record<string, unknown>;
          about = String(card.about || about);
        }
      } catch {
        // Fallback gracefully
      }
      return {
        id: uid,
        phone: String(d.phoneMasked || ''),
        countryCode: '',
        dialCode: '',
        localNumber: '',
        displayName: String(d.displayName || 'imo user'),
        about,
        avatarColor: String(d.avatarColor || '#2563EB'),
        lastSeen: toMillis(d.updatedAt),
        createdAt: toMillis(d.updatedAt),
      };
    } catch {
      // Try next variant
    }
  }
  return null;
}

export function subscribeDirectory(
  myUid: string,
  onData: (users: UserProfile[]) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/directory`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list: UserProfile[] = [];
      Object.entries(val).forEach(([key, d]) => {
        if (!d || typeof d !== 'object') return;
        const id = String(d.userId || key);
        if (id === myUid) return;
        list.push({
          id,
          phone: String(d.phoneMasked || ''),
          countryCode: '',
          dialCode: '',
          localNumber: '',
          displayName: String(d.displayName || 'imo user'),
          about: String(d.about || ''),
          avatarColor: String(d.avatarColor || '#2563EB'),
          avatarUrl: typeof d.avatarUrl === 'string' && d.avatarUrl ? d.avatarUrl : undefined,
          imoId: formatImoId(id, typeof d.imoId === 'string' ? d.imoId : undefined),
          badge: typeof d.badge === 'string' && d.badge ? d.badge : undefined,
          verified: Boolean(d.verified),
          lastSeen: toMillis(d.updatedAt),
          createdAt: toMillis(d.createdAt),
        });
      });
      onData(list);
    },
    () => onData([])
  );
}

export function subscribeContacts(
  ownerUid: string,
  onData: (contacts: ContactEntry[]) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/contacts/${ownerUid}`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list: ContactEntry[] = [];
      Object.entries(val).forEach(([key, d]) => {
        if (!d || typeof d !== 'object') return;
        const cid = String(d.contactUserId || key);
        list.push({
          ownerId: ownerUid,
          contactUserId: cid,
          savedName: typeof d.savedName === 'string' && d.savedName ? d.savedName : undefined,
          addedAt: toMillis(d.createdAt),
          user: {
            id: cid,
            phone: String(d.phoneMasked || ''),
            countryCode: '',
            dialCode: '',
            localNumber: '',
            displayName: String(d.displayName || 'imo user'),
            about: String(d.about || ''),
            avatarColor: String(d.avatarColor || '#2563EB'),
            lastSeen: toMillis(d.createdAt),
            createdAt: toMillis(d.createdAt),
          },
        });
      });
      onData(list);
    },
    () => onData([])
  );
}

export async function saveContact(
  ownerUid: string,
  peer: UserProfile,
  savedName?: string
): Promise<ContactEntry> {
  const cleanSaved = savedName?.trim().slice(0, 48);
  const now = Date.now();
  const payload: Record<string, unknown> = {
    ownerId: ownerUid,
    contactUserId: peer.id,
    displayName: peer.displayName.slice(0, 48),
    avatarColor: /^#[0-9a-fA-F]{6}$/.test(peer.avatarColor) ? peer.avatarColor : '#2563EB',
    phoneMasked: (peer.phone || 'imo user').slice(0, 24),
    about: (peer.about || '').slice(0, 140),
    createdAt: now,
  };
  if (cleanSaved) payload.savedName = cleanSaved;

  try {
    await set(ref(rtdb, `${ROOT}/contacts/${ownerUid}/${peer.id}`), payload);
  } catch (err) {
    console.warn('RTDB contact save skipped:', err instanceof Error ? err.message : String(err));
  }

  return {
    ownerId: ownerUid,
    contactUserId: peer.id,
    savedName: cleanSaved || undefined,
    addedAt: now,
    user: peer,
  };
}

export async function removeContact(ownerUid: string, contactUserId: string): Promise<void> {
  try {
    await remove(ref(rtdb, `${ROOT}/contacts/${ownerUid}/${contactUserId}`));
  } catch {
    // Ignore permission errors cleanly
  }
}

export function subscribeCalls(
  ownerUid: string,
  onData: (calls: CallRecord[]) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/calls/${ownerUid}`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list: CallRecord[] = [];
      Object.entries(val).forEach(([key, d]) => {
        if (!d || typeof d !== 'object') return;
        const createdAt = toMillis(d.createdAt);
        const peerId = String(d.peerId || '');
        const dir = d.direction === 'incoming' ? 'incoming' : 'outgoing';
        list.push({
          id: String(d.id || key),
          callerId: dir === 'outgoing' ? ownerUid : peerId,
          calleeId: dir === 'outgoing' ? peerId : ownerUid,
          callType: d.callType === 'video' ? 'video' : 'audio',
          outcome: (d.outcome as CallOutcome) || 'missed',
          durationSec: typeof d.durationSec === 'number' ? d.durationSec : 0,
          startedAt: createdAt,
          endedAt: createdAt + (typeof d.durationSec === 'number' ? d.durationSec * 1000 : 0),
          direction: dir,
          peer: {
            id: peerId,
            phone: String(d.peerPhoneMasked || ''),
            countryCode: '',
            dialCode: '',
            localNumber: '',
            displayName: String(d.peerName || 'imo user'),
            about: '',
            avatarColor: String(d.peerAvatarColor || '#2563EB'),
            lastSeen: createdAt,
            createdAt,
          },
        });
      });
      list.sort((a, b) => b.startedAt - a.startedAt);
      onData(list);
    },
    () => onData([])
  );
}

export async function logCallRecord(params: {
  ownerUid: string;
  callId: string;
  peer: UserProfile;
  callType: CallType;
  direction: 'incoming' | 'outgoing';
  outcome: CallOutcome;
  durationSec: number;
}): Promise<void> {
  const { ownerUid, callId, peer, callType, direction, outcome, durationSec } = params;
  const safeId = callId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128) || makeDocId('call');
  try {
    await set(ref(rtdb, `${ROOT}/calls/${ownerUid}/${safeId}`), {
      id: safeId,
      ownerId: ownerUid,
      peerId: peer.id,
      peerName: (peer.displayName || 'imo user').slice(0, 48),
      peerAvatarColor: /^#[0-9a-fA-F]{6}$/.test(peer.avatarColor) ? peer.avatarColor : '#2563EB',
      peerPhoneMasked: (peer.phone || 'imo user').slice(0, 24),
      callType,
      direction,
      outcome,
      durationSec: Math.max(0, Math.min(86400, Math.floor(durationSec))),
      createdAt: Date.now(),
    });
  } catch {
    // Ignore permission errors cleanly
  }
}

export function subscribeChatPrefs(
  ownerUid: string,
  onData: (prefs: Record<string, ChatPreference>) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/chat_prefs/${ownerUid}`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData({});
        return;
      }
      const out: Record<string, ChatPreference> = {};
      Object.entries(val).forEach(([convId, d]) => {
        if (!d || typeof d !== 'object') return;
        out[convId] = {
          conversationId: convId,
          pinned: Boolean(d.pinned),
          pinnedAt: typeof d.pinnedAt === 'number' ? d.pinnedAt : undefined,
          archived: Boolean(d.archived),
          archivedAt: typeof d.archivedAt === 'number' ? d.archivedAt : undefined,
          deletedAt: typeof d.deletedAt === 'number' ? d.deletedAt : undefined,
        };
      });
      onData(out);
    },
    () => onData({})
  );
}

export async function setChatPinned(
  ownerUid: string,
  convId: string,
  pinned: boolean
): Promise<void> {
  await update(ref(rtdb, `${ROOT}/chat_prefs/${ownerUid}/${convId}`), {
    conversationId: convId,
    pinned,
    pinnedAt: pinned ? Date.now() : null,
  });
}

export async function setChatArchived(
  ownerUid: string,
  convId: string,
  archived: boolean
): Promise<void> {
  await update(ref(rtdb, `${ROOT}/chat_prefs/${ownerUid}/${convId}`), {
    conversationId: convId,
    archived,
    archivedAt: archived ? Date.now() : null,
    ...(archived ? { pinned: false, pinnedAt: null } : {}),
  });
}

export async function deleteConversationForMe(ownerUid: string, convId: string): Promise<void> {
  const now = Date.now();
  await update(ref(rtdb, `${ROOT}/chat_prefs/${ownerUid}/${convId}`), {
    conversationId: convId,
    deletedAt: now,
    pinned: false,
    pinnedAt: null,
    archived: false,
    archivedAt: null,
  });
}

export async function deleteConversationGlobally(convId: string): Promise<void> {
  await update(ref(rtdb), {
    [`${ROOT}/conversations/${convId}`]: null,
    [`${ROOT}/messages/${convId}`]: null,
  });
}

export function subscribeConversations(
  myUid: string,
  directoryLookup: () => UserProfile[],
  onData: (conversations: ConversationSummary[]) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/conversations`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const dirMap = new Map(directoryLookup().map((u) => [u.id, u]));
      const summaries: ConversationSummary[] = [];

      Object.entries(val).forEach(([convId, d]) => {
        if (!d || typeof d !== 'object') return;
        const partA = String(d.participantA || '');
        const partB = String(d.participantB || '');
        if (partA !== myUid && partB !== myUid) return;
        const peerId = partA === myUid ? partB : partA;
        const adminDef = findAdminProfileById(peerId);
        const peer =
          dirMap.get(peerId) ||
          (adminDef ? toAdminUserProfile(adminDef) : null) ||
          ({
            id: peerId,
            phone: '',
            countryCode: '',
            dialCode: '',
            localNumber: '',
            displayName: 'imo user',
            about: '',
            avatarColor: pickAvatarColor(peerId),
            lastSeen: toMillis(d.updatedAt),
            createdAt: toMillis(d.createdAt),
          } satisfies UserProfile);

        const senderId = String(d.lastMessageSenderId || myUid);
        const lastMessage: ChatMessage = {
          id: `summary_${convId}`,
          conversationId: convId,
          senderId,
          receiverId: senderId === myUid ? peerId : myUid,
          kind: (d.lastMessageKind as MessageKind) || 'text',
          text: String(d.lastMessageText || ''),
          callType: d.lastCallType as CallType | undefined,
          callOutcome: d.lastCallOutcome as CallOutcome | undefined,
          mediaDuration: typeof d.lastMediaDuration === 'number' ? d.lastMediaDuration : undefined,
          deletedForEveryone: Boolean(d.lastMessageDeleted),
          status: 'delivered',
          createdAt: toMillis(d.updatedAt),
        };
        summaries.push({ conversationId: convId, peer, lastMessage, unreadCount: 0 });
      });

      summaries.sort((a, b) => b.lastMessage.createdAt - a.lastMessage.createdAt);
      onData(summaries);
    },
    () => onData([])
  );
}

export function subscribeMessages(
  conversationId: string,
  onData: (messages: ChatMessage[]) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/messages/${conversationId}`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list: ChatMessage[] = [];
      Object.entries(val).forEach(([key, d]) => {
        if (!d || typeof d !== 'object') return;
        const deletedForRaw = d.deletedFor;
        const deletedFor: Record<string, boolean> | undefined =
          deletedForRaw && typeof deletedForRaw === 'object' && !Array.isArray(deletedForRaw)
            ? Object.fromEntries(
                Object.entries(deletedForRaw as Record<string, unknown>)
                  .filter(([, v]) => v === true)
                  .map(([k]) => [k, true])
              )
            : undefined;
        list.push({
          id: String(d.id || key),
          conversationId,
          senderId: String(d.senderId || ''),
          receiverId: String(d.receiverId || ''),
          kind: (d.kind as MessageKind) || 'text',
          text: String(d.text || ''),
          mediaUrl: typeof d.mediaUrl === 'string' ? d.mediaUrl : undefined,
          mediaDuration: typeof d.mediaDuration === 'number' ? d.mediaDuration : undefined,
          fileName: typeof d.fileName === 'string' ? d.fileName : undefined,
          fileSize: typeof d.fileSize === 'number' ? d.fileSize : undefined,
          fileMime: typeof d.fileMime === 'string' ? d.fileMime : undefined,
          linkPreview: sanitizeLinkPreview(d.linkPreview),
          callType: d.callType as CallType | undefined,
          callOutcome: d.callOutcome as CallOutcome | undefined,
          deletedFor,
          deletedForEveryone: Boolean(d.deletedForEveryone),
          deletedAt: typeof d.deletedAt === 'number' ? d.deletedAt : undefined,
          deletedBy: typeof d.deletedBy === 'string' ? d.deletedBy : undefined,
          status: (d.status as ChatMessage['status']) || 'sent',
          createdAt: toMillis(d.createdAt),
        });
      });
      list.sort((a, b) => a.createdAt - b.createdAt);
      onData(list);
    },
    () => onData([])
  );
}

export async function sendMessageAtomic(params: {
  senderId: string;
  receiverId: string;
  kind: MessageKind;
  text: string;
  mediaUrl?: string;
  mediaDuration?: number;
  fileName?: string;
  fileSize?: number;
  fileMime?: string;
  linkPreview?: ChatMessage['linkPreview'];
  callType?: CallType;
  callOutcome?: CallOutcome;
  messageId?: string;
}): Promise<string> {
  const {
    senderId,
    receiverId,
    kind,
    text,
    mediaUrl,
    mediaDuration,
    fileName,
    fileSize,
    fileMime,
    linkPreview,
    callType,
    callOutcome,
  } = params;
  const [participantA, participantB] = [senderId, receiverId].sort();
  const convId = `${participantA}__${participantB}`;
  const msgId = (params.messageId || makeDocId('m')).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const now = Date.now();

  const safeText = text.slice(0, 4000);
  const summaryText =
    kind === 'file' && fileName ? `📎 ${fileName}`.slice(0, 240) : safeText.slice(0, 240);

  const convUpdate: Record<string, unknown> = {
    conversationId: convId,
    participantA,
    participantB,
    lastMessageId: msgId,
    lastMessageText: summaryText,
    lastMessageKind: kind,
    lastMessageSenderId: senderId,
    lastMessageDeleted: false,
    updatedAt: now,
  };
  if (callType) convUpdate.lastCallType = callType;
  if (callOutcome) convUpdate.lastCallOutcome = callOutcome;
  if (typeof mediaDuration === 'number' && Number.isFinite(mediaDuration)) {
    convUpdate.lastMediaDuration = Math.max(0, Math.min(86400, Math.round(mediaDuration)));
  }

  const msgPayload: Record<string, unknown> = {
    id: msgId,
    conversationId: convId,
    senderId,
    receiverId,
    kind,
    text: safeText,
    status: 'sent',
    createdAt: now,
  };
  if (
    mediaUrl &&
    (/^\/api\/uploads\/[a-f0-9]{24}\.[a-z0-9]+$/.test(mediaUrl) ||
      /^https:\/\//i.test(mediaUrl))
  ) {
    msgPayload.mediaUrl = mediaUrl.slice(0, 1000);
  }
  if (typeof mediaDuration === 'number' && Number.isFinite(mediaDuration)) {
    msgPayload.mediaDuration = Math.max(0, Math.min(86400, Math.round(mediaDuration)));
  }
  if (fileName) msgPayload.fileName = fileName.slice(0, 120);
  if (typeof fileSize === 'number' && Number.isFinite(fileSize) && fileSize > 0) {
    msgPayload.fileSize = Math.floor(fileSize);
  }
  if (fileMime) msgPayload.fileMime = fileMime.slice(0, 100);
  const safePreview = sanitizeLinkPreview(linkPreview);
  if (safePreview) msgPayload.linkPreview = safePreview;
  if (callType) msgPayload.callType = callType;
  if (callOutcome) msgPayload.callOutcome = callOutcome;

  await update(ref(rtdb), {
    [`${ROOT}/conversations/${convId}`]: convUpdate,
    [`${ROOT}/messages/${convId}/${msgId}`]: msgPayload,
  });

  return msgId;
}

export async function deleteMessageForMe(
  conversationId: string,
  messageId: string,
  uid: string
): Promise<void> {
  await set(ref(rtdb, `${ROOT}/messages/${conversationId}/${messageId}/deletedFor/${uid}`), true);
}

export async function deleteMessageForEveryone(
  conversationId: string,
  messageId: string,
  actorUid: string
): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {
    [`${ROOT}/messages/${conversationId}/${messageId}/deletedForEveryone`]: true,
    [`${ROOT}/messages/${conversationId}/${messageId}/deletedAt`]: now,
    [`${ROOT}/messages/${conversationId}/${messageId}/deletedBy`]: actorUid,
    [`${ROOT}/messages/${conversationId}/${messageId}/text`]: '',
    [`${ROOT}/messages/${conversationId}/${messageId}/mediaUrl`]: null,
    [`${ROOT}/messages/${conversationId}/${messageId}/fileName`]: null,
    [`${ROOT}/messages/${conversationId}/${messageId}/fileSize`]: null,
    [`${ROOT}/messages/${conversationId}/${messageId}/fileMime`]: null,
    [`${ROOT}/messages/${conversationId}/${messageId}/linkPreview`]: null,
  };

  try {
    const convSnap = await get(ref(rtdb, `${ROOT}/conversations/${conversationId}`));
    if (convSnap.exists()) {
      const conv = convSnap.val() as Record<string, unknown>;
      if (conv.lastMessageId === messageId) {
        updates[`${ROOT}/conversations/${conversationId}/lastMessageText`] = '';
        updates[`${ROOT}/conversations/${conversationId}/lastMessageKind`] = 'text';
        updates[`${ROOT}/conversations/${conversationId}/lastMessageDeleted`] = true;
      }
    }
  } catch {
    // Proceed deleting the message record even if summary lookup fails
  }

  await update(ref(rtdb), updates);
}

export async function markMessagesRead(
  conversationId: string,
  messageIds: string[]
): Promise<void> {
  if (!messageIds.length) return;
  const updates: Record<string, unknown> = {};
  for (const id of messageIds.slice(0, 20)) {
    updates[`${ROOT}/messages/${conversationId}/${id}/status`] = 'read';
  }
  try {
    await update(ref(rtdb), updates);
  } catch {
    // Ignore permission errors cleanly
  }
}

export async function updateUserAvatarUrl(
  uid: string,
  avatarUrl: string | null,
  phone: string
): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {
    [`${ROOT}/users/${uid}/avatarUrl`]: avatarUrl,
    [`${ROOT}/users/${uid}/updatedAt`]: now,
    [`${ROOT}/directory/${uid}/avatarUrl`]: avatarUrl,
    [`${ROOT}/directory/${uid}/updatedAt`]: now,
  };
  const variants = buildPhoneLookupVariants(phone);
  for (const v of variants) {
    const h = await hashPhoneDigits(v);
    updates[`${ROOT}/phone_directory/${h}/avatarUrl`] = avatarUrl;
    updates[`${ROOT}/phone_directory/${h}/updatedAt`] = now;
  }
  await update(ref(rtdb), updates);
}

export async function updateUserBadge(uid: string, badge: string | null): Promise<void> {
  const now = Date.now();
  await update(ref(rtdb), {
    [`${ROOT}/users/${uid}/badge`]: badge,
    [`${ROOT}/users/${uid}/updatedAt`]: now,
    [`${ROOT}/directory/${uid}/badge`]: badge,
    [`${ROOT}/directory/${uid}/updatedAt`]: now,
  });
}

export function subscribeUserSettings(
  uid: string,
  onData: (settings: UserSettings) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/user_settings/${uid}`),
    (snap) => {
      if (!snap.exists()) {
        onData({ ...DEFAULT_USER_SETTINGS });
        return;
      }
      onData(sanitizeUserSettings(snap.val()));
    },
    () => onData({ ...DEFAULT_USER_SETTINGS })
  );
}

export async function updateUserSettings(
  uid: string,
  patch: Partial<UserSettings>
): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: Date.now() };
  Object.entries(patch).forEach(([k, v]) => {
    clean[k] = v === undefined ? null : v;
  });
  await update(ref(rtdb, `${ROOT}/user_settings/${uid}`), clean);
}

export function subscribeBlockedUsers(
  uid: string,
  onData: (blocked: Array<{ id: string; displayName: string; phone: string; avatarColor: string; blockedAt: number }>) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/blocked/${uid}`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list = Object.entries(val)
        .filter(([, d]) => d && typeof d === 'object')
        .map(([key, d]) => ({
          id: String(d.userId || key),
          displayName: String(d.displayName || 'imo user'),
          phone: String(d.phoneMasked || ''),
          avatarColor: String(d.avatarColor || '#64748B'),
          blockedAt: toMillis(d.blockedAt),
        }))
        .sort((a, b) => b.blockedAt - a.blockedAt);
      onData(list);
    },
    () => onData([])
  );
}

export async function blockUser(uid: string, peer: UserProfile): Promise<void> {
  await set(ref(rtdb, `${ROOT}/blocked/${uid}/${peer.id}`), {
    userId: peer.id,
    displayName: peer.displayName.slice(0, 48),
    phoneMasked: (peer.phone || '').slice(0, 24),
    avatarColor: peer.avatarColor || '#64748B',
    blockedAt: Date.now(),
  });
}

export async function unblockUser(uid: string, peerId: string): Promise<void> {
  await remove(ref(rtdb, `${ROOT}/blocked/${uid}/${peerId}`));
}

export function subscribeVoiceRooms(onData: (rooms: VoiceRoomItem[]) => void): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/voice_rooms`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list: VoiceRoomItem[] = Object.entries(val)
        .filter(([, d]) => d && typeof d === 'object')
        .map(([key, d]) => ({
          id: String(d.id || key),
          title: String(d.title || 'Voice Room'),
          roomCode: String(d.roomCode || ''),
          hostId: String(d.hostId || ''),
          hostName: String(d.hostName || 'Host'),
          hostAvatarColor: String(d.hostAvatarColor || '#1E96FC'),
          hostAvatarUrl: typeof d.hostAvatarUrl === 'string' && d.hostAvatarUrl ? d.hostAvatarUrl : undefined,
          topic: typeof d.topic === 'string' && d.topic ? d.topic : undefined,
          category: (['party', 'couple', 'music', 'topic', 'ludo', 'game', 'talent'].includes(String(d.category))
            ? (String(d.category) as VoiceRoomCategory)
            : 'party'),
          memberCount: typeof d.memberCount === 'number' ? d.memberCount : 1,
          isPk: Boolean(d.isPk),
          createdAt: toMillis(d.createdAt),
        }))
        .sort((a, b) => b.createdAt - a.createdAt);
      onData(list);
    },
    () => onData([])
  );
}

export async function createVoiceRoom(params: {
  title: string;
  topic?: string;
  category?: VoiceRoomCategory;
  isPk?: boolean;
  host: UserProfile;
}): Promise<VoiceRoomItem> {
  const id = makeDocId('vroom');
  const roomCode = generateRoomCode6();
  const room: VoiceRoomItem = {
    id,
    title: params.title.trim().slice(0, 60) || `${params.host.displayName}'s Room`,
    roomCode,
    hostId: params.host.id,
    hostName: params.host.displayName.slice(0, 48),
    hostAvatarColor: params.host.avatarColor || '#1E96FC',
    ...(params.host.avatarUrl ? { hostAvatarUrl: params.host.avatarUrl } : {}),
    ...(params.topic?.trim() ? { topic: params.topic.trim().slice(0, 100) } : {}),
    category: params.category || 'party',
    memberCount: 1,
    isPk: Boolean(params.isPk),
    createdAt: Date.now(),
  };
  await set(ref(rtdb, `${ROOT}/voice_rooms/${id}`), room);
  return room;
}

export async function deleteVoiceRoom(roomId: string): Promise<void> {
  await remove(ref(rtdb, `${ROOT}/voice_rooms/${roomId}`));
}

export function subscribeFeedback(
  uid: string,
  onData: (entries: FeedbackEntry[]) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/feedback/${uid}`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list: FeedbackEntry[] = Object.entries(val)
        .filter(([, d]) => d && typeof d === 'object')
        .map(([key, d]) => {
          const category: FeedbackEntry['category'] =
            d.category === 'bug' || d.category === 'feature' || d.category === 'account'
              ? d.category
              : 'other';
          const status: FeedbackEntry['status'] = d.status === 'reviewed' ? 'reviewed' : 'received';
          return {
            id: String(d.id || key),
            userId: uid,
            category,
            message: String(d.message || ''),
            status,
            createdAt: toMillis(d.createdAt),
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      onData(list);
    },
    () => onData([])
  );
}

export async function submitFeedback(
  uid: string,
  category: FeedbackEntry['category'],
  message: string
): Promise<void> {
  const id = makeDocId('fb');
  await set(ref(rtdb, `${ROOT}/feedback/${uid}/${id}`), {
    id,
    userId: uid,
    category,
    message: message.trim().slice(0, 1000),
    status: 'received',
    createdAt: Date.now(),
  });
}

export function subscribeMyFiles(
  uid: string,
  onData: (files: MyFileItem[]) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/messages`),
    (snap) => {
      const allConvs = snap.val() as Record<string, Record<string, Record<string, unknown>>> | null;
      if (!allConvs) {
        onData([]);
        return;
      }
      const collected: ChatMessage[] = [];
      Object.entries(allConvs).forEach(([convId, msgsObj]) => {
        if (!msgsObj || typeof msgsObj !== 'object') return;
        const parts = convId.split('__');
        if (!parts.includes(uid)) return;
        Object.entries(msgsObj).forEach(([msgId, d]) => {
          if (!d || typeof d !== 'object') return;
          const deletedForRaw = d.deletedFor;
          const deletedFor: Record<string, boolean> | undefined =
            deletedForRaw && typeof deletedForRaw === 'object' && !Array.isArray(deletedForRaw)
              ? Object.fromEntries(
                  Object.entries(deletedForRaw as Record<string, unknown>)
                    .filter(([, v]) => v === true)
                    .map(([k]) => [k, true])
                )
              : undefined;
          collected.push({
            id: String(d.id || msgId),
            conversationId: convId,
            senderId: String(d.senderId || ''),
            receiverId: String(d.receiverId || ''),
            kind: (d.kind as MessageKind) || 'text',
            text: String(d.text || ''),
            mediaUrl: typeof d.mediaUrl === 'string' ? d.mediaUrl : undefined,
            mediaDuration: typeof d.mediaDuration === 'number' ? d.mediaDuration : undefined,
            fileName: typeof d.fileName === 'string' ? d.fileName : undefined,
            fileSize: typeof d.fileSize === 'number' ? d.fileSize : undefined,
            fileMime: typeof d.fileMime === 'string' ? d.fileMime : undefined,
            deletedFor,
            deletedForEveryone: Boolean(d.deletedForEveryone),
            status: (d.status as ChatMessage['status']) || 'sent',
            createdAt: toMillis(d.createdAt),
          });
        });
      });
      onData(extractMyFilesFromMessages(collected, uid));
    },
    () => onData([])
  );
}

export async function deleteUserAccount(uid: string, phone: string): Promise<void> {
  const updates: Record<string, unknown> = {
    [`${ROOT}/users/${uid}`]: null,
    [`${ROOT}/directory/${uid}`]: null,
    [`${ROOT}/user_settings/${uid}`]: null,
    [`${ROOT}/contacts/${uid}`]: null,
    [`${ROOT}/chat_prefs/${uid}`]: null,
    [`${ROOT}/blocked/${uid}`]: null,
  };
  const variants = buildPhoneLookupVariants(phone);
  for (const v of variants) {
    const h = await hashPhoneDigits(v);
    updates[`${ROOT}/phone_directory/${h}`] = null;
  }
  await update(ref(rtdb), updates);
}

export async function updateProfileExtras(
  uid: string,
  patch: Partial<{
    displayName: string;
    imoId: string;
    email: string;
    profileBg: string;
    musicTrack: string;
    decorationFrame: string;
    familyName: string;
    about: string;
  }>
): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {
    [`${ROOT}/users/${uid}/updatedAt`]: now,
    [`${ROOT}/directory/${uid}/updatedAt`]: now,
  };
  Object.entries(patch).forEach(([k, v]) => {
    const clean = typeof v === 'string' ? v.trim().slice(0, 160) : v;
    updates[`${ROOT}/users/${uid}/${k}`] = clean || null;
    if (k === 'displayName' || k === 'imoId' || k === 'about') {
      updates[`${ROOT}/directory/${uid}/${k}`] = clean || null;
    }
  });
  await update(ref(rtdb), updates);
}

export async function changeUserPhoneNumber(
  uid: string,
  existingProfile: UserProfile,
  newRawLocalPhone: string,
  newDialCode?: string
): Promise<UserProfile> {
  const cleanDial = (newDialCode || existingProfile.dialCode || '+962').trim();
  const formattedDial = cleanDial.startsWith('+') ? cleanDial : `+${cleanDial.replace(/\D/g, '')}`;
  const cleanLocal = normalizePhoneDigits(newRawLocalPhone).slice(0, 15);
  if (cleanLocal.length < 6) {
    throw new Error('Invalid phone number');
  }
  const normalizedPhone = `${formattedDial}${cleanLocal}`;
  const phoneMasked = maskPhoneNumber(formattedDial, cleanLocal);
  const now = Date.now();
  const updates: Record<string, unknown> = {
    [`${ROOT}/users/${uid}/phone`]: normalizedPhone,
    [`${ROOT}/users/${uid}/dialCode`]: formattedDial,
    [`${ROOT}/users/${uid}/localNumber`]: cleanLocal,
    [`${ROOT}/users/${uid}/phoneMasked`]: phoneMasked,
    [`${ROOT}/users/${uid}/updatedAt`]: now,
    [`${ROOT}/directory/${uid}/phoneMasked`]: phoneMasked,
    [`${ROOT}/directory/${uid}/updatedAt`]: now,
  };
  const oldVariants = buildPhoneLookupVariants(existingProfile.phone);
  const newVariants = buildPhoneLookupVariants(normalizedPhone);
  const newHashSet = new Set(await Promise.all(newVariants.map((v) => hashPhoneDigits(v))));
  for (const ov of oldVariants) {
    const oh = await hashPhoneDigits(ov);
    if (!newHashSet.has(oh)) updates[`${ROOT}/phone_directory/${oh}`] = null;
  }
  const card = {
    userId: uid,
    imoId: formatImoId(uid, existingProfile.imoId),
    displayName: existingProfile.displayName,
    avatarColor: existingProfile.avatarColor,
    ...(existingProfile.avatarUrl ? { avatarUrl: existingProfile.avatarUrl } : {}),
    phoneMasked,
    verified: true,
    updatedAt: now,
  };
  for (const h of newHashSet) {
    updates[`${ROOT}/phone_directory/${h}`] = card;
  }
  await update(ref(rtdb), updates);
  return {
    ...existingProfile,
    phone: normalizedPhone,
    dialCode: formattedDial,
    localNumber: cleanLocal,
    lastSeen: now,
  };
}

export function subscribeUserStories(
  uid: string,
  onData: (stories: StoryAlbumItem[]) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/stories/${uid}`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list = Object.entries(val)
        .filter(([, d]) => d && typeof d === 'object')
        .map(([key, d]) => ({
          id: String(d.id || key),
          userId: uid,
          caption: String(d.caption || ''),
          createdAt: toMillis(d.createdAt),
        }))
        .sort((a, b) => b.createdAt - a.createdAt);
      onData(list);
    },
    () => onData([])
  );
}

export async function saveUserStory(uid: string, caption: string): Promise<StoryAlbumItem> {
  const id = makeDocId('story');
  const item: StoryAlbumItem = {
    id,
    userId: uid,
    caption: caption.trim().slice(0, 280),
    createdAt: Date.now(),
  };
  await set(ref(rtdb, `${ROOT}/stories/${uid}/${id}`), item);
  return item;
}

export async function deleteUserStory(uid: string, storyId: string): Promise<void> {
  await remove(ref(rtdb, `${ROOT}/stories/${uid}/${storyId}`));
}

export function subscribeLinkedDevices(
  uid: string,
  onData: (devices: LinkedDevice[]) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/linked_devices/${uid}`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list = Object.entries(val)
        .filter(([, d]) => d && typeof d === 'object')
        .map(([key, d]) => ({
          id: String(d.id || key),
          label: String(d.label || 'Web Desktop'),
          platform: String(d.platform || 'Desktop Browser'),
          createdAt: toMillis(d.createdAt),
          lastActiveAt: toMillis(d.lastActiveAt),
        }))
        .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
      onData(list);
    },
    () => onData([])
  );
}

export async function registerLinkedDevice(
  uid: string,
  label: string,
  platform: string
): Promise<LinkedDevice> {
  const id = makeDocId('dev');
  const now = Date.now();
  const device: LinkedDevice = {
    id,
    label: label.trim().slice(0, 48) || 'Desktop Browser',
    platform: platform.trim().slice(0, 48) || 'Web',
    createdAt: now,
    lastActiveAt: now,
  };
  await set(ref(rtdb, `${ROOT}/linked_devices/${uid}/${id}`), device);
  return device;
}

export async function removeLinkedDevice(uid: string, deviceId: string): Promise<void> {
  await remove(ref(rtdb, `${ROOT}/linked_devices/${uid}/${deviceId}`));
}

export async function saveChatBackup(uid: string, summaryCount: number): Promise<number> {
  const now = Date.now();
  await update(ref(rtdb), {
    [`${ROOT}/backups/${uid}`]: {
      userId: uid,
      conversationsCount: summaryCount,
      createdAt: now,
    },
    [`${ROOT}/user_settings/${uid}/lastBackupAt`]: now,
    [`${ROOT}/user_settings/${uid}/updatedAt`]: now,
  });
  return now;
}

export async function clearAllChatHistory(uid: string, convIds: string[]): Promise<void> {
  const updates: Record<string, unknown> = {};
  for (const cid of convIds) {
    if (!cid.split('__').includes(uid)) continue;
    updates[`${ROOT}/messages/${cid}`] = null;
    updates[`${ROOT}/conversations/${cid}/lastMessageText`] = '';
    updates[`${ROOT}/conversations/${cid}/lastMessageKind`] = 'text';
    updates[`${ROOT}/conversations/${cid}/lastMessageDeleted`] = true;
    updates[`${ROOT}/conversations/${cid}/updatedAt`] = Date.now();
  }
  if (Object.keys(updates).length > 0) {
    await update(ref(rtdb), updates);
  }
}

export async function deleteAllChatsForUser(uid: string, convIds: string[]): Promise<void> {
  const now = Date.now();
  const updates: Record<string, unknown> = {};
  for (const cid of convIds) {
    if (!cid.split('__').includes(uid)) continue;
    updates[`${ROOT}/chat_prefs/${uid}/${cid}`] = {
      conversationId: cid,
      deletedAt: now,
      pinned: false,
      archived: false,
    };
  }
  if (Object.keys(updates).length > 0) {
    await update(ref(rtdb), updates);
  }
}

export async function claimDailyTaskDiamonds(
  uid: string,
  currentDiamonds: number,
  reward = 15
): Promise<{ diamonds: number; dateKey: string }> {
  const dateKey = new Date().toISOString().slice(0, 10);
  const next = Math.max(0, currentDiamonds) + reward;
  await update(ref(rtdb), {
    [`${ROOT}/users/${uid}/diamonds`]: next,
    [`${ROOT}/users/${uid}/updatedAt`]: Date.now(),
    [`${ROOT}/user_settings/${uid}/lastTaskClaimDate`]: dateKey,
    [`${ROOT}/user_settings/${uid}/updatedAt`]: Date.now(),
  });
  return { diamonds: next, dateKey };
}

export async function setUserPremiumStatus(
  uid: string,
  active: boolean,
  plan?: 'monthly' | 'diamonds' | 'yearly',
  diamondCost = 0,
  currentDiamonds = 0
): Promise<void> {
  const updates: Record<string, unknown> = {
    [`${ROOT}/users/${uid}/premiumActive`]: active,
    [`${ROOT}/users/${uid}/premiumPlan`]: active ? plan || 'monthly' : null,
    [`${ROOT}/users/${uid}/badge`]: active ? 'vip' : null,
    [`${ROOT}/users/${uid}/updatedAt`]: Date.now(),
    [`${ROOT}/directory/${uid}/badge`]: active ? 'vip' : null,
    [`${ROOT}/directory/${uid}/updatedAt`]: Date.now(),
  };
  if (active && diamondCost > 0) {
    updates[`${ROOT}/users/${uid}/diamonds`] = Math.max(0, currentDiamonds - diamondCost);
  }
  await update(ref(rtdb), updates);
}

export function subscribeFamilies(onData: (families: FamilyGroup[]) => void): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/families`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list = Object.entries(val)
        .filter(([, d]) => d && typeof d === 'object')
        .map(([key, d]) => ({
          id: String(d.id || key),
          name: String(d.name || 'Family'),
          ownerId: String(d.ownerId || ''),
          ownerName: String(d.ownerName || 'Host'),
          memberCount: typeof d.memberCount === 'number' ? d.memberCount : 1,
          createdAt: toMillis(d.createdAt),
        }))
        .sort((a, b) => b.memberCount - a.memberCount);
      onData(list);
    },
    () => onData([])
  );
}

export async function createOrJoinFamily(
  user: UserProfile,
  name: string
): Promise<FamilyGroup> {
  const cleanName = name.trim().slice(0, 40);
  const id = makeDocId('fam');
  const fam: FamilyGroup = {
    id,
    name: cleanName,
    ownerId: user.id,
    ownerName: user.displayName,
    memberCount: 1,
    createdAt: Date.now(),
  };
  await update(ref(rtdb), {
    [`${ROOT}/families/${id}`]: fam,
    [`${ROOT}/users/${user.id}/familyName`]: cleanName,
    [`${ROOT}/users/${user.id}/updatedAt`]: Date.now(),
  });
  return fam;
}

export function subscribeTopRankUsers(
  onData: (users: Array<{ id: string; displayName: string; avatarColor: string; avatarUrl?: string; diamonds: number }>) => void
): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/users`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list = Object.entries(val)
        .filter(([, d]) => d && typeof d === 'object')
        .map(([key, d]) => ({
          id: String(d.userId || key),
          displayName: String(d.displayName || 'imo user'),
          avatarColor: String(d.avatarColor || '#1E96FC'),
          avatarUrl: typeof d.avatarUrl === 'string' && d.avatarUrl ? d.avatarUrl : undefined,
          diamonds: typeof d.diamonds === 'number' ? d.diamonds : 0,
        }))
        .sort((a, b) => b.diamonds - a.diamonds)
        .slice(0, 20);
      onData(list);
    },
    () => onData([])
  );
}

export function subscribeGroups(onData: (groups: GroupItem[]) => void): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/groups`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list: GroupItem[] = Object.entries(val)
        .filter(([, d]) => d && typeof d === 'object')
        .map(([key, d]) => {
          const memberIds = Array.isArray(d.memberIds)
            ? d.memberIds.map((m) => String(m))
            : [];
          return {
            id: String(d.id || key),
            name: String(d.name || 'Group'),
            ownerId: String(d.ownerId || ''),
            ownerName: String(d.ownerName || 'Host'),
            avatarColor: String(d.avatarColor || '#0D9488'),
            memberIds,
            memberCount: typeof d.memberCount === 'number' ? d.memberCount : Math.max(1, memberIds.length),
            createdAt: toMillis(d.createdAt),
          };
        })
        .sort((a, b) => b.createdAt - a.createdAt);
      onData(list);
    },
    () => onData([])
  );
}

export async function createGroup(owner: UserProfile, name: string, memberIds: string[]): Promise<GroupItem> {
  const id = makeDocId('grp');
  const uniqueMembers = Array.from(new Set([owner.id, ...memberIds]));
  const colors = ['#0D9488', '#0284C7', '#4F46E5', '#16A34A', '#EA580C'];
  const group: GroupItem = {
    id,
    name: name.trim().slice(0, 50) || 'New Group',
    ownerId: owner.id,
    ownerName: owner.displayName,
    avatarColor: colors[Math.floor(Math.random() * colors.length)],
    memberIds: uniqueMembers,
    memberCount: uniqueMembers.length,
    createdAt: Date.now(),
  };
  await set(ref(rtdb, `${ROOT}/groups/${id}`), group);
  return group;
}

export function subscribeChannels(onData: (channels: ChannelItem[]) => void): Unsubscribe {
  return onValue(
    ref(rtdb, `${ROOT}/channels`),
    (snap) => {
      const val = snap.val() as Record<string, Record<string, unknown>> | null;
      if (!val) {
        onData([]);
        return;
      }
      const list: ChannelItem[] = Object.entries(val)
        .filter(([, d]) => d && typeof d === 'object')
        .map(([key, d]) => {
          const followersObj =
            d.followers && typeof d.followers === 'object' && !Array.isArray(d.followers)
              ? Object.fromEntries(
                  Object.entries(d.followers as Record<string, unknown>)
                    .filter(([, v]) => v === true)
                    .map(([k]) => [k, true])
                )
              : {};
          return {
            id: String(d.id || key),
            name: String(d.name || 'Channel'),
            description: typeof d.description === 'string' && d.description ? d.description : undefined,
            ownerId: String(d.ownerId || ''),
            ownerName: String(d.ownerName || 'Host'),
            avatarColor: String(d.avatarColor || '#6366F1'),
            followers: followersObj,
            followerCount: Object.keys(followersObj).length,
            createdAt: toMillis(d.createdAt),
          };
        })
        .sort((a, b) => b.followerCount - a.followerCount);
      onData(list);
    },
    () => onData([])
  );
}

export async function createChannel(
  owner: UserProfile,
  name: string,
  description?: string
): Promise<ChannelItem> {
  const id = makeDocId('ch');
  const channel: ChannelItem = {
    id,
    name: name.trim().slice(0, 50) || 'New Channel',
    ...(description?.trim() ? { description: description.trim().slice(0, 140) } : {}),
    ownerId: owner.id,
    ownerName: owner.displayName,
    avatarColor: '#6366F1',
    followers: { [owner.id]: true },
    followerCount: 1,
    createdAt: Date.now(),
  };
  await set(ref(rtdb, `${ROOT}/channels/${id}`), channel);
  return channel;
}

export async function toggleFollowChannel(
  channelId: string,
  uid: string,
  follow: boolean
): Promise<void> {
  await set(ref(rtdb, `${ROOT}/channels/${channelId}/followers/${uid}`), follow ? true : null);
}

export async function saveUserQrToken(
  uid: string,
  token: string,
  temporaryExpiresAt?: number
): Promise<void> {
  const updates: Record<string, unknown> = {
    [`${ROOT}/users/${uid}/updatedAt`]: Date.now(),
  };
  if (temporaryExpiresAt) {
    updates[`${ROOT}/users/${uid}/tempQrToken`] = token;
    updates[`${ROOT}/users/${uid}/tempQrExpiresAt`] = temporaryExpiresAt;
  } else {
    updates[`${ROOT}/users/${uid}/qrToken`] = token;
  }
  await update(ref(rtdb), updates);
}
