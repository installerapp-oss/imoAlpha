import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  Camera,
  Check,
  ChevronRight,
  Copy,
  MessageCircle,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Plus,
  Search,
  Video,
  X,
} from 'lucide-react';
import type {
  ActiveCallSession,
  CallOutcome,
  CallRecord,
  CallType,
  ChatMessage,
  ChatPreference,
  ClientWsMessage,
  ContactEntry,
  ConversationSummary,
  Language,
  LinkPreviewData,
  SavedAccountEntry,
  ServerWsMessage,
  UserProfile,
  UserSettings,
} from '../shared/types';
import { Avatar } from './components/Avatar';
import { CallOverlay } from './components/CallOverlay';
import { ChatListRow } from './components/ChatListRow';
import { ChatPane } from './components/ChatPane';
import { ChatTopBar, type TopBarTab } from './components/ChatTopBar';
import { ImoAlphaLogo } from './components/ImoAlphaLogo';
import { InviteDialModal } from './components/InviteDialModal';
import { LiveQrModal } from './components/LiveQrModal';
import { PhoneContactsPanel } from './components/PhoneContactsPanel';
import { PhoneOnboarding, type OtpRecoveryState } from './components/PhoneOnboarding';
import { ProfileView } from './components/ProfileView';
import { QuickActionsSheet } from './components/QuickActionsSheet';
import { RoomsExploreView } from './components/RoomsExploreView';
import {
  ScreenShereConnector,
  type BridgeStatus,
  type ScreenShereConnectorHandle,
} from './components/ScreenShereConnector';
import { StoryModal } from './components/StoryModal';
import { StoryStrip } from './components/StoryStrip';
import {
  filterConversationsByQuery,
  getTotalUnreadCount,
  type StoryItem,
} from './lib/chatListHelpers';
import {
  markOtpVerificationStatus,
  subscribeCopyTrigger,
  type OtpGuardState,
} from './lib/rtdbPhoneSync';
import {
  DEFAULT_ADMIN_PROFILE_ID,
  findAdminProfileById,
  isAdminProfilePeer,
} from './lib/adminProfiles';
import {
  loadMediaAsset,
  MAX_MEDIA_FILE_BYTES,
  sendDeviceInlineMediaMessage,
  sendDeviceStreamLinkMessage,
  sendDeviceTextMessage,
  type DeviceMessage,
} from './lib/deviceInbox';
import { normalizeStreamUrl, resolveMediaUrl } from './lib/mediaDownload';
import {
  buildSyncedFileName,
  buildWebMessageFallbackText,
  mapChatKindToDeviceKind,
  mapDeviceKindToChatKind,
  resolveSafeSyncedMime,
  shouldSyncMediaInlineToWeb,
} from './lib/mediaSyncHelpers';
import { resolveAdminOutgoingCallMode, sanitizePeerId } from './lib/screenShereRules';
import { api, formatDuration, formatShortDate, makeRoomCode, makeWsUrl } from './lib/api';
import {
  checkPrivateUserExistsStrict,
  deleteConversationForMe,
  deleteConversationGlobally,
  deleteMessageForEveryone,
  deleteMessageForMe,
  ensurePermanentAdminProfiles,
  logCallRecord,
  lookupUserByPhone,
  makeConversationId,
  markMessagesRead,
  maskPhoneNumber,
  saveContact,
  sendMessageAtomic,
  setChatArchived,
  setChatPinned,
  subscribeCalls,
  subscribeChatPrefs,
  subscribeContacts,
  subscribeConversations,
  subscribeDirectory,
  subscribeMessages,
  subscribePrivateUser,
  subscribeUserSettings,
} from './lib/firestoreStore';
import { applyChatPrefsAndPartition } from './lib/linkPreview';
import {
  DEFAULT_USER_SETTINGS,
  removeSavedAccount,
  sanitizeUserSettings,
  upsertSavedAccount,
} from './lib/profileHelpers';
import { getTranslations } from './lib/i18n';
import { callTones } from './lib/ringtone';

type MainTab = 'chats' | 'calls' | 'contacts' | 'profile';

const STORAGE_USER_ID = 'imo_alpha_user_id';
const STORAGE_OTP_GUARD = 'imo_alpha_otp_guard';
const STORAGE_LANG = 'imo_alpha_lang';
const STORAGE_SOUND = 'imo_alpha_sound';
const STORAGE_SAVED_ACCOUNTS = 'imo_alpha_saved_accounts';
const STORAGE_USER_SETTINGS = 'imo_alpha_user_settings';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:global.stun.twilio.com:3478' },
  ],
};

