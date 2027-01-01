import type {
  ChatMessage,
  ChatPreference,
  ConversationSummary,
  LinkPlatform,
  LinkPreviewData,
} from '../../shared/types';

const URL_REGEX =
  /(?:https?:\/\/[^\s<>"'()]+|(?:www\.)?(?:facebook\.com|fb\.watch|fb\.com|m\.facebook\.com|tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com|youtube\.com|youtu\.be|instagram\.com)\/[^\s<>"'()]+)/gi;

export function isSafeExternalUrl(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeUrlCandidate(raw: string): string | null {
  const trimmed = raw.trim().replace(/[.,;:!?)\]]+$/, '');
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('file:')) {
    return null;
  }
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!isSafeExternalUrl(withProtocol)) return null;
  try {
    const parsed = new URL(withProtocol);
    if (!parsed.hostname || !parsed.hostname.includes('.')) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function extractUrlsFromText(text: string): string[] {
  if (!text) return [];
  const matches = text.match(URL_REGEX);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of matches) {
    const normalized = normalizeUrlCandidate(m);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  }
  return out;
}

export function extractFirstUrl(text: string): string | null {
  return extractUrlsFromText(text)[0] ?? null;
}

export function detectLinkPlatform(rawUrl: string): LinkPlatform {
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
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      return 'tiktok';
    }
    if (
      host === 'youtube.com' ||
      host.endsWith('.youtube.com') ||
      host === 'youtu.be'
    ) {
      return 'youtube';
    }
    if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
      return 'instagram';
    }
    return 'web';
  } catch {
    return 'web';
  }
}

export function extractDomain(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

export function buildFallbackLinkPreview(rawUrl: string): LinkPreviewData | null {
  const normalized = normalizeUrlCandidate(rawUrl);
  if (!normalized) return null;
  const platform = detectLinkPlatform(normalized);
  const domain = extractDomain(normalized);

  if (platform === 'facebook') {
    const isReel = /\/reel\//i.test(normalized);
    const isVideo = /\/videos?\//i.test(normalized) || domain === 'fb.watch';
    return {
      url: normalized,
      platform,
      domain,
      siteName: 'Facebook',
      title: isReel ? 'Facebook Reel' : isVideo ? 'Facebook Video' : 'Facebook Post',
      description: 'Tap to open this link on Facebook',
    };
  }

  if (platform === 'tiktok') {
    return {
      url: normalized,
      platform,
      domain,
      siteName: 'TikTok',
      title: 'TikTok Video',
      description: 'Tap to watch this video on TikTok',
    };
  }

  if (platform === 'youtube') {
    return {
      url: normalized,
      platform,
      domain,
      siteName: 'YouTube',
      title: 'YouTube Video',
      description: 'Tap to watch on YouTube',
    };
  }

  if (platform === 'instagram') {
    const isReel = /\/reels?\//i.test(normalized);
    return {
      url: normalized,
      platform,
      domain,
      siteName: 'Instagram',
      title: isReel ? 'Instagram Reel' : 'Instagram Post',
      description: 'Tap to view on Instagram',
    };
  }

  return {
    url: normalized,
    platform: 'web',
    domain,
    siteName: domain || 'Website',
    title: domain || normalized,
    description: normalized.length > 96 ? `${normalized.slice(0, 96)}…` : normalized,
  };
}

export function sanitizeLinkPreview(input: unknown): LinkPreviewData | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const d = input as Record<string, unknown>;
  const rawUrl = typeof d.url === 'string' ? normalizeUrlCandidate(d.url) : null;
  if (!rawUrl) return undefined;
  const platform = detectLinkPlatform(rawUrl);
  const domain = extractDomain(rawUrl);
  const title =
    typeof d.title === 'string' && d.title.trim()
      ? d.title.trim().slice(0, 140)
      : domain || rawUrl;
  const description =
    typeof d.description === 'string' && d.description.trim()
      ? d.description.trim().slice(0, 260)
      : undefined;
  const siteName =
    typeof d.siteName === 'string' && d.siteName.trim()
      ? d.siteName.trim().slice(0, 60)
      : undefined;
  const rawImage = typeof d.imageUrl === 'string' ? d.imageUrl.trim() : '';
  const imageUrl =
    rawImage && isSafeExternalUrl(rawImage) && rawImage.length <= 500 ? rawImage : undefined;

  return {
    url: rawUrl,
    title,
    ...(description ? { description } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(siteName ? { siteName } : {}),
    domain,
    platform,
  };
}

export function isMessageVisibleForUser(msg: ChatMessage, uid: string): boolean {
  if (!msg) return false;
  if (msg.deletedFor && msg.deletedFor[uid] === true) return false;
  return true;
}

export function applyChatPrefsAndPartition(
  conversations: ConversationSummary[],
  prefs: Record<string, ChatPreference>
): { active: ConversationSummary[]; archived: ConversationSummary[] } {
  const active: ConversationSummary[] = [];
  const archived: ConversationSummary[] = [];

  for (const conv of conversations) {
    const convId = conv.conversationId || conv.lastMessage.conversationId;
    const pref = prefs[convId];

    // If user deleted this chat locally, keep it hidden until a newer message arrives
    if (pref?.deletedAt && conv.lastMessage.createdAt <= pref.deletedAt) {
      continue;
    }

    const enriched: ConversationSummary = {
      ...conv,
      conversationId: convId,
      pinned: Boolean(pref?.pinned),
      pinnedAt: pref?.pinnedAt,
      archived: Boolean(pref?.archived),
      archivedAt: pref?.archivedAt,
    };

    if (enriched.archived) {
      archived.push(enriched);
    } else {
      active.push(enriched);
    }
  }

  const sortByPinThenTime = (a: ConversationSummary, b: ConversationSummary) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    if (a.pinned && b.pinned) {
      const pTime = (b.pinnedAt || 0) - (a.pinnedAt || 0);
      if (pTime !== 0) return pTime;
    }
    return b.lastMessage.createdAt - a.lastMessage.createdAt;
  };

  active.sort(sortByPinThenTime);
  archived.sort(sortByPinThenTime);

  return { active, archived };
}

export function formatBytesCompact(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
