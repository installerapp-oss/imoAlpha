import crypto from 'crypto';
import dns from 'dns/promises';
import fs from 'fs';
import http from 'http';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import type {
  BootstrapPayload,
  CallOutcome,
  CallRecord,
  CallType,
  ChatMessage,
  ClientWsMessage,
  ContactEntry,
  ConversationSummary,
  ServerWsMessage,
  UserProfile,
} from './shared/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

const DATA_DIR = path.resolve(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

interface StoredContact {
  ownerId: string;
  contactUserId: string;
  savedName?: string;
  addedAt: number;
}

interface StoreShape {
  users: Record<string, UserProfile>;
  contacts: StoredContact[];
  messages: ChatMessage[];
  calls: CallRecord[];
}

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

function loadStore(): StoreShape {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreShape>;
      return {
        users: parsed.users && typeof parsed.users === 'object' ? parsed.users : {},
        contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        calls: Array.isArray(parsed.calls) ? parsed.calls : [],
      };
    }
  } catch (err) {
    console.error('Failed to read store.json, starting fresh:', err);
  }
  return { users: {}, contacts: [], messages: [], calls: [] };
}

const store: StoreShape = loadStore();
let saveTimer: NodeJS.Timeout | null = null;

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const tmp = `${STORE_PATH}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(store), 'utf8');
      fs.renameSync(tmp, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist store.json:', err);
    }
  }, 150);
}

function normalizePhone(raw: string): string {
  const trimmed = raw.trim();
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : `+${digits}`;
}

function makeConversationId(userA: string, userB: string): string {
  return [userA, userB].sort().join('__');
}

function findUserByPhone(phone: string): UserProfile | undefined {
  const target = normalizePhone(phone);
  const targetDigits = target.replace(/\D/g, '');
  if (!targetDigits) return undefined;
  return Object.values(store.users).find((u) => {
    const uDigits = u.phone.replace(/\D/g, '');
    return uDigits === targetDigits || u.localNumber === targetDigits;
  });
}

function pickAvatarColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

// Active WebSocket connections per userId (multi-tab friendly)
const socketsByUser = new Map<string, Set<WebSocket>>();
const wsToUserId = new Map<WebSocket, string>();

// Pending call sessions to record accurate call outcomes & durations
interface ActiveCallMeta {
  callId: string;
  callerId: string;
  calleeId: string;
  callType: CallType;
  startedAt: number;
  connectedAt?: number;
  roomCode?: string;
}
const activeCalls = new Map<string, ActiveCallMeta>();

// Instant shareable call rooms
interface WaitingRoom {
  roomCode: string;
  hostUserId: string;
  callType: CallType;
  createdAt: number;
}
const waitingRooms = new Map<string, WaitingRoom>();

function isOnline(userId: string): boolean {
  const set = socketsByUser.get(userId);
  return Boolean(set && set.size > 0);
}

function getOnlineUserIds(): string[] {
  return Array.from(socketsByUser.entries())
    .filter(([, set]) => set.size > 0)
    .map(([uid]) => uid);
}

function withPresence(user: UserProfile): UserProfile {
  return {
    ...user,
    online: isOnline(user.id),
  };
}

function sendToUser(userId: string, payload: ServerWsMessage) {
  const set = socketsByUser.get(userId);
  if (!set) return;
  const encoded = JSON.stringify(payload);
  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(encoded);
    }
  }
}

function broadcast(payload: ServerWsMessage, excludeUserId?: string) {
  const encoded = JSON.stringify(payload);
  for (const [uid, set] of socketsByUser.entries()) {
    if (excludeUserId && uid === excludeUserId) continue;
    for (const ws of set) {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(encoded);
      }
    }
  }
}

function persistCallOutcome(
  meta: ActiveCallMeta,
  outcome: CallOutcome,
  durationSec = 0
): CallRecord {
  const now = Date.now();
  const safeDuration = Math.max(0, Math.floor(durationSec));
  const record: CallRecord = {
    id: meta.callId,
    callerId: meta.callerId,
    calleeId: meta.calleeId,
    callType: meta.callType,
    outcome,
    durationSec: safeDuration,
    startedAt: meta.startedAt,
    endedAt: now,
  };
  const existsIdx = store.calls.findIndex((c) => c.id === record.id);
  if (existsIdx >= 0) {
    store.calls[existsIdx] = record;
  } else {
    store.calls.push(record);
    if (store.calls.length > 500) {
      store.calls = store.calls.slice(-500);
    }
  }

  // Also append a compact call_event message into the chat history
  const conversationId = makeConversationId(meta.callerId, meta.calleeId);
  const callEventMsg: ChatMessage = {
    id: `call_msg_${meta.callId}`,
    conversationId,
    senderId: meta.callerId,
    receiverId: meta.calleeId,
    kind: 'call_event',
    text: outcome === 'answered' ? `${meta.callType} call` : outcome,
    callType: meta.callType,
    callOutcome: outcome,
    mediaDuration: safeDuration,
    status: 'read',
    createdAt: now,
  };
  if (!store.messages.some((m) => m.id === callEventMsg.id)) {
    store.messages.push(callEventMsg);
  }

  scheduleSave();

  const caller = store.users[meta.callerId];
  const callee = store.users[meta.calleeId];

  if (caller && callee) {
    sendToUser(meta.callerId, {
      type: 'call:log',
      record: { ...record, direction: 'outgoing', peer: withPresence(callee) },
    });
    sendToUser(meta.calleeId, {
      type: 'call:log',
      record: { ...record, direction: 'incoming', peer: withPresence(caller) },
    });
    sendToUser(meta.callerId, {
      type: 'message:new',
      message: callEventMsg,
      sender: withPresence(caller),
    });
    sendToUser(meta.calleeId, {
      type: 'message:new',
      message: callEventMsg,
      sender: withPresence(caller),
    });
  }

  return record;
}

function buildBootstrap(userId: string): BootstrapPayload | null {
  const me = store.users[userId];
  if (!me) return null;

  const contacts: ContactEntry[] = store.contacts
    .filter((c) => c.ownerId === userId && store.users[c.contactUserId])
    .map((c) => ({
      ownerId: c.ownerId,
      contactUserId: c.contactUserId,
      savedName: c.savedName,
      addedAt: c.addedAt,
      user: withPresence(store.users[c.contactUserId]),
    }))
    .sort((a, b) => {
      const onlineDiff = Number(Boolean(b.user.online)) - Number(Boolean(a.user.online));
      if (onlineDiff !== 0) return onlineDiff;
      return (b.savedName || b.user.displayName).localeCompare(a.savedName || a.user.displayName) * -1;
    });

  // Group conversations by peer
  const convMap = new Map<string, { lastMessage: ChatMessage; unreadCount: number }>();
  for (const msg of store.messages) {
    if (msg.senderId !== userId && msg.receiverId !== userId) continue;
    const peerId = msg.senderId === userId ? msg.receiverId : msg.senderId;
    if (!store.users[peerId]) continue;
    const existing = convMap.get(peerId);
    const isUnread = msg.receiverId === userId && msg.kind !== 'call_event' && msg.status !== 'read';
    if (!existing) {
      convMap.set(peerId, { lastMessage: msg, unreadCount: isUnread ? 1 : 0 });
    } else {
      if (msg.createdAt >= existing.lastMessage.createdAt) {
        existing.lastMessage = msg;
      }
      if (isUnread) {
        existing.unreadCount += 1;
      }
    }
  }

  const conversations: ConversationSummary[] = Array.from(convMap.entries())
    .map(([peerId, data]) => ({
      peer: withPresence(store.users[peerId]),
      lastMessage: data.lastMessage,
      unreadCount: data.unreadCount,
    }))
    .sort((a, b) => b.lastMessage.createdAt - a.lastMessage.createdAt);

  const calls: CallRecord[] = store.calls
    .filter((c) => c.callerId === userId || c.calleeId === userId)
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, 100)
    .map((c) => {
      const isOut = c.callerId === userId;
      const peerId = isOut ? c.calleeId : c.callerId;
      const peer = store.users[peerId];
      return {
        ...c,
        direction: isOut ? 'outgoing' : 'incoming',
        peer: peer ? withPresence(peer) : undefined,
      };
    });

  const directoryUsers: UserProfile[] = Object.values(store.users)
    .filter((u) => u.id !== userId)
    .sort((a, b) => {
      const o = Number(isOnline(b.id)) - Number(isOnline(a.id));
      if (o !== 0) return o;
      return b.lastSeen - a.lastSeen;
    })
    .slice(0, 50)
    .map(withPresence);

  return {
    me: withPresence(me),
    contacts,
    conversations,
    calls,
    directoryUsers,
    onlineUserIds: getOnlineUserIds(),
  };
}

// Express App
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '36mb' }));

// Health endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, onlineUsers: getOnlineUserIds().length });
});

// Register or sign in with phone number
app.post('/api/auth/register', (req, res) => {
  const { phone, countryCode, dialCode, localNumber, displayName, syncContacts } = req.body ?? {};
  const normalized = normalizePhone(String(phone || `${dialCode || ''}${localNumber || ''}`));
  const digits = normalized.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 15) {
    res.status(400).json({ error: 'Please enter a valid phone number (6-15 digits).' });
    return;
  }

  let user = findUserByPhone(normalized);
  const now = Date.now();
  const cleanName = String(displayName || '').trim().slice(0, 48);

  if (user) {
    if (cleanName) {
      user.displayName = cleanName;
    }
    user.lastSeen = now;
    scheduleSave();
  } else {
    const id = `u_${crypto.randomBytes(6).toString('hex')}`;
    const cleanLocal = String(localNumber || digits).replace(/\D/g, '').slice(0, 15);
    const cleanDial = String(dialCode || '').trim().slice(0, 6) || '+';
    user = {
      id,
      phone: normalized,
      countryCode: String(countryCode || 'SA').toUpperCase().slice(0, 4),
      dialCode: cleanDial,
      localNumber: cleanLocal,
      displayName: cleanName || `User ${cleanLocal.slice(-4)}`,
      about: 'Hey there! I am using imo alpha.',
      avatarColor: pickAvatarColor(normalized),
      lastSeen: now,
      createdAt: now,
    };
    store.users[id] = user;
    scheduleSave();
    broadcast({ type: 'user:registered', user: withPresence(user) }, id);
  }

  // If user opted in to sync contacts, connect with other active directory members optionally kept simple
  if (syncContacts === true && Object.keys(store.users).length > 1) {
    for (const other of Object.values(store.users)) {
      if (other.id === user.id) continue;
      const exists = store.contacts.some(
        (c) => c.ownerId === user!.id && c.contactUserId === other.id
      );
      if (!exists) {
        store.contacts.push({
          ownerId: user.id,
          contactUserId: other.id,
          addedAt: now,
        });
      }
    }
    scheduleSave();
  }

  res.json({ user: withPresence(user) });
});

app.get('/api/me', (req, res) => {
  const userId = String(req.query.userId || '');
  const user = store.users[userId];
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user: withPresence(user) });
});

app.patch('/api/me', (req, res) => {
  const { userId, displayName, about, avatarColor } = req.body ?? {};
  const user = store.users[String(userId || '')];
  if (!user) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  if (typeof displayName === 'string' && displayName.trim()) {
    user.displayName = displayName.trim().slice(0, 48);
  }
  if (typeof about === 'string') {
    user.about = about.trim().slice(0, 140);
  }
  if (typeof avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(avatarColor)) {
    user.avatarColor = avatarColor;
  }
  user.lastSeen = Date.now();
  scheduleSave();
  broadcast({ type: 'user:registered', user: withPresence(user) });
  res.json({ user: withPresence(user) });
});

app.get('/api/bootstrap', (req, res) => {
  const userId = String(req.query.userId || '');
  const payload = buildBootstrap(userId);
  if (!payload) {
    res.status(404).json({ error: 'Account not found. Please sign in with your phone number.' });
    return;
  }
  res.json(payload);
});

app.get('/api/users/search', (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const qDigits = q.replace(/\D/g, '');
  const me = String(req.query.me || '');

  const results = Object.values(store.users)
    .filter((u) => u.id !== me)
    .filter((u) => {
      if (!q) return true;
      const phoneDigits = u.phone.replace(/\D/g, '');
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.phone.toLowerCase().includes(q) ||
        (qDigits.length >= 2 && phoneDigits.includes(qDigits))
      );
    })
    .slice(0, 30)
    .map(withPresence);

  res.json({ users: results });
});

app.get('/api/users/by-phone', (req, res) => {
  const phone = String(req.query.phone || '');
  const found = findUserByPhone(phone);
  if (!found) {
    res.status(404).json({ error: 'No imo alpha user found for that phone number.' });
    return;
  }
  res.json({ user: withPresence(found) });
});

app.post('/api/contacts', (req, res) => {
  const { ownerId, phone, savedName, contactUserId } = req.body ?? {};
  const owner = store.users[String(ownerId || '')];
  if (!owner) {
    res.status(404).json({ error: 'Owner user not found' });
    return;
  }

  let target = contactUserId ? store.users[String(contactUserId)] : undefined;
  if (!target && phone) {
    target = findUserByPhone(String(phone));
  }
  if (!target) {
    res.status(404).json({ error: 'This number has not joined imo alpha yet.' });
    return;
  }
  if (target.id === owner.id) {
    res.status(400).json({ error: 'You cannot add your own number as a contact.' });
    return;
  }

  const existing = store.contacts.find(
    (c) => c.ownerId === owner.id && c.contactUserId === target!.id
  );
  if (existing) {
    if (typeof savedName === 'string' && savedName.trim()) {
      existing.savedName = savedName.trim().slice(0, 48);
    }
  } else {
    store.contacts.push({
      ownerId: owner.id,
      contactUserId: target.id,
      savedName: typeof savedName === 'string' && savedName.trim() ? savedName.trim().slice(0, 48) : undefined,
      addedAt: Date.now(),
    });
  }
  scheduleSave();

  const entry: ContactEntry = {
    ownerId: owner.id,
    contactUserId: target.id,
    savedName: existing?.savedName || (typeof savedName === 'string' ? savedName.trim().slice(0, 48) : undefined),
    addedAt: existing?.addedAt || Date.now(),
    user: withPresence(target),
  };

  res.json({ contact: entry });
});

app.delete('/api/contacts/:contactUserId', (req, res) => {
  const ownerId = String(req.query.ownerId || '');
  const contactUserId = req.params.contactUserId;
  store.contacts = store.contacts.filter(
    (c) => !(c.ownerId === ownerId && c.contactUserId === contactUserId)
  );
  scheduleSave();
  res.json({ ok: true });
});

app.get('/api/messages/:peerId', (req, res) => {
  const userId = String(req.query.userId || '');
  const peerId = req.params.peerId;
  if (!userId || !store.users[userId]) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  const conversationId = makeConversationId(userId, peerId);
  const messages = store.messages
    .filter((m) => m.conversationId === conversationId)
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(-200);
  res.json({ messages });
});

// Safe image, voice, video, APK, archive, and document upload endpoint
const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/bmp': '.bmp',
  'image/avif': '.avif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'audio/webm': '.webm',
  'audio/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/x-wav': '.wav',
  'audio/aac': '.aac',
  'audio/flac': '.flac',
  'audio/opus': '.opus',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'video/x-matroska': '.mkv',
  'video/x-msvideo': '.avi',
  'video/3gpp': '.3gp',
  'video/mp2t': '.ts',
  'application/pdf': '.pdf',
  'application/vnd.android.package-archive': '.apk',
  'text/plain': '.txt',
  'text/csv': '.csv',
  'text/markdown': '.md',
  'application/rtf': '.rtf',
  'application/epub+zip': '.epub',
  'application/zip': '.zip',
  'application/x-zip-compressed': '.zip',
  'application/vnd.rar': '.rar',
  'application/x-rar-compressed': '.rar',
  'application/x-7z-compressed': '.7z',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.ms-excel': '.xls',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': '.xlsx',
  'application/vnd.ms-powerpoint': '.ppt',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': '.pptx',
  'application/vnd.oasis.opendocument.text': '.odt',
  'application/vnd.oasis.opendocument.spreadsheet': '.ods',
  'application/vnd.oasis.opendocument.presentation': '.odp',
  'application/json': '.json',
  'application/xml': '.xml',
  'text/xml': '.xml',
};

const ALLOWED_EXT_FALLBACK: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.opus': 'audio/opus',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.3gp': 'video/3gpp',
  '.m4v': 'video/mp4',
  '.ts': 'video/mp2t',
  '.pdf': 'application/pdf',
  '.apk': 'application/vnd.android.package-archive',
  '.txt': 'text/plain',
  '.csv': 'text/csv',
  '.md': 'text/markdown',
  '.rtf': 'application/rtf',
  '.epub': 'application/epub+zip',
  '.zip': 'application/zip',
  '.rar': 'application/vnd.rar',
  '.7z': 'application/x-7z-compressed',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.odt': 'application/vnd.oasis.opendocument.text',
  '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
  '.odp': 'application/vnd.oasis.opendocument.presentation',
  '.json': 'application/json',
  '.xml': 'application/xml',
};

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

app.post('/api/upload', (req, res) => {
  const { dataUrl, fileName } = req.body ?? {};
  if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    res.status(400).json({ error: 'Invalid upload payload' });
    return;
  }
  const match = dataUrl.match(/^data:([a-zA-Z0-9/+.-]+)?(?:;[^,]*)?;base64,([A-Za-z0-9+/=]+)$/);
  if (!match) {
    res.status(400).json({ error: 'Unsupported media format' });
    return;
  }
  let mime = (match[1] || 'application/octet-stream').toLowerCase();
  let ext = ALLOWED_MIME_EXT[mime];

  // Android WebView / browsers frequently send empty or application/octet-stream MIME for .apk, .pdf, .doc, .zip
  if (!ext && (mime === 'application/octet-stream' || mime === 'application/x-www-form-urlencoded' || !match[1])) {
    const rawExt = typeof fileName === 'string' ? path.extname(fileName).toLowerCase() : '';
    const mappedMime = ALLOWED_EXT_FALLBACK[rawExt];
    if (mappedMime) {
      mime = mappedMime;
      ext = rawExt;
    }
  }

  if (!ext) {
    res.status(400).json({ error: `File type ${mime} is not permitted` });
    return;
  }
  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > MAX_UPLOAD_BYTES) {
    res.status(413).json({ error: 'File exceeds 25 MB limit for inline upload. Use stream upload instead.' });
    return;
  }
  const filename = `${crypto.randomBytes(12).toString('hex')}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, buffer);
  const safeOriginal =
    typeof fileName === 'string' && fileName.trim()
      ? path.basename(fileName).replace(/[^\w.\-\u0980-\u09FF ]+/g, '_').slice(0, 100)
      : `file${ext}`;
  res.json({
    url: `/api/uploads/${filename}`,
    fileName: safeOriginal,
    fileSize: buffer.length,
    fileMime: mime,
  });
});

