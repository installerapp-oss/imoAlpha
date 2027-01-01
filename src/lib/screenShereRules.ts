export const ROOM_CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const ROOM_CODE_REGEX = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/;
export const PEER_ID_REGEX = /^[a-zA-Z0-9_-]{8,64}$/;

export const DEVICE_SCOPE = 'chatmeet' as const;
export const MAX_DEVICE_NAME_LENGTH = 80;
export const MAX_MESSAGE_TEXT_LENGTH = 4000;
export const MAX_FILE_NAME_LENGTH = 255;
export const MAX_SDP_LENGTH = 65536;
export const MAX_CANDIDATE_LENGTH = 2048;
export const MAX_CHUNK_COUNT = 80;
export const MAX_CHUNK_BASE64_CHARS = 380000; // Strictly under 400,000 rule limit
export const MAX_RAW_CHUNK_BYTES = Math.floor((MAX_CHUNK_BASE64_CHARS * 3) / 4); // ~285 KB raw per chunk
export const MAX_INLINE_MEDIA_BYTES = MAX_CHUNK_COUNT * MAX_RAW_CHUNK_BYTES; // ~22.8 MB inline Firestore cap
export const MAX_MEDIA_FILE_BYTES = MAX_INLINE_MEDIA_BYTES;

export type DeviceCallState =
  | 'idle'
  | 'calling_web'
  | 'ringing_device'
  | 'live'
  | 'declined'
  | 'cancelled';

export const VALID_DEVICE_CALL_STATES: readonly DeviceCallState[] = [
  'idle',
  'calling_web',
  'ringing_device',
  'live',
  'declined',
  'cancelled',
];

export type DeviceMessageKind = 'text' | 'image' | 'video' | 'audio' | 'file';
export type DeviceMessageSender = 'web' | 'device';

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_REGEX.test(code.trim().toUpperCase());
}

export function isValidPeerId(id: string): boolean {
  return PEER_ID_REGEX.test(id);
}

export function sanitizePeerId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').replace(/_+/g, '_').slice(0, 64);
  if (cleaned.length >= 8) {
    return cleaned;
  }
  const padded = `imo_${cleaned || 'device'}_01`.slice(0, 64);
  return padded.length >= 8 ? padded : padded.padEnd(8, '0');
}

export function generateRoomCode(randomBytes?: Uint8Array): string {
  let bytes: Uint8Array;
  if (randomBytes && randomBytes.length >= 6) {
    bytes = randomBytes;
  } else {
    const fresh = new Uint8Array(6);
    globalThis.crypto.getRandomValues(fresh);
    bytes = fresh;
  }
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
  }
  return code;
}

export function generatePeerId(prefix = ''): string {
  const base =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '')
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
  const raw = prefix ? `${prefix}_${base}` : base;
  return sanitizePeerId(raw).slice(0, 24);
}

export function clampDeviceName(name: string): string {
  const trimmed = name.trim();
  return (trimmed || 'imo User').slice(0, MAX_DEVICE_NAME_LENGTH);
}

export function clampMessageText(text: string): string {
  return text.trim().slice(0, MAX_MESSAGE_TEXT_LENGTH);
}

export function clampFileName(fileName: string): string {
  const trimmed = fileName.trim() || 'attachment';
  return trimmed.slice(0, MAX_FILE_NAME_LENGTH);
}

export function clampSdp(sdp: string): string {
  return sdp.slice(0, MAX_SDP_LENGTH);
}

export function clampCandidate(candidate: string): string {
  return candidate.slice(0, MAX_CANDIDATE_LENGTH);
}

export function normalizeCallState(raw: unknown): DeviceCallState {
  const s = String(raw || 'idle');
  return (VALID_DEVICE_CALL_STATES as readonly string[]).includes(s)
    ? (s as DeviceCallState)
    : 'idle';
}

