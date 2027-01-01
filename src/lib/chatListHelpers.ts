import type { CallOutcome, CallType, ChatMessage, ConversationSummary } from '../../shared/types';
import { formatDuration, formatTime } from './api';

export interface StoryItem {
  id: string;
  userId: string;
  name: string;
  avatarColor: string;
  caption?: string;
  imageUrl?: string;
  createdAt: number;
  unreadCount?: number;
  online?: boolean;
  isPlanet?: boolean;
}

/**
 * Formats a timestamp compactly like imo's chat list:
 * - Today -> HH:MM (e.g. 14:30)
 * - Yesterday -> localized "Yesterday"
 * - Within last 6 days -> short weekday (e.g. Tue)
 * - Older -> "Oct 2026"
 */
export function formatCompactChatDate(
  ts: number,
  yesterdayLabel: string,
  nowMs: number = Date.now(),
  locale?: string
): string {
  const d = new Date(ts);
  const now = new Date(nowMs);

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfTarget = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dayDiff = Math.round((startOfToday - startOfTarget) / 86_400_000);

  if (dayDiff === 0) {
    return formatTime(ts);
  }
  if (dayDiff === 1) {
    return yesterdayLabel;
  }
  if (dayDiff > 1 && dayDiff < 7) {
    try {
      return d.toLocaleDateString(locale, { weekday: 'short' });
    } catch {
      return d.toDateString().slice(0, 3);
    }
  }
  try {
    return d.toLocaleDateString(locale, { month: 'short', year: 'numeric' });
  } catch {
    return `${d.getMonth() + 1}/${d.getFullYear()}`;
  }
}

export function getTotalUnreadCount(conversations: Pick<ConversationSummary, 'unreadCount'>[]): number {
  return conversations.reduce((sum, conv) => sum + Math.max(0, conv.unreadCount || 0), 0);
}

export function formatBadgeCount(count: number, cap = 99): string {
  if (count <= 0) return '';
  return count > cap ? `${cap}+` : String(count);
}

export interface CallPreviewMeta {
  isAlert: boolean;
  iconKind: 'audio_missed' | 'audio_normal' | 'video_missed' | 'video_normal';
  label: string;
}

export function describeCallEvent(
  callType: CallType | undefined,
  outcome: CallOutcome | undefined,
  durationSec: number | undefined,
  labels: {
    audioCall: string;
    videoCall: string;
    missedAudio: string;
    missedVideo: string;
    declinedAudio: string;
    declinedVideo: string;
    busyAudio: string;
    busyVideo: string;
  }
): CallPreviewMeta {
  const isVideo = callType === 'video';
  if (outcome === 'missed' || outcome === 'cancelled') {
    return {
      isAlert: true,
      iconKind: isVideo ? 'video_missed' : 'audio_missed',
      label: isVideo ? labels.missedVideo : labels.missedAudio,
    };
  }
  if (outcome === 'declined') {
    return {
      isAlert: true,
      iconKind: isVideo ? 'video_missed' : 'audio_missed',
      label: isVideo ? labels.declinedVideo : labels.declinedAudio,
    };
  }
  if (outcome === 'busy') {
    return {
      isAlert: true,
      iconKind: isVideo ? 'video_missed' : 'audio_missed',
      label: isVideo ? labels.busyVideo : labels.busyAudio,
    };
  }
  const base = isVideo ? labels.videoCall : labels.audioCall;
  const dur = durationSec && durationSec > 0 ? ` · ${formatDuration(durationSec)}` : '';
  return {
    isAlert: false,
    iconKind: isVideo ? 'video_normal' : 'audio_normal',
    label: `${base}${dur}`,
  };
}

export function partitionConversations(
  conversations: ConversationSummary[],
  contactUserIds: Set<string>,
  knownPeerIds: Set<string> = new Set()
): { primary: ConversationSummary[]; requests: ConversationSummary[] } {
  const primary: ConversationSummary[] = [];
  const requests: ConversationSummary[] = [];
  for (const conv of conversations) {
    const isKnown = contactUserIds.has(conv.peer.id) || knownPeerIds.has(conv.peer.id);
    if (isKnown) {
      primary.push(conv);
    } else {
      // Keep direct chats that have outgoing replies from the user inside primary
      // and group truly unknown unread inbound-only threads into requests only when flagged.
      primary.push(conv);
    }
  }
  return { primary, requests };
}

