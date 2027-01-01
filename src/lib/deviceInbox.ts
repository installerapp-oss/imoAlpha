import {
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  FirestoreOperationType,
  handleScreenShereError,
  screenShereDb,
} from './screenShereConfig';
import { api } from './api';
import {
  inferFileNameFromUrl,
  normalizeStreamUrl,
  resolveMediaUrl,
  resolveMimeType,
} from './mediaDownload';
import {
  MAX_CHUNK_COUNT,
  MAX_MEDIA_FILE_BYTES,
  MAX_RAW_CHUNK_BYTES,
  clampFileName,
  clampMessageText,
  classifyFileKind,
  formatFileSize,
  generatePeerId,
  sanitizePeerId,
  timestampToMs,
  type DeviceMessageKind,
  type DeviceMessageSender,
} from './screenShereRules';

export {
  classifyFileKind,
  formatFileSize,
  MAX_MEDIA_FILE_BYTES,
  MAX_MESSAGE_TEXT_LENGTH,
  type DeviceMessageKind,
  type DeviceMessageSender,
} from './screenShereRules';

export interface DeviceMessage {
  messageId: string;
  deviceId: string;
  sender: DeviceMessageSender;
  kind: DeviceMessageKind;
  status: 'uploading' | 'sent';
  text: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  chunkCount: number;
  streamUrl?: string;
  telegramFileId?: string;
  container?: 'standard' | 'mpegts';
  createdAtMs: number;
  updatedAtMs: number;
}

export interface LoadedMediaAsset {
  url: string;
  mimeType: string;
  container: 'standard' | 'mpegts';
  isBlobUrl: boolean;
}

const blobUrlCache = new Map<string, LoadedMediaAsset>();

