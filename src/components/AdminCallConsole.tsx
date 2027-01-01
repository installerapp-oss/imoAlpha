import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Check,
  Copy,
  Mic,
  MicOff,
  Monitor,
  Phone,
  PhoneIncoming,
  PhoneOff,
  Radio,
  RefreshCw,
  Smartphone,
  Video,
} from 'lucide-react';
import {
  joinScreenRoomAsViewer,
  subscribeAllDevices,
  updateDeviceCallState,
  type RoomViewerHandle,
  type ScreenShereDeviceProfile,
} from '../lib/screenShereBridge';
import { generatePeerId, isValidRoomCode } from '../lib/screenShereRules';
import { formatDuration } from '../lib/api';
import { ImoAlphaLogo } from './ImoAlphaLogo';

type ConsolePhase = 'lobby' | 'acquiring' | 'ringing' | 'connecting' | 'live';
type UiLang = 'bn' | 'en';

export function AdminCallConsole() {
  const initialParams = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      deviceId: params.get('deviceId') || '',
      room: (params.get('room') || '').toUpperCase().trim(),
    };
  }, []);

  const [lang, setLang] = useState<UiLang>('bn');
  const [devices, setDevices] = useState<ScreenShereDeviceProfile[]>([]);
  const [dbReady, setDbReady] = useState(false);
  const [dbError, setDbError] = useState('');
  const [manualRoom, setManualRoom] = useState(initialParams.room);
  const [copiedId, setCopiedId] = useState('');

  const [phase, setPhase] = useState<ConsolePhase>('lobby');
  const [activeDeviceId, setActiveDeviceId] = useState('');
  const [activeDeviceName, setActiveDeviceName] = useState('');
  const [activeRoomCode, setActiveRoomCode] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [connState, setConnState] = useState<string>('');

  const viewerRef = useRef<RoomViewerHandle | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const activeDeviceIdRef = useRef('');
  const activeRoomRef = useRef('');
  const phaseRef = useRef<ConsolePhase>('lobby');
  const joinedRoomForRingRef = useRef('');
  const isBn = lang === 'bn';
  const isBnRef = useRef(isBn);

  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    isBnRef.current = isBn;
  }, [isBn]);

  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);

  useEffect(() => {
    activeDeviceIdRef.current = activeDeviceId;
  }, [activeDeviceId]);

  useEffect(() => {
    activeRoomRef.current = activeRoomCode;
  }, [activeRoomCode]);

  // Bind phone's shared screen stream full-screen (muted video + separate unmuted audio)
  const hasRemoteVideo = Boolean(
    remoteStream?.getVideoTracks().some((t) => t.readyState === 'live' && t.enabled)
  );

  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
      if (remoteStream) {
        void remoteVideoRef.current.play().catch(() => undefined);
      }
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream;
      if (remoteStream) {
        void remoteAudioRef.current.play().catch(() => undefined);
      }
    }
  }, [remoteStream, hasRemoteVideo]);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
      if (localStream) {
        void localVideoRef.current.play().catch(() => undefined);
      }
    }
  }, [localStream, phase]);

  // Live timer while connected
  useEffect(() => {
    if (phase !== 'live') {
      setElapsedSec(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - start) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const stopMediaAndViewer = useCallback(async (resetDeviceIdle: boolean) => {
    const devId = activeDeviceIdRef.current;
    joinedRoomForRingRef.current = '';
    if (viewerRef.current) {
      const v = viewerRef.current;
      viewerRef.current = null;
      await v.disconnect().catch(() => undefined);
    }
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getTracks()) t.stop();
      localStreamRef.current = null;
    }
    setLocalStream(null);
    setRemoteStream(null);
    setMicMuted(false);
    setCamOff(false);
    setConnState('');
    setActiveRoomCode('');
    setActiveDeviceId('');
    setActiveDeviceName('');
    setPhase('lobby');

    if (resetDeviceIdle && devId) {
      await updateDeviceCallState(devId, {
        callState: 'idle',
        activeRoomId: '',
        callId: '',
      }).catch(() => undefined);
    }
  }, []);

  const acquireCameraAndMic = useCallback(
    async (mode: 'user' | 'environment'): Promise<MediaStream | null> => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setErrorMsg(
          isBn
            ? 'এই ব্রাউজারে ক্যামেরা বা মাইক্রোফোন ব্যবহারের অনুমতি নেই।'
            : 'Camera/microphone access is not available in this browser.'
        );
        return null;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        });
        return stream;
      } catch {
        // Retry audio-only if camera hardware is missing or declined
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          setErrorMsg(
            isBn
              ? 'ক্যামেরা পাওয়া যায়নি — শুধু অডিও দিয়ে সংযোগ হয়েছে।'
              : 'Camera unavailable — connected with audio only.'
          );
          return audioOnly;
        } catch {
          setErrorMsg(
            isBn
              ? 'ক্যামেরা ও মাইক্রোফোনের অনুমতি দিন, তারপর আবার চেষ্টা করুন।'
              : 'Please allow camera and microphone permissions, then try again.'
          );
          return null;
        }
      }
    },
    [isBn]
  );

  const connectToRoom = useCallback(
    async (
      roomCode: string,
      stream: MediaStream,
      deviceId: string,
      deviceLabel: string
    ) => {
      const normalized = roomCode.trim().toUpperCase();
      if (!isValidRoomCode(normalized)) {
        setErrorMsg(
          isBn ? 'সঠিক ৬ অক্ষরের রুম কোড দিন।' : 'Please enter a valid 6-character room code.'
        );
        setPhase('lobby');
        return;
      }
      if (viewerRef.current) {
        await viewerRef.current.disconnect().catch(() => undefined);
        viewerRef.current = null;
      }

      setActiveRoomCode(normalized);
      setActiveDeviceId(deviceId);
      setActiveDeviceName(deviceLabel);
      setPhase('connecting');

      if (deviceId) {
        await updateDeviceCallState(deviceId, {
          callState: 'live',
          activeRoomId: normalized,
        }).catch(() => undefined);
      }

      const audioTrack = stream.getAudioTracks()[0] ?? null;
      const videoTrack = stream.getVideoTracks()[0] ?? null;

      try {
        const handle = await joinScreenRoomAsViewer(normalized, {
          localAudioTrack: audioTrack,
          localVideoTrack: videoTrack,
          onStream: (media) => {
            setRemoteStream(media);
            setPhase('live');
          },
          onConnectionState: (state) => {
            setConnState(state);
            if (state === 'connected') {
              setPhase('live');
            }
          },
          onNotFound: () => {
            setErrorMsg(
              isBn
                ? 'রুমটি পাওয়া যায়নি বা কল শেষ হয়ে গেছে।'
                : 'Room not found or the call has ended.'
            );
            void stopMediaAndViewer(false);
          },
          onEnded: () => {
            setErrorMsg(
              isBn ? 'ফোন থেকে কলটি শেষ করা হয়েছে।' : 'The phone ended the call.'
            );
            void stopMediaAndViewer(false);
          },
          onError: () => {
            setErrorMsg(
              isBn ? 'সংযোগে সমস্যা হয়েছে। আবার চেষ্টা করুন।' : 'Connection failed. Please retry.'
            );
          },
        });
        viewerRef.current = handle;
      } catch {
        setErrorMsg(isBn ? 'রুমে যুক্ত হওয়া যায়নি।' : 'Could not join the room.');
        void stopMediaAndViewer(false);
      }
    },
    [isBn, stopMediaAndViewer]
  );

  // Subscribe to all devices in real time
  useEffect(() => {
    const unsub = subscribeAllDevices(
      (list) => {
        setDbReady(true);
        setDbError('');
        const sorted = [...list].sort((a, b) => {
          if (initialParams.deviceId) {
            if (a.deviceId === initialParams.deviceId) return -1;
            if (b.deviceId === initialParams.deviceId) return 1;
          }
          const aCall = a.callState === 'calling_web' ? 1 : 0;
          const bCall = b.callState === 'calling_web' ? 1 : 0;
          if (aCall !== bCall) return bCall - aCall;
          if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
          return b.updatedAtMs - a.updatedAtMs;
        });
        setDevices(sorted);

        // If Admin initiated a ring and the phone just accepted with a live room code, auto-join it!
        if (phaseRef.current === 'ringing' && activeDeviceIdRef.current) {
          const target = sorted.find((d) => d.deviceId === activeDeviceIdRef.current);
          if (target) {
            if (target.callState === 'declined' || target.callState === 'cancelled') {
              setErrorMsg(
                isBnRef.current
                  ? 'ফোন থেকে কলটি কেটে দেওয়া হয়েছে।'
                  : 'The call was declined on the phone.'
              );
              void stopMediaAndViewer(false);
            } else if (
              target.callState === 'live' &&
              isValidRoomCode(target.activeRoomId) &&
              localStreamRef.current &&
              joinedRoomForRingRef.current !== target.activeRoomId
            ) {
              joinedRoomForRingRef.current = target.activeRoomId;
              void connectToRoom(
                target.activeRoomId,
                localStreamRef.current,
                target.deviceId,
                target.name
              );
            }
          }
        }
      },
      () => {
        setDbReady(false);
        setDbError(
          isBnRef.current
            ? 'ডাটাবেসে সংযোগ হচ্ছে না। ইন্টারনেট চেক করুন।'
            : 'Could not reach the live call server. Check your connection.'
        );
      }
    );
    return () => {
      unsub();
      void stopMediaAndViewer(false);
    };
  }, [connectToRoom, initialParams.deviceId, stopMediaAndViewer]);

  const handleAnswerDevice = async (device: ScreenShereDeviceProfile) => {
    setErrorMsg('');
    if (!isValidRoomCode(device.activeRoomId)) {
      setErrorMsg(isBn ? 'ফোনের রুম কোড পাওয়া যায়নি।' : 'Phone room code is missing.');
      return;
    }
    setPhase('acquiring');
    setActiveDeviceId(device.deviceId);
    setActiveDeviceName(device.name);
    const stream = await acquireCameraAndMic(facingMode);
    if (!stream) {
      setPhase('lobby');
      return;
    }
    localStreamRef.current = stream;
    setLocalStream(stream);
    await connectToRoom(device.activeRoomId, stream, device.deviceId, device.name);
  };

  const handleCallDevice = async (device: ScreenShereDeviceProfile) => {
    setErrorMsg('');
    setPhase('acquiring');
    setActiveDeviceId(device.deviceId);
    setActiveDeviceName(device.name);
    joinedRoomForRingRef.current = '';

    const stream = await acquireCameraAndMic(facingMode);
    if (!stream) {
      setPhase('lobby');
      return;
    }
    localStreamRef.current = stream;
    setLocalStream(stream);
    setPhase('ringing');

    try {
      await updateDeviceCallState(device.deviceId, {
        callState: 'ringing_device',
        activeRoomId: '',
        callId: generatePeerId('call'),
      });
    } catch {
      setErrorMsg(isBn ? 'ফোনে রিং পাঠানো যায়নি।' : 'Could not ring the phone.');
      await stopMediaAndViewer(false);
    }
  };

  const handleJoinManualRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    const code = manualRoom.trim().toUpperCase();
    if (!isValidRoomCode(code)) {
      setErrorMsg(
        isBn ? 'সঠিক ৬ অক্ষরের রুম কোড লিখুন।' : 'Enter a valid 6-character room code.'
      );
      return;
    }
    setPhase('acquiring');
    const stream = await acquireCameraAndMic(facingMode);
    if (!stream) {
      setPhase('lobby');
      return;
    }
    localStreamRef.current = stream;
    setLocalStream(stream);
    await connectToRoom(code, stream, '', `${isBn ? 'রুম' : 'Room'} ${code}`);
  };

  const handleToggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getAudioTracks()) t.enabled = !next;
    }
  };

  const handleToggleCam = () => {
    const next = !camOff;
    setCamOff(next);
    if (localStreamRef.current) {
      for (const t of localStreamRef.current.getVideoTracks()) t.enabled = !next;
    }
  };

  const handleFlipCam = async () => {
    const nextMode: 'user' | 'environment' = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(nextMode);
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextMode, width: { ideal: 1280 }, height: { ideal: 720 } },
      });
      const newVideoTrack = nextStream.getVideoTracks()[0];
      if (!newVideoTrack) return;
      newVideoTrack.enabled = !camOff;

      if (localStreamRef.current) {
        const oldVideoTracks = localStreamRef.current.getVideoTracks();
        for (const t of oldVideoTracks) {
          localStreamRef.current.removeTrack(t);
          t.stop();
        }
        localStreamRef.current.addTrack(newVideoTrack);
        setLocalStream(new MediaStream(localStreamRef.current.getTracks()));
      } else {
        localStreamRef.current = new MediaStream([newVideoTrack]);
        setLocalStream(localStreamRef.current);
      }

      if (viewerRef.current) {
        await viewerRef.current.replaceLocalTrack('video', newVideoTrack);
      }
    } catch {
      setErrorMsg(isBn ? 'ক্যামেরা পরিবর্তন করা যায়নি।' : 'Could not switch camera.');
    }
  };

  const handleCopyDeviceLink = async (deviceId: string) => {
    const url = `${window.location.origin}/?admin-call=1&deviceId=${encodeURIComponent(deviceId)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(deviceId);
      window.setTimeout(() => setCopiedId(''), 2000);
    } catch {
      // Clipboard may be blocked in restricted contexts
    }
  };

  const incomingCalls = devices.filter(
    (d) => d.callState === 'calling_web' && isValidRoomCode(d.activeRoomId)
  );

  // Full-bleed live call stage
  if (phase !== 'lobby') {
    return (
      <div
        className="fixed inset-0 flex flex-col justify-between bg-[#0B1628] text-white overflow-hidden select-none"
        data-testid="admin-console-call-stage"
      >
        <audio ref={remoteAudioRef} autoPlay playsInline />

        {/* Phone's shared screen rendered full-screen without cropping */}
        {hasRemoteVideo ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            muted
            className="absolute inset-0 h-full w-full object-contain bg-black"
            data-testid="admin-console-remote-screen"
          />
        ) : (
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at 50% 35%, rgba(37,99,235,0.40) 0%, rgba(15,23,42,0.94) 58%, rgba(8,14,28,1) 100%)',
            }}
          />
        )}

        <div className="absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/80 via-black/35 to-transparent pointer-events-none" />
        <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-black/85 via-black/40 to-transparent pointer-events-none" />

        {/* Top bar */}
        <header className="relative z-10 px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-medium text-sky-200">
              <Monitor className="h-3.5 w-3.5" />
              <span>{isBn ? 'ফোনের লাইভ স্ক্রিন শেয়ার' : 'Phone Live Screen Share'}</span>
            </div>
            <h1 className="mt-0.5 truncate text-lg font-bold text-white">
              {activeDeviceName || (isBn ? 'imo ডিভাইস' : 'imo Device')}
            </h1>
            <p className="text-xs font-mono tabular-nums text-emerald-300">
              {phase === 'live'
                ? formatDuration(elapsedSec)
                : phase === 'acquiring'
                  ? isBn
                    ? 'ক্যামেরা চালু হচ্ছে...'
                    : 'Starting camera...'
                  : phase === 'ringing'
                    ? isBn
                      ? 'ফোনে রিং হচ্ছে...'
                      : 'Ringing phone...'
                    : isBn
                      ? 'স্ক্রিনের সাথে সংযোগ হচ্ছে...'
                      : 'Connecting to screen...'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeRoomCode && (
              <span className="rounded-md bg-black/50 border border-white/15 px-2.5 py-1 text-xs font-mono font-semibold text-sky-100">
                {activeRoomCode}
              </span>
            )}
            {phase === 'live' && (
              <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600/90 px-2.5 py-1 text-[11px] font-semibold text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                {isBn ? 'লাইভ' : 'LIVE'}
              </span>
            )}
          </div>
        </header>

        {/* Center waiting indicator when remote screen video hasn't arrived yet */}
        {!hasRemoteVideo && (
          <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-white/10 ring-2 ring-white/20">
              <Smartphone className="h-10 w-10 text-sky-300" />
            </div>
            <h2 className="mt-5 text-xl font-bold">
              {phase === 'acquiring'
                ? isBn
                  ? 'আপনার ক্যামেরা ও মাইক্রোফোন চালু হচ্ছে'
                  : 'Opening your camera and mic'
                : phase === 'ringing'
                  ? isBn
                    ? 'ফোনে কল পাঠানো হয়েছে'
                    : 'Ringing the phone'
                  : isBn
                    ? 'ফোনের স্ক্রিন শেয়ারের অপেক্ষা করছি...'
                    : 'Waiting for the phone screen...'}
            </h2>
            <p className="mt-2 max-w-sm text-sm text-sky-100/85">
              {errorMsg ||
                (phase === 'ringing'
                  ? isBn
                    ? 'ফোন থেকে রিসিভ করে স্ক্রিন শেয়ার চালু করলেই এখানে সাথে সাথে দেখা যাবে।'
                    : 'As soon as the phone answers and shares its screen, it will appear here.'
                  : isBn
                    ? 'সংযোগ স্থাপন হলেই ফোনের স্ক্রিন বড় করে এখানে দেখা যাবে এবং আপনার ক্যামেরা ফোনে যাবে।'
                    : 'Once connected, the phone screen appears here and your camera streams to the phone.')}
            </p>
            {connState && (
              <p className="mt-3 text-[11px] font-mono text-white/50">{connState}</p>
            )}
          </div>
        )}

        {/* Admin's own front camera PiP */}
        {localStream && (
          <div className="absolute z-20 right-4 bottom-28 sm:right-6 sm:bottom-32 w-24 h-32 sm:w-36 sm:h-48 overflow-hidden rounded-2xl border-2 border-white/30 bg-slate-950 shadow-2xl">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''} ${camOff ? 'opacity-20' : ''}`}
            />
            {camOff && (
              <div className="absolute inset-0 flex items-center justify-center bg-slate-900/80">
                <CameraOff className="h-6 w-6 text-white/70" />
              </div>
            )}
            <span className="absolute bottom-1.5 inset-x-1.5 rounded bg-black/70 px-1.5 py-0.5 text-center text-[10px] font-medium text-white truncate">
              {isBn ? 'আপনার ক্যামেরা' : 'Your camera'}
            </span>
          </div>
        )}

        {/* Controls */}
        <footer className="relative z-20 px-6 py-6 flex items-center justify-center gap-4 sm:gap-5">
          <button
            type="button"
            onClick={handleToggleMic}
            aria-label={micMuted ? 'Unmute mic' : 'Mute mic'}
            className={`flex h-13 w-13 items-center justify-center rounded-full transition-colors cursor-pointer ${
              micMuted ? 'bg-white text-slate-900' : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            {micMuted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={handleToggleCam}
            aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
            className={`flex h-13 w-13 items-center justify-center rounded-full transition-colors cursor-pointer ${
              camOff ? 'bg-white text-slate-900' : 'bg-white/15 text-white hover:bg-white/25'
            }`}
          >
            {camOff ? <CameraOff className="h-5 w-5" /> : <Camera className="h-5 w-5" />}
          </button>

          <button
            type="button"
            onClick={() => void handleFlipCam()}
            aria-label={isBn ? 'ক্যামেরা ঘোরান' : 'Flip camera'}
            className="flex h-13 w-13 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
          >
            <RefreshCw className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => void stopMediaAndViewer(true)}
            aria-label={isBn ? 'কল শেষ করুন' : 'End call'}
            className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg hover:bg-rose-500 active:scale-95 transition-all cursor-pointer"
          >
            <PhoneOff className="h-6 w-6" />
          </button>
        </footer>
      </div>
    );
  }

  // Lobby view
  return (
    <div
      className="min-h-screen bg-[#F5F7FA] text-slate-900 flex flex-col"
      data-testid="admin-call-console"
    >
      {/* Header */}
      <header className="sticky top-0 z-20 bg-white border-b border-slate-200 px-4 sm:px-6 py-3">
        <div className="mx-auto max-w-4xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <ImoAlphaLogo size={36} className="shrink-0" />
            <div className="min-w-0">
              <h1 className="truncate text-[15px] sm:text-lg font-bold text-slate-900">
                {isBn ? 'imo alpha লাইভ কল' : 'imo alpha Live Call'}
              </h1>
              <p className="truncate text-[11px] sm:text-xs text-slate-500">
                {isBn
                  ? 'ফোনের স্ক্রিন ও আপনার ক্যামেরা লাইভ'
                  : 'Phone screen & live camera'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold ${
                dbReady ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
              }`}
            >
              <Radio className="h-3 w-3" />
              {dbReady ? (isBn ? 'সংযুক্ত' : 'Live') : isBn ? 'সংযোগ হচ্ছে' : 'Connecting'}
            </span>
            <button
              type="button"
              onClick={() => setLang(isBn ? 'en' : 'bn')}
              className="rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {isBn ? 'EN' : 'বাংলা'}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 sm:px-6 py-6 space-y-6">
        {(errorMsg || dbError) && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMsg || dbError}
          </div>
        )}

        {/* Incoming calls banner */}
        {incomingCalls.length > 0 && (
          <section className="space-y-3" data-testid="admin-incoming-calls">
            <h2 className="flex items-center gap-2 text-sm font-bold text-[#28A745]">
              <PhoneIncoming className="h-4 w-4 animate-pulse" />
              <span>
                {isBn ? 'ফোন থেকে ইনকামিং স্ক্রিন শেয়ার কল' : 'Incoming screen share calls'}
              </span>
            </h2>
            <div className="grid gap-3">
              {incomingCalls.map((device) => (
                <div
                  key={device.deviceId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl border-2 border-[#28A745]/40 bg-emerald-50/70 p-4 shadow-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full bg-[#28A745] animate-pulse" />
                      <h3 className="truncate text-base font-bold text-slate-900">
                        {device.name}
                      </h3>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 font-mono">
                      {isBn ? 'রুম কোড:' : 'Room:'}{' '}
                      <span className="font-bold text-slate-900">{device.activeRoomId}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleAnswerDevice(device)}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#28A745] hover:bg-emerald-600 active:scale-95 px-5 py-3 text-sm font-bold text-white shadow-sm transition-all cursor-pointer shrink-0"
                  >
                    <Video className="h-4 w-4" />
                    <span>
                      {isBn ? 'রিসিভ করুন ও ক্যামেরা চালু করুন' : 'Answer with live camera'}
                    </span>
                  </button>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Manual room code card */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-bold text-slate-900">
            {isBn ? '৬ অক্ষরের রুম কোড দিয়ে যুক্ত হোন' : 'Join with 6-character room code'}
          </h2>
          <p className="mt-1 text-xs text-slate-500">
            {isBn
              ? 'যুক্ত হলে আপনার সামনের ক্যামেরা ও অডিও ফোনে যাবে এবং ফোনের স্ক্রিন এখানে দেখা যাবে।'
              : 'Your front camera and audio stream to the phone while its screen displays here.'}
          </p>
          <form onSubmit={handleJoinManualRoom} className="mt-3 flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={manualRoom}
              onChange={(e) => setManualRoom(e.target.value.toUpperCase().slice(0, 6))}
              placeholder={isBn ? 'যেমন: AB3K7P' : 'e.g. AB3K7P'}
              maxLength={6}
              className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-mono uppercase tracking-widest text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] hover:bg-blue-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors cursor-pointer shrink-0"
            >
              <Video className="h-4 w-4" />
              <span>{isBn ? 'ক্যামেরা সহ যুক্ত হোন' : 'Join with camera'}</span>
            </button>
          </form>
        </section>

        {/* Registered devices list */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">
              {isBn ? 'সংযুক্ত ফোনসমূহ' : 'Connected phones'} ({devices.length})
            </h2>
            <a
              href="/"
              className="text-xs font-semibold text-[#2563EB] hover:underline"
            >
              {isBn ? 'মূল অ্যাপে ফিরুন' : 'Back to app'}
            </a>
          </div>

          {devices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center">
              <Smartphone className="mx-auto h-9 w-9 text-slate-400" />
              <p className="mt-3 text-sm font-medium text-slate-700">
                {dbReady
                  ? isBn
                    ? 'এখনও কোনো ফোন সংযুক্ত দেখা যাচ্ছে না।'
                    : 'No connected phones found yet.'
                  : isBn
                    ? 'ফোনের তালিকা লোড হচ্ছে...'
                    : 'Loading connected phones...'}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {isBn
                  ? 'ফোনে imo alpha অ্যাপটি খুললেই সেটি এখানে দেখা যাবে।'
                  : 'Open the imo alpha app on a phone and it will appear here.'}
              </p>
            </div>
          ) : (
            <div className="grid gap-3">
              {devices.map((device) => {
                const isCalling =
                  device.callState === 'calling_web' && isValidRoomCode(device.activeRoomId);
                const isFocused = initialParams.deviceId === device.deviceId;
                return (
                  <div
                    key={device.deviceId}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border bg-white p-4 transition-colors ${
                      isFocused ? 'border-[#2563EB] ring-1 ring-[#2563EB]/20' : 'border-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
                          device.isOnline
                            ? 'bg-emerald-50 text-emerald-600'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        <Smartphone className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-bold text-slate-900">
                            {device.name}
                          </p>
                          <span
                            className={`h-2 w-2 rounded-full shrink-0 ${
                              device.isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                        </div>
                        <p className="truncate text-xs text-slate-500 font-mono">
                          {device.isOnline
                            ? isBn
                              ? 'অনলাইন'
                              : 'Online'
                            : isBn
                              ? 'অফলাইন'
                              : 'Offline'}
                          {device.activeRoomId ? ` · Room ${device.activeRoomId}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                      <button
                        type="button"
                        onClick={() => void handleCopyDeviceLink(device.deviceId)}
                        title={isBn ? 'সরাসরি লিংক কপি করুন' : 'Copy direct link'}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer shrink-0"
                      >
                        {copiedId === device.deviceId ? (
                          <Check className="h-4 w-4 text-emerald-600" />
                        ) : (
                          <Copy className="h-4 w-4" />
                        )}
                      </button>

                      {isCalling ? (
                        <button
                          type="button"
                          onClick={() => void handleAnswerDevice(device)}
                          className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-[#28A745] hover:bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white cursor-pointer"
                        >
                          <Video className="h-4 w-4" />
                          <span>{isBn ? 'রিসিভ করুন' : 'Answer'}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleCallDevice(device)}
                          className="inline-flex flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-blue-700 px-4 py-2.5 text-xs font-bold text-white cursor-pointer"
                        >
                          <Phone className="h-4 w-4" />
                          <span>{isBn ? 'কল করুন' : 'Call'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