export function isSafeHttpUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (!/^https?:\/\/.+/i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function classifyFileKind(fileName: string, mimeType: string): DeviceMessageKind {
  const mime = (mimeType || '').toLowerCase();
  const ext = (fileName.split('.').pop() || '').toLowerCase();

  if (mime.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'avif'].includes(ext)) {
    return 'image';
  }
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'm4v', 'ts', 'avi'].includes(ext)) {
    return 'video';
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus'].includes(ext)) {
    return 'audio';
  }
  return 'file';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB`;
  const mb = kb / 1024;
  if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
  return `${(mb / 1024).toFixed(2)} GB`;
}

export function formatSmsPreview(message: {
  kind: DeviceMessageKind;
  text?: string;
  fileName?: string;
}): string {
  const trimmed = (message.text || '').trim();
  if (trimmed) return trimmed;
  switch (message.kind) {
    case 'image':
      return message.fileName ? `📷 ${message.fileName}` : '📷 Photo';
    case 'video':
      return message.fileName ? `🎬 ${message.fileName}` : '🎬 Video';
    case 'audio':
      return message.fileName ? `🎵 ${message.fileName}` : '🎵 Audio';
    default:
      return message.fileName ? `📎 ${message.fileName}` : '📎 Attachment';
  }
}

export function shouldTriggerIncomingRing(
  prevState: DeviceCallState | null,
  nextState: DeviceCallState,
  isInLocalCall: boolean
): boolean {
  if (isInLocalCall) return false;
  return nextState === 'ringing_device' && prevState !== 'ringing_device';
}

export function buildDeviceCreatePayload<T>(
  deviceId: string,
  name: string,
  timestampValue: T
) {
  return {
    deviceId: sanitizePeerId(deviceId),
    name: clampDeviceName(name),
    scope: DEVICE_SCOPE,
    callState: 'idle' as DeviceCallState,
    activeRoomId: '',
    callId: '',
    isOnline: true,
    lastSeenAt: timestampValue,
    createdAt: timestampValue,
    updatedAt: timestampValue,
  };
}

export function buildDeviceCallPatch<T>(
  patch: {
    callState: DeviceCallState;
    activeRoomId?: string;
    callId?: string;
    name?: string;
    isOnline?: boolean;
  },
  timestampValue: T
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    callState: normalizeCallState(patch.callState),
    updatedAt: timestampValue,
  };
  if (patch.activeRoomId !== undefined) {
    const cleanRoom = patch.activeRoomId.trim().toUpperCase();
    out.activeRoomId = cleanRoom && isValidRoomCode(cleanRoom) ? cleanRoom : '';
  }
  if (patch.callId !== undefined) {
    const cleanCall = patch.callId.trim();
    out.callId = cleanCall ? sanitizePeerId(cleanCall) : '';
  }
  if (patch.name !== undefined) {
    out.name = clampDeviceName(patch.name);
  }
  if (patch.isOnline !== undefined) {
    out.isOnline = Boolean(patch.isOnline);
    out.lastSeenAt = timestampValue;
  }
  return out;
}

export function timestampToMs(val: unknown): number {
  if (!val) return 0;
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'object' && val !== null && 'toMillis' in val) {
    try {
      const fn = (val as { toMillis?: () => number }).toMillis;
      if (typeof fn === 'function') return fn.call(val);
    } catch {
      return 0;
    }
  }
  return 0;
}

/**
 * Outgoing calls from the app to an Admin profile always launch the
 * screen share prompt for video calls so the Admin receives the phone screen.
 */
export function resolveAdminOutgoingCallMode(callType: 'audio' | 'video'): 'camera' | 'screen' {
  return callType === 'video' ? 'screen' : 'camera';
}

/**
 * Answering an incoming Admin call activates the screen share engine whenever
 * display capture is supported by the browser/device.
 */
export function resolveAdminIncomingAcceptMode(supportsScreenShare: boolean): 'camera' | 'screen' {
  return supportsScreenShare ? 'screen' : 'camera';
}

/**
 * If an incoming Admin call already carries a valid 6-char room code, keep it
 * so the app can pull the Admin's front camera stream from that room.
 */
export function pickRemoteAdminRoomCode(profile: {
  callState: DeviceCallState;
  activeRoomId?: string;
}): string {
  if (profile.callState !== 'ringing_device') return '';
  const clean = String(profile.activeRoomId || '').trim().toUpperCase();
  return isValidRoomCode(clean) ? clean : '';
}

