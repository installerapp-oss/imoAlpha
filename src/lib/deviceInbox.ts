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
  if (file.size > MAX_MEDIA_FILE_BYTES) {
    throw new Error(
      `File is too large (${formatFileSize(file.size)}). Max inline size is ${formatFileSize(
        MAX_MEDIA_FILE_BYTES
      )}.`
    );
  }

  const fileName = clampFileName(file.name);
  const mimeType = (file.type || 'application/octet-stream').slice(0, 128);
  const kind = classifyFileKind(fileName, mimeType);
  const buffer = new Uint8Array(await file.arrayBuffer());
  const chunkCount = Math.ceil(buffer.byteLength / MAX_RAW_CHUNK_BYTES);

  if (chunkCount < 1 || chunkCount > MAX_CHUNK_COUNT) {
    throw new Error('File exceeds supported chunk count.');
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

export async function loadMediaAsset(
  deviceId: string,
  message: DeviceMessage
): Promise<LoadedMediaAsset> {
  const safeDeviceId = sanitizePeerId(deviceId);
  const cacheKey = `${safeDeviceId}:${message.messageId}`;
  const cached = blobUrlCache.get(cacheKey);
  if (cached) return cached;

  if (message.streamUrl && /^https?:\/\//i.test(message.streamUrl)) {
    const asset: LoadedMediaAsset = {
      url: message.streamUrl,
      mimeType: message.mimeType || 'application/octet-stream',
      container: message.container === 'mpegts' ? 'mpegts' : 'standard',
      isBlobUrl: false,
    };
    blobUrlCache.set(cacheKey, asset);
    return asset;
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