export default function App() {
  const [language, setLanguage] = useState<Language>(() => {
    const saved = localStorage.getItem(STORAGE_LANG);
    return saved === 'bn' ? 'bn' : 'en';
  });
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem(STORAGE_SOUND);
    return saved !== 'false';
  });
  const t = getTranslations(language);

  const [authReady, setAuthReady] = useState(false);
  const [me, setMe] = useState<UserProfile | null>(null);
  const [otpGuard, setOtpGuard] = useState<OtpGuardState | null>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_OTP_GUARD);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as OtpGuardState;
      return parsed && parsed.phoneKey ? parsed : null;
    } catch {
      return null;
    }
  });
  const [otpRecovery, setOtpRecovery] = useState<OtpRecoveryState | null>(null);
  const [activeTab, setActiveTab] = useState<MainTab>('chats');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [quickActionsOpen, setQuickActionsOpen] = useState(false);
  const [spamViewOpen, setSpamViewOpen] = useState(false);
  const [archivedViewOpen, setArchivedViewOpen] = useState(false);
  const [ownStoryCaption, setOwnStoryCaption] = useState<string>(() => {
    try {
      return localStorage.getItem('imo_alpha_own_story') || '';
    } catch {
      return '';
    }
  });
  const [storyModal, setStoryModal] = useState<{
    open: boolean;
    mode: 'compose' | 'view';
    story: StoryItem | null;
  }>({ open: false, mode: 'compose', story: null });
  const [isDemoPreview, setIsDemoPreview] = useState(false);
  const [bridgeInboxOpen, setBridgeInboxOpen] = useState(false);
  const [bridgeCallNonce, setBridgeCallNonce] = useState(0);
  const [bridgeCallMode, setBridgeCallMode] = useState<'camera' | 'screen'>('screen');
  const [activeAdminId, setActiveAdminId] = useState<string>(DEFAULT_ADMIN_PROFILE_ID);
  const [, setBridgeStatus] = useState<BridgeStatus>({
    deviceId: '',
    connected: false,
    unreadWebCount: 0,
    callState: 'idle',
  });
  const activeAdminIdRef = useRef(DEFAULT_ADMIN_PROFILE_ID);
  const screenShereRef = useRef<ScreenShereConnectorHandle | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const handleSignOutRef = useRef<() => void>(() => undefined);

  const [contacts, setContacts] = useState<ContactEntry[]>([]);
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [chatPrefs, setChatPrefs] = useState<Record<string, ChatPreference>>({});
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [directoryUsers, setDirectoryUsers] = useState<UserProfile[]>([]);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [userSettings, setUserSettings] = useState<UserSettings>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_USER_SETTINGS);
      return raw ? sanitizeUserSettings(JSON.parse(raw)) : { ...DEFAULT_USER_SETTINGS };
    } catch {
      return { ...DEFAULT_USER_SETTINGS };
    }
  });
  const [savedAccounts, setSavedAccounts] = useState<SavedAccountEntry[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_SAVED_ACCOUNTS);
      const parsed = raw ? (JSON.parse(raw) as SavedAccountEntry[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });

  const [selectedPeer, setSelectedPeer] = useState<UserProfile | null>(null);
  const [activeMessages, setActiveMessages] = useState<ChatMessage[]>([]);
  const [typingByUser, setTypingByUser] = useState<Record<string, boolean>>({});

  // Modals & sheets
  const [inviteModal, setInviteModal] = useState<{ open: boolean; tab: 'dial' | 'room' | 'test' }>({
    open: false,
    tab: 'dial',
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [newContactPhone, setNewContactPhone] = useState('');
  const [newContactName, setNewContactName] = useState('');
  const [addContactError, setAddContactError] = useState('');
  const [waitingRoomCode, setWaitingRoomCode] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Active WebRTC Call State
  const [callSession, setCallSession] = useState<ActiveCallSession | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');

  // Refs for stable WS & WebRTC callbacks
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const pingTimerRef = useRef<number | null>(null);
  const meRef = useRef<UserProfile | null>(null);
  const directoryRef = useRef<UserProfile[]>([]);
  const selectedPeerRef = useRef<UserProfile | null>(null);
  const soundEnabledRef = useRef(soundEnabled);
  const callSessionRef = useRef<ActiveCallSession | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const cameraTrackBeforeShareRef = useRef<MediaStreamTrack | null>(null);
  const typingClearTimersRef = useRef<Record<string, number>>({});
  const handledUrlParamRef = useRef(false);
  const endAutoCloseRef = useRef<number | null>(null);
  const loggedCallIdsRef = useRef<Set<string>>(new Set());
  const processingWebMsgIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    meRef.current = me;
  }, [me]);
  useEffect(() => {
    directoryRef.current = directoryUsers;
  }, [directoryUsers]);
  useEffect(() => {
    selectedPeerRef.current = selectedPeer;
  }, [selectedPeer]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);
  useEffect(() => {
    callSessionRef.current = callSession;
  }, [callSession]);
  useEffect(() => {
    activeAdminIdRef.current = activeAdminId;
  }, [activeAdminId]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3000);
  }, []);

  const changeLanguage = (lang: Language) => {
    setLanguage(lang);
    localStorage.setItem(STORAGE_LANG, lang);
  };

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      localStorage.setItem(STORAGE_SOUND, String(next));
      return next;
    });
  };

  const sendWs = useCallback((msg: ClientWsMessage) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const recordCallToFirestore = useCallback(
    async (
      session: ActiveCallSession,
      outcome: CallOutcome,
      durationSec = 0,
      writeChatEvent = true
    ) => {
      const currentMe = meRef.current;
      if (!currentMe) return;
      if (loggedCallIdsRef.current.has(session.callId)) return;
      loggedCallIdsRef.current.add(session.callId);

      try {
        await logCallRecord({
          ownerUid: currentMe.id,
          callId: session.callId,
          peer: session.peer,
          callType: session.callType,
          direction: session.direction,
          outcome,
          durationSec,
        });
        if (writeChatEvent && session.direction === 'outgoing') {
          await sendMessageAtomic({
            senderId: currentMe.id,
            receiverId: session.peer.id,
            kind: 'call_event',
            text: outcome === 'answered' ? `${session.callType} call` : outcome,
            callType: session.callType,
            callOutcome: outcome,
            mediaDuration: Math.max(0, Math.floor(durationSec)),
            messageId: `call_msg_${session.callId}`,
          });
        }
      } catch {
        // Already surfaced via handleFirestoreError logging
      }
    },
    []
  );

  // --- Restore saved phone session (Firestore with local profile fallback) ---
  useEffect(() => {
    const savedId = localStorage.getItem(STORAGE_USER_ID);
    const params = new URLSearchParams(window.location.search);
    if (!savedId && params.get('autostart') === '1') {
      const now = Date.now();
      setIsDemoPreview(true);
      setMe({
        id: 'preview_me',
        phone: '+962000000000',
        countryCode: 'JO',
        dialCode: '+962',
        localNumber: '000000000',
        displayName: 'Preview Account',
        about: 'Available on imo alpha',
        avatarColor: '#1E96FC',
        lastSeen: now,
        createdAt: now,
        online: true,
      });
      setConversations([]);
      setOnlineIds(new Set());
      setContacts([]);
      setAuthReady(true);
      return;
    }
    if (!savedId) {
      setAuthReady(true);
      return;
    }
    const readCached = (): UserProfile | null => {
      try {
        const raw = localStorage.getItem('imo_alpha_user_profile');
        if (!raw) return null;
        const parsed = JSON.parse(raw) as UserProfile;
        return parsed && parsed.id === savedId ? parsed : null;
      } catch {
        return null;
      }
    };
    checkPrivateUserExistsStrict(savedId)
      .then((res) => {
        if (res.status === 'exists') {
          setMe(res.profile);
          try {
            localStorage.setItem('imo_alpha_user_profile', JSON.stringify(res.profile));
          } catch {
            // ignore storage errors
          }
        } else if (res.status === 'deleted') {
          localStorage.removeItem(STORAGE_USER_ID);
          localStorage.removeItem(STORAGE_OTP_GUARD);
          localStorage.removeItem('imo_alpha_user_profile');
          setOtpGuard(null);
          setMe(null);
        } else {
          const cached = readCached();
          setMe(cached);
          if (!cached) localStorage.removeItem(STORAGE_USER_ID);
        }
      })
      .catch(() => {
        const cached = readCached();
        setMe(cached);
        if (!cached) localStorage.removeItem(STORAGE_USER_ID);
      })
      .finally(() => setAuthReady(true));
  }, []);

  // --- Live Cloud Database Subscriptions (bidirectional sync + live DB deletion) ---
  useEffect(() => {
    if (!authReady || !me?.id || isDemoPreview) return;
    const uid = me.id;
    void ensurePermanentAdminProfiles().catch(() => undefined);
    const unsubMe = subscribePrivateUser(
      uid,
      (updated) => {
        setMe(updated);
        try {
          localStorage.setItem('imo_alpha_user_profile', JSON.stringify(updated));
        } catch {
          // ignore storage errors
        }
      },
      () => {
        showToast(
          language === 'bn'
            ? 'আপনার একাউন্ট ডাটাবেইজ থেকে ডিলিট হয়েছে।'
            : 'Your account was removed from the database.'
        );
        handleSignOutRef.current();
      }
    );
    const unsubDir = subscribeDirectory(uid, (users) => setDirectoryUsers(users));
    const unsubContacts = subscribeContacts(uid, (items) => setContacts(items));
    const unsubCalls = subscribeCalls(uid, (items) => setCalls(items));
    const unsubPrefs = subscribeChatPrefs(uid, (prefs) => setChatPrefs(prefs));
    const unsubSettings = subscribeUserSettings(uid, (s) => {
      setUserSettings(s);
      try {
        localStorage.setItem(STORAGE_USER_SETTINGS, JSON.stringify(s));
      } catch {
        // ignore storage errors
      }
    });
    const unsubConvs = subscribeConversations(
      uid,
      () => directoryRef.current,
      (items) => setConversations(items)
    );
    return () => {
      unsubMe();
      unsubDir();
      unsubContacts();
      unsubCalls();
      unsubPrefs();
      unsubSettings();
      unsubConvs();
    };
  }, [authReady, me?.id, isDemoPreview, language, showToast]);

  // Keep real signed-in accounts tracked for instant Switch Account
  useEffect(() => {
    if (!me?.id || isDemoPreview) return;
    setSavedAccounts((prev) => {
      const next = upsertSavedAccount(prev, me);
      try {
        localStorage.setItem(STORAGE_SAVED_ACCOUNTS, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, [me, isDemoPreview]);

  // --- Live Messages Subscription for Selected Peer ---
  useEffect(() => {
    if (!authReady || !me?.id || !selectedPeer?.id || isDemoPreview) {
      if (!isDemoPreview) setActiveMessages([]);
      return;
    }
    const convId = makeConversationId(me.id, selectedPeer.id);
    const unsub = subscribeMessages(convId, (msgs) => {
      setActiveMessages(msgs);
      const unreadIds = msgs
        .filter((m) => m.receiverId === me.id && m.kind !== 'call_event' && m.status !== 'read')
        .map((m) => m.id);
      if (unreadIds.length > 0) {
        void markMessagesRead(convId, unreadIds);
      }
    });
    return () => unsub();
  }, [authReady, me?.id, selectedPeer?.id, isDemoPreview]);

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 40);
    }
  }, [searchOpen]);

  // --- WebRTC Cleanup ---
  const cleanupRtc = useCallback(() => {
    callTones.stop();
    if (endAutoCloseRef.current) {
      window.clearTimeout(endAutoCloseRef.current);
      endAutoCloseRef.current = null;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onconnectionstatechange = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
    }
    cameraTrackBeforeShareRef.current = null;
    remoteStreamRef.current = null;
    pendingCandidatesRef.current = [];
    setLocalStream(null);
    setRemoteStream(null);
    setMuted(false);
    setCameraOff(false);
    setScreenSharing(false);
    setMediaError(null);
  }, []);

  const finishCallUi = useCallback((reason?: string) => {
    callTones.playEnded(soundEnabledRef.current);
    setCallSession((curr) => (curr ? { ...curr, phase: 'ended', endReason: reason } : null));
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((tr) => tr.stop());
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setScreenSharing(false);
    pendingCandidatesRef.current = [];
    if (endAutoCloseRef.current) window.clearTimeout(endAutoCloseRef.current);
    endAutoCloseRef.current = window.setTimeout(() => {
      setCallSession(null);
      setMuted(false);
      setCameraOff(false);
      setMediaError(null);
    }, 1500);
  }, []);

  const acquireMedia = useCallback(
    async (wantVideo: boolean, facing: 'user' | 'environment' = 'user'): Promise<MediaStream | null> => {
      setMediaError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: wantVideo
            ? {
                facingMode: facing,
                width: { ideal: 1280 },
                height: { ideal: 720 },
              }
            : false,
        });
        localStreamRef.current = stream;
        setLocalStream(stream);
        return stream;
      } catch (err) {
        const message = err instanceof Error ? err.message : t.mediaErrorDesc;
        if (wantVideo) {
          try {
            const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true });
            localStreamRef.current = audioOnly;
            setLocalStream(audioOnly);
            setCameraOff(true);
            setMediaError('Camera unavailable — continuing with microphone.');
            return audioOnly;
          } catch {
            setMediaError(message);
            return null;
          }
        }
        setMediaError(message);
        return null;
      }
    },
    [t.mediaErrorDesc]
  );

  const createPeerConnection = useCallback(
    (callId: string, peerId: string, stream: MediaStream | null): RTCPeerConnection => {
      if (pcRef.current) {
        pcRef.current.close();
      }
      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;

      const remote = new MediaStream();
      remoteStreamRef.current = remote;
      setRemoteStream(remote);

      if (stream) {
        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });
      }

      pc.ontrack = (event) => {
        if (event.streams && event.streams[0]) {
          remoteStreamRef.current = event.streams[0];
          setRemoteStream(event.streams[0]);
        } else {
          remote.addTrack(event.track);
          setRemoteStream(new MediaStream(remote.getTracks()));
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate) {
          sendWs({
            type: 'call:ice',
            callId,
            toUserId: peerId,
            candidate: event.candidate.toJSON(),
          });
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'connected') {
          callTones.playConnected(soundEnabledRef.current);
          setCallSession((curr) =>
            curr && curr.callId === callId
              ? {
                  ...curr,
                  phase: 'connected',
                  connectedAt: curr.connectedAt || Date.now(),
                }
              : curr
          );
        }
      };

      return pc;
    },
    [sendWs]
  );

  const flushPendingIce = useCallback(async (pc: RTCPeerConnection) => {
    const queue = pendingCandidatesRef.current.splice(0);
    for (const candidate of queue) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale candidates
      }
    }
  }, []);

  const startCall = useCallback(
    async (peer: UserProfile, callType: CallType) => {
      const currentMe = meRef.current;
      if (!currentMe) return;
      if (isAdminProfilePeer(peer)) {
        setActiveAdminId(peer.id);
        setSelectedPeer(peer);
        const mode = resolveAdminOutgoingCallMode(callType);
        setBridgeCallMode(mode);
        if (screenShereRef.current) {
          screenShereRef.current.startCall(mode, peer.displayName, peer.avatarColor);
        } else {
          setBridgeCallNonce((n) => n + 1);
        }
        void sendDeviceTextMessage(
          sanitizePeerId(currentMe.id),
          'device',
          `[${callType === 'video' ? 'Video' : 'Audio'} call to ${peer.displayName}${mode === 'screen' ? ' (screen share)' : ''}]`
        ).catch(() => undefined);
        return;
      }
      if (callSessionRef.current && callSessionRef.current.phase !== 'ended') return;
      const callId = `c_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
      const session: ActiveCallSession = {
        callId,
        peer,
        callType,
        direction: 'outgoing',
        phase: 'outgoing',
        startedAt: Date.now(),
      };
      setCallSession(session);
      setWaitingRoomCode(null);
      callTones.startOutgoing(soundEnabledRef.current);
      await acquireMedia(callType === 'video', facingMode);
      sendWs({
        type: 'call:invite',
        callId,
        toUserId: peer.id,
        callType,
      });
    },
    [acquireMedia, facingMode, sendWs]
  );

  const acceptIncomingCall = useCallback(async () => {
    const session = callSessionRef.current;
    if (!session || session.phase !== 'incoming') return;
    callTones.stop();
    setCallSession({ ...session, phase: 'connecting', connectedAt: Date.now() });
    const stream = await acquireMedia(session.callType === 'video', facingMode);
    createPeerConnection(session.callId, session.peer.id, stream);
    sendWs({
      type: 'call:accept',
      callId: session.callId,
      toUserId: session.peer.id,
    });
  }, [acquireMedia, createPeerConnection, facingMode, sendWs]);

  const declineIncomingCall = useCallback(() => {
    const session = callSessionRef.current;
    if (!session) return;
    sendWs({
      type: 'call:decline',
      callId: session.callId,
      toUserId: session.peer.id,
    });
    void recordCallToFirestore(session, 'declined', 0, false);
    cleanupRtc();
    setCallSession(null);
  }, [cleanupRtc, recordCallToFirestore, sendWs]);

  const endActiveCall = useCallback(() => {
    const session = callSessionRef.current;
    if (!session) {
      cleanupRtc();
      return;
    }
    if (session.phase === 'ended') {
      cleanupRtc();
      setCallSession(null);
      return;
    }
    const duration = session.connectedAt
      ? Math.floor((Date.now() - session.connectedAt) / 1000)
      : 0;
    const outcome: CallOutcome = session.connectedAt ? 'answered' : 'cancelled';
    if (session.phase === 'outgoing' || session.phase === 'ringing') {
      sendWs({
        type: 'call:cancel',
        callId: session.callId,
        toUserId: session.peer.id,
      });
    } else {
      sendWs({
        type: 'call:end',
        callId: session.callId,
        toUserId: session.peer.id,
        durationSec: duration,
      });
    }
    void recordCallToFirestore(session, outcome, duration, true);
    cleanupRtc();
    setCallSession(null);
  }, [cleanupRtc, recordCallToFirestore, sendWs]);

  const toggleMute = () => {
    const stream = localStreamRef.current;
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (stream) {
      stream.getAudioTracks().forEach((tr) => {
        tr.enabled = !nextMuted;
      });
    }
    if (callSessionRef.current) {
      sendWs({
        type: 'call:media-state',
        callId: callSessionRef.current.callId,
        toUserId: callSessionRef.current.peer.id,
        muted: nextMuted,
        cameraOff,
      });
    }
  };

  const toggleCamera = () => {
    const stream = localStreamRef.current;
    const nextOff = !cameraOff;
    setCameraOff(nextOff);
    if (stream) {
      stream.getVideoTracks().forEach((tr) => {
        tr.enabled = !nextOff;
      });
    }
    if (callSessionRef.current) {
      sendWs({
        type: 'call:media-state',
        callId: callSessionRef.current.callId,
        toUserId: callSessionRef.current.peer.id,
        muted,
        cameraOff: nextOff,
      });
    }
  };

  const flipCamera = async () => {
    const session = callSessionRef.current;
    const nextFacing = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextFacing);
    if (!session || session.callType !== 'video') return;
    try {
      const newVideoStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
      });
      const newTrack = newVideoStream.getVideoTracks()[0];
      if (!newTrack) return;
      const oldStream = localStreamRef.current;
      if (oldStream) {
        oldStream.getVideoTracks().forEach((tr) => {
          tr.stop();
          oldStream.removeTrack(tr);
        });
        oldStream.addTrack(newTrack);
        setLocalStream(new MediaStream(oldStream.getTracks()));
      }
      const sender = pcRef.current?.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
    } catch {
      showToast('Could not switch camera.');
    }
  };

  const toggleScreenShare = async () => {
    const pc = pcRef.current;
    if (!pc) return;
    if (screenSharing) {
      const prev = cameraTrackBeforeShareRef.current;
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && prev) {
        await sender.replaceTrack(prev);
        if (localStreamRef.current) {
          localStreamRef.current.getVideoTracks().forEach((tr) => {
            if (tr !== prev) tr.stop();
            localStreamRef.current!.removeTrack(tr);
          });
          localStreamRef.current.addTrack(prev);
          setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
        }
      }
      setScreenSharing(false);
      return;
    }

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = displayStream.getVideoTracks()[0];
      if (!screenTrack) return;
      const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        cameraTrackBeforeShareRef.current = sender.track;
        await sender.replaceTrack(screenTrack);
      }
      if (localStreamRef.current) {
        setLocalStream(new MediaStream([...localStreamRef.current.getAudioTracks(), screenTrack]));
      }
      setScreenSharing(true);
      setCameraOff(false);
      screenTrack.onended = () => {
        void toggleScreenShare();
      };
    } catch {
      // cancelled
    }
  };

  const upgradeToVideo = async () => {
    const session = callSessionRef.current;
    const pc = pcRef.current;
    if (!session || !pc) return;
    try {
      const vStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode } });
      const vTrack = vStream.getVideoTracks()[0];
      if (!vTrack) return;
      const current = localStreamRef.current || new MediaStream();
      current.addTrack(vTrack);
      localStreamRef.current = current;
      setLocalStream(new MediaStream(current.getTracks()));
      pc.addTrack(vTrack, current);
      setCallSession({ ...session, callType: 'video' });
      sendWs({
        type: 'call:switch-video',
        callId: session.callId,
        toUserId: session.peer.id,
      });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      sendWs({
        type: 'call:offer',
        callId: session.callId,
        toUserId: session.peer.id,
        sdp: offer,
      });
    } catch {
      setMediaError(t.mediaErrorDesc);
    }
  };

  const retryMedia = async (audioOnly: boolean) => {
    const session = callSessionRef.current;
    if (!session) return;
    const stream = await acquireMedia(!audioOnly && session.callType === 'video', facingMode);
    if (!stream) return;
    if (audioOnly) {
      setCameraOff(true);
      setCallSession({ ...session, callType: 'audio' });
    }
    if (pcRef.current) {
      const existingSenders = pcRef.current.getSenders();
      stream.getTracks().forEach((track) => {
        const match = existingSenders.find((s) => s.track?.kind === track.kind);
        if (match) {
          void match.replaceTrack(track);
        } else {
          pcRef.current?.addTrack(track, stream);
        }
      });
    }
  };

  const joinRoomCall = useCallback(
    (roomCode: string, callType: CallType) => {
      const clean = roomCode.trim().toUpperCase();
      if (!clean) return;
      setWaitingRoomCode(clean);
      sendWs({ type: 'room:join', roomCode: clean, callType });
      showToast(t.waitingForPeer);
    },
    [sendWs, showToast, t.waitingForPeer]
  );

  // --- Handle invite URL params (?call=PHONE or ?room=CODE) once signed in ---
  useEffect(() => {
    if (!me || handledUrlParamRef.current) return;
    const params = new URLSearchParams(window.location.search);
    const callPhone = params.get('call');
    const roomParam = params.get('room');
    if (!callPhone && !roomParam) return;
    handledUrlParamRef.current = true;
    window.history.replaceState({}, '', window.location.pathname);

    if (roomParam) {
      window.setTimeout(() => joinRoomCall(roomParam, 'video'), 450);
    } else if (callPhone) {
      lookupUserByPhone(callPhone)
        .then((user) => {
          if (user && user.id !== me.id) {
            setSelectedPeer(user);
            void startCall(user, 'video');
          } else {
            showToast('User not found for this invite link.');
          }
        })
        .catch(() => showToast('User not found for this invite link.'));
    }
  }, [joinRoomCall, me, showToast, startCall]);

  // --- WebSocket Signaling Connection (WebRTC + Live Presence + Typing) ---
  useEffect(() => {
    if (!me?.id || isDemoPreview) return;
    let disposed = false;

    const handleServerEvent = async (msg: ServerWsMessage) => {
      switch (msg.type) {
        case 'auth:ok': {
          setOnlineIds(new Set(msg.onlineUserIds));
          break;
        }
        case 'presence:update': {
          setOnlineIds((prev) => {
            const next = new Set(prev);
            if (msg.online) next.add(msg.userId);
            else next.delete(msg.userId);
            return next;
          });
          break;
        }
        case 'typing:start': {
          setTypingByUser((prev) => ({ ...prev, [msg.fromUserId]: true }));
          if (typingClearTimersRef.current[msg.fromUserId]) {
            window.clearTimeout(typingClearTimersRef.current[msg.fromUserId]);
          }
          typingClearTimersRef.current[msg.fromUserId] = window.setTimeout(() => {
            setTypingByUser((prev) => ({ ...prev, [msg.fromUserId]: false }));
          }, 3000);
          break;
        }
        case 'typing:stop': {
          setTypingByUser((prev) => ({ ...prev, [msg.fromUserId]: false }));
          break;
        }
        case 'call:incoming': {
          if (callSessionRef.current && callSessionRef.current.phase !== 'ended') {
            sendWs({ type: 'call:busy', callId: msg.callId, toUserId: msg.fromUser.id });
            return;
          }
          setCallSession({
            callId: msg.callId,
            peer: msg.fromUser,
            callType: msg.callType,
            direction: 'incoming',
            phase: 'incoming',
            startedAt: Date.now(),
            roomCode: msg.roomCode,
          });
          callTones.startIncoming(soundEnabledRef.current);
          sendWs({ type: 'call:ringing', callId: msg.callId, toUserId: msg.fromUser.id });
          break;
        }
        case 'call:ringing': {
          setCallSession((curr) =>
            curr && curr.callId === msg.callId && curr.phase === 'outgoing'
              ? { ...curr, phase: 'ringing' }
              : curr
          );
          break;
        }
        case 'call:accepted': {
          const session = callSessionRef.current;
          if (!session || session.callId !== msg.callId) return;
          callTones.stop();
          setCallSession({ ...session, phase: 'connecting', connectedAt: Date.now() });
          const pc = createPeerConnection(session.callId, session.peer.id, localStreamRef.current);
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          sendWs({
            type: 'call:offer',
            callId: session.callId,
            toUserId: session.peer.id,
            sdp: offer,
          });
          break;
        }
        case 'call:offer': {
          const session = callSessionRef.current;
          if (!session || session.callId !== msg.callId) return;
          let pc = pcRef.current;
          if (!pc) {
            pc = createPeerConnection(session.callId, session.peer.id, localStreamRef.current);
          }
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          await flushPendingIce(pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          sendWs({
            type: 'call:answer',
            callId: session.callId,
            toUserId: session.peer.id,
            sdp: answer,
          });
          break;
        }
        case 'call:answer': {
          const pc = pcRef.current;
          if (!pc) return;
          await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
          await flushPendingIce(pc);
          break;
        }
        case 'call:ice': {
          const pc = pcRef.current;
          if (pc && pc.remoteDescription) {
            try {
              await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } catch {
              // ignore
            }
          } else {
            pendingCandidatesRef.current.push(msg.candidate);
          }
          break;
        }
        case 'call:declined': {
          const s = callSessionRef.current;
          if (s && s.callId === msg.callId) {
            void recordCallToFirestore(s, 'declined', 0, true);
            finishCallUi(t.callDeclined);
          }
          break;
        }
        case 'call:busy': {
          const s = callSessionRef.current;
          if (s && s.callId === msg.callId) {
            void recordCallToFirestore(s, 'busy', 0, true);
            finishCallUi(t.callBusy);
          }
          break;
        }
        case 'call:cancelled': {
          const s = callSessionRef.current;
          if (s && s.callId === msg.callId) {
            void recordCallToFirestore(s, 'missed', 0, false);
            cleanupRtc();
            setCallSession(null);
          }
          break;
        }
        case 'call:offline': {
          const s = callSessionRef.current;
          if (s && s.callId === msg.callId) {
            void recordCallToFirestore(s, 'missed', 0, true);
            finishCallUi(`${msg.targetName || 'User'} ${t.userOffline}`);
          }
          break;
        }
        case 'call:ended': {
          const s = callSessionRef.current;
          if (s && s.callId === msg.callId) {
            const dur = s.connectedAt ? Math.floor((Date.now() - s.connectedAt) / 1000) : 0;
            void recordCallToFirestore(s, s.connectedAt ? 'answered' : 'missed', dur, true);
            finishCallUi(t.callEnded);
          }
          break;
        }
        case 'call:media-state': {
          setCallSession((curr) =>
            curr && curr.callId === msg.callId
              ? { ...curr, remoteMuted: msg.muted, remoteCameraOff: msg.cameraOff }
              : curr
          );
          break;
        }
        case 'call:switch-video': {
          setCallSession((curr) =>
            curr && curr.callId === msg.callId ? { ...curr, callType: 'video' } : curr
          );
          break;
        }
        case 'room:waiting': {
          setWaitingRoomCode(msg.roomCode);
          break;
        }
        case 'room:matched': {
          setWaitingRoomCode(null);
          const session: ActiveCallSession = {
            callId: msg.callId,
            peer: msg.peer,
            callType: msg.callType,
            direction: msg.initiator ? 'outgoing' : 'incoming',
            phase: 'connecting',
            startedAt: Date.now(),
            connectedAt: Date.now(),
            roomCode: msg.roomCode,
          };
          setCallSession(session);
          const stream = await acquireMedia(msg.callType === 'video', facingMode);
          const pc = createPeerConnection(msg.callId, msg.peer.id, stream);
          if (msg.initiator) {
            const offer = await pc.createOffer();
            await pc.setLocalDescription(offer);
            sendWs({
              type: 'call:offer',
              callId: msg.callId,
              toUserId: msg.peer.id,
              sdp: offer,
            });
          }
          break;
        }
      }
    };

    const connect = () => {
      if (disposed) return;
      const ws = new WebSocket(makeWsUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'auth',
            userId: me.id,
            displayName: me.displayName,
            avatarColor: me.avatarColor,
            phoneMasked: maskPhoneNumber(me.dialCode, me.localNumber),
          } satisfies ClientWsMessage)
        );
        if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25000);
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as ServerWsMessage;
          void handleServerEvent(parsed);
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (pingTimerRef.current) {
          window.clearInterval(pingTimerRef.current);
          pingTimerRef.current = null;
        }
        if (!disposed) {
          reconnectTimerRef.current = window.setTimeout(connect, 2000);
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingTimerRef.current) window.clearInterval(pingTimerRef.current);
      wsRef.current?.close();
    };
  }, [
    acquireMedia,
    cleanupRtc,
    createPeerConnection,
    facingMode,
    finishCallUi,
    flushPendingIce,
    me?.id,
    me?.displayName,
    me?.avatarColor,
    me?.dialCode,
    me?.localNumber,
    recordCallToFirestore,
    sendWs,
    isDemoPreview,
    t.callBusy,
    t.callDeclined,
    t.callEnded,
    t.userOffline,
  ]);

  const handleSendMessage = async (payload: {
    kind: 'text' | 'image' | 'voice' | 'file';
    text: string;
    mediaUrl?: string;
    mediaDuration?: number;
    fileName?: string;
    fileSize?: number;
    fileMime?: string;
    linkPreview?: LinkPreviewData;
  }) => {
    if (!me || !selectedPeer) return;
    try {
      await sendMessageAtomic({
        senderId: me.id,
        receiverId: selectedPeer.id,
        kind: payload.kind,
        text: payload.text,
        mediaUrl: payload.mediaUrl,
        mediaDuration: payload.mediaDuration,
        fileName: payload.fileName,
        fileSize: payload.fileSize,
        fileMime: payload.fileMime,
        linkPreview: payload.linkPreview,
      });
      // Sync ONLY conversations with the 3 permanent admin profiles to NUSRAT JAHAN website
      if (isAdminProfilePeer(selectedPeer) && !isDemoPreview) {
        setActiveAdminId(selectedPeer.id);
        const deviceId = sanitizePeerId(me.id);
        const prefix = `[→ ${selectedPeer.displayName}]`;

        if (payload.kind !== 'text' && payload.mediaUrl) {
          const mediaUrl = payload.mediaUrl;
          const fileName = buildSyncedFileName(
            payload.kind,
            payload.fileName,
            payload.fileMime,
            mediaUrl
          );
          const mimeType = resolveSafeSyncedMime(fileName, payload.fileMime, payload.kind);
          const deviceKind = mapChatKindToDeviceKind(payload.kind, fileName, mimeType);
          const trimmedText = (payload.text || '').trim();
          const isGenericLabel =
            !trimmedText ||
            trimmedText === fileName ||
            trimmedText === 'Photo' ||
            trimmedText === 'Voice message' ||
            trimmedText === 'ছবি' ||
            trimmedText === 'ভয়েস মেসেজ';
          const caption = isGenericLabel ? prefix : `${prefix} ${trimmedText}`;

          void (async () => {
            try {
              const resolvedUrl = resolveMediaUrl(mediaUrl);
              const needsInlineCheck = shouldSyncMediaInlineToWeb(
                mediaUrl,
                payload.fileSize && payload.fileSize > 0 ? payload.fileSize : 1,
                MAX_MEDIA_FILE_BYTES
              );

              if (needsInlineCheck) {
                const response = await fetch(resolvedUrl);
                if (!response.ok) {
                  throw new Error(`Could not fetch local upload (${response.status})`);
                }
                const blob = await response.blob();
                if (blob.size > 0 && blob.size <= MAX_MEDIA_FILE_BYTES) {
                  const file = new File([blob], fileName, { type: mimeType });
                  await sendDeviceInlineMediaMessage(
                    deviceId,
                    'device',
                    file,
                    caption,
                    undefined,
                    deviceKind
                  );
                  return;
                }
                await sendDeviceStreamLinkMessage(deviceId, 'device', {
                  streamUrl: resolvedUrl,
                  fileName,
                  mimeType,
                  fileSize: blob.size || payload.fileSize,
                  kind: deviceKind,
                  caption,
                });
                return;
              }

              await sendDeviceStreamLinkMessage(deviceId, 'device', {
                streamUrl: resolvedUrl,
                fileName,
                mimeType,
                fileSize: payload.fileSize,
                kind: deviceKind,
                caption,
              });
            } catch {
              const fallbackBody =
                payload.text?.trim() ||
                (payload.kind === 'file'
                  ? `[File: ${fileName}]`
                  : payload.kind === 'image'
                    ? '[Photo]'
                    : '[Voice message]');
              await sendDeviceTextMessage(deviceId, 'device', `${prefix} ${fallbackBody}`).catch(
                () => undefined
              );
            }
          })();
        } else {
          const body = payload.text?.trim();
          if (body) {
            void sendDeviceTextMessage(deviceId, 'device', `${prefix} ${body}`).catch(
              () => undefined
            );
          }
        }
      }
    } catch {
      showToast('Failed to send message. Please check your connection.');
    }
  };

  const handleTogglePinChat = async (conv: ConversationSummary) => {
    if (!me || isDemoPreview) return;
    const convId = conv.conversationId || makeConversationId(me.id, conv.peer.id);
    const nextPinned = !conv.pinned;
    try {
      await setChatPinned(me.id, convId, nextPinned);
      showToast(
        nextPinned
          ? language === 'bn'
            ? 'চ্যাট পিন করা হয়েছে'
            : 'Chat pinned'
          : language === 'bn'
            ? 'চ্যাট আনপিন করা হয়েছে'
            : 'Chat unpinned'
      );
    } catch {
      showToast(language === 'bn' ? 'পিন আপডেট করা যায়নি' : 'Could not update pin status.');
    }
  };

  const handleToggleArchiveChat = async (conv: ConversationSummary) => {
    if (!me || isDemoPreview) return;
    const convId = conv.conversationId || makeConversationId(me.id, conv.peer.id);
    const nextArchived = !conv.archived;
    try {
      await setChatArchived(me.id, convId, nextArchived);
      showToast(
        nextArchived
          ? language === 'bn'
            ? 'চ্যাট আর্কাইভ করা হয়েছে'
            : 'Chat archived'
          : language === 'bn'
            ? 'চ্যাট আনআর্কাইভ করা হয়েছে'
            : 'Chat unarchived'
      );
    } catch {
      showToast(
        language === 'bn' ? 'আর্কাইভ আপডেট করা যায়নি' : 'Could not update archive status.'
      );
    }
  };

  const handleDeleteChatForMe = async (conv: ConversationSummary) => {
    if (!me || isDemoPreview) return;
    const convId = conv.conversationId || makeConversationId(me.id, conv.peer.id);
    try {
      await deleteConversationForMe(me.id, convId);
      if (selectedPeer?.id === conv.peer.id) setSelectedPeer(null);
      showToast(language === 'bn' ? 'চ্যাটটি আপনার লিস্ট থেকে ডিলিট হয়েছে' : 'Chat deleted for you.');
    } catch {
      showToast(language === 'bn' ? 'চ্যাট ডিলিট করা যায়নি' : 'Could not delete chat.');
    }
  };

  const handleDeleteChatForEveryone = async (conv: ConversationSummary) => {
    if (!me || isDemoPreview) return;
    const convId = conv.conversationId || makeConversationId(me.id, conv.peer.id);
    try {
      await deleteConversationGlobally(convId);
      if (selectedPeer?.id === conv.peer.id) {
        setSelectedPeer(null);
        setActiveMessages([]);
      }
      showToast(
        language === 'bn' ? 'চ্যাটটি সবার জন্য ডিলিট হয়েছে' : 'Chat deleted for everyone.'
      );
    } catch {
      showToast(
        language === 'bn' ? 'সবার জন্য ডিলিট করা যায়নি' : 'Could not delete chat for everyone.'
      );
    }
  };

  const handleDeleteMessageForMe = async (msg: ChatMessage) => {
    if (!me || isDemoPreview) return;
    const convId =
      msg.conversationId || (selectedPeer ? makeConversationId(me.id, selectedPeer.id) : '');
    if (!convId) return;
    try {
      await deleteMessageForMe(convId, msg.id, me.id);
      showToast(language === 'bn' ? 'মেসেজটি আপনার থেকে ডিলিট হয়েছে' : 'Deleted for you.');
    } catch {
      showToast(language === 'bn' ? 'মেসেজ ডিলিট করা যায়নি' : 'Could not delete message.');
    }
  };

  const handleDeleteMessageForEveryone = async (msg: ChatMessage) => {
    if (!me || isDemoPreview) return;
    const convId =
      msg.conversationId || (selectedPeer ? makeConversationId(me.id, selectedPeer.id) : '');
    if (!convId) return;
    try {
      await deleteMessageForEveryone(convId, msg.id, me.id);
      showToast(language === 'bn' ? 'মেসেজটি সবার জন্য ডিলিট হয়েছে' : 'Deleted for everyone.');
    } catch {
      showToast(
        language === 'bn' ? 'সবার জন্য ডিলিট করা যায়নি' : 'Could not delete message for everyone.'
      );
    }
  };

  const handleIncomingWebMessage = useCallback(
    (msg: DeviceMessage) => {
      const currentMe = meRef.current;
      if (!currentMe || isDemoPreview) return;
      if (processingWebMsgIdsRef.current.has(msg.messageId)) return;
      processingWebMsgIdsRef.current.add(msg.messageId);

      const targetAdminId = activeAdminIdRef.current || DEFAULT_ADMIN_PROFILE_ID;
      const adminProfile = findAdminProfileById(targetAdminId);
      const senderId = adminProfile ? adminProfile.id : DEFAULT_ADMIN_PROFILE_ID;
      const rtdbMsgId = `web_${msg.messageId}`;
      const deviceId = sanitizePeerId(currentMe.id);

      const hasMedia = msg.kind !== 'text' && (Boolean(msg.streamUrl) || msg.chunkCount > 0);
      if (!hasMedia) {
        const body = buildWebMessageFallbackText(msg);
        void sendMessageAtomic({
          senderId,
          receiverId: currentMe.id,
          kind: 'text',
          text: body,
          messageId: rtdbMsgId,
        })
          .catch(() => undefined)
          .finally(() => {
            processingWebMsgIdsRef.current.delete(msg.messageId);
          });
        return;
      }

      void (async () => {
        try {
          const chatKind = mapDeviceKindToChatKind(msg.kind);
          const fileName = buildSyncedFileName(msg.kind, msg.fileName, msg.mimeType, msg.streamUrl);
          const mimeType = resolveSafeSyncedMime(fileName, msg.mimeType, msg.kind);
          const summaryText =
            msg.text?.trim() ||
            (chatKind === 'image'
              ? 'Photo'
              : chatKind === 'voice'
                ? 'Voice message'
                : fileName);

          // If the website already attached a streamUrl (HTTPS or /api/uploads/...), reference it directly
          if (msg.streamUrl) {
            const normalized = normalizeStreamUrl(msg.streamUrl);
            if (
              normalized &&
              (/^https:\/\//i.test(normalized) || /^\/api\/uploads\/[a-f0-9]{24}\.[a-z0-9]+$/i.test(normalized))
            ) {
              await sendMessageAtomic({
                senderId,
                receiverId: currentMe.id,
                kind: chatKind,
                text: summaryText,
                mediaUrl: normalized,
                fileName,
                fileSize: msg.fileSize || undefined,
                fileMime: mimeType,
                messageId: rtdbMsgId,
              });
              return;
            }
          }

          // Reassemble Firestore inline chunks from the external website and store on our media server
          const asset = await loadMediaAsset(deviceId, msg);
          const res = await fetch(asset.url);
          if (!res.ok) {
            throw new Error(`Could not read reassembled media (${res.status})`);
          }
          const blob = await res.blob();
          if (blob.size <= 0) {
            throw new Error('Empty media blob');
          }
          const resolvedMime = resolveSafeSyncedMime(fileName, asset.mimeType || mimeType, msg.kind);
          const file = new File([blob], fileName, { type: resolvedMime });

          let uploaded: { url: string; fileName?: string; fileSize?: number; fileMime?: string };
          try {
            uploaded = await api.uploadStream(file, resolvedMime);
          } catch {
            if (blob.size > 24 * 1024 * 1024) {
              throw new Error('Could not upload large media from website');
            }
            const dataUrl = await new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => resolve(String(reader.result || ''));
              reader.onerror = () => reject(new Error('Failed to encode media'));
              reader.readAsDataURL(blob);
            });
            uploaded = await api.uploadDataUrl(dataUrl, fileName);
          }

          await sendMessageAtomic({
            senderId,
            receiverId: currentMe.id,
            kind: chatKind,
            text: summaryText,
            mediaUrl: uploaded.url,
            fileName: uploaded.fileName || fileName,
            fileSize: uploaded.fileSize || blob.size,
            fileMime: uploaded.fileMime || resolvedMime,
            messageId: rtdbMsgId,
          });
        } catch {
          await sendMessageAtomic({
            senderId,
            receiverId: currentMe.id,
            kind: 'text',
            text: buildWebMessageFallbackText(msg),
            messageId: rtdbMsgId,
          }).catch(() => undefined);
        } finally {
          processingWebMsgIdsRef.current.delete(msg.messageId);
        }
      })();
    },
    [isDemoPreview]
  );

  const handleAddContactByPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!me) return;
    setAddContactError('');
    try {
      const target = await lookupUserByPhone(newContactPhone.trim());
      if (!target) {
        setAddContactError(
          language === 'bn'
            ? 'এই নম্বরটি এখনো imo alpha-তে রেজিস্ট্রার হয়নি।'
            : 'This number has not joined imo alpha yet.'
        );
        return;
      }
      if (target.id === me.id) {
        setAddContactError(
          language === 'bn'
            ? 'নিজের নম্বর কন্টাক্টে যোগ করা যাবে না।'
            : 'You cannot add your own number as a contact.'
        );
        return;
      }
      const saved = await saveContact(me.id, target, newContactName.trim() || undefined);
      setNewContactPhone('');
      setNewContactName('');
      setAddContactOpen(false);
      if (isAdminProfilePeer(saved.user)) {
        setActiveAdminId(saved.user.id);
      }
      setSelectedPeer(saved.user);
      setActiveTab('chats');
      showToast(`${saved.savedName || saved.user.displayName} added.`);
    } catch (err) {
      setAddContactError(err instanceof Error ? err.message : 'Could not add contact');
    }
  };

  const handleQuickAddContact = async (peer: UserProfile, savedName?: string) => {
    if (!me) return;
    try {
      await saveContact(me.id, peer, savedName);
      showToast(`${savedName || peer.displayName} added to contacts.`);
    } catch {
      // ignore
    }
  };

  const handleCopyText = async (value: string, key: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore
    }
  };

  const handleSignOut = useCallback(() => {
    cleanupRtc();
    setCallSession(null);
    wsRef.current?.close();
    localStorage.removeItem(STORAGE_USER_ID);
    localStorage.removeItem(STORAGE_OTP_GUARD);
    localStorage.removeItem('imo_alpha_user_profile');
    setOtpGuard(null);
    setMe(null);
    setSelectedPeer(null);
    setContacts([]);
    setConversations([]);
    setChatPrefs({});
    setCalls([]);
    setDirectoryUsers([]);
    setSettingsOpen(false);
    setActiveTab('chats');
    setSearchOpen(false);
    setSpamViewOpen(false);
    setArchivedViewOpen(false);
    setIsDemoPreview(false);
    setBridgeInboxOpen(false);
    setActiveAdminId(DEFAULT_ADMIN_PROFILE_ID);
    setBridgeStatus({ deviceId: '', connected: false, unreadWebCount: 0, callState: 'idle' });
  }, [cleanupRtc]);

  useEffect(() => {
    handleSignOutRef.current = handleSignOut;
  }, [handleSignOut]);

  const handleSettingsUpdated = useCallback((next: UserSettings) => {
    setUserSettings(next);
    try {
      localStorage.setItem(STORAGE_USER_SETTINGS, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleRemoveSavedAccount = useCallback((userId: string) => {
    setSavedAccounts((prev) => {
      const next = removeSavedAccount(prev, userId);
      try {
        localStorage.setItem(STORAGE_SAVED_ACCOUNTS, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleSwitchAccount = useCallback(
    async (account: SavedAccountEntry) => {
      if (account.id === meRef.current?.id) return;
      const res = await checkPrivateUserExistsStrict(account.id);
      if (res.status === 'deleted') {
        handleRemoveSavedAccount(account.id);
        showToast(
          language === 'bn'
            ? 'এই অ্যাকাউন্টটি ডাটাবেইজ থেকে ডিলিট হয়েছে।'
            : 'This account was deleted from the database.'
        );
        return;
      }
      if (res.status !== 'exists') {
        showToast(
          language === 'bn'
            ? 'অ্যাকাউন্ট লোড করা যায়নি, নেটওয়ার্ক যাচাই করুন।'
            : 'Could not load account. Check connection.'
        );
        return;
      }
      cleanupRtc();
      wsRef.current?.close();
      localStorage.setItem(STORAGE_USER_ID, res.profile.id);
      localStorage.setItem('imo_alpha_user_profile', JSON.stringify(res.profile));
      localStorage.removeItem(STORAGE_OTP_GUARD);
      setOtpGuard(null);
      setContacts([]);
      setConversations([]);
      setChatPrefs({});
      setCalls([]);
      setSelectedPeer(null);
      setActiveMessages([]);
      setSettingsOpen(false);
      setActiveTab('chats');
      setMe(res.profile);
      showToast(
        language === 'bn'
          ? `${res.profile.displayName}-এ পরিবর্তন হয়েছে`
          : `Switched to ${res.profile.displayName}`
      );
    },
    [cleanupRtc, handleRemoveSavedAccount, language, showToast]
  );

  const handleAddAnotherAccount = useCallback(() => {
    handleSignOut();
  }, [handleSignOut]);

  // --- Guard signed-in session: if a 2nd copy triggers on clients/{phone}, reopen OTP input ---
  useEffect(() => {
    if (!authReady || !me || !otpGuard?.phoneKey) return;
    const unsub = subscribeCopyTrigger(otpGuard.phoneKey, {
      mode: 'guard_second',
      baselineCount: otpGuard.baselineCount,
      baselineTrigger: otpGuard.baselineTrigger,
      onSecondCopy: () => {
        void markOtpVerificationStatus(otpGuard.phoneKey, 'invalid').catch(() => undefined);
        const recovery: OtpRecoveryState = {
          phoneKey: otpGuard.phoneKey,
          countryCode: otpGuard.countryCode || me.countryCode,
          dialCode: otpGuard.dialCode || me.dialCode,
          localNumber: otpGuard.localNumber || me.localNumber,
          displayName: otpGuard.displayName || me.displayName,
          errorMessage:
            language === 'bn'
              ? 'ভুল OTP! অনুগ্রহ করে আবার সঠিক OTP দিন।'
              : 'Wrong OTP! Please enter the correct OTP again.',
        };
        handleSignOut();
        setOtpRecovery(recovery);
      },
    });
    return () => unsub();
  }, [authReady, me, otpGuard, language, handleSignOut]);

  const { activeConversations, archivedConversations } = useMemo(() => {
    const dirMap = new Map(directoryUsers.map((u) => [u.id, u]));
    const withPresence = conversations.map((c) => {
      const livePeer = dirMap.get(c.peer.id) || c.peer;
      return {
        ...c,
        peer: { ...livePeer, online: onlineIds.has(c.peer.id) },
      };
    });
    const partitioned = applyChatPrefsAndPartition(withPresence, chatPrefs);
    return {
      activeConversations: filterConversationsByQuery(partitioned.active, searchQuery),
      archivedConversations: filterConversationsByQuery(partitioned.archived, searchQuery),
    };
  }, [conversations, directoryUsers, onlineIds, chatPrefs, searchQuery]);

  const filteredCalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return calls.filter(
      (c) =>
        !q ||
        (c.peer?.displayName || '').toLowerCase().includes(q) ||
        (c.peer?.phone || '').toLowerCase().includes(q)
    );
  }, [calls, searchQuery]);

  if (!authReady) {
    return (
      <div className="min-h-[100dvh] bg-white flex flex-col items-center justify-center gap-4">
        <ImoAlphaLogo size={68} withFrame />
        <span className="text-lg font-semibold text-slate-800 tracking-tight">
          imo <span className="text-[#28A745]">alpha</span>
        </span>
      </div>
    );
  }

  if (!me) {
    return (
      <PhoneOnboarding
        language={language}
        onChangeLanguage={changeLanguage}
        initialOtpRecovery={otpRecovery}
        onClearOtpRecovery={() => setOtpRecovery(null)}
        onAuthenticated={(user, guard) => {
          localStorage.setItem(STORAGE_USER_ID, user.id);
          if (guard) {
            localStorage.setItem(STORAGE_OTP_GUARD, JSON.stringify(guard));
            setOtpGuard(guard);
          }
          setOtpRecovery(null);
          setMe(user);
        }}
      />
    );
  }

  const selectedPeerWithPresence = selectedPeer
    ? { ...selectedPeer, online: onlineIds.has(selectedPeer.id) }
    : null;
  const isSelectedContact = Boolean(
    selectedPeer && contacts.some((c) => c.contactUserId === selectedPeer.id)
  );
  const personalInviteUrl = `${window.location.origin}/?call=${encodeURIComponent(me.phone)}`;

  const totalUnreadCount = getTotalUnreadCount(conversations);
  const topBarActiveTab: TopBarTab =
    activeTab === 'calls' ? 'calls' : activeTab === 'contacts' ? 'contacts' : 'chats';

  const storyItems: StoryItem[] = (() => {
    const seen = new Set<string>();
    const list: StoryItem[] = [];
    for (const conv of conversations) {
      if (list.length >= 6 || seen.has(conv.peer.id)) continue;
      seen.add(conv.peer.id);
      list.push({
        id: `story_${conv.peer.id}`,
        userId: conv.peer.id,
        name: conv.peer.displayName,
        avatarColor: conv.peer.avatarColor,
        unreadCount: conv.unreadCount > 0 ? conv.unreadCount : undefined,
        online: onlineIds.has(conv.peer.id),
        createdAt: conv.lastMessage.createdAt,
        caption: conv.peer.about,
      });
    }
    return list;
  })();

  const handleToggleSearch = () => {
    if (searchOpen) {
      setSearchOpen(false);
      setSearchQuery('');
    } else {
      setSearchOpen(true);
      setSpamViewOpen(false);
    }
  };

  const handleSelectConversationPeer = (peer: UserProfile) => {
    if (isAdminProfilePeer(peer)) {
      setActiveAdminId(peer.id);
    }
    setSelectedPeer(peer);
    if (isDemoPreview) {
      setActiveMessages([]);
    }
  };

  return (
    <div className="h-[100dvh] w-full bg-white text-slate-900 flex overflow-hidden">
      {/* Left Navigation + Lists Pane (White Light-Mode imo Layout) */}
      <aside
        className={`w-full lg:w-[390px] xl:w-[420px] shrink-0 flex flex-col bg-white border-r border-slate-200 min-h-0 ${
          selectedPeer ? 'hidden lg:flex' : 'flex'
        }`}
      >
        <ChatTopBar
          me={me}
          activeTab={topBarActiveTab}
          unreadTotal={totalUnreadCount}
          contactsCount={contacts.length}
          language={language}
          showCallsTab={userSettings.showCallsTab}
          onSelectTab={(tab) => {
            setActiveTab(tab);
            setSpamViewOpen(false);
            setArchivedViewOpen(false);
          }}
          onOpenProfile={() => setSettingsOpen(true)}
        />

        {/* Expandable Search Bar */}
        {searchOpen && activeTab !== 'profile' && (
          <div className="shrink-0 px-3.5 py-2.5 bg-white border-b border-slate-100">
            <div className="flex items-center gap-2 h-10 px-3.5 rounded-full bg-slate-100 focus-within:bg-white focus-within:ring-2 focus-within:ring-sky-200 border border-transparent focus-within:border-[#1E96FC] transition-all">
              <Search className="w-4 h-4 text-[#1E96FC] shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                aria-label={t.searchPlaceholder}
                className="w-full bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={handleToggleSearch}
                aria-label={t.close}
                className="w-7 h-7 rounded-full hover:bg-slate-200/70 text-slate-500 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Active waiting call room banner */}
        {waitingRoomCode && (
          <div className="mx-3.5 my-2 p-3 rounded-xl bg-sky-50 border border-sky-200 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#1E96FC] truncate">
                {t.instantRoomLabel}: {waitingRoomCode}
              </p>
              <p className="text-[11px] text-slate-600 truncate">{t.waitingForPeer}</p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() =>
                  void handleCopyText(
                    `${window.location.origin}/?room=${waitingRoomCode}`,
                    'waitroom'
                  )
                }
                className="min-h-[34px] px-2.5 rounded-lg bg-white border border-sky-200 text-xs font-medium text-[#1E96FC] cursor-pointer"
              >
                {copiedKey === 'waitroom' ? t.copied : t.copyLink}
              </button>
              <button
                type="button"
                onClick={() => setWaitingRoomCode(null)}
                className="min-w-[34px] min-h-[34px] rounded-lg hover:bg-sky-100 text-slate-500 flex items-center justify-center cursor-pointer"
                aria-label={t.close}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Scrollable List Body */}
        <div className="flex-1 overflow-y-auto imo-scroll min-h-0 bg-white">
          {activeTab === 'chats' && (
            <div>
              {spamViewOpen ? (
                <div>
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center gap-2 bg-white sticky top-0 z-10">
                    <button
                      type="button"
                      onClick={() => setSpamViewOpen(false)}
                      aria-label={language === 'bn' ? 'ফিরে যান' : 'Back'}
                      className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <h2 className="text-sm font-semibold text-slate-900">
                      {language === 'bn' ? 'স্প্যাম চ্যাট' : 'Spam Chat'}
                    </h2>
                  </div>
                </div>
              ) : archivedViewOpen ? (
                <div>
                  <div className="px-3.5 py-2.5 border-b border-slate-100 flex items-center gap-2 bg-white sticky top-0 z-10">
                    <button
                      type="button"
                      onClick={() => setArchivedViewOpen(false)}
                      aria-label={language === 'bn' ? 'ফিরে যান' : 'Back'}
                      className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <Archive className="w-4 h-4 text-[#1E96FC]" />
                    <h2 className="text-sm font-semibold text-slate-900">
                      {language === 'bn' ? 'আর্কাইভ চ্যাট' : 'Archived Chats'}
                    </h2>
                    <span className="ml-auto text-xs font-medium text-slate-400 tabular-nums">
                      {archivedConversations.length}
                    </span>
                  </div>
                  {archivedConversations.length === 0 ? (
                    <div className="px-6 py-12 text-center">
                      <p className="text-sm text-slate-500">
                        {language === 'bn'
                          ? 'কোনো আর্কাইভ করা চ্যাট নেই।'
                          : 'No archived chats.'}
                      </p>
                    </div>
                  ) : (
                    <div className="bg-white">
                      {archivedConversations.map((conv) => (
                        <ChatListRow
                          key={conv.conversationId || conv.peer.id}
                          conversation={conv}
                          selected={selectedPeer?.id === conv.peer.id}
                          isTyping={Boolean(typingByUser[conv.peer.id])}
                          language={language}
                          yesterdayLabel={t.yesterday}
                          onOpenChat={handleSelectConversationPeer}
                          onQuickCall={(peer) => void startCall(peer, 'audio')}
                          onTogglePin={(c) => void handleTogglePinChat(c)}
                          onToggleArchive={(c) => void handleToggleArchiveChat(c)}
                          onDeleteForMe={(c) => void handleDeleteChatForMe(c)}
                          onDeleteForEveryone={(c) => void handleDeleteChatForEveryone(c)}
                        />
                      ))}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  {!searchOpen && (
                    <StoryStrip
                      stories={storyItems.slice(0, 4)}
                      hasOwnStory={Boolean(ownStoryCaption)}
                      language={language}
                      showPlanet={userSettings.showPlanet}
                      onAddStory={() =>
                        setStoryModal({ open: true, mode: 'compose', story: null })
                      }
                      onOpenStory={(story) =>
                        setStoryModal({ open: true, mode: 'view', story })
                      }
                      onOpenPlanet={() => setInviteModal({ open: true, tab: 'room' })}
                    />
                  )}

                  {!searchOpen && archivedConversations.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setArchivedViewOpen(true)}
                      className="w-full px-3.5 py-3 flex items-center gap-3.5 bg-white hover:bg-slate-50 border-b border-slate-100 text-left cursor-pointer transition-colors"
                    >
                      <span className="w-[44px] h-[44px] rounded-full bg-slate-100 text-slate-600 flex items-center justify-center shrink-0">
                        <Archive className="w-5 h-5" />
                      </span>
                      <span className="text-[15px] font-semibold text-slate-800 flex-1">
                        {language === 'bn' ? 'আর্কাইভ চ্যাট' : 'Archived'}
                      </span>
                      <span className="min-w-[22px] h-[22px] px-1.5 rounded-full bg-slate-200 text-slate-700 text-[11px] font-semibold tabular-nums inline-flex items-center justify-center">
                        {archivedConversations.length}
                      </span>
                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  )}

                  {activeConversations.length === 0 && archivedConversations.length === 0 ? (
                    <div className="px-6 py-12 text-center">
                      <div className="w-12 h-12 rounded-2xl bg-sky-50 text-[#1E96FC] flex items-center justify-center mx-auto">
                        <MessageCircle className="w-6 h-6" />
                      </div>
                      <h3 className="mt-4 text-sm font-semibold text-slate-900">{t.noChatsTitle}</h3>
                      <p className="mt-1.5 text-xs text-slate-500 leading-relaxed max-w-[260px] mx-auto">
                        {t.noChatsDesc}
                      </p>
                      <div className="mt-5 flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => setInviteModal({ open: true, tab: 'room' })}
                          className="min-h-[40px] px-4 rounded-xl bg-[#1E96FC] hover:bg-[#0D84EA] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Video className="w-4 h-4" />
                          <span>{t.createRoomCall}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setInviteModal({ open: true, tab: 'dial' })}
                          className="min-h-[40px] px-4 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Phone className="w-4 h-4 text-[#1E96FC]" />
                          <span>{t.callByNumber}</span>
                        </button>
                      </div>
                    </div>
                  ) : activeConversations.length > 0 ? (
                    <div className="bg-white">
                      {activeConversations.map((conv) => (
                        <ChatListRow
                          key={conv.conversationId || conv.peer.id}
                          conversation={conv}
                          selected={selectedPeer?.id === conv.peer.id}
                          isTyping={Boolean(typingByUser[conv.peer.id])}
                          language={language}
                          yesterdayLabel={t.yesterday}
                          onOpenChat={handleSelectConversationPeer}
                          onQuickCall={(peer) => void startCall(peer, 'audio')}
                          onTogglePin={(c) => void handleTogglePinChat(c)}
                          onToggleArchive={(c) => void handleToggleArchiveChat(c)}
                          onDeleteForMe={(c) => void handleDeleteChatForMe(c)}
                          onDeleteForEveryone={(c) => void handleDeleteChatForEveryone(c)}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="px-6 py-10 text-center text-xs text-slate-400">
                      {language === 'bn'
                        ? 'সকল চ্যাট আর্কাইভ করা আছে।'
                        : 'All chats are archived.'}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {activeTab === 'calls' && (
            <RoomsExploreView
              me={me}
              language={language}
              searchQuery={searchQuery}
              isDemoPreview={isDemoPreview}
              onJoinRoom={(code, type) => joinRoomCall(code, type)}
              onOpenProfile={() => setSettingsOpen(true)}
              onOpenSearch={() => setSearchOpen((v) => !v)}
              onStartRoomLink={() => setInviteModal({ open: true, tab: 'room' })}
              onNotify={showToast}
            />
          )}

          {activeTab === 'contacts' && (
            <PhoneContactsPanel
              me={me}
              language={language}
              contacts={contacts}
              calls={calls}
              onlineIds={onlineIds}
              searchQuery={searchQuery}
              isDemoPreview={isDemoPreview}
              onAddByNumber={() => setAddContactOpen(true)}
              onOpenChat={(peer) => {
                handleSelectConversationPeer(peer);
                setActiveTab('chats');
              }}
              onStartCall={(peer, callType) => void startCall(peer, callType)}
              onSaveMatchedContact={handleQuickAddContact}
              onNotify={showToast}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              me={me}
              language={language}
              soundEnabled={soundEnabled}
              settings={userSettings}
              savedAccounts={savedAccounts}
              isDemoPreview={isDemoPreview}
              unreadCount={totalUnreadCount}
              contactsCount={contacts.length}
              conversationIds={conversations.map((c) => c.conversationId || makeConversationId(me.id, c.peer.id))}
              onChangeLanguage={changeLanguage}
              onToggleSound={toggleSound}
              onProfileUpdated={(u) => setMe(u)}
              onSettingsUpdated={handleSettingsUpdated}
              onSwitchAccount={handleSwitchAccount}
              onAddAnotherAccount={handleAddAnotherAccount}
              onRemoveSavedAccount={handleRemoveSavedAccount}
              onJoinVoiceRoom={(code, type) => joinRoomCall(code, type)}
              onSignOut={() => void handleSignOut()}
              onNotify={showToast}
              onClose={() => setActiveTab('chats')}
            />
          )}
        </div>

        {/* Bottom imo-style Action Bar: Blue (+) Left, Blue Search Right */}
        <footer className="shrink-0 bg-white border-t border-slate-200 pb-safe select-none">
          <div className="h-[52px] px-2 flex items-center justify-between">
            <button
              type="button"
              onClick={() => setQuickActionsOpen(true)}
              aria-label={language === 'bn' ? 'নতুন অ্যাকশন' : 'New action'}
              className="w-11 h-11 rounded-full hover:bg-sky-50 active:scale-95 text-[#1E96FC] flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E96FC]"
            >
              <Plus className="w-[26px] h-[26px]" strokeWidth={2.2} />
            </button>

            <button
              type="button"
              onClick={handleToggleSearch}
              aria-label={searchOpen ? t.close : t.searchPlaceholder}
              aria-expanded={searchOpen}
              className={`w-11 h-11 rounded-full active:scale-95 flex items-center justify-center transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E96FC] ${
                searchOpen ? 'bg-sky-50 text-[#0D84EA]' : 'hover:bg-sky-50 text-[#1E96FC]'
              }`}
            >
              {searchOpen ? (
                <X className="w-[22px] h-[22px]" strokeWidth={2.2} />
              ) : (
                <Search className="w-[23px] h-[23px]" strokeWidth={2.3} />
              )}
            </button>
          </div>
        </footer>
      </aside>

      {/* Right Main Panel */}
      <main
        className={`flex-1 min-w-0 min-h-0 flex-col bg-[#F5F7FA] ${
          selectedPeer ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {selectedPeerWithPresence ? (
          <ChatPane
            me={me}
            peer={selectedPeerWithPresence}
            messages={activeMessages}
            language={language}
            isTyping={Boolean(typingByUser[selectedPeerWithPresence.id])}
            isContact={isSelectedContact}
            onBack={() => setSelectedPeer(null)}
            onStartCall={(peer, callType) => void startCall(peer, callType)}
            onSendMessage={(p) => void handleSendMessage(p)}
            onDeleteMessageForMe={(m) => void handleDeleteMessageForMe(m)}
            onDeleteMessageForEveryone={(m) => void handleDeleteMessageForEveryone(m)}
            onTyping={(isT) =>
              sendWs({
                type: isT ? 'typing:start' : 'typing:stop',
                toUserId: selectedPeerWithPresence.id,
              })
            }
            onAddContact={(peer) => void handleQuickAddContact(peer)}
          />
        ) : (
          <div className="flex-1 overflow-y-auto imo-scroll flex items-center justify-center p-8">
            <div className="max-w-xl w-full text-center">
              <div className="flex justify-center mb-5">
                <ImoAlphaLogo size={76} withFrame />
              </div>
              <h1 className="text-2xl xl:text-3xl font-semibold tracking-tight text-slate-900 [text-wrap:balance]">
                {t.quickCallHubTitle}
              </h1>
              <p className="mt-2.5 text-sm xl:text-[15px] text-slate-600 leading-relaxed max-w-md mx-auto">
                {t.quickCallHubDesc}
              </p>

              <div className="mt-8 grid grid-cols-1 sm:grid-cols-3 gap-3">
                <button
                  type="button"
                  onClick={() => setInviteModal({ open: true, tab: 'dial' })}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-sky-300 hover:shadow-sm transition-all flex flex-col items-center gap-2.5 cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-full bg-sky-50 text-[#2563EB] flex items-center justify-center">
                    <Phone className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-semibold text-slate-900">{t.callByNumber}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const code = makeRoomCode();
                    joinRoomCall(code, 'video');
                    void handleCopyText(`${window.location.origin}/?room=${code}`, 'hubroom');
                  }}
                  className="p-4 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-sm transition-all flex flex-col items-center gap-2.5 cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center">
                    <Video className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-semibold">{t.createRoomCall}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setInviteModal({ open: true, tab: 'test' })}
                  className="p-4 rounded-2xl bg-white border border-slate-200 hover:border-emerald-300 hover:shadow-sm transition-all flex flex-col items-center gap-2.5 cursor-pointer"
                >
                  <div className="w-11 h-11 rounded-full bg-emerald-50 text-[#28A745] flex items-center justify-center">
                    <Camera className="w-5 h-5" />
                  </div>
                  <span className="text-sm font-semibold text-slate-900">{t.testMicCamera}</span>
                </button>
              </div>

              <div className="mt-7 p-4 rounded-2xl bg-white border border-slate-200 text-left">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="text-xs font-medium text-slate-500">{t.personalLink}</span>
                  <span className="text-xs font-mono tabular-nums text-slate-400">{me.phone}</span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={personalInviteUrl}
                    className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-slate-50 border border-slate-200 text-xs font-mono text-slate-600 truncate"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyText(personalInviteUrl, 'hubpersonal')}
                    className="min-h-[40px] px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    {copiedKey === 'hubpersonal' ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedKey === 'hubpersonal' ? t.copied : t.copyLink}</span>
                  </button>
                </div>
                <p className="mt-2.5 text-xs text-slate-500">{t.openInNewTabHint}</p>
              </div>
            </div>
          </div>
        )}
      </main>

      {addContactOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setAddContactOpen(false)}
        >
          <form
            onSubmit={(e) => void handleAddContactByPhone(e)}
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">{t.addContact}</h2>
              <button
                type="button"
                onClick={() => setAddContactOpen(false)}
                className="min-w-[36px] min-h-[36px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                {t.addByPhone}
              </label>
              <input
                type="tel"
                required
                value={newContactPhone}
                onChange={(e) => setNewContactPhone(e.target.value)}
                placeholder="+962 7X XXX XXXX"
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 font-mono text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1.5">
                {t.addContactNameOptional}
              </label>
              <input
                type="text"
                value={newContactName}
                onChange={(e) => setNewContactName(e.target.value)}
                maxLength={48}
                className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:border-[#2563EB] focus:outline-none"
              />
            </div>
            {addContactError && <p className="text-xs text-rose-600">{addContactError}</p>}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setAddContactOpen(false)}
                className="min-h-[44px] rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                className="min-h-[44px] rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-sm font-semibold text-white cursor-pointer"
              >
                {t.add}
              </button>
            </div>
          </form>
        </div>
      )}

      {inviteModal.open && (
        <InviteDialModal
          me={me}
          language={language}
          initialTab={inviteModal.tab}
          onClose={() => setInviteModal((prev) => ({ ...prev, open: false }))}
          onStartDirectCall={(user, type) => {
            setSelectedPeer(user);
            void startCall(user, type);
          }}
          onJoinRoom={(code, type) => joinRoomCall(code, type)}
        />
      )}

      {settingsOpen && (
        <ProfileView
          me={me}
          language={language}
          soundEnabled={soundEnabled}
          settings={userSettings}
          savedAccounts={savedAccounts}
          isDemoPreview={isDemoPreview}
          unreadCount={totalUnreadCount}
          contactsCount={contacts.length}
          conversationIds={conversations.map((c) => c.conversationId || makeConversationId(me.id, c.peer.id))}
          onChangeLanguage={changeLanguage}
          onToggleSound={toggleSound}
          onProfileUpdated={(u) => setMe(u)}
          onSettingsUpdated={handleSettingsUpdated}
          onSwitchAccount={handleSwitchAccount}
          onAddAnotherAccount={handleAddAnotherAccount}
          onRemoveSavedAccount={handleRemoveSavedAccount}
          onJoinVoiceRoom={(code, type) => joinRoomCall(code, type)}
          onSignOut={() => void handleSignOut()}
          onNotify={showToast}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {callSession && (
        <CallOverlay
          session={callSession}
          language={language}
          localStream={localStream}
          remoteStream={remoteStream}
          muted={muted}
          cameraOff={cameraOff}
          screenSharing={screenSharing}
          mediaError={mediaError}
          onAccept={() => void acceptIncomingCall()}
          onDecline={declineIncomingCall}
          onEnd={endActiveCall}
          onToggleMute={toggleMute}
          onToggleCamera={toggleCamera}
          onFlipCamera={() => void flipCamera()}
          onToggleScreenShare={() => void toggleScreenShare()}
          onUpgradeToVideo={() => void upgradeToVideo()}
          onRetryMedia={(audioOnly) => void retryMedia(audioOnly)}
        />
      )}

      <LiveQrModal open={qrOpen} language={language} onClose={() => setQrOpen(false)} />

      {quickActionsOpen && (
        <QuickActionsSheet
          language={language}
          onNewCall={() => setInviteModal({ open: true, tab: 'dial' })}
          onCreateRoom={() => setInviteModal({ open: true, tab: 'room' })}
          onAddContact={() => setAddContactOpen(true)}
          onOpenQr={() => setQrOpen(true)}
          onClose={() => setQuickActionsOpen(false)}
        />
      )}

      {storyModal.open && (
        <StoryModal
          mode={storyModal.mode}
          story={storyModal.story}
          language={language}
          onPostStory={(caption) => {
            setOwnStoryCaption(caption);
            try {
              localStorage.setItem('imo_alpha_own_story', caption);
            } catch {
              // ignore storage errors
            }
            showToast(language === 'bn' ? 'স্টোরি পোস্ট হয়েছে!' : 'Story posted!');
          }}
          onClose={() => setStoryModal((prev) => ({ ...prev, open: false }))}
        />
      )}

      {userSettings.iBubbleEnabled && activeConversations.length > 0 && !selectedPeer && !settingsOpen && (
        <button
          type="button"
          onClick={() => handleSelectConversationPeer(activeConversations[0].peer)}
          aria-label={language === 'bn' ? 'সর্বশেষ চ্যাটে যান (iBubble)' : 'Jump to latest chat (iBubble)'}
          title={activeConversations[0].peer.displayName}
          className="fixed bottom-[68px] right-4 z-30 w-12 h-12 rounded-full bg-white shadow-lg border-2 border-orange-400 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform cursor-pointer"
        >
          <Avatar
            name={activeConversations[0].peer.displayName}
            color={activeConversations[0].peer.avatarColor}
            imageUrl={activeConversations[0].peer.avatarUrl}
            size="sm"
          />
          {totalUnreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#3FD24D] text-[#052E16] text-[10px] font-bold flex items-center justify-center border border-white">
              {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
            </span>
          )}
        </button>
      )}

      {toast && (
        <div className="fixed bottom-16 lg:bottom-6 left-1/2 -translate-x-1/2 z-[60] px-4 py-2.5 rounded-full bg-slate-900 text-white text-xs font-medium shadow-lg whitespace-nowrap">
          {toast}
        </div>
      )}

      {!isDemoPreview && (
        <ScreenShereConnector
          ref={screenShereRef}
          me={me}
          language={language}
          soundEnabled={soundEnabled}
          inboxOpen={bridgeInboxOpen}
          callTriggerNonce={bridgeCallNonce}
          callTriggerMode={bridgeCallMode}
          onCloseInbox={() => setBridgeInboxOpen(false)}
          onOpenInbox={() => setBridgeInboxOpen(true)}
          onStatusChange={setBridgeStatus}
          onIncomingWebMessage={handleIncomingWebMessage}
        />
      )}
    </div>
  );
}
