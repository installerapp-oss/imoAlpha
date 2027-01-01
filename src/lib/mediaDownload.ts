import { isNativeAndroidCapacitor, saveNativeMediaFile } from './capacitorScreenBridge';
import { getBackendOrigin } from './native';

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  mp4: 'video/mp4',
  webm: 'video/webm',
  mov: 'video/quicktime',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  '3gp': 'video/3gpp',
  m4v: 'video/mp4',
  ts: 'video/mp2t',
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  opus: 'audio/opus',
  apk: 'application/vnd.android.package-archive',
  pdf: 'application/pdf',
  txt: 'text/plain',
  csv: 'text/csv',
  md: 'text/markdown',
  rtf: 'application/rtf',
  epub: 'application/epub+zip',
  zip: 'application/zip',
  rar: 'application/vnd.rar',
  '7z': 'application/x-7z-compressed',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  odp: 'application/vnd.oasis.opendocument.presentation',
  json: 'application/json',
  xml: 'application/xml',
};

const VIDEO_EXTS = new Set(['mp4', 'webm', 'mov', 'mkv', 'm4v', 'avi', '3gp', 'ts']);
const AUDIO_EXTS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'opus']);
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'bmp', 'avif', 'heic', 'heif']);

export function getFileExtension(fileName = ''): string {
  const clean = fileName.trim().split('?')[0].split('#')[0];
  const idx = clean.lastIndexOf('.');
  if (idx < 0 || idx === clean.length - 1) return '';
  return clean.slice(idx + 1).toLowerCase();
}

export function resolveMimeType(fileName: string, rawMime?: string): string {
  const cleanMime = (rawMime || '').trim().toLowerCase();
  if (cleanMime && cleanMime !== 'application/octet-stream') {
    return cleanMime.slice(0, 128);
  }
  const ext = getFileExtension(fileName);
  return (EXT_TO_MIME[ext] || 'application/octet-stream').slice(0, 128);
}

export function resolveMediaUrl(rawUrl?: string): string {
  if (!rawUrl) return '';
  if (/^(https?:|blob:|data:)/i.test(rawUrl)) return rawUrl;
  if (rawUrl.startsWith('/')) {
    const origin = getBackendOrigin();
    return origin ? `${origin}${rawUrl}` : rawUrl;
  }
  return rawUrl;
}

export function isVideoAttachment(fileName?: string, mimeType?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('video/')) return true;
  return VIDEO_EXTS.has(getFileExtension(fileName));
}

export function isAudioAttachment(fileName?: string, mimeType?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('audio/')) return true;
  return AUDIO_EXTS.has(getFileExtension(fileName));
}

export function isImageAttachment(fileName?: string, mimeType?: string): boolean {
  const mime = (mimeType || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return IMAGE_EXTS.has(getFileExtension(fileName));
}

export function getFileBadgeLabel(fileName?: string, mimeType?: string): string {
  const ext = getFileExtension(fileName);
  if (ext === 'apk' || mimeType === 'application/vnd.android.package-archive') return 'APK';
  if (ext === 'pdf' || mimeType === 'application/pdf') return 'PDF';
  if (ext === 'doc' || ext === 'docx' || ext === 'odt') return 'DOC';
  if (ext === 'xls' || ext === 'xlsx' || ext === 'ods' || ext === 'csv') return 'XLS';
  if (ext === 'ppt' || ext === 'pptx' || ext === 'odp') return 'PPT';
  if (ext === 'zip' || ext === 'rar' || ext === '7z') return 'ZIP';
  if (ext === 'epub') return 'BOOK';
  if (ext === 'txt' || ext === 'md' || ext === 'rtf') return 'TXT';
  if (ext && ext.length <= 4) return ext.toUpperCase();
  return 'FILE';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file data'));
    reader.readAsDataURL(blob);
  });
}

export function normalizeStreamUrl(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (/^\/api\/uploads\/[a-f0-9]{24}\.[a-z0-9]+$/i.test(trimmed)) {
    return trimmed;
  }
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('file:')) {
    return null;
  }
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
  if (!parsed.hostname || !parsed.hostname.includes('.')) return null;

  const host = parsed.hostname.toLowerCase();

  // Convert Google Drive share links into direct download/stream links
  if (host === 'drive.google.com') {
    const fileMatch = parsed.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    const idParam = parsed.searchParams.get('id');
    const fileId = fileMatch?.[1] || idParam;
    if (fileId) {
      return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`;
    }
  }

  // Convert Dropbox share links into raw streaming URLs
  if (host === 'www.dropbox.com' || host === 'dropbox.com') {
    parsed.searchParams.delete('dl');
    parsed.searchParams.set('raw', '1');
    return parsed.toString();
  }

  return parsed.toString();
}

export function inferFileNameFromUrl(rawUrl: string, fallback = 'stream-file'): string {
  try {
    const resolved = resolveMediaUrl(rawUrl);
    const parsed = new URL(resolved, 'https://example.com');
    const host = parsed.hostname.toLowerCase();
    if (host === 'drive.google.com') return 'Google Drive File';
    if (host.includes('dropbox.com')) {
      const seg = parsed.pathname.split('/').filter(Boolean).pop();
      if (seg) return decodeURIComponent(seg).slice(0, 120);
      return 'Dropbox File';
    }
    const lastSegment = parsed.pathname.split('/').filter(Boolean).pop();
    if (lastSegment) {
      const decoded = decodeURIComponent(lastSegment).trim();
      if (decoded && decoded.length <= 120) return decoded;
    }
    return fallback;
  } catch {
    return fallback;
  }
}

export async function saveAttachmentFile(options: {
  url: string;
  fileName?: string;
  mimeType?: string;
}): Promise<{ saved: boolean; location?: string }> {
  const resolvedUrl = resolveMediaUrl(options.url);
  if (!resolvedUrl) {
    throw new Error('Missing file URL');
  }
  const safeName = (options.fileName || 'attachment').trim() || 'attachment';
  const safeMime = resolveMimeType(safeName, options.mimeType);

  if (isNativeAndroidCapacitor()) {
    try {
      const response = await fetch(resolvedUrl);
      if (!response.ok) {
        throw new Error('Could not fetch file for saving');
      }
      const contentLen = Number(response.headers.get('content-length') || 0);
      // Avoid loading huge files (> 40 MB) into WebView RAM as base64 — hand off to system browser/downloader
      if (contentLen > 40 * 1024 * 1024 && /^https?:\/\//i.test(resolvedUrl)) {
        const a = document.createElement('a');
        a.href = resolvedUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return { saved: true, location: 'browser downloader' };
      }
      const blob = await response.blob();
      const base64Data = await blobToBase64(blob);
      const saved = await saveNativeMediaFile({
        fileName: safeName,
        mimeType: safeMime,
        base64Data,
      });
      if (!saved.saved) {
        throw new Error('Could not save file to Downloads');
      }
      return saved;
    } catch (err) {
      // External HTTPS stream links (e.g. Google Drive/Dropbox) may block CORS fetch; open directly for native download
      if (/^https?:\/\//i.test(resolvedUrl)) {
        const a = document.createElement('a');
        a.href = resolvedUrl;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return { saved: true, location: 'browser downloader' };
      }
      throw err;
    }
  }

  const a = document.createElement('a');
  a.href = resolvedUrl;
  a.download = safeName;
  a.target = /^https?:\/\//i.test(resolvedUrl) && !resolvedUrl.startsWith(window.location.origin) ? '_blank' : '';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return { saved: true };
}
