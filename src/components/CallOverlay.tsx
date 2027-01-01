import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
} from 'lucide-react';
import type { ActiveCallSession, Language } from '../../shared/types';
import { formatDuration } from '../lib/api';
import { getTranslations } from '../lib/i18n';
import { buildAdminIncomingScreenLabel } from '../lib/singleAppCallRules';
import { Avatar } from './Avatar';

interface CallOverlayProps {
  session: ActiveCallSession;
  language: Language;
  localStream: MediaStream | null;
  remoteStream: MediaStream | null;
  remoteScreenStream?: MediaStream | null;
  muted: boolean;
  cameraOff: boolean;
  screenSharing: boolean;
  nativeScreenActive?: boolean;
  isAdminCallView?: boolean;
  isUserScreenShareMode?: boolean;
  mediaError: string | null;
  onAccept: () => void;
  onDecline: () => void;
  onEnd: () => void;
  onToggleMute: () => void;
  onToggleCamera: () => void;
  onFlipCamera: () => void;
  onToggleScreenShare: () => void;
  onUpgradeToVideo: () => void;
  onRetryMedia: (audioOnly: boolean) => void;
}

export function CallOverlay({
  session,
  language,
  localStream,
  remoteStream,
  remoteScreenStream = null,
  muted,
  cameraOff,
  screenSharing,
  nativeScreenActive = false,
  isAdminCallView = false,
  isUserScreenShareMode = false,
  mediaError,
  onAccept,
  onDecline,
  onEnd,
  onToggleMute,
  onToggleCamera,
  onFlipCamera,
  onToggleScreenShare,
  onUpgradeToVideo,
  onRetryMedia,
}: CallOverlayProps) {
  const t = getTranslations(language);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [remoteSpeaking, setRemoteSpeaking] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [hidePip, setHidePip] = useState(false);

  const isVideo = session.callType === 'video';
  const hasRemoteScreenVideo = Boolean(
    remoteScreenStream?.getVideoTracks().some((tr) => tr.readyState === 'live')
  );
  const hasMainRemoteVideo =
    Boolean(remoteStream?.getVideoTracks().some((tr) => tr.enabled && tr.readyState === 'live')) &&
    !session.remoteCameraOff;

  // Admin view prefers the dedicated native MediaProjection screen stream when present
  const effectiveRemoteVideoStream =
    isAdminCallView && hasRemoteScreenVideo ? remoteScreenStream : remoteStream;
  const hasRemoteVideo = isAdminCallView
    ? hasRemoteScreenVideo || hasMainRemoteVideo
    : hasMainRemoteVideo;

  const hasLocalVideo = Boolean(
    localStream?.getVideoTracks().some((tr) => tr.readyState === 'live')
  );

  // Bind remote video stream
  useEffect(() => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = effectiveRemoteVideoStream;
      if (effectiveRemoteVideoStream) {
        void remoteVideoRef.current.play().catch(() => undefined);
      }
    }
  }, [effectiveRemoteVideoStream, isVideo, hasRemoteVideo]);

  // Always bind remote audio from the primary peer connection (prevents double audio)
  useEffect(() => {
    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = remoteStream;
      if (remoteStream) {
        void remoteAudioRef.current.play().catch(() => undefined);
      }
    }
  }, [remoteStream]);

  // Bind local preview stream
  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = localStream;
      if (localStream) {
        void localVideoRef.current.play().catch(() => undefined);
      }
    }
  }, [localStream, isVideo, cameraOff, hidePip]);

  // Track fullscreen changes
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Live call timer
  useEffect(() => {
    if (session.phase !== 'connected' || !session.connectedAt) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      setElapsedSec(Math.floor((Date.now() - (session.connectedAt || Date.now())) / 1000));
    };
    update();
    const id = window.setInterval(update, 500);
    return () => window.clearInterval(id);
  }, [session.phase, session.connectedAt]);

  // Detect real remote audio activity for subtle speaking ring on audio calls
  useEffect(() => {
    if (!remoteStream || !remoteStream.getAudioTracks().length) {
      setRemoteSpeaking(false);
      return;
    }
    let rafId = 0;
    let ctx: AudioContext | null = null;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(remoteStream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      source.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        setRemoteSpeaking(sum / buf.length > 14);
        rafId = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Ignore Web Audio restriction errors
    }
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (ctx) void ctx.close().catch(() => undefined);
    };
  }, [remoteStream]);

  const toggleFullscreen = () => {
    const el = rootRef.current;
    if (!el) return;
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      void el.requestFullscreen?.().catch(() => undefined);
    }
  };

  const statusLabel = (() => {
    switch (session.phase) {
      case 'outgoing':
        return t.calling;
      case 'ringing':
        return t.ringing;
      case 'incoming':
        return isVideo ? t.incomingVideoCall : t.incomingAudioCall;
      case 'connecting':
        return t.connecting;
      case 'connected':
        return formatDuration(elapsedSec);
      case 'ended':
        return session.endReason || t.callEnded;
    }
  })();

  const supportsScreenShare =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');

  const showCleanRemoteScreen =
    isAdminCallView && isVideo && session.phase === 'connected' && hasRemoteVideo;

  return (
    <div
      ref={rootRef}
      className="fixed inset-0 z-[70] bg-[#060B14] text-white flex flex-col justify-between overflow-hidden select-none"
    >
      {/* Hidden audio element always ensures clear remote voice playback */}
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* Background layer */}
      {isVideo && (session.phase === 'connected' || session.phase === 'connecting') && hasRemoteVideo ? (
        <video
          ref={remoteVideoRef}
          autoPlay
          playsInline
          className={`absolute inset-0 w-full h-full ${
            isAdminCallView ? 'object-contain bg-black' : 'object-cover'
          }`}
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

      {/* Subtle contrast scrims */}
      {!showCleanRemoteScreen && (
        <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/65 via-black/25 to-transparent pointer-events-none" />
      )}
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/75 via-black/35 to-transparent pointer-events-none" />

      {/* Top Bar — minimal & ultra-clean on Admin live shared-screen view (no name/phone/ID pill!) */}
      <header className="relative z-10 px-4 sm:px-6 pt-5 sm:pt-6 flex items-center justify-between gap-3">
        {showCleanRemoteScreen ? (
          <div className="inline-flex items-center gap-2 rounded-full bg-black/45 px-3 py-1.5 backdrop-blur-sm">
            <span className="h-2 w-2 rounded-full bg-emerald-400" />
            <span className="text-xs font-mono tabular-nums text-white/95">{statusLabel}</span>
          </div>
        ) : (
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-sky-200/90 font-medium">
              {isVideo ? <Video className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
              <span>imo alpha · {isVideo ? t.videoCall : t.audioCall}</span>
            </div>
            {session.phase === 'connected' && isVideo && hasRemoteVideo && (
              <div className="mt-1.5">
                <h2 className="text-lg font-semibold truncate">{session.peer.displayName}</h2>
                <p className="text-xs font-mono tabular-nums text-white/85">{statusLabel}</p>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          {isUserScreenShareMode && (screenSharing || nativeScreenActive) && session.phase !== 'ended' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-sky-600/85 text-[11px] font-medium text-white backdrop-blur-sm">
              <MonitorUp className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'স্ক্রিন শেয়ার চালু' : 'Sharing screen'}</span>
            </span>
          )}
          {session.remoteMuted && session.phase === 'connected' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 text-xs text-amber-200">
              <MicOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.remoteMuted}</span>
            </span>
          )}
          {isVideo && session.remoteCameraOff && !hasRemoteScreenVideo && session.phase === 'connected' && (
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/50 text-xs text-slate-200">
              <VideoOff className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t.remoteCameraOff}</span>
            </span>
          )}
          {showCleanRemoteScreen && (
            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              className="w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </header>

      {/* Center Avatar / Status when not showing full-bleed remote video */}
      {(!isVideo || (session.phase !== 'connected' && session.phase !== 'connecting') || !hasRemoteVideo) && (
        <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center">
          <div className="relative flex items-center justify-center">
            {(session.phase === 'incoming' ||
              session.phase === 'outgoing' ||
              session.phase === 'ringing' ||
              remoteSpeaking) && (
              <>
                <span className="absolute w-32 h-32 rounded-full border-2 border-sky-400/50 animate-imo-ripple" />
                <span
                  className="absolute w-32 h-32 rounded-full border-2 border-sky-300/35 animate-imo-ripple"
                  style={{ animationDelay: '0.7s' }}
                />
              </>
            )}
            <Avatar
              name={session.peer.displayName}
              color={session.peer.avatarColor}
              size="xl"
              className="ring-4 ring-white/15 rounded-full"
            />
          </div>

          <h2 className="mt-7 text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            {session.peer.displayName}
          </h2>
          {!isAdminCallView && (
            <p className="mt-1.5 text-sm font-mono tabular-nums text-sky-200/80">
              {session.peer.phone}
            </p>
          )}
          <p
            className={`mt-4 text-base font-medium ${
              session.phase === 'connected' ? 'font-mono tabular-nums text-emerald-300' : 'text-sky-100'
            }`}
          >
            {statusLabel}
          </p>
          {isAdminCallView && isVideo && session.phase === 'connected' && !hasRemoteVideo && (
            <p className="mt-2 text-xs text-sky-200/80">
              {buildAdminIncomingScreenLabel(hasRemoteVideo, language)}
            </p>
          )}
          {isUserScreenShareMode && session.phase === 'connected' && !hasRemoteVideo && (
            <p className="mt-2 text-xs text-sky-200/80">
              {language === 'bn'
                ? 'আপনার স্ক্রিন অ্যাডমিনের সাথে শেয়ার হচ্ছে—অ্যাডমিনের ক্যামেরা চালু হলে এখানে দেখাবে।'
                : 'Your screen is shared — Admin camera will appear here when live.'}
            </p>
          )}
        </div>
      )}

      {/* Local Video PiP Preview (Admin front camera or User preview) */}
      {isVideo && localStream && hasLocalVideo && !cameraOff && session.phase !== 'ended' && !hidePip && (
        <button
          type="button"
          onClick={() => {
            if (showCleanRemoteScreen) setHidePip(true);
          }}
          title={showCleanRemoteScreen ? (language === 'bn' ? 'লুকাতে ট্যাপ করুন' : 'Tap to hide') : undefined}
          className="absolute z-20 right-4 sm:right-6 bottom-28 sm:bottom-32 w-24 h-36 sm:w-32 sm:h-44 rounded-2xl overflow-hidden bg-slate-900 border-2 border-white/25 shadow-2xl cursor-pointer"
        >
          <video
            ref={localVideoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${
              screenSharing || isUserScreenShareMode ? '' : '-scale-x-100'
            }`}
          />
        </button>
      )}

      {showCleanRemoteScreen && isVideo && localStream && hasLocalVideo && !cameraOff && hidePip && (
        <button
          type="button"
          onClick={() => setHidePip(false)}
          className="absolute z-20 right-4 bottom-28 rounded-full bg-black/55 hover:bg-black/75 px-3 py-1.5 text-[11px] font-medium text-white backdrop-blur-sm cursor-pointer"
        >
          {language === 'bn' ? 'ক্যামেরা দেখুন' : 'Show camera'}
        </button>
      )}

      {/* Permission recovery sheet */}
      {mediaError && session.phase !== 'ended' && (
        <div className="relative z-30 mx-auto mb-3 max-w-sm w-[calc(100%-2rem)] p-4 rounded-2xl bg-slate-900/95 border border-amber-400/40 text-center shadow-2xl">
          <p className="text-sm font-semibold text-amber-300">{t.mediaErrorTitle}</p>
          <p className="mt-1 text-xs text-slate-300 leading-relaxed">{mediaError}</p>
          <div className="mt-3 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => onRetryMedia(false)}
              className="min-h-[38px] px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-medium text-white cursor-pointer"
            >
              {t.retryMedia}
            </button>
            <button
              type="button"
              onClick={() => onRetryMedia(true)}
              className="min-h-[38px] px-3.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white cursor-pointer"
            >
              {t.continueAudioOnly}
            </button>
          </div>
        </div>
      )}

      {/* Bottom Controls */}
      <footer className="relative z-20 px-5 sm:px-8 pb-8 sm:pb-10 pt-4">
        {session.phase === 'incoming' ? (
          <div className="flex items-center justify-center gap-12 sm:gap-20">
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={onDecline}
                className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white shadow-lg flex items-center justify-center transition-all cursor-pointer"
                aria-label={t.decline}
              >
                <PhoneOff className="w-7 h-7" />
              </button>
              <span className="text-xs font-medium text-white/90">{t.decline}</span>
            </div>

            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={onAccept}
                className="w-16 h-16 rounded-full bg-[#28A745] hover:bg-emerald-500 active:scale-95 text-white shadow-lg flex items-center justify-center transition-all cursor-pointer"
                aria-label={t.accept}
              >
                {isVideo ? <Video className="w-7 h-7" /> : <Phone className="w-7 h-7" />}
              </button>
              <span className="text-xs font-medium text-white/90">{t.accept}</span>
            </div>
          </div>
        ) : session.phase === 'ended' ? (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={onEnd}
              className="min-h-[46px] px-7 rounded-full bg-white/15 hover:bg-white/25 text-sm font-medium text-white transition-colors cursor-pointer"
            >
              {t.close}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-5">
            <button
              type="button"
              onClick={onToggleMute}
              className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors cursor-pointer backdrop-blur-sm ${
                muted ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
              }`}
              aria-label={muted ? t.unmute : t.mute}
              title={muted ? t.unmute : t.mute}
            >
              {muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
            </button>

            {isVideo && !isUserScreenShareMode ? (
              <button
                type="button"
                onClick={onToggleCamera}
                className={`w-14 h-14 rounded-full flex items-center justify-center transition-colors cursor-pointer backdrop-blur-sm ${
                  cameraOff ? 'bg-white text-slate-900' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                aria-label={cameraOff ? t.cameraOn : t.cameraOff}
                title={cameraOff ? t.cameraOn : t.cameraOff}
              >
                {cameraOff ? <CameraOff className="w-6 h-6" /> : <Camera className="w-6 h-6" />}
              </button>
            ) : !isVideo ? (
              <button
                type="button"
                onClick={onUpgradeToVideo}
                className="w-14 h-14 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer backdrop-blur-sm"
                aria-label={t.switchToVideo}
                title={t.switchToVideo}
              >
                <Video className="w-6 h-6" />
              </button>
            ) : null}

            {isVideo && !isUserScreenShareMode && (
              <button
                type="button"
                onClick={onFlipCamera}
                className="w-14 h-14 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer backdrop-blur-sm"
                aria-label={t.switchCamera}
                title={t.switchCamera}
              >
                <RefreshCw className="w-5 h-5" />
              </button>
            )}

            {isVideo && !isAdminCallView && supportsScreenShare && (
              <button
                type="button"
                onClick={onToggleScreenShare}
                className={`flex w-14 h-14 rounded-full items-center justify-center transition-colors cursor-pointer backdrop-blur-sm ${
                  screenSharing ? 'bg-[#3AA9F4] text-white' : 'bg-white/15 hover:bg-white/25 text-white'
                }`}
                aria-label={screenSharing ? t.stopSharing : t.shareScreen}
                title={screenSharing ? t.stopSharing : t.shareScreen}
              >
                <MonitorUp className="w-5 h-5" />
              </button>
            )}

            <button
              type="button"
              onClick={onEnd}
              className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-95 text-white shadow-lg flex items-center justify-center transition-all cursor-pointer"
              aria-label={t.endCall}
              title={t.endCall}
            >
              <PhoneOff className="w-7 h-7" />
            </button>
          </div>
        )}
      </footer>
    </div>
  );
}
