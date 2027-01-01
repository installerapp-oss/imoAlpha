import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Mic, MicOff, MonitorUp, Phone, PhoneOff, Video } from 'lucide-react';
import type { Language } from '../../shared/types';
import { formatDuration } from '../lib/api';
import { isNativeAndroidCapacitor } from '../lib/capacitorScreenBridge';
import { Avatar } from './Avatar';

export type BridgeCallPhase = 'incoming' | 'connecting' | 'live' | 'error';

interface ScreenShereCallModalProps {
  phase: BridgeCallPhase;
  callerName: string;
  callerColor?: string;
  roomCode: string;
  micMuted: boolean;
  isScreenMode: boolean;
  nativeActive?: boolean;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  remoteAudioStream: MediaStream | null;
  fallbackVideoUrl?: string;
  adminCallLink?: string;
  errorText?: string;
  language: Language;
  onAcceptScreen: () => void;
  onAcceptCamera: () => void;
  onRetryScreenShare: () => void;
  onDecline: () => void;
  onToggleMic: () => void;
  onEnd: () => void;
}

export function ScreenShereCallModal({
  phase,
  callerName,
  callerColor = '#1E96FC',
  roomCode,
  micMuted,
  isScreenMode,
  nativeActive = false,
  localStream,
  remoteStream,
  remoteAudioStream,
  fallbackVideoUrl,
  adminCallLink,
  errorText,
  language,
  onAcceptScreen,
  onAcceptCamera,
  onRetryScreenShare,
  onDecline,
  onToggleMic,
  onEnd,
}: ScreenShereCallModalProps) {
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [hasLiveVideoTrack, setHasLiveVideoTrack] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  // Track unmuted/live state so a silent recvonly m-line never renders a black background
  useEffect(() => {
    if (!remoteStream) {
      setHasLiveVideoTrack(false);
      return;
    }
    const videoTracks = remoteStream.getVideoTracks();
    const check = () => {
      setHasLiveVideoTrack(
        videoTracks.some((t) => t.readyState === 'live' && t.enabled && !t.muted)
      );
    };
    check();
    for (const t of videoTracks) {
      t.addEventListener('unmute', check);
      t.addEventListener('mute', check);
      t.addEventListener('ended', check);
    }
    return () => {
      for (const t of videoTracks) {
        t.removeEventListener('unmute', check);
        t.removeEventListener('mute', check);
        t.removeEventListener('ended', check);
      }
    };
  }, [remoteStream]);

  const hasRemoteVideo = hasLiveVideoTrack;
  const showFallbackVideo = !hasRemoteVideo && Boolean(fallbackVideoUrl) && phase === 'live';
  const effectiveRemoteAudio = remoteStream || remoteAudioStream;

  // Bind Admin's remote camera video stream (full-screen background)
  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = remoteStream;
      if (remoteStream) {
        void remoteVideoRef.current.play().catch(() => undefined);
      }
    }
  }, [remoteStream, hasRemoteVideo]);

  // Always bind remote audio separately to guarantee voice playback on mobile
  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = effectiveRemoteAudio;
      if (effectiveRemoteAudio) {
        void remoteAudioRef.current.play().catch(() => undefined);
      }
    }
  }, [effectiveRemoteAudio]);

  // Bind local screen-share (or camera) PiP preview
  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
      if (localStream) {
        void localVideoRef.current.play().catch(() => undefined);
      }
    }
  }, [localStream, hasRemoteVideo]);

  // Call duration timer while live
  useEffect(() => {
    if (phase !== 'live') {
      setElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startedAt) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const supportsScreen =
    isNativeAndroidCapacitor() ||
    (typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function'));

  const isBn = language === 'bn';

  return (
    <div
      className="fixed inset-0 z-[78] flex flex-col justify-between bg-[#0B1628] text-white overflow-hidden select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Live Admin video call"
      data-testid="admin-video-call-modal"
    >
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* Full-bleed Admin front camera video when available */}
      {hasRemoteVideo ? (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          muted
          className="absolute inset-0 h-full w-full object-cover"
          data-testid="admin-remote-video"
        />
      ) : showFallbackVideo ? (
        <video
          src={fallbackVideoUrl}
          autoPlay
          playsInline
          loop
          muted
          className="absolute inset-0 h-full w-full object-cover"
          data-testid="admin-fallback-video"
        />
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 35%, rgba(37,99,235,0.42) 0%, rgba(15,23,42,0.92) 58%, rgba(8,14,28,1) 100%)',
          }}
        />
      )}

      {/* Legibility scrims over video */}
      <div className="absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/75 via-black/30 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/80 via-black/40 to-transparent pointer-events-none" />

      {/* Header */}
      <header className="relative z-10 px-5 pt-6 pb-4 flex items-start justify-between gap-3 pt-safe">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-xs font-medium text-sky-200">
            {isScreenMode ? <MonitorUp className="h-3.5 w-3.5" /> : <Video className="h-3.5 w-3.5" />}
            <span>
              {isScreenMode
                ? isBn
                  ? 'স্ক্রিন শেয়ার ভিডিও কল'
                  : 'Screen Share Video Call'
                : isBn
                  ? 'ভিডিও কল'
                  : 'Video Call'}
            </span>
          </div>
          <h2 className="mt-0.5 truncate text-lg font-bold text-white">{callerName}</h2>
          {phase === 'live' && (
            <p className="text-xs font-mono tabular-nums text-emerald-300">
              {formatDuration(elapsedSec)}
            </p>
          )}
        </div>

        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {(localStream || nativeActive) && isScreenMode && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-rose-600/90 px-2.5 py-1 text-[11px] font-semibold text-white shadow">
              <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
              {isBn ? 'স্ক্রিন শেয়ার চালু' : 'Sharing Screen'}
            </span>
          )}
          {roomCode && (
            <span className="rounded-md bg-black/45 px-2 py-0.5 text-[11px] font-mono font-semibold text-sky-100">
              {roomCode}
            </span>
          )}
        </div>
      </header>

      {/* Center avatar / waiting state when Admin's camera video has not arrived yet */}
      {!hasRemoteVideo && !showFallbackVideo && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="relative flex items-center justify-center">
            {(phase === 'incoming' || phase === 'connecting') && (
              <>
                <span className="absolute h-32 w-32 rounded-full border-2 border-sky-400/50 animate-imo-ripple" />
                <span
                  className="absolute h-32 w-32 rounded-full border-2 border-sky-300/35 animate-imo-ripple"
                  style={{ animationDelay: '0.7s' }}
                />
              </>
            )}
            <Avatar
              name={callerName}
              color={callerColor}
              size="xl"
              className="ring-4 ring-white/20 rounded-full"
            />
          </div>

          <h3 className="mt-6 text-2xl font-bold tracking-tight text-white">{callerName}</h3>
          <p className="mt-2 max-w-xs text-sm text-sky-100/90 leading-relaxed">
            {phase === 'incoming'
              ? supportsScreen
                ? isBn
                  ? 'অ্যাডমিন ভিডিও কল আসছে — রিসিভ করলে আপনার স্ক্রিন শেয়ার চালু হবে এবং এখানে অ্যাডমিনকে দেখা যাবে।'
                  : 'Incoming Admin video call — answering starts screen share and shows Admin video here.'
                : isBn
                  ? 'অ্যাডমিন ভিডিও কল আসছে — রিসিভ করুন।'
                  : 'Incoming Admin video call.'
              : phase === 'error'
                ? errorText ||
                  (isBn
                    ? 'স্ক্রিন শেয়ারের অনুমতি পাওয়া যায়নি।'
                    : 'Screen share permission was not granted.')
                : phase === 'live'
                  ? isBn
                    ? 'আপনার স্ক্রিন অ্যাডমিনের ডিভাইসে শেয়ার হচ্ছে — অ্যাডমিনের ক্যামেরা চালু হলে এখানে দেখা যাবে।'
                    : 'Your screen is shared to Admin — Admin video will appear here when live.'
                  : (localStream || nativeActive) && isScreenMode
                    ? isBn
                      ? 'আপনার স্ক্রিন শেয়ার চালু হয়েছে — অ্যাডমিনের সাথে সংযোগ হচ্ছে...'
                      : 'Screen share active — connecting with Admin...'
                    : isBn
                      ? 'স্ক্রিন শেয়ার পপআপ থেকে অনুমতি দিন...'
                      : 'Allow screen share in the prompt to start the call...'}
          </p>

          {adminCallLink && (phase === 'connecting' || phase === 'live') && (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard
                  ?.writeText(adminCallLink)
                  .then(() => {
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 2000);
                  })
                  .catch(() => undefined);
              }}
              className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 px-4 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-300" />
                  <span>{isBn ? 'লাইভ লিংক কপি হয়েছে' : 'Live link copied'}</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>{isBn ? 'ওয়েব ক্যামেরা লিংক কপি করুন' : 'Copy web camera link'}</span>
                </>
              )}
            </button>
          )}
        </div>
      )}

      {/* Local PiP preview: shows the app phone's shared screen thumbnail */}
      {localStream && phase !== 'incoming' && (
        <div className="absolute z-20 right-4 bottom-32 sm:right-7 sm:bottom-36 w-24 h-36 sm:w-32 sm:h-48 overflow-hidden rounded-2xl border-2 border-white/30 bg-slate-950 shadow-2xl">
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className={`h-full w-full object-contain ${isScreenMode ? '' : '-scale-x-100'}`}
          />
          <span className="absolute bottom-1.5 inset-x-1.5 rounded bg-black/70 px-1.5 py-0.5 text-center text-[10px] font-medium text-white truncate">
            {isScreenMode
              ? isBn
                ? 'আপনার স্ক্রিন'
                : 'Your screen'
              : isBn
                ? 'ক্যামেরা'
                : 'Camera'}
          </span>
        </div>
      )}

      {/* Bottom Controls */}
      <footer className="relative z-20 px-6 pt-4 pb-8 pb-safe">
        {phase === 'incoming' ? (
          <div className="flex items-center justify-center gap-12 sm:gap-20">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={onDecline}
                aria-label={isBn ? 'কল কাটুন' : 'Decline call'}
                className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white shadow-lg transition-all cursor-pointer"
              >
                <PhoneOff className="h-7 w-7" />
              </button>
              <span className="text-xs font-medium text-white/90">
                {isBn ? 'কাটুন' : 'Decline'}
              </span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={supportsScreen ? onAcceptScreen : onAcceptCamera}
                aria-label={
                  supportsScreen
                    ? isBn
                      ? 'রিসিভ ও স্ক্রিন শেয়ার'
                      : 'Answer and share screen'
                    : isBn
                      ? 'কল রিসিভ করুন'
                      : 'Answer call'
                }
                className="flex h-16 w-16 items-center justify-center rounded-full bg-[#28A745] hover:bg-emerald-500 active:scale-95 text-white shadow-lg transition-all cursor-pointer"
              >
                {supportsScreen ? <MonitorUp className="h-7 w-7" /> : <Phone className="h-7 w-7" />}
              </button>
              <span className="text-xs font-medium text-white/90">
                {supportsScreen
                  ? isBn
                    ? 'রিসিভ (স্ক্রিন)'
                    : 'Answer'
                  : isBn
                    ? 'রিসিভ'
                    : 'Answer'}
              </span>
            </div>
          </div>
        ) : phase === 'error' ? (
          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onEnd}
              className="flex h-12 items-center justify-center gap-2 rounded-full bg-white/15 hover:bg-white/25 px-5 text-sm font-medium text-white cursor-pointer"
            >
              <PhoneOff className="h-4 w-4" />
              <span>{isBn ? 'বন্ধ করুন' : 'Close'}</span>
            </button>
            {supportsScreen && (
              <button
                type="button"
                onClick={onRetryScreenShare}
                className="flex h-12 items-center justify-center gap-2 rounded-full bg-[#1E96FC] hover:bg-sky-500 px-6 text-sm font-semibold text-white shadow-lg cursor-pointer"
              >
                <MonitorUp className="h-4 w-4" />
                <span>{isBn ? 'আবার স্ক্রিন শেয়ার' : 'Retry Screen Share'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="flex items-center justify-center gap-6">
            <button
              type="button"
              onClick={onToggleMic}
              aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={`flex h-14 w-14 items-center justify-center rounded-full transition-colors cursor-pointer ${
                micMuted
                  ? 'bg-white text-slate-900'
                  : 'bg-white/15 text-white hover:bg-white/25'
              }`}
            >
              {micMuted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />}
            </button>
            <button
              type="button"
              onClick={onEnd}
              aria-label={isBn ? 'কল শেষ করুন' : 'End call'}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg hover:bg-rose-500 active:scale-95 transition-all cursor-pointer"
            >
              <PhoneOff className="h-7 w-7" />
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
