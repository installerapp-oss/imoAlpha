import type {
  BootstrapPayload,
  ChatMessage,
  ContactEntry,
  UserProfile,
} from '../../shared/types';
import { getBackendOrigin, getWebSocketUrl } from './native';

async function jsonRequest<T>(url: string, init?: RequestInit): Promise<T> {
  const fullUrl = url.startsWith('http') ? url : `${getBackendOrigin()}${url}`;
  const res = await fetch(fullUrl, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  register(payload: {
    phone: string;
    countryCode: string;
    dialCode: string;
    localNumber: string;
    displayName: string;
    syncContacts: boolean;
  }) {
    return jsonRequest<{ user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateMe(payload: {
    userId: string;
    displayName?: string;
    about?: string;
    avatarColor?: string;
  }) {
    return jsonRequest<{ user: UserProfile }>('/api/me', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  bootstrap(userId: string) {
    return jsonRequest<BootstrapPayload>(`/api/bootstrap?userId=${encodeURIComponent(userId)}`);
  },

  searchUsers(q: string, me: string) {
    return jsonRequest<{ users: UserProfile[] }>(
      `/api/users/search?q=${encodeURIComponent(q)}&me=${encodeURIComponent(me)}`
    );
  },

  findByPhone(phone: string) {
    return jsonRequest<{ user: UserProfile }>(
      `/api/users/by-phone?phone=${encodeURIComponent(phone)}`
    );
  },

  addContact(payload: { ownerId: string; phone?: string; savedName?: string; contactUserId?: string }) {
    return jsonRequest<{ contact: ContactEntry }>('/api/contacts', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  removeContact(ownerId: string, contactUserId: string) {
    return jsonRequest<{ ok: boolean }>(
      `/api/contacts/${encodeURIComponent(contactUserId)}?ownerId=${encodeURIComponent(ownerId)}`,
      { method: 'DELETE' }
    );
  },

  getMessages(userId: string, peerId: string) {
    return jsonRequest<{ messages: ChatMessage[] }>(
      `/api/messages/${encodeURIComponent(peerId)}?userId=${encodeURIComponent(userId)}`
    );
  },

  uploadDataUrl(dataUrl: string, fileName?: string) {
    return jsonRequest<{ url: string; fileName?: string; fileSize?: number; fileMime?: string }>(
      '/api/upload',
      {
        method: 'POST',
        body: JSON.stringify({ dataUrl, fileName }),
      }
    );
  },

  uploadStream(
    file: File,
    mimeType?: string,
    onProgress?: (percent: number) => void
  ): Promise<{ url: string; fileName: string; fileSize: number; fileMime: string }> {
    const origin = getBackendOrigin();
    const endpoint = `${origin}/api/upload-stream`;
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', endpoint, true);
      xhr.setRequestHeader('Content-Type', 'application/octet-stream');
      xhr.setRequestHeader('X-File-Name', encodeURIComponent(file.name || 'attachment'));
      if (mimeType || file.type) {
        xhr.setRequestHeader('X-File-Mime', (mimeType || file.type).split(';')[0].trim());
      }
      if (xhr.upload && onProgress) {
        xhr.upload.onprogress = (ev) => {
          if (ev.lengthComputable && ev.total > 0) {
            onProgress(Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
          }
        };
      }
      xhr.onload = () => {
        let parsed: Record<string, unknown> = {};
        try {
          parsed = JSON.parse(xhr.responseText || '{}') as Record<string, unknown>;
        } catch {
          parsed = {};
        }
        if (xhr.status >= 200 && xhr.status < 300 && typeof parsed.url === 'string') {
          onProgress?.(100);
          resolve({
            url: parsed.url,
            fileName: typeof parsed.fileName === 'string' ? parsed.fileName : file.name,
            fileSize: typeof parsed.fileSize === 'number' ? parsed.fileSize : file.size,
            fileMime: typeof parsed.fileMime === 'string' ? parsed.fileMime : file.type,
          });
        } else {
          reject(
            new Error(
              typeof parsed.error === 'string'
                ? parsed.error
                : `Stream upload failed (${xhr.status})`
            )
          );
        }
      };
      xhr.onerror = () => reject(new Error('Stream upload server unreachable'));
      xhr.ontimeout = () => reject(new Error('Stream upload timed out'));
      xhr.send(file);
    });
  },

  fetchLinkPreview(url: string) {
    return jsonRequest<{
      preview: {
        url: string;
        title: string;
        description?: string;
        imageUrl?: string;
        siteName?: string;
        domain: string;
        platform: 'facebook' | 'tiktok' | 'youtube' | 'instagram' | 'web';
      };
    }>(`/api/link-preview?url=${encodeURIComponent(url)}`);
  },
};

export function formatDuration(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(sec / 3600);
  const mins = Math.floor((sec % 3600) / 60);
  const rem = sec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(rem)}` : `${pad(mins)}:${pad(rem)}`;
}

export function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

export function formatShortDate(ts: number, todayLabel: string, yesterdayLabel: string): string {
  const d = new Date(ts);
  const now = new Date();
  const isToday =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (isToday) return formatTime(ts);

  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  const isYesterday =
    d.getFullYear() === y.getFullYear() &&
    d.getMonth() === y.getMonth() &&
    d.getDate() === y.getDate();
  if (isYesterday) return yesterdayLabel;

  void todayLabel;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function makeWsUrl(): string {
  return getWebSocketUrl();
}

export function makeRoomCode(): string {
  const digits = Math.floor(1000 + Math.random() * 9000);
  return `IMO-${digits}`;
}

function getFirstGrapheme(word: string): string {
  if (!word) return '';
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const first = seg.segment(word)[Symbol.iterator]().next();
    return first.done ? word.charAt(0) : first.value.segment;
  }
  return Array.from(word)[0] || '';
}

export function getInitials(name: string): string {
  const clean = name.trim();
  if (!clean) return 'IA';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    const a = getFirstGrapheme(parts[0]);
    const b = getFirstGrapheme(parts[1]);
    return `${a}${b}`.toUpperCase();
  }
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    const graphemes = Array.from(seg.segment(clean), (s) => s.segment);
    return graphemes.slice(0, 2).join('').toUpperCase();
  }
  return Array.from(clean).slice(0, 2).join('').toUpperCase();
}
