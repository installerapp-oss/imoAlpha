import {
  classifyFileKind,
  type DeviceMessageKind,
} from './screenShereRules';
import { getFileExtension, resolveMimeType } from './mediaDownload';

export type ChatMessageKind = 'text' | 'image' | 'voice' | 'file';

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/avif': 'avif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/mp3': 'mp3',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/aac': 'aac',
  'audio/flac': 'flac',
  'audio/opus': 'opus',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov',
  'video/x-matroska': 'mkv',
  'video/x-msvideo': 'avi',
  'video/3gpp': '3gp',
  'video/mp2t': 'ts',
  'application/pdf': 'pdf',
  'application/vnd.android.package-archive': 'apk',
  'application/zip': 'zip',
  'application/x-zip-compressed': 'zip',
};

export function mimeToExtension(mimeType?: string): string {
  const clean = (mimeType || '').split(';')[0].trim().toLowerCase();
  return MIME_TO_EXT[clean] || '';
}

export function mapDeviceKindToChatKind(deviceKind: DeviceMessageKind): ChatMessageKind {
  switch (deviceKind) {
    case 'image':
      return 'image';
    case 'audio':
      return 'voice';
    case 'video':
    case 'file':
      return 'file';
    default:
      return 'text';
  }
}

export function mapChatKindToDeviceKind(
  chatKind: ChatMessageKind,
  fileName?: string,
  mimeType?: string
): DeviceMessageKind {
  if (chatKind === 'text') return 'text';
  if (chatKind === 'image') return 'image';
  if (chatKind === 'voice') return 'audio';
  return classifyFileKind(fileName || '', mimeType || '');
}

export function isLocalUploadUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (/^\/api\/uploads\/[a-f0-9]{24}\.[a-z0-9]+$/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return /^\/api\/uploads\/[a-f0-9]{24}\.[a-z0-9]+$/i.test(parsed.pathname);
  } catch {
    return false;
  }
}

export function isPrivateOriginUrl(rawUrl?: string): boolean {
  if (!rawUrl) return false;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.startsWith('ais-dev-') ||
      host.startsWith('ais-pre-')
    );
  } catch {
    return false;
  }
}

export function shouldSyncMediaInlineToWeb(
  mediaUrl: string | undefined,
  fileSize: number,
  maxInlineBytes: number
): boolean {
  if (!mediaUrl || !Number.isFinite(fileSize) || fileSize <= 0) return false;
  if (fileSize > maxInlineBytes) return false;
  return isLocalUploadUrl(mediaUrl) || isPrivateOriginUrl(mediaUrl);
}

export function buildSyncedFileName(
  kind: ChatMessageKind | DeviceMessageKind,
  rawFileName?: string,
  mimeType?: string,
  mediaUrl?: string
): string {
  const cleanName = (rawFileName || '').trim();
  if (cleanName && getFileExtension(cleanName)) {
    return cleanName.slice(0, 120);
  }

  const fromMime = mimeToExtension(mimeType);
  const fromUrl = mediaUrl ? getFileExtension(mediaUrl) : '';
  const ext = fromMime || fromUrl;

  if (cleanName && ext) {
    return `${cleanName}.${ext}`.slice(0, 120);
  }
  if (kind === 'image') return `photo.${ext || 'jpg'}`;
  if (kind === 'voice' || kind === 'audio') return `voice-message.${ext || 'webm'}`;
  if (kind === 'video') return `video.${ext || 'mp4'}`;
  return cleanName ? cleanName.slice(0, 120) : `attachment${ext ? `.${ext}` : ''}`;
}

export function resolveSafeSyncedMime(
  fileName: string,
  rawMime?: string,
  fallbackKind?: ChatMessageKind | DeviceMessageKind
): string {
  const cleanRaw = (rawMime || '').split(';')[0].trim().toLowerCase();
  const resolved = resolveMimeType(fileName, cleanRaw);
  if (resolved && resolved !== 'application/octet-stream') return resolved;
  if (fallbackKind === 'image') return 'image/jpeg';
  if (fallbackKind === 'voice' || fallbackKind === 'audio') return 'audio/webm';
  if (fallbackKind === 'video') return 'video/mp4';
  return 'application/octet-stream';
}

export function buildWebMessageFallbackText(msg: {
  kind: DeviceMessageKind;
  text?: string;
  fileName?: string;
}): string {
  const trimmed = (msg.text || '').trim();
  if (trimmed) return trimmed;
  return msg.fileName ? `[${msg.kind}: ${msg.fileName}]` : `[${msg.kind}]`;
}
