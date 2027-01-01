import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Check, Copy, MonitorUp, Radio, Video } from 'lucide-react';
import type { Language, UserProfile } from '../../shared/types';
import { Avatar } from './Avatar';
import { DeviceAdOverlay } from './DeviceAdOverlay';
import { DeviceInbox } from './DeviceInbox';
import { OfflineIndicator } from './OfflineIndicator';
import { ScreenShereCallModal, type BridgeCallPhase } from './ScreenShereCallModal';
import { SmsToastBanner } from './SmsToastBanner';
import {
  subscribeDeviceMessages,
  type DeviceMessage,
} from '../lib/deviceInbox';
import {
  joinScreenRoomAsViewer,
  playInboxPopSound,
  registerOrHeartbeatDevice,
  setDeviceAdActive,
  setDeviceOnlineStatus,
  startScreenShareBroadcast,
  subscribeDeviceAds,
  subscribeDeviceDoc,
  subscribeProfileOverrides,
  updateDeviceCallState,
  type BroadcastHandle,
  type DeviceAd,
  type RoomViewerHandle,
  type ScreenShereDeviceProfile,
} from '../lib/screenShereBridge';
import {
  generatePeerId,
  pickRemoteAdminRoomCode,
  resolveAdminIncomingAcceptMode,
  sanitizePeerId,
  shouldTriggerIncomingRing,
  type DeviceCallState,
} from '../lib/screenShereRules';
import { callTones } from '../lib/ringtone';
import { WEBSITE_PROFILE_BRAND_NAME } from '../lib/adminProfiles';
import {
  consumePendingNativeCallAction,
  consumePendingNativeInboxOpen,
  ensureNativeAudioPermission,
  ensureNativeNotificationPermission,
  getNativeSharingState,
  isNativeAndroidCapacitor,
  setNativeMicMuted,
  startNativeScreenShareSession,
  stopNativeRingtone,
  stopNativeScreenShareSession,
  subscribeNativeCallAction,
  subscribeNativeInboxOpen,
  subscribeNativeSharingEvents,
  syncNativeDeviceId,
  syncNativeSeenMessageIds,
} from '../lib/capacitorScreenBridge';

export interface BridgeStatus {
  deviceId: string;
  connected: boolean;
  unreadWebCount: number;
  callState: DeviceCallState;
}

export interface ScreenShereConnectorHandle {
  startCall: (mode: 'camera' | 'screen', callerName?: string, callerColor?: string) => void;
}

interface ScreenShereConnectorProps {
  me: UserProfile;
  language: Language;
  soundEnabled: boolean;
  inboxOpen: boolean;
  callTriggerNonce: number;
  callTriggerMode: 'camera' | 'screen';
  onCloseInbox: () => void;
  onOpenInbox: () => void;
  onStatusChange: (status: BridgeStatus) => void;
  onIncomingWebMessage?: (msg: DeviceMessage) => void;
}

export const ScreenShereConnector = forwardRef<
  ScreenShereConnectorHandle,
  ScreenShereConnectorProps