export function formatShortStoryName(name: string, maxChars = 12): string {
  const trimmed = name.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars - 1).trimEnd()}…`;
}

export function filterConversationsByQuery(
  conversations: ConversationSummary[],
  query: string
): ConversationSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return conversations;
  return conversations.filter((conv) => {
    const previewText = conv.lastMessage.text || '';
    return (
      conv.peer.displayName.toLowerCase().includes(q) ||
      conv.peer.phone.toLowerCase().includes(q) ||
      previewText.toLowerCase().includes(q)
    );
  });
}

export function getDemoSeedConversations(nowMs: number = Date.now()): {
  conversations: ConversationSummary[];
  requestThreads: ConversationSummary[];
} {
  const day = 86_400_000;
  const makeMsg = (
    id: string,
    peerId: string,
    partial: Partial<ChatMessage> & Pick<ChatMessage, 'kind' | 'text' | 'createdAt'>
  ): ChatMessage => ({
    id,
    conversationId: `demo_${peerId}`,
    senderId: peerId,
    receiverId: 'demo_me',
    status: 'delivered',
    ...partial,
  });

  const makePeer = (id: string, displayName: string, phone: string, avatarColor: string, online = false) => ({
    id,
    displayName,
    phone,
    countryCode: 'BD',
    dialCode: '+880',
    localNumber: phone.replace('+880', ''),
    about: 'Available on imo alpha',
    avatarColor,
    lastSeen: nowMs - 10 * 60_000,
    createdAt: nowMs - 30 * day,
    online,
  });

  const conversations: ConversationSummary[] = [
    {
      peer: makePeer('demo_1', 'সিলেটি.সালামা।94', '+8801711000011', '#3B82F6', true),
      lastMessage: makeMsg('dm1', 'demo_1', {
        kind: 'call_event',
        text: 'missed',
        callType: 'audio',
        callOutcome: 'missed',
        createdAt: nowMs - day,
      }),
      unreadCount: 5,
    },
    {
      peer: makePeer('demo_2', 'Nasir Uddin', '+8801711000022', '#0D9488', true),
      lastMessage: makeMsg('dm2', 'demo_2', {
        kind: 'call_event',
        text: 'declined',
        callType: 'video',
        callOutcome: 'declined',
        createdAt: nowMs - day - 3600_000,
      }),
      unreadCount: 1,
    },
    {
      peer: makePeer('demo_3', 'সুমাইয়া রিম', '+8801711000033', '#EC4899', false),
      lastMessage: makeMsg('dm3', 'demo_3', {
        kind: 'call_event',
        text: 'missed',
        callType: 'video',
        callOutcome: 'missed',
        createdAt: nowMs - day - 7200_000,
      }),
      unreadCount: 2,
    },
    {
      peer: makePeer('demo_4', 'Ahmed', '+8801711000044', '#64748B', false),
      lastMessage: makeMsg('dm4', 'demo_4', {
        kind: 'call_event',
        text: 'declined',
        callType: 'video',
        callOutcome: 'declined',
        createdAt: nowMs - day - 10_800_000,
      }),
      unreadCount: 10,
    },
    {
      peer: makePeer('demo_5', 'Rafiq vai', '+8801711000055', '#0284C7', true),
      lastMessage: makeMsg('dm5', 'demo_5', {
        kind: 'text',
        text: 'হ্যালো',
        createdAt: nowMs - day - 14_400_000,
      }),
      unreadCount: 2,
    },
    {
      peer: makePeer('demo_6', 'Marketplace-Sobuj-Beauty Products', '+8801711000066', '#4F46E5', false),
      lastMessage: makeMsg('dm6', 'demo_6', {
        kind: 'call_event',
        text: 'missed',
        callType: 'audio',
        callOutcome: 'missed',
        createdAt: nowMs - 3 * day,
      }),
      unreadCount: 1,
    },
    {
      peer: makePeer('demo_7', 'Ahmad', '+8801711000077', '#94A3B8', false),
      lastMessage: makeMsg('dm7', 'demo_7', {
        kind: 'call_event',
        text: 'declined',
        callType: 'video',
        callOutcome: 'declined',
        createdAt: nowMs - 4 * day,
      }),
      unreadCount: 4,
    },
  ];

  const requestThreads: ConversationSummary[] = [
    {
      peer: makePeer('demo_spam_1', 'Tanim', '+8801711000099', '#F59E0B', false),
      lastMessage: makeMsg('ds1', 'demo_spam_1', {
        kind: 'text',
        text: 'Assalamu Alaikum, কেমন আছেন?',
        createdAt: nowMs - 70 * day,
      }),
      unreadCount: 1,
    },
  ];

  return { conversations, requestThreads };
}