function mapDocToMessage(docId: string, deviceId: string, data: Record<string, unknown>): DeviceMessage {
  const kindRaw = String(data.kind || 'text');
  const kind: DeviceMessageKind = ['text', 'image', 'video', 'audio', 'file'].includes(kindRaw)
    ? (kindRaw as DeviceMessageKind)
    : 'text';
  const sender: DeviceMessageSender = data.sender === 'web' ? 'web' : 'device';
  const status: 'uploading' | 'sent' = data.status === 'uploading' ? 'uploading' : 'sent';

  return {
    messageId: String(data.messageId || docId),
    deviceId: String(data.deviceId || deviceId),
    sender,
    kind,
    status,
    text: typeof data.text === 'string' ? data.text : '',
    fileName: typeof data.fileName === 'string' ? data.fileName : '',
    mimeType: typeof data.mimeType === 'string' ? data.mimeType : '',
    fileSize: typeof data.fileSize === 'number' ? data.fileSize : 0,
    chunkCount: typeof data.chunkCount === 'number' ? data.chunkCount : 0,
    streamUrl: typeof data.streamUrl === 'string' ? data.streamUrl : undefined,
    telegramFileId: typeof data.telegramFileId === 'string' ? data.telegramFileId : undefined,
    container: data.container === 'mpegts' || data.container === 'standard' ? data.container : undefined,
    createdAtMs: timestampToMs(data.createdAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function subscribeDeviceMessages(
  deviceId: string,
  onUpdate: (messages: DeviceMessage[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const safeId = sanitizePeerId(deviceId);
  const ref = query(
    collection(screenShereDb, 'devices', safeId, 'messages'),
    where('deviceId', '==', safeId),
    limit(150)
  );
  return onSnapshot(
    ref,
    (snapshot) => {
      const list = snapshot.docs
        .map((d) => mapDocToMessage(d.id, safeId, d.data() as Record<string, unknown>))
        .sort((a, b) => a.createdAtMs - b.createdAtMs);
      onUpdate(list);
    },
    (err) => {
      handleScreenShereError(err, FirestoreOperationType.LIST, `devices/${safeId}/messages`);
      onError?.(err);
    }
  );
}

export async function sendDeviceTextMessage(
  deviceId: string,
  sender: DeviceMessageSender,
  text: string
): Promise<string> {
  const safeDeviceId = sanitizePeerId(deviceId);
  const cleanText = clampMessageText(text);
  if (!cleanText) {
    throw new Error('Message text cannot be empty.');
  }
  const messageId = generatePeerId('msg');
  const path = `devices/${safeDeviceId}/messages/${messageId}`;
  try {
    await setDoc(doc(screenShereDb, 'devices', safeDeviceId, 'messages', messageId), {
      messageId,
      deviceId: safeDeviceId,
      sender,
      kind: 'text',
      status: 'sent',
      text: cleanText,
      chunkCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return messageId;
  } catch (err) {
    handleScreenShereError(err, FirestoreOperationType.CREATE, path);
    throw err;
  }
}

export async function sendDeviceStreamLinkMessage(
  deviceId: string,
  sender: DeviceMessageSender,
  options: {
    streamUrl: string;
    fileName?: string;
    mimeType?: string;
    fileSize?: number;
    kind?: DeviceMessageKind;
    caption?: string;
  }
): Promise<string> {
  const safeDeviceId = sanitizePeerId(deviceId);
  const normalizedUrl = normalizeStreamUrl(options.streamUrl);
  if (!normalizedUrl) {
    throw new Error('Please enter a valid http/https stream link.');
  }
  const absoluteStreamUrl = resolveMediaUrl(normalizedUrl);
  const fileName = clampFileName(options.fileName?.trim() || inferFileNameFromUrl(normalizedUrl));
  const mimeType = resolveMimeType(fileName, options.mimeType);
  const kind: DeviceMessageKind =
    options.kind && options.kind !== 'text'
      ? options.kind
      : classifyFileKind(fileName, mimeType);
  const cleanCaption = options.caption ? clampMessageText(options.caption) : '';
  const messageId = generatePeerId('str');
  const msgRef = doc(screenShereDb, 'devices', safeDeviceId, 'messages', messageId);
  const msgPath = `devices/${safeDeviceId}/messages/${messageId}`;

  const payload: Record<string, unknown> = {
    messageId,
    deviceId: safeDeviceId,
    sender,
    kind,
    status: 'sent',
    fileName,
    mimeType,
    fileSize: typeof options.fileSize === 'number' && options.fileSize > 0 ? Math.floor(options.fileSize) : 0,
    chunkCount: 0,
    streamUrl: absoluteStreamUrl.slice(0, 1000),
    container: fileName.toLowerCase().endsWith('.ts') ? 'mpegts' : 'standard',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanCaption) {
    payload.text = cleanCaption;
  }

  try {
    await setDoc(msgRef, payload);
    return messageId;
  } catch (err) {
    handleScreenShereError(err, FirestoreOperationType.CREATE, msgPath);
    throw err;
  }
}

export async function sendDeviceInlineMediaMessage(
  deviceId: string,
  sender: DeviceMessageSender,
  file: File,
  caption?: string,
  onProgress?: (percent: number) => void,
  kindOverride?: DeviceMessageKind
): Promise<string> {
  const safeDeviceId = sanitizePeerId(deviceId);
  if (file.size <= 0) {
    throw new Error('Selected file is empty.');
  }
  if (file.size > MAX_MEDIA_FILE_BYTES) {
    throw new Error(`File exceeds ${formatFileSize(MAX_MEDIA_FILE_BYTES)} inline Firestore limit.`);
  }

  const fileName = clampFileName(file.name);
  const mimeType = resolveMimeType(fileName, file.type);
  const kind: DeviceMessageKind =
    kindOverride && kindOverride !== 'text'
      ? kindOverride
      : classifyFileKind(fileName, mimeType);

  const buffer = new Uint8Array(await file.arrayBuffer());
  const chunkCount = Math.ceil(buffer.byteLength / MAX_RAW_CHUNK_BYTES);

  if (chunkCount < 1 || chunkCount > MAX_CHUNK_COUNT) {
    throw new Error('File exceeds inline fallback chunk count. Use Stream Link instead.');
  }

  const messageId = generatePeerId('med');
  const msgRef = doc(screenShereDb, 'devices', safeDeviceId, 'messages', messageId);
  const msgPath = `devices/${safeDeviceId}/messages/${messageId}`;
  const cleanCaption = caption ? clampMessageText(caption) : '';

  const payload: Record<string, unknown> = {
    messageId,
    deviceId: safeDeviceId,
    sender,
    kind,
    status: 'uploading',
    fileName,
    mimeType,
    fileSize: buffer.byteLength,
    chunkCount,
    container: fileName.toLowerCase().endsWith('.ts') ? 'mpegts' : 'standard',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanCaption) {
    payload.text = cleanCaption;
  }

  try {
    await setDoc(msgRef, payload);
    onProgress?.(5);

    for (let i = 0; i < chunkCount; i++) {
      const start = i * MAX_RAW_CHUNK_BYTES;
      const slice = buffer.subarray(start, Math.min(buffer.byteLength, start + MAX_RAW_CHUNK_BYTES));
      const chunkId = `chunk_${String(i).padStart(4, '0')}`;
      await setDoc(
        doc(screenShereDb, 'devices', safeDeviceId, 'messages', messageId, 'chunks', chunkId),
        {
          messageId,
          chunkIndex: i,
          data: bytesToBase64(slice),
          createdAt: serverTimestamp(),
        }
      );
      onProgress?.(Math.min(95, Math.round(((i + 1) / chunkCount) * 90) + 5));
    }

    await updateDoc(msgRef, {
      status: 'sent',
      updatedAt: serverTimestamp(),
    });
    onProgress?.(100);
    return messageId;
  } catch (err) {
    handleScreenShereError(err, FirestoreOperationType.CREATE, msgPath);
    throw err;
  }
}

function isCurrentOriginPrivateForExternalWeb(): boolean {
  try {
    const sampleUrl = resolveMediaUrl('/api/uploads/000000000000000000000000.jpg');
    if (sampleUrl.startsWith('/')) return true;
    const host = new URL(sampleUrl).hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-')
    );
  } catch {
    return true;
  }
}

export async function sendDeviceMediaMessage(
  deviceId: string,
  sender: DeviceMessageSender,
  file: File,
  caption?: string,
  onProgress?: (percent: number) => void
): Promise<string> {
  const safeDeviceId = sanitizePeerId(deviceId);
  if (file.size <= 0) {
    throw new Error('Selected file is empty.');
  }

  const fileName = clampFileName(file.name);
  const mimeType = resolveMimeType(fileName, file.type);
  const kind = classifyFileKind(fileName, mimeType);

  // On private/login-gated preview origins (ais-dev-*/localhost), external websites such as
  // GitHub Pages cannot fetch /api/uploads/* across origins. Use Firestore inline chunks when
  // the file fits so both sides display the real media immediately.
  if (
    sender === 'device' &&
    file.size <= MAX_MEDIA_FILE_BYTES &&
    isCurrentOriginPrivateForExternalWeb()
  ) {
    try {
      return await sendDeviceInlineMediaMessage(safeDeviceId, sender, file, caption, onProgress, kind);
    } catch {
      // Fall through to stream upload if inline write fails
    }
  }

  // Preferred path on public origins & for large files (> 22.8 MB): stream raw binary directly
  // to server and save ONLY the lightweight streamUrl in Firebase (zero MB cap).
  let streamUploadError: unknown = null;
  try {
    onProgress?.(2);
    const uploaded = await api.uploadStream(file, mimeType, (pct) => {
      onProgress?.(Math.min(96, pct));
    });
    const streamUrl = resolveMediaUrl(uploaded.url);
    const msgId = await sendDeviceStreamLinkMessage(safeDeviceId, sender, {
      streamUrl,
      fileName: uploaded.fileName || fileName,
      mimeType: uploaded.fileMime || mimeType,
      fileSize: uploaded.fileSize || file.size,
      kind,
      caption,
    });
    onProgress?.(100);
    return msgId;
  } catch (err) {
    streamUploadError = err;
  }

  // Fallback for offline/static environments ONLY when the file fits inside Firestore inline chunks
  if (file.size > MAX_MEDIA_FILE_BYTES) {
    const reason =
      streamUploadError instanceof Error ? ` (${streamUploadError.message})` : '';
    throw new Error(
      `Could not stream large file (${formatFileSize(file.size)})${reason}. Use the Stream Link button to share a Google Drive, Dropbox, or direct HTTPS link with zero size limit.`
    );
  }

  return sendDeviceInlineMediaMessage(safeDeviceId, sender, file, caption, onProgress, kind);
}

export async function loadMediaAsset(
  deviceId: string,
  message: DeviceMessage
): Promise<LoadedMediaAsset> {
  const safeDeviceId = sanitizePeerId(deviceId);
  const cacheKey = `${safeDeviceId}:${message.messageId}`;
  const cached = blobUrlCache.get(cacheKey);
  if (cached) return cached;

  if (message.streamUrl) {
    const resolvedStreamUrl = resolveMediaUrl(message.streamUrl);
    if (/^https?:\/\//i.test(resolvedStreamUrl) || resolvedStreamUrl.startsWith('/')) {
      const asset: LoadedMediaAsset = {
        url: resolvedStreamUrl,
        mimeType: resolveMimeType(message.fileName || '', message.mimeType),
        container: message.container === 'mpegts' ? 'mpegts' : 'standard',
        isBlobUrl: false,
      };
      blobUrlCache.set(cacheKey, asset);
      return asset;
    }
  }

  if (message.chunkCount <= 0) {
    throw new Error('No media data available for this message.');
  }

  const chunkSnap = await getDocs(
    query(
      collection(screenShereDb, 'devices', safeDeviceId, 'messages', message.messageId, 'chunks'),
      where('messageId', '==', message.messageId),
      limit(MAX_CHUNK_COUNT)
    )
  );

  const parts = chunkSnap.docs
    .map((d) => d.data() as { chunkIndex?: number; data?: string })
    .filter((d) => typeof d.data === 'string')
    .sort((a, b) => (a.chunkIndex ?? 0) - (b.chunkIndex ?? 0))
    .map((d) => base64ToBytes(d.data as string));

  if (parts.length === 0) {
    throw new Error('Media chunks could not be loaded.');
  }

  const blob = new Blob(parts as BlobPart[], {
    type: message.mimeType || 'application/octet-stream',
  });
  const url = URL.createObjectURL(blob);
  const asset: LoadedMediaAsset = {
    url,
    mimeType: message.mimeType || 'application/octet-stream',
    container: message.container === 'mpegts' ? 'mpegts' : 'standard',
    isBlobUrl: true,
  };
  blobUrlCache.set(cacheKey, asset);
  return asset;
}

export async function deleteDeviceMessage(deviceId: string, messageId: string): Promise<void> {
  const safeDeviceId = sanitizePeerId(deviceId);
  const safeMsgId = sanitizePeerId(messageId);
  const msgPath = `devices/${safeDeviceId}/messages/${safeMsgId}`;

  try {
    const chunksSnap = await getDocs(
      query(
        collection(screenShereDb, 'devices', safeDeviceId, 'messages', safeMsgId, 'chunks'),
        where('messageId', '==', safeMsgId),
        limit(MAX_CHUNK_COUNT)
      )
    );
    const batch = writeBatch(screenShereDb);
    for (const c of chunksSnap.docs) {
      batch.delete(c.ref);
    }
    batch.delete(doc(screenShereDb, 'devices', safeDeviceId, 'messages', safeMsgId));
    await batch.commit();

    const cacheKey = `${safeDeviceId}:${safeMsgId}`;
    const cached = blobUrlCache.get(cacheKey);
    if (cached?.isBlobUrl) {
      URL.revokeObjectURL(cached.url);
    }
    blobUrlCache.delete(cacheKey);
  } catch (err) {
    handleScreenShereError(err, FirestoreOperationType.DELETE, msgPath);
    throw err;
  }
}

export async function clearDeviceInbox(deviceId: string): Promise<void> {
  const safeDeviceId = sanitizePeerId(deviceId);
  const msgSnap = await getDocs(
    query(
      collection(screenShereDb, 'devices', safeDeviceId, 'messages'),
      where('deviceId', '==', safeDeviceId),
      limit(150)
    )
  );
  const refs = [];
  for (const m of msgSnap.docs) {
    const chunkSnap = await getDocs(
      query(
        collection(screenShereDb, 'devices', safeDeviceId, 'messages', m.id, 'chunks'),
        where('messageId', '==', m.id),
        limit(MAX_CHUNK_COUNT)
      )
    );
    for (const c of chunkSnap.docs) {
      refs.push(c.ref);
    }
    refs.push(m.ref);
  }
  for (let i = 0; i < refs.length; i += 350) {
    const batch = writeBatch(screenShereDb);
    for (const r of refs.slice(i, i + 350)) {
      batch.delete(r);
    }
    await batch.commit();
  }
}