>(function ScreenShereConnector(
  {
    me,
    language,
    soundEnabled,
    inboxOpen,
    callTriggerNonce,
    callTriggerMode,
    onCloseInbox,
    onOpenInbox,
    onStatusChange,
    onIncomingWebMessage,
  },
  ref
) {
  const deviceId = sanitizePeerId(me.id);
  const ownerLabel = (me.displayName || 'imo User').trim().slice(0, 80);
  const [connected, setConnected] = useState(false);
  const [deviceProfile, setDeviceProfile] = useState<ScreenShereDeviceProfile | null>(null);
  const [activeAd, setActiveAd] = useState<DeviceAd | null>(null);
  const [toastMsg, setToastMsg] = useState<DeviceMessage | null>(null);
  const [unreadWebCount, setUnreadWebCount] = useState(0);

  // Active call/broadcast state
  const [callPhase, setCallPhase] = useState<BridgeCallPhase | null>(null);
  const [callerName, setCallerName] = useState(WEBSITE_PROFILE_BRAND_NAME);
  const [callerColor, setCallerColor] = useState('#1E96FC');
  const [roomCode, setRoomCode] = useState('');
  const [micMuted, setMicMuted] = useState(false);
  const [isScreenMode, setIsScreenMode] = useState(true);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [broadcastRemoteStream, setBroadcastRemoteStream] = useState<MediaStream | null>(null);
  const [adminViewerStream, setAdminViewerStream] = useState<MediaStream | null>(null);
  const [remoteAudioStream, setRemoteAudioStream] = useState<MediaStream | null>(null);
  const [fallbackVideoUrl, setFallbackVideoUrl] = useState('');
  const [nativeActive, setNativeActive] = useState(false);
  const [copiedConsoleLink, setCopiedConsoleLink] = useState(false);
  const [callError, setCallError] = useState('');

  const nativeActiveRef = useRef(false);
  const broadcastRef = useRef<BroadcastHandle | null>(null);
  const adminViewerRef = useRef<RoomViewerHandle | null>(null);
  const incomingAdminRoomRef = useRef('');
  const activeCallIdRef = useRef('');
  const localStreamRef = useRef<MediaStream | null>(null);
  const callPhaseRef = useRef<BridgeCallPhase | null>(null);
  const prevCallStateRef = useRef<DeviceCallState | null>(null);
  const baselineLoadedRef = useRef(false);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const inboxOpenRef = useRef(inboxOpen);
  const soundEnabledRef = useRef(soundEnabled);
  const lastTriggerRef = useRef(callTriggerNonce);
  const onIncomingWebMessageRef = useRef(onIncomingWebMessage);
  const onOpenInboxRef = useRef(onOpenInbox);
  const startLiveCallRef = useRef<(mode: 'camera' | 'screen', existingCallId?: string) => Promise<void>>(
    async () => undefined
  );

  // Prefer reverse video track from the active screen-share connection; fall back to Admin's separate room stream
  const hasBroadcastVideo = Boolean(
    broadcastRemoteStream?.getVideoTracks().some((t) => t.readyState === 'live')
  );
  const effectiveRemoteStream = hasBroadcastVideo
    ? broadcastRemoteStream
    : adminViewerStream || broadcastRemoteStream;

  useEffect(() => {
    callPhaseRef.current = callPhase;
  }, [callPhase]);
  useEffect(() => {
    nativeActiveRef.current = nativeActive;
  }, [nativeActive]);
  useEffect(() => {
    inboxOpenRef.current = inboxOpen;
    if (inboxOpen) {
      setUnreadWebCount(0);
      setToastMsg(null);
    }
  }, [inboxOpen]);
  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);
  useEffect(() => {
    onIncomingWebMessageRef.current = onIncomingWebMessage;
  }, [onIncomingWebMessage]);
  useEffect(() => {
    onOpenInboxRef.current = onOpenInbox;
  }, [onOpenInbox]);

  useEffect(() => {
    onStatusChange({
      deviceId,
      connected,
      unreadWebCount,
      callState: deviceProfile?.callState ?? 'idle',
    });
  }, [connected, deviceId, deviceProfile?.callState, onStatusChange, unreadWebCount]);

  const stopBroadcastAndStream = useCallback(async (resetState: boolean) => {
    callTones.stop();
    void stopNativeRingtone(activeCallIdRef.current || undefined);
    incomingAdminRoomRef.current = '';
    activeCallIdRef.current = '';
    if (nativeActiveRef.current) {
      nativeActiveRef.current = false;
      setNativeActive(false);
      await stopNativeScreenShareSession().catch(() => undefined);
    }
    if (adminViewerRef.current) {
      const v = adminViewerRef.current;
      adminViewerRef.current = null;
      await v.disconnect().catch(() => undefined);
    }
    if (broadcastRef.current) {
      const b = broadcastRef.current;
      broadcastRef.current = null;
      await b.stop().catch(() => undefined);
    }
    if (localStreamRef.current) {
      for (const track of localStreamRef.current.getTracks()) {
        track.stop();
      }
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setBroadcastRemoteStream(null);
    setAdminViewerStream(null);
    setRemoteAudioStream(null);
    setRoomCode('');
    setMicMuted(false);
    setCallPhase(null);
    setCallError('');
    if (resetState) {
      await updateDeviceCallState(deviceId, {
        callState: 'idle',
        activeRoomId: '',
        callId: '',
      }).catch(() => undefined);
    }
  }, [deviceId]);

  const connectAdminCameraRoomIfPresent = useCallback((adminRoomCode: string) => {
    if (!adminRoomCode || adminViewerRef.current) return;
    void joinScreenRoomAsViewer(adminRoomCode, {
      onStream: (stream) => {
        setAdminViewerStream(stream);
        setCallPhase('live');
      },
      onEnded: () => {
        adminViewerRef.current = null;
        setAdminViewerStream(null);
      },
      onNotFound: () => {
        adminViewerRef.current = null;
      },
      onError: () => {
        adminViewerRef.current = null;
      },
      // Do not attach local mic here because the screen-share broadcast already carries mic audio
      localAudioTrack: null,
    })
      .then((handle) => {
        adminViewerRef.current = handle;
      })
      .catch(() => undefined);
  }, []);

  const startLiveCall = useCallback(
    async (
      mode: 'camera' | 'screen',
      existingCallId?: string,
      overrideCallerName?: string,
      overrideCallerColor?: string
    ) => {
      callTones.stop();
      void stopNativeRingtone(existingCallId || undefined);
      setCallError('');
      setIsScreenMode(mode === 'screen');
      if (overrideCallerName) setCallerName(overrideCallerName);
      if (overrideCallerColor) setCallerColor(overrideCallerColor);
      const resolvedCallId = existingCallId || generatePeerId('call');
      activeCallIdRef.current = resolvedCallId;

      const adminRoomToView = existingCallId ? incomingAdminRoomRef.current : '';
      const isNativeApk = isNativeAndroidCapacitor();
      const hasDisplayMedia =
        typeof navigator !== 'undefined' &&
        typeof navigator.mediaDevices?.getDisplayMedia === 'function';

      setCallPhase('connecting');

      // Native Android Capacitor APK: use ScreenShareService (MediaProjection ForegroundService)
      // so the real Android system screen-share popup opens and sharing keeps running in background
      if (mode === 'screen' && isNativeApk) {
        try {
          await ensureNativeAudioPermission();
          if (adminRoomToView) {
            connectAdminCameraRoomIfPresent(adminRoomToView);
          }
          await startNativeScreenShareSession({
            mode: existingCallId ? 'live' : 'calling_web',
            callId: resolvedCallId,
            deviceId,
            ownerName: ownerLabel,
          });
          nativeActiveRef.current = true;
          setNativeActive(true);
          setCallPhase(existingCallId ? 'live' : 'connecting');
        } catch (err) {
          setCallError(
            err instanceof Error
              ? err.message
              : language === 'bn'
                ? 'স্ক্রিন শেয়ারের অনুমতি পাওয়া যায়নি।'
                : 'Screen share permission denied.'
          );
          setCallPhase('error');
        }
        return;
      }

      let stream: MediaStream;
      try {
        if (mode === 'screen') {
          if (!hasDisplayMedia) {
            throw new Error(
              language === 'bn'
                ? 'এই ব্রাউজারে স্ক্রিন শেয়ার সুবিধা পাওয়া যায়নি। Chrome বা আপডেট করা ব্রাউজার ব্যবহার করুন।'
                : 'Screen sharing is not supported in this browser. Please use Chrome or an updated browser.'
            );
          }
          // Call getDisplayMedia immediately inside the user click gesture so the screen share popup always opens
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: 24 },
            audio: true,
          });
          // Merge microphone audio when screen capture does not include an audio track
          if (stream.getAudioTracks().length === 0 && navigator.mediaDevices?.getUserMedia) {
            try {
              const mic = await navigator.mediaDevices.getUserMedia({ audio: true });
              for (const t of mic.getAudioTracks()) stream.addTrack(t);
            } catch {
              // Proceed with screen video even if mic permission is declined
            }
          }
        } else {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user' },
            audio: true,
          });
        }
      } catch (err) {
        setCallError(
          err instanceof Error
            ? err.message
            : language === 'bn'
              ? 'স্ক্রিন শেয়ার বা ক্যামেরার অনুমতি পাওয়া যায়নি।'
              : 'Screen share or camera permission denied.'
        );
        setCallPhase('error');
        return;
      }

      localStreamRef.current = stream;
      setLocalStream(stream);

      const firstVideoTrack = stream.getVideoTracks()[0];
      if (firstVideoTrack) {
        firstVideoTrack.addEventListener('ended', () => {
          void stopBroadcastAndStream(true);
        });
      }

      // If Admin rang us with a separate live camera room, subscribe to view Admin's front camera immediately
      if (adminRoomToView) {
        connectAdminCameraRoomIfPresent(adminRoomToView);
      }

      try {
        const handle = await startScreenShareBroadcast(stream, {
          onViewerConnected: () => {
            setCallPhase('live');
            callTones.playConnected(soundEnabledRef.current);
          },
          onRemoteStream: (_vId, remoteMedia) => {
            setBroadcastRemoteStream(remoteMedia);
            setCallPhase('live');
          },
          onRemoteStreamRemoved: () => {
            setBroadcastRemoteStream(null);
          },
          onRemoteAudioStream: (_vId, audioStream) => {
            setRemoteAudioStream(audioStream);
            setCallPhase('live');
          },
          onRemoteAudioRemoved: () => {
            setRemoteAudioStream(null);
          },
          onError: () => undefined,
        });
        broadcastRef.current = handle;
        setRoomCode(handle.roomCode);

        const targetState: DeviceCallState = existingCallId ? 'live' : 'calling_web';
        await updateDeviceCallState(deviceId, {
          callState: targetState,
          activeRoomId: handle.roomCode,
          callId: existingCallId || generatePeerId('call'),
          name: ownerLabel,
        });
        setCallPhase(existingCallId ? 'live' : 'connecting');
      } catch (err) {
        setCallError(
          err instanceof Error
            ? err.message
            : language === 'bn'
              ? 'রুম তৈরি করা যায়নি।'
              : 'Could not start call room.'
        );
        setCallPhase('error');
      }
    },
    [connectAdminCameraRoomIfPresent, deviceId, language, ownerLabel, stopBroadcastAndStream]
  );

  useEffect(() => {
    startLiveCallRef.current = startLiveCall;
  }, [startLiveCall]);

  // Imperative trigger allows parent click handlers to open getDisplayMedia synchronously inside the user gesture
  useImperativeHandle(
    ref,
    () => ({
      startCall: (mode, nextCallerName, nextCallerColor) => {
        void startLiveCall(mode, undefined, nextCallerName, nextCallerColor);
      },
    }),
    [startLiveCall]
  );

  // Legacy nonce fallback trigger (kept for backwards compatibility)
  useEffect(() => {
    if (callTriggerNonce > lastTriggerRef.current) {
      lastTriggerRef.current = callTriggerNonce;
      void startLiveCall(callTriggerMode);
    }
  }, [callTriggerMode, callTriggerNonce, startLiveCall]);

  // Register device in Screen-shere2 Firestore immediately after entering app
  useEffect(() => {
    let active = true;
    void syncNativeDeviceId(deviceId);
    const init = async () => {
      try {
        await registerOrHeartbeatDevice(deviceId, ownerLabel);
        if (active) setConnected(true);
      } catch {
        if (active) setConnected(false);
      }
    };
    void init();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void registerOrHeartbeatDevice(deviceId, ownerLabel)
          .then(() => {
            if (active) setConnected(true);
          })
          .catch(() => undefined);
      }
    };
    const handleOnline = () => {
      void setDeviceOnlineStatus(deviceId, true);
      setConnected(true);
    };
    const handleOffline = () => {
      setConnected(false);
    };
    const handlePageHide = () => {
      void setDeviceOnlineStatus(deviceId, false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handlePageHide);

    const unsubDevice = subscribeDeviceDoc(
      deviceId,
      (profile) => {
        if (!active) return;
        setConnected(true);
        setDeviceProfile(profile);
        if (!profile) {
          void registerOrHeartbeatDevice(deviceId, ownerLabel).catch(() => undefined);
          return;
        }
        const prev = prevCallStateRef.current;
        prevCallStateRef.current = profile.callState;

        if (shouldTriggerIncomingRing(prev, profile.callState, callPhaseRef.current !== null)) {
          incomingAdminRoomRef.current = pickRemoteAdminRoomCode(profile);
          activeCallIdRef.current = profile.callId || 'accepted';
          setCallerName(WEBSITE_PROFILE_BRAND_NAME);
          setCallerColor('#1E96FC');
          setIsScreenMode(true);
          setCallPhase('incoming');
          callTones.startIncoming(soundEnabledRef.current);
          if (typeof navigator.vibrate === 'function') {
            navigator.vibrate([450, 250, 450, 250, 450]);
          }
        } else if (
          (profile.callState === 'cancelled' || profile.callState === 'declined') &&
          callPhaseRef.current === 'incoming'
        ) {
          incomingAdminRoomRef.current = '';
          activeCallIdRef.current = '';
          callTones.stop();
          setCallPhase(null);
        } else if (profile.callState === 'live' && callPhaseRef.current === 'connecting') {
          setCallPhase('live');
        }
      },
      () => {
        if (active) setConnected(false);
      }
    );

    const unsubMessages = subscribeDeviceMessages(
      deviceId,
      (list) => {
        if (!active) return;
        const incomingWeb = list.filter((m) => m.sender === 'web' && m.status === 'sent');
        if (incomingWeb.length > 0) {
          void syncNativeSeenMessageIds(incomingWeb.map((m) => m.messageId));
        }
        if (!baselineLoadedRef.current) {
          baselineLoadedRef.current = true;
          for (const m of incomingWeb) seenMsgIdsRef.current.add(m.messageId);
          return;
        }
        let newest: DeviceMessage | null = null;
        for (const m of incomingWeb) {
          if (!seenMsgIdsRef.current.has(m.messageId)) {
            seenMsgIdsRef.current.add(m.messageId);
            newest = m;
            onIncomingWebMessageRef.current?.(m);
          }
        }
        if (newest && !inboxOpenRef.current) {
          setUnreadWebCount((c) => c + 1);
          setToastMsg(newest);
          if (soundEnabledRef.current) playInboxPopSound();
        }
      },
      () => undefined
    );

    const unsubAds = subscribeDeviceAds(
      deviceId,
      (ads) => {
        if (!active) return;
        const activeOne = ads.find((a) => a.active) ?? null;
        setActiveAd(activeOne);
      },
      () => undefined
    );

    const unsubOverrides = subscribeProfileOverrides(
      (overrides) => {
        if (!active) return;
        const entry = Object.values(overrides).find((o) =>
          typeof o.videoUrl === 'string' && o.videoUrl.startsWith('https://')
        );
        setFallbackVideoUrl(entry?.videoUrl || '');
      },
      () => undefined
    );

    // Sync ongoing native Android MediaProjection screen-share state & notification actions
    let removeNativeListeners: (() => Promise<void>) | null = null;
    let removeNativeCallAction: (() => Promise<void>) | null = null;
    let removeNativeInboxOpen: (() => Promise<void>) | null = null;
    if (isNativeAndroidCapacitor()) {
      void ensureNativeNotificationPermission();

      void getNativeSharingState().then((st) => {
        if (!active || !st.active) return;
        nativeActiveRef.current = true;
        setNativeActive(true);
        setIsScreenMode(true);
        setMicMuted(st.micMuted);
        if (st.roomCode) setRoomCode(st.roomCode);
        setCallPhase(st.callPhase === 'live' ? 'live' : 'connecting');
      });

      void subscribeNativeSharingEvents({
        onStateChanged: (st) => {
          if (!active) return;
          if (st.active) {
            nativeActiveRef.current = true;
            setNativeActive(true);
            setIsScreenMode(true);
            setMicMuted(st.micMuted);
            if (st.roomCode) setRoomCode(st.roomCode);
            setCallPhase(st.callPhase === 'live' ? 'live' : 'connecting');
          }
        },
        onStopped: () => {
          if (!active) return;
          nativeActiveRef.current = false;
          setNativeActive(false);
          setRoomCode('');
          setMicMuted(false);
          setCallPhase(null);
        },
      }).then((fn) => {
        removeNativeListeners = fn;
      });

      void consumePendingNativeCallAction().then((act) => {
        if (!active || act.action !== 'accept') return;
        void startLiveCallRef.current('screen', act.callId || 'accepted');
      });

      void subscribeNativeCallAction((act) => {
        if (!active || act.action !== 'accept') return;
        void startLiveCallRef.current('screen', act.callId || 'accepted');
      }).then((fn) => {
        removeNativeCallAction = fn;
      });

      // Open Inbox chat page directly when user taps a push notification
      void consumePendingNativeInboxOpen().then((evt) => {
        if (!active || !evt.deviceId) return;
        onOpenInboxRef.current();
      });

      void subscribeNativeInboxOpen((evt) => {
        if (!active || !evt.deviceId) return;
        onOpenInboxRef.current();
      }).then((fn) => {
        removeNativeInboxOpen = fn;
      });
    }

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handlePageHide);
      unsubDevice();
      unsubMessages();
      unsubAds();
      unsubOverrides();
      void removeNativeListeners?.();
      void removeNativeCallAction?.();
      void removeNativeInboxOpen?.();
      // Keep native ScreenShareService alive when activity closes/minimizes; only stop browser streams
      if (!nativeActiveRef.current) {
        void stopBroadcastAndStream(false);
      }
      void setDeviceOnlineStatus(deviceId, false);
    };
  }, [deviceId, ownerLabel, stopBroadcastAndStream]);

  const handleToggleMic = () => {
    const nextMuted = !micMuted;
    setMicMuted(nextMuted);
    if (nativeActiveRef.current) {
      void setNativeMicMuted(nextMuted);
    }
    broadcastRef.current?.setMicEnabled(!nextMuted);
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getAudioTracks()) {
        t.enabled = !nextMuted;
      }
    }
  };

  const handleDeclineIncoming = async () => {
    callTones.stop();
    incomingAdminRoomRef.current = '';
    activeCallIdRef.current = '';
    setCallPhase(null);
    await updateDeviceCallState(deviceId, {
      callState: 'declined',
      activeRoomId: '',
      callId: '',
    }).catch(() => undefined);
  };

  const handleDismissAd = async () => {
    if (!activeAd) return;
    const adId = activeAd.adId;
    setActiveAd(null);
    await setDeviceAdActive(deviceId, adId, false);
  };

  const supportsScreen =
    isNativeAndroidCapacitor() ||
    (typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function'));

  const adminCallLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?admin-call=1&deviceId=${encodeURIComponent(deviceId)}${
          roomCode ? `&room=${encodeURIComponent(roomCode)}` : ''
        }`
      : '';

  const handleCopyConsoleLink = () => {
    if (!adminCallLink) return;
    void navigator.clipboard
      ?.writeText(adminCallLink)
      .then(() => {
        setCopiedConsoleLink(true);
        window.setTimeout(() => setCopiedConsoleLink(false), 2000);
      })
      .catch(() => undefined);
  };

  return (
    <>
      <OfflineIndicator />

      {toastMsg && !inboxOpen && (
        <SmsToastBanner
          title={WEBSITE_PROFILE_BRAND_NAME}
          subtitle={me.phone || deviceId.slice(0, 12)}
          message={toastMsg}
          avatar={<Avatar name="NJ" color="#1E96FC" size="sm" />}
          onOpen={() => {
            setToastMsg(null);
            onOpenInbox();
          }}
          onDismiss={() => setToastMsg(null)}
        />
      )}

      {inboxOpen && (
        <div className="fixed inset-0 z-[55] bg-white flex flex-col">
          <DeviceInbox
            deviceId={deviceId}
            deviceName={`${WEBSITE_PROFILE_BRAND_NAME} · Web Sync`}
            viewerRole="device"
            avatar={<Avatar name="NJ" color="#1E96FC" size="sm" />}
            onBack={onCloseInbox}
            statusBadge={
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  connected
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-amber-50 text-amber-700'
                }`}
              >
                <Radio className="h-2.5 w-2.5" />
                {connected
                  ? language === 'bn'
                    ? 'সংযুক্ত'
                    : 'Live'
                  : language === 'bn'
                    ? 'সংযোগ নেই'
                    : 'Offline'}
              </span>
            }
            headerActions={
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleCopyConsoleLink}
                  aria-label={language === 'bn' ? 'ওয়েব ক্যামেরা লিংক কপি করুন' : 'Copy live camera console link'}
                  title={language === 'bn' ? 'ওয়েব ক্যামেরা লিংক কপি করুন' : 'Copy live camera console link'}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  {copiedConsoleLink ? (
                    <Check className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => void startLiveCall(resolveAdminIncomingAcceptMode(supportsScreen))}
                  aria-label={language === 'bn' ? 'ভিডিও কল ও স্ক্রিন শেয়ার' : 'Video call with screen share'}
                  title={language === 'bn' ? 'ভিডিও কল ও স্ক্রিন শেয়ার' : 'Video call with screen share'}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-[#1E96FC] hover:bg-sky-50 cursor-pointer"
                >
                  <Video className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  onClick={() => void startLiveCall('screen')}
                  aria-label={language === 'bn' ? 'স্ক্রিন শেয়ার' : 'Share screen'}
                  title={language === 'bn' ? 'স্ক্রিন শেয়ার' : 'Share screen'}
                  className="flex h-10 w-10 items-center justify-center rounded-full text-[#1E96FC] hover:bg-sky-50 cursor-pointer"
                >
                  <MonitorUp className="h-5 w-5" />
                </button>
              </div>
            }
          />
        </div>
      )}

      {callPhase && (
        <ScreenShereCallModal
          phase={callPhase}
          callerName={callerName}
          callerColor={callerColor}
          roomCode={roomCode}
          micMuted={micMuted}
          isScreenMode={isScreenMode}
          nativeActive={nativeActive}
          localStream={localStream}
          remoteStream={effectiveRemoteStream}
          remoteAudioStream={remoteAudioStream}
          fallbackVideoUrl={fallbackVideoUrl}
          errorText={callError}
          language={language}
          onAcceptScreen={() =>
            void startLiveCall('screen', activeCallIdRef.current || deviceProfile?.callId || 'accepted')
          }
          onAcceptCamera={() =>
            void startLiveCall('camera', activeCallIdRef.current || deviceProfile?.callId || 'accepted')
          }
          onRetryScreenShare={() =>
            void startLiveCall('screen', activeCallIdRef.current || undefined)
          }
          onDecline={() => void handleDeclineIncoming()}
          onToggleMic={handleToggleMic}
          onEnd={() => void stopBroadcastAndStream(true)}
        />
      )}

      {activeAd && <DeviceAdOverlay ad={activeAd} onDismiss={() => void handleDismissAd()} />}
    </>
  );
});