// Raw binary streaming upload endpoint — zero base64 overhead, no hard MB cap.
// Returns a lightweight stream URL to store in Firebase instead of heavy binary chunks.
app.post('/api/upload-stream', (req, res) => {
  const rawHeaderName = String(req.headers['x-file-name'] || req.query.fileName || '');
  let decodedName = rawHeaderName;
  try {
    decodedName = decodeURIComponent(rawHeaderName);
  } catch {
    decodedName = rawHeaderName;
  }
  const rawHeaderMime = String(req.headers['x-file-mime'] || req.headers['content-type'] || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  const rawExt = path.extname(decodedName).toLowerCase();
  let mime = rawHeaderMime;
  let ext = ALLOWED_MIME_EXT[mime];

  if (!ext && rawExt && ALLOWED_EXT_FALLBACK[rawExt]) {
    ext = rawExt;
    mime = ALLOWED_EXT_FALLBACK[rawExt];
  } else if (ext && rawExt && ALLOWED_EXT_FALLBACK[rawExt] && (mime === 'application/octet-stream' || !mime)) {
    ext = rawExt;
    mime = ALLOWED_EXT_FALLBACK[rawExt];
  }

  if (!ext || !mime) {
    res.status(400).json({ error: `File type ${rawExt || mime || 'unknown'} is not permitted` });
    return;
  }

  const filename = `${crypto.randomBytes(12).toString('hex')}${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  const safeOriginal = decodedName.trim()
    ? path.basename(decodedName).replace(/[^\w.\-\u0980-\u09FF ]+/g, '_').slice(0, 120)
    : `file${ext}`;

  const writeStream = fs.createWriteStream(fullPath);
  let totalBytes = 0;
  let finished = false;

  const cleanup = () => {
    if (finished) return;
    finished = true;
    try {
      writeStream.destroy();
    } catch {
      // ignore
    }
    try {
      if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
    } catch {
      // ignore
    }
  };

  req.on('data', (chunk: Buffer) => {
    totalBytes += chunk.length;
  });

  req.on('aborted', () => {
    cleanup();
  });

  req.on('error', () => {
    cleanup();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Upload stream interrupted' });
    }
  });

  writeStream.on('error', () => {
    cleanup();
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to store uploaded stream' });
    }
  });

  writeStream.on('finish', () => {
    if (finished) return;
    finished = true;
    if (totalBytes <= 0) {
      try {
        if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
      } catch {
        // ignore
      }
      if (!res.headersSent) {
        res.status(400).json({ error: 'Uploaded file is empty' });
      }
      return;
    }
    res.json({
      url: `/api/uploads/${filename}`,
      fileName: safeOriginal,
      fileSize: totalBytes,
      fileMime: mime,
    });
  });

  req.pipe(writeStream);
});

app.get('/api/uploads/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  if (!/^[a-f0-9]{24}\.[a-z0-9]+$/.test(filename)) {
    res.status(400).json({ error: 'Invalid filename' });
    return;
  }
  const fullPath = path.join(UPLOADS_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    res.status(404).json({ error: 'File not found' });
    return;
  }
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (/\.(apk|pdf|txt|csv|md|rtf|epub|zip|rar|7z|doc|docx|xls|xlsx|ppt|pptx|odt|ods|odp|json|xml)$/i.test(filename)) {
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  }
  res.sendFile(fullPath);
});

// Safe SSRF-protected Link Preview endpoint (TikTok oEmbed + OpenGraph for Facebook/YouTube/Web)
interface PreviewCacheEntry {
  expiresAt: number;
  data: {
    url: string;
    title: string;
    description?: string;
    imageUrl?: string;
    siteName?: string;
    domain: string;
    platform: 'facebook' | 'tiktok' | 'youtube' | 'instagram' | 'web';
  };
}
const linkPreviewCache = new Map<string, PreviewCacheEntry>();

function isPrivateIpAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    if (parts[0] === 0 || parts[0] === 10 || parts[0] === 127) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
    if (parts[0] >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::1' || lower === '::' || lower.startsWith('fc') || lower.startsWith('fd') || lower.startsWith('fe80:')) {
      return true;
    }
    if (lower.startsWith('::ffff:')) {
      return isPrivateIpAddress(lower.slice(7));
    }
  }
  return false;
}

async function assertSafeRemoteUrl(rawUrl: string): Promise<URL> {
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http/https links are allowed');
  }
  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Blocked hostname');
  }
  if (net.isIP(host)) {
    if (isPrivateIpAddress(host)) throw new Error('Blocked IP');
    return parsed;
  }
  const resolved = await dns.lookup(host, { all: true });
  if (!resolved.length) throw new Error('Hostname unresolved');
  for (const addr of resolved) {
    if (isPrivateIpAddress(addr.address)) throw new Error('Blocked private address');
  }
  return parsed;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, n) => {
      const code = Number(n);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff ? String.fromCodePoint(code) : '';
    });
}

function extractMetaContent(html: string, keys: string[]): string | undefined {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re1 = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["'][^>]*>`,
      'i'
    );
    const re2 = new RegExp(
      `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      'i'
    );
    const match = html.match(re1) || html.match(re2);
    if (match?.[1]) {
      const cleaned = decodeHtmlEntities(match[1].trim()).replace(/\s+/g, ' ');
      if (cleaned) return cleaned;
    }
  }
  return undefined;
}

function detectPlatformServer(rawUrl: string): PreviewCacheEntry['data']['platform'] {
  try {
    const host = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    if (
      host === 'facebook.com' ||
      host.endsWith('.facebook.com') ||
      host === 'fb.watch' ||
      host === 'fb.com' ||
      host === 'fb.me'
    ) {
      return 'facebook';
    }
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'tiktok';
    if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') return 'youtube';
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) return 'instagram';
    return 'web';
  } catch {
    return 'web';
  }
}

app.get('/api/link-preview', async (req, res) => {
  const rawUrl = String(req.query.url || '').trim();
  if (!rawUrl || rawUrl.length > 1000) {
    res.status(400).json({ error: 'Missing url' });
    return;
  }

  let parsed: URL;
  try {
    parsed = await assertSafeRemoteUrl(rawUrl);
  } catch {
    res.status(400).json({ error: 'Invalid or unsafe URL' });
    return;
  }

  const normalizedUrl = parsed.toString();
  const cached = linkPreviewCache.get(normalizedUrl);
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ preview: cached.data });
    return;
  }

  const domain = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const platform = detectPlatformServer(normalizedUrl);
  const fallback: PreviewCacheEntry['data'] = {
    url: normalizedUrl,
    domain,
    platform,
    siteName:
      platform === 'facebook'
        ? 'Facebook'
        : platform === 'tiktok'
          ? 'TikTok'
          : platform === 'youtube'
            ? 'YouTube'
            : platform === 'instagram'
              ? 'Instagram'
              : domain,
    title:
      platform === 'facebook'
        ? /\/reel\//i.test(normalizedUrl)
          ? 'Facebook Reel'
          : /\/videos?\//i.test(normalizedUrl) || domain === 'fb.watch'
            ? 'Facebook Video'
            : 'Facebook Post'
        : platform === 'tiktok'
          ? 'TikTok Video'
          : platform === 'youtube'
            ? 'YouTube Video'
            : platform === 'instagram'
              ? 'Instagram Post'
              : domain,
    description:
      platform === 'facebook'
        ? 'Tap to open this link on Facebook'
        : platform === 'tiktok'
          ? 'Tap to watch this video on TikTok'
          : platform === 'youtube'
            ? 'Tap to watch on YouTube'
            : platform === 'instagram'
              ? 'Tap to view on Instagram'
              : undefined,
  };

  let result: PreviewCacheEntry['data'] = fallback;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    try {
      // TikTok official oEmbed gives rich title + thumbnail reliably
      if (platform === 'tiktok') {
        const oembedRes = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(normalizedUrl)}`,
          {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          }
        );
        if (oembedRes.ok) {
          const data = (await oembedRes.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          const thumb =
            typeof data.thumbnail_url === 'string' && /^https?:\/\//i.test(data.thumbnail_url)
              ? data.thumbnail_url.slice(0, 500)
              : undefined;
          result = {
            ...fallback,
            title: (data.title || data.author_name || fallback.title).slice(0, 140),
            description: data.author_name ? `TikTok · @${data.author_name}` : fallback.description,
            ...(thumb ? { imageUrl: thumb } : {}),
            siteName: 'TikTok',
          };
        }
      } else if (platform === 'youtube') {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(normalizedUrl)}&format=json`,
          {
            signal: controller.signal,
            headers: { Accept: 'application/json' },
          }
        );
        if (oembedRes.ok) {
          const data = (await oembedRes.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
          };
          const thumb =
            typeof data.thumbnail_url === 'string' && /^https?:\/\//i.test(data.thumbnail_url)
              ? data.thumbnail_url.slice(0, 500)
              : undefined;
          result = {
            ...fallback,
            title: (data.title || fallback.title).slice(0, 140),
            description: data.author_name ? `YouTube · ${data.author_name}` : fallback.description,
            ...(thumb ? { imageUrl: thumb } : {}),
            siteName: 'YouTube',
          };
        }
      } else {
        const pageRes = await fetch(normalizedUrl, {
          signal: controller.signal,
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (compatible; LinkPreviewBot/1.0; +https://imo-alpha.local)',
            Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1',
          },
        });
        const ctype = pageRes.headers.get('content-type') || '';
        if (pageRes.ok && ctype.toLowerCase().includes('text/html')) {
          const rawText = (await pageRes.text()).slice(0, 260_000);
          const ogTitle =
            extractMetaContent(rawText, ['og:title', 'twitter:title']) ||
            (() => {
              const t = rawText.match(/<title[^>]*>([^<]+)<\/title>/i);
              return t?.[1] ? decodeHtmlEntities(t[1].trim()).replace(/\s+/g, ' ') : undefined;
            })();
          const ogDesc = extractMetaContent(rawText, [
            'og:description',
            'twitter:description',
            'description',
          ]);
          const ogImg = extractMetaContent(rawText, ['og:image', 'twitter:image']);
          const ogSite = extractMetaContent(rawText, ['og:site_name']);
          let resolvedImg: string | undefined;
          if (ogImg) {
            try {
              const imgUrl = new URL(ogImg, parsed.toString());
              if (imgUrl.protocol === 'https:' || imgUrl.protocol === 'http:') {
                resolvedImg = imgUrl.toString().slice(0, 500);
              }
            } catch {
              resolvedImg = undefined;
            }
          }
          const isGenericFbLogin =
            platform === 'facebook' && ogTitle && /log in or sign up/i.test(ogTitle);
          result = {
            ...fallback,
            title: (!isGenericFbLogin && ogTitle ? ogTitle : fallback.title).slice(0, 140),
            description: (!isGenericFbLogin && ogDesc ? ogDesc : fallback.description)?.slice(0, 260),
            ...(resolvedImg ? { imageUrl: resolvedImg } : {}),
            ...(ogSite ? { siteName: ogSite.slice(0, 60) } : {}),
          };
        }
      }
    } finally {
      clearTimeout(timer);
    }
  } catch {
    // Keep branded fallback preview when remote site blocks fetch or times out
  }

  if (linkPreviewCache.size >= 200) {
    const firstKey = linkPreviewCache.keys().next().value;
    if (firstKey) linkPreviewCache.delete(firstKey);
  }
  linkPreviewCache.set(normalizedUrl, {
    expiresAt: Date.now() + 30 * 60_000,
    data: result,
  });

  res.json({ preview: result });
});

// HTTP + WebSocket Server
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws) => {
  ws.on('message', (rawData) => {
    let msg: ClientWsMessage;
    try {
      msg = JSON.parse(rawData.toString()) as ClientWsMessage;
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: 'Invalid message JSON' }));
      return;
    }

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong' }));
      return;
    }

    if (msg.type === 'auth') {
      const uid = String(msg.userId || '').trim();
      if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
        ws.send(JSON.stringify({ type: 'error', message: 'Invalid user ID' }));
        return;
      }
      let user = store.users[uid];
      const now = Date.now();
      if (!user) {
        user = {
          id: uid,
          phone: String(msg.phoneMasked || '').slice(0, 24),
          countryCode: '',
          dialCode: '',
          localNumber: '',
          displayName: String(msg.displayName || 'imo user').slice(0, 48),
          about: '',
          avatarColor:
            typeof msg.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.avatarColor)
              ? msg.avatarColor
              : '#2563EB',
          lastSeen: now,
          createdAt: now,
        };
        store.users[uid] = user;
      } else {
        if (typeof msg.displayName === 'string' && msg.displayName.trim()) {
          user.displayName = msg.displayName.trim().slice(0, 48);
        }
        if (typeof msg.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(msg.avatarColor)) {
          user.avatarColor = msg.avatarColor;
        }
        if (typeof msg.phoneMasked === 'string' && msg.phoneMasked.trim()) {
          user.phone = msg.phoneMasked.trim().slice(0, 24);
        }
        user.lastSeen = now;
      }

      const prevUid = wsToUserId.get(ws);
      if (prevUid && prevUid !== user.id) {
        socketsByUser.get(prevUid)?.delete(ws);
      }
      wsToUserId.set(ws, user.id);
      let set = socketsByUser.get(user.id);
      const wasOffline = !set || set.size === 0;
      if (!set) {
        set = new Set();
        socketsByUser.set(user.id, set);
      }
      set.add(ws);

      ws.send(
        JSON.stringify({
          type: 'auth:ok',
          userId: user.id,
          onlineUserIds: getOnlineUserIds(),
        } satisfies ServerWsMessage)
      );

      if (wasOffline) {
        broadcast(
          { type: 'presence:update', userId: user.id, online: true, lastSeen: user.lastSeen },
          user.id
        );
      }
      return;
    }

    const userId = wsToUserId.get(ws);
    if (!userId || !store.users[userId]) {
      ws.send(JSON.stringify({ type: 'error', message: 'Authenticate first' }));
      return;
    }
    const sender = store.users[userId];

    switch (msg.type) {
      case 'message:send': {
        const target = store.users[msg.toUserId];
        if (!target) {
          ws.send(JSON.stringify({ type: 'error', message: 'Recipient not found' }));
          return;
        }
        const safeText = String(msg.text || '').slice(0, 4000);
        const safeMedia =
          typeof msg.mediaUrl === 'string' && msg.mediaUrl.startsWith('/api/uploads/')
            ? msg.mediaUrl
            : undefined;
        if (!safeText.trim() && !safeMedia) return;

        const conversationId = makeConversationId(userId, target.id);
        const delivered = isOnline(target.id);
        const chatMessage: ChatMessage = {
          id: `m_${crypto.randomBytes(8).toString('hex')}`,
          conversationId,
          senderId: userId,
          receiverId: target.id,
          kind: msg.kind === 'image' || msg.kind === 'voice' ? msg.kind : 'text',
          text: safeText,
          mediaUrl: safeMedia,
          mediaDuration:
            typeof msg.mediaDuration === 'number' && Number.isFinite(msg.mediaDuration)
              ? Math.max(0, Math.min(3600, Math.round(msg.mediaDuration)))
              : undefined,
          status: delivered ? 'delivered' : 'sent',
          createdAt: Date.now(),
        };
        store.messages.push(chatMessage);
        if (store.messages.length > 5000) {
          store.messages = store.messages.slice(-5000);
        }
        scheduleSave();

        sendToUser(userId, {
          type: 'message:new',
          message: chatMessage,
          tempId: msg.tempId,
          sender: withPresence(sender),
        });
        sendToUser(target.id, {
          type: 'message:new',
          message: chatMessage,
          sender: withPresence(sender),
        });
        break;
      }

      case 'message:read': {
        const conversationId = makeConversationId(userId, msg.peerId);
        const updatedIds: string[] = [];
        for (const m of store.messages) {
          if (
            m.conversationId === conversationId &&
            m.receiverId === userId &&
            m.status !== 'read'
          ) {
            m.status = 'read';
            updatedIds.push(m.id);
          }
        }
        if (updatedIds.length > 0) {
          scheduleSave();
          sendToUser(msg.peerId, {
            type: 'message:status',
            conversationId,
            messageIds: updatedIds,
            status: 'read',
          });
        }
        break;
      }

      case 'typing:start': {
        sendToUser(msg.toUserId, { type: 'typing:start', fromUserId: userId });
        break;
      }

      case 'typing:stop': {
        sendToUser(msg.toUserId, { type: 'typing:stop', fromUserId: userId });
        break;
      }

      case 'call:invite': {
        const target = store.users[msg.toUserId];
        if (!target) return;
        const meta: ActiveCallMeta = {
          callId: msg.callId,
          callerId: userId,
          calleeId: target.id,
          callType: msg.callType === 'video' ? 'video' : 'audio',
          startedAt: Date.now(),
          roomCode: msg.roomCode,
        };
        activeCalls.set(msg.callId, meta);

        if (!isOnline(target.id)) {
          persistCallOutcome(meta, 'missed', 0);
          activeCalls.delete(msg.callId);
          sendToUser(userId, {
            type: 'call:offline',
            callId: msg.callId,
            toUserId: target.id,
            targetName: target.displayName,
          });
          return;
        }

        sendToUser(target.id, {
          type: 'call:incoming',
          callId: msg.callId,
          fromUser: withPresence(sender),
          callType: meta.callType,
          roomCode: msg.roomCode,
        });
        break;
      }

      case 'call:ringing': {
        sendToUser(msg.toUserId, {
          type: 'call:ringing',
          callId: msg.callId,
          fromUserId: userId,
        });
        break;
      }

      case 'call:accept': {
        const meta = activeCalls.get(msg.callId);
        if (meta && !meta.connectedAt) {
          meta.connectedAt = Date.now();
        }
        sendToUser(msg.toUserId, {
          type: 'call:accepted',
          callId: msg.callId,
          fromUserId: userId,
        });
        break;
      }

      case 'call:decline': {
        const meta = activeCalls.get(msg.callId);
        if (meta) {
          persistCallOutcome(meta, 'declined', 0);
          activeCalls.delete(msg.callId);
        }
        sendToUser(msg.toUserId, {
          type: 'call:declined',
          callId: msg.callId,
          fromUserId: userId,
        });
        break;
      }

      case 'call:busy': {
        const meta = activeCalls.get(msg.callId);
        if (meta) {
          persistCallOutcome(meta, 'busy', 0);
          activeCalls.delete(msg.callId);
        }
        sendToUser(msg.toUserId, {
          type: 'call:busy',
          callId: msg.callId,
          fromUserId: userId,
        });
        break;
      }

      case 'call:cancel': {
        const meta = activeCalls.get(msg.callId);
        if (meta) {
          persistCallOutcome(meta, 'missed', 0);
          activeCalls.delete(msg.callId);
        }
        sendToUser(msg.toUserId, {
          type: 'call:cancelled',
          callId: msg.callId,
          fromUserId: userId,
        });
        break;
      }

      case 'call:offer': {
        sendToUser(msg.toUserId, {
          type: 'call:offer',
          callId: msg.callId,
          fromUserId: userId,
          sdp: msg.sdp,
        });
        break;
      }

      case 'call:answer': {
        sendToUser(msg.toUserId, {
          type: 'call:answer',
          callId: msg.callId,
          fromUserId: userId,
          sdp: msg.sdp,
        });
        break;
      }

      case 'call:ice': {
        sendToUser(msg.toUserId, {
          type: 'call:ice',
          callId: msg.callId,
          fromUserId: userId,
          candidate: msg.candidate,
        });
        break;
      }

      case 'call:media-state': {
        sendToUser(msg.toUserId, {
          type: 'call:media-state',
          callId: msg.callId,
          fromUserId: userId,
          muted: Boolean(msg.muted),
          cameraOff: Boolean(msg.cameraOff),
        });
        break;
      }

      case 'call:switch-video': {
        sendToUser(msg.toUserId, {
          type: 'call:switch-video',
          callId: msg.callId,
          fromUserId: userId,
        });
        break;
      }

      case 'call:screen-room': {
        const cleanRoom = String(msg.roomCode || '').trim().toUpperCase().slice(0, 12);
        if (/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(cleanRoom)) {
          sendToUser(msg.toUserId, {
            type: 'call:screen-room',
            callId: msg.callId,
            fromUserId: userId,
            roomCode: cleanRoom,
          });
        }
        break;
      }

      case 'call:end': {
        const meta = activeCalls.get(msg.callId);
        if (meta) {
          const duration =
            typeof msg.durationSec === 'number' && msg.durationSec > 0
              ? msg.durationSec
              : meta.connectedAt
                ? Math.floor((Date.now() - meta.connectedAt) / 1000)
                : 0;
          persistCallOutcome(meta, meta.connectedAt ? 'answered' : 'cancelled', duration);
          activeCalls.delete(msg.callId);
        }
        sendToUser(msg.toUserId, {
          type: 'call:ended',
          callId: msg.callId,
          fromUserId: userId,
          reason: 'ended',
        });
        break;
      }

      case 'room:join': {
        const cleanCode = String(msg.roomCode || '')
          .trim()
          .toUpperCase()
          .replace(/[^A-Z0-9-]/g, '')
          .slice(0, 16);
        if (!cleanCode) return;

        const existing = waitingRooms.get(cleanCode);
        if (existing && existing.hostUserId !== userId && isOnline(existing.hostUserId)) {
          waitingRooms.delete(cleanCode);
          const host = store.users[existing.hostUserId];
          if (!host) return;
          const callId = `rm_${crypto.randomBytes(6).toString('hex')}`;
          const finalType: CallType =
            existing.callType === 'video' || msg.callType === 'video' ? 'video' : 'audio';

          activeCalls.set(callId, {
            callId,
            callerId: userId,
            calleeId: host.id,
            callType: finalType,
            startedAt: Date.now(),
            connectedAt: Date.now(),
            roomCode: cleanCode,
          });

          // Host waits and receives offer; joining peer initiates WebRTC offer
          sendToUser(userId, {
            type: 'room:matched',
            roomCode: cleanCode,
            peer: withPresence(host),
            callType: finalType,
            initiator: true,
            callId,
          });
          sendToUser(host.id, {
            type: 'room:matched',
            roomCode: cleanCode,
            peer: withPresence(sender),
            callType: finalType,
            initiator: false,
            callId,
          });
        } else {
          waitingRooms.set(cleanCode, {
            roomCode: cleanCode,
            hostUserId: userId,
            callType: msg.callType === 'video' ? 'video' : 'audio',
            createdAt: Date.now(),
          });
          sendToUser(userId, { type: 'room:waiting', roomCode: cleanCode });
        }
        break;
      }
    }
  });

  ws.on('close', () => {
    const userId = wsToUserId.get(ws);
    wsToUserId.delete(ws);
    if (!userId) return;

    const set = socketsByUser.get(userId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) {
        socketsByUser.delete(userId);
        const user = store.users[userId];
        if (user) {
          user.lastSeen = Date.now();
          scheduleSave();
          broadcast(
            { type: 'presence:update', userId, online: false, lastSeen: user.lastSeen },
            userId
          );
        }
        // Clean waiting rooms owned by disconnected user
        for (const [code, room] of waitingRooms.entries()) {
          if (room.hostUserId === userId) {
            waitingRooms.delete(code);
          }
        }
        // End active calls if user completely dropped
        for (const [callId, meta] of activeCalls.entries()) {
          if (meta.callerId === userId || meta.calleeId === userId) {
            const otherId = meta.callerId === userId ? meta.calleeId : meta.callerId;
            const duration = meta.connectedAt
              ? Math.floor((Date.now() - meta.connectedAt) / 1000)
              : 0;
            persistCallOutcome(meta, meta.connectedAt ? 'answered' : 'missed', duration);
            activeCalls.delete(callId);
            sendToUser(otherId, {
              type: 'call:ended',
              callId,
              fromUserId: userId,
              reason: 'disconnected',
            });
          }
        }
      }
    }
  });
});

// Mount Vite in development, static dist in production
async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`imo alpha server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start imo alpha server:', err);
  process.exit(1);
});
