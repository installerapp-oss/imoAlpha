export type Language = 'en' | 'bn';

export type CallType = 'audio' | 'video';

export type CallDirection = 'incoming' | 'outgoing';

export type CallOutcome = 'answered' | 'missed' | 'declined' | 'cancelled' | 'busy';

export type MessageKind = 'text' | 'image' | 'voice' | 'file' | 'call_event';

export type MessageStatus = 'sent' | 'delivered' | 'read';

export type LinkPlatform = 'facebook' | 'tiktok' | 'youtube' | 'instagram' | 'web';

export interface LinkPreviewData {
  url: string;
  title: string;
  description?: string;
  imageUrl?: string;
  siteName?: string;
  domain: string;
  platform: LinkPlatform;
}

export interface ChatPreference {
  conversationId: string;
  pinned?: boolean;
  pinnedAt?: number;
  archived?: boolean;
  archivedAt?: number;
  deletedAt?: number;
}

export interface UserProfile {
  id: string;
  phone: string; // E.164 normalized e.g. +966501234567
  countryCode: string; // e.g. SA, BD
  dialCode: string; // e.g. +966
  localNumber: string; // e.g. 501234567
  displayName: string;
  about: string;
  avatarColor: string;
  avatarUrl?: string;
  imoId?: string;
  badge?: string;
  email?: string;
  profileBg?: string;
  musicTrack?: string;
  diamonds?: number;
  followersCount?: number;
  premiumActive?: boolean;
  premiumPlan?: 'monthly' | 'diamonds' | 'yearly';
  decorationFrame?: string;
  familyName?: string;
  lastSeen: number;
  createdAt: number;
  online?: boolean;
  verified?: boolean;
  verifiedAt?: number;
}

export type PrivacyVisibility = 'everyone' | 'contacts' | 'nobody';
export type AutoDownloadMode = 'always' | 'wifi' | 'never';
export type DarkModePreference = 'light' | 'dark' | 'system';
export type NotificationQuickMode = 'all' | 'communication' | 'none';

export interface UserSettings {
  theme: 'light' | 'dark';
  darkModePref: DarkModePreference;
  localeCode: string;
  lastSeenVisibility: PrivacyVisibility;
  readReceipts: boolean;
  screenshotGuard: boolean;
  appLockEnabled: boolean;
  appLockPinHash?: string;
  loginProtection: boolean;
  passkeyEnabled: boolean;
  familyGuardPhone?: string;
  inactivityMonths: 3 | 6 | 12 | 24;
  autoDownloadMedia: AutoDownloadMode;
  notificationPreview: boolean;
  notifQuickMode: NotificationQuickMode;
  notifCalls: boolean;
  notifFriendMessages: boolean;
  notifGroupMessages: boolean;
  notifFriendsActivity: boolean;
  notifVoiceClub: boolean;
  notifStory: boolean;
  notifServiceChannel: boolean;
  notifTrending: boolean;
  showCallsTab: boolean;
  showVoiceClub: boolean;
  showPlanet: boolean;
  pressEnterToSend: boolean;
  peopleYouMayKnow: boolean;
  callerTune: string;
  autoSaveReceive: boolean;
  autoSaveSend: boolean;
  multiDevice: boolean;
  iBubbleEnabled: boolean;
  soundEnabled: boolean;
  lastBackupAt?: number;
  lastTaskClaimDate?: string;
  updatedAt?: number;
}

export interface LinkedDevice {
  id: string;
  label: string;
  platform: string;
  createdAt: number;
  lastActiveAt: number;
  isCurrent?: boolean;
}

export interface StoryAlbumItem {
  id: string;
  userId: string;
  caption: string;
  createdAt: number;
}

export interface FamilyGroup {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  memberCount: number;
  createdAt: number;
}

export interface SavedAccountEntry {
  id: string;
  phone: string;
  displayName: string;
  avatarColor: string;
  avatarUrl?: string;
  verified?: boolean;
  lastUsedAt: number;
}

export type VoiceRoomCategory = 'party' | 'couple' | 'music' | 'topic' | 'ludo' | 'game' | 'talent';

export interface VoiceRoomItem {
  id: string;
  title: string;
  roomCode: string;
  hostId: string;
  hostName: string;
  hostAvatarColor: string;
  hostAvatarUrl?: string;
  topic?: string;
  category?: VoiceRoomCategory;
  memberCount?: number;
  isPk?: boolean;
  createdAt: number;
}

export interface GroupItem {
  id: string;
  name: string;
  ownerId: string;
  ownerName: string;
  avatarColor: string;
  memberIds: string[];
  memberCount: number;
  createdAt: number;
}

export interface ChannelItem {
  id: string;
  name: string;
  description?: string;
  ownerId: string;
  ownerName: string;
  avatarColor: string;
  followerCount: number;
  followers?: Record<string, boolean>;
  createdAt: number;
}

export interface FeedbackEntry {
  id: string;
  userId: string;
  category: 'bug' | 'feature' | 'account' | 'other';
  message: string;
  status: 'received' | 'reviewed';
  createdAt: number;
}

export interface MyFileItem {
  id: string;
  conversationId: string;
  peerId: string;
  kind: 'image' | 'voice' | 'file';
  url: string;
  fileName: string;
  fileSize?: number;
  fileMime?: string;
  mediaDuration?: number;
  senderId: string;
  createdAt: number;
}

export interface ContactEntry {
  ownerId: string;
  contactUserId: string;
  savedName?: string;
  addedAt: number;
  user: UserProfile;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  receiverId: string;
  kind: MessageKind;
  text: string;
  mediaUrl?: string;
  mediaDuration?: number; // seconds for voice notes or calls
  fileName?: string;
  fileSize?: number;
  fileMime?: string;
  linkPreview?: LinkPreviewData;
  callType?: CallType;
  callOutcome?: CallOutcome;
  deletedFor?: Record<string, boolean>;
  deletedForEveryone?: boolean;
  deletedAt?: number;
  deletedBy?: string;
  status: MessageStatus;
  createdAt: number;
}

export interface CallRecord {
  id: string;
  callerId: string;
  calleeId: string;
  callType: CallType;
  outcome: CallOutcome;
  durationSec: number;
  startedAt: number;
  endedAt: number;
  peer?: UserProfile;
  direction?: CallDirection;
}

export interface ConversationSummary {
  conversationId?: string;
  peer: UserProfile;
  lastMessage: ChatMessage;
  unreadCount: number;
  pinned?: boolean;
  pinnedAt?: number;
  archived?: boolean;
  archivedAt?: number;
}

export interface BootstrapPayload {
  me: UserProfile;
  contacts: ContactEntry[];
  conversations: ConversationSummary[];
  calls: CallRecord[];
  directoryUsers: UserProfile[];
  onlineUserIds: string[];
}

export interface ActiveCallSession {
  callId: string;
  peer: UserProfile;
  callType: CallType;
  direction: CallDirection;
  phase: 'outgoing' | 'ringing' | 'incoming' | 'connecting' | 'connected' | 'ended';
  startedAt: number;
  connectedAt?: number;
  endReason?: string;
  remoteMuted?: boolean;
  remoteCameraOff?: boolean;
  roomCode?: string;
}

// WebSocket Client -> Server events
export type ClientWsMessage =
  | {
      type: 'auth';
      userId: string;
      displayName?: string;
      avatarColor?: string;
      phoneMasked?: string;
    }
  | { type: 'ping' }
  | {
      type: 'message:send';
      tempId: string;
      toUserId: string;
      kind: MessageKind;
      text: string;
      mediaUrl?: string;
      mediaDuration?: number;
    }
  | { type: 'message:read'; peerId: string }
  | { type: 'typing:start'; toUserId: string }
  | { type: 'typing:stop'; toUserId: string }
  | { type: 'call:invite'; callId: string; toUserId: string; callType: CallType; roomCode?: string }
  | { type: 'call:ringing'; callId: string; toUserId: string }
  | { type: 'call:accept'; callId: string; toUserId: string }
  | { type: 'call:decline'; callId: string; toUserId: string }
  | { type: 'call:busy'; callId: string; toUserId: string }
  | { type: 'call:cancel'; callId: string; toUserId: string }
  | { type: 'call:offer'; callId: string; toUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'call:answer'; callId: string; toUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'call:ice'; callId: string; toUserId: string; candidate: RTCIceCandidateInit }
  | { type: 'call:end'; callId: string; toUserId: string; durationSec?: number }
  | {
      type: 'call:media-state';
      callId: string;
      toUserId: string;
      muted: boolean;
      cameraOff: boolean;
    }
  | {
      type: 'call:switch-video';
      callId: string;
      toUserId: string;
    }
  | {
      type: 'call:screen-room';
      callId: string;
      toUserId: string;
      roomCode: string;
    }
  | {
      type: 'room:join';
      roomCode: string;
      callType: CallType;
    };

// WebSocket Server -> Client events
export type ServerWsMessage =
  | { type: 'auth:ok'; userId: string; onlineUserIds: string[] }
  | { type: 'pong' }
  | { type: 'presence:update'; userId: string; online: boolean; lastSeen: number }
  | { type: 'user:registered'; user: UserProfile }
  | { type: 'message:new'; message: ChatMessage; tempId?: string; sender?: UserProfile }
  | { type: 'message:status'; conversationId: string; messageIds: string[]; status: MessageStatus }
  | { type: 'typing:start'; fromUserId: string }
  | { type: 'typing:stop'; fromUserId: string }
  | { type: 'call:incoming'; callId: string; fromUser: UserProfile; callType: CallType; roomCode?: string }
  | { type: 'call:ringing'; callId: string; fromUserId: string }
  | { type: 'call:accepted'; callId: string; fromUserId: string }
  | { type: 'call:declined'; callId: string; fromUserId: string }
  | { type: 'call:busy'; callId: string; fromUserId: string }
  | { type: 'call:cancelled'; callId: string; fromUserId: string }
  | { type: 'call:offer'; callId: string; fromUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'call:answer'; callId: string; fromUserId: string; sdp: RTCSessionDescriptionInit }
  | { type: 'call:ice'; callId: string; fromUserId: string; candidate: RTCIceCandidateInit }
  | { type: 'call:ended'; callId: string; fromUserId: string; reason?: string }
  | {
      type: 'call:media-state';
      callId: string;
      fromUserId: string;
      muted: boolean;
      cameraOff: boolean;
    }
  | { type: 'call:switch-video'; callId: string; fromUserId: string }
  | { type: 'call:screen-room'; callId: string; fromUserId: string; roomCode: string }
  | { type: 'call:log'; record: CallRecord }
  | { type: 'call:offline'; callId: string; toUserId: string; targetName?: string }
  | { type: 'room:waiting'; roomCode: string }
  | { type: 'room:matched'; roomCode: string; peer: UserProfile; callType: CallType; initiator: boolean; callId: string }
  | { type: 'error'; message: string };
