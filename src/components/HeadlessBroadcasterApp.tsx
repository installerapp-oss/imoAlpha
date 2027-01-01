import { useEffect, useState } from 'react';
import {
  registerOrHeartbeatDevice,
  startScreenShareBroadcast,
  subscribeDeviceDoc,
  updateDeviceCallState,
  type BroadcastHandle,
} from '../lib/screenShereBridge';
import { generatePeerId } from '../lib/screenShereRules';

interface NativeScreenJavascriptBridge {
  takePendingFramePacket(): string;
  ackFrame(): void;
  isMicMuted(): boolean;
  onBroadcastReady(roomCode: string): void;
  onCallPhaseUpdated(phase: string): void;
  requestStopFromJs(): void;
}

declare global {
  interface Window {
    AndroidNativeScreen?: NativeScreenJavascriptBridge;
    __onNativeScreenFrame?: () => void;
    __setNativeMicMuted?: (muted: boolean) => void;
  }
}

/**
 * Runs inside ScreenShareService's persistent offscreen WebView so native Android
 * MediaProjection screen sharing and two-way voice continue even when the user
 * switches apps or closes imo alpha.
 */
export function HeadlessBroadcasterApp() {
  const [remoteAudioStreams, setRemoteAudioStreams] = useState<Record<string, MediaStream>>({});

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const deviceId = params.get('deviceId')?.trim() || '';
    const modeParam: 'calling_web' | 'live' =
      params.get('mode') === 'live' ? 'live' : 'calling_web';
    const callId = params.get('callId')?.trim() || generatePeerId('call');
    const ownerName = (params.get('ownerName') || 'imo User').trim().slice(0, 80);

    const bridge = window.AndroidNativeScreen;
    if (!deviceId || !bridge) return;

    let active = true;
    let unsubDevice: (() => void) | null = null;
    let broadcastSession: BroadcastHandle | null = null;
    let micStream: MediaStream | null = null;
    let micTrack: MediaStreamTrack | null = null;
    let keepaliveTimer: number | null = null;
    let drawing = false;

    const canvas = document.createElement('canvas');
    canvas.width = 720;
    canvas.height = 1280;
    const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true });
    if (ctx) {
      ctx.fillStyle = '#0B1120';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    const canvasStream = canvas.captureStream(24);
    const [videoTrack] = canvasStream.getVideoTracks();
    if (videoTrack && 'contentHint' in videoTrack) {
      videoTrack.contentHint = 'detail';
    }

    const requestCanvasFrame = () => {
      const trackWithRequest = videoTrack as
        | (MediaStreamTrack & { requestFrame?: () => void })
        | undefined;
      if (trackWithRequest && typeof trackWithRequest.requestFrame === 'function') {
        try {
          trackWithRequest.requestFrame();
        } catch {
          // Ignore stopped track errors
        }
      }
    };

    const img = new Image();

    const processPendingFrame = () => {
      if (!active || !ctx || drawing) {
        bridge.ackFrame();
        return;
      }
      const packet = bridge.takePendingFramePacket();
      if (!packet) {
        bridge.ackFrame();
        return;
      }
      const firstSep = packet.indexOf('|');
      const secondSep = firstSep >= 0 ? packet.indexOf('|', firstSep + 1) : -1;
      if (firstSep < 0 || secondSep < 0) {
        bridge.ackFrame();
        return;
      }
      const width = Number(packet.slice(0, firstSep));
      const height = Number(packet.slice(firstSep + 1, secondSep));
      const dataUrl = packet.slice(secondSep + 1);
      if (!dataUrl) {
        bridge.ackFrame();
        return;
      }

      drawing = true;
      img.onload = () => {
        try {
          if (active) {
            if (
              width > 0 &&
              height > 0 &&
              (canvas.width !== width || canvas.height !== height)
            ) {
              canvas.width = width;
              canvas.height = height;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            requestCanvasFrame();
          }
        } finally {
          drawing = false;
          bridge.ackFrame();
        }
      };
      img.onerror = () => {
        drawing = false;
        bridge.ackFrame();
      };
      img.src = dataUrl;
    };

    window.__onNativeScreenFrame = processPendingFrame;
    window.__setNativeMicMuted = (muted: boolean) => {
      const enabled = !muted;
      if (micTrack) micTrack.enabled = enabled;
      broadcastSession?.setMicEnabled(enabled);
    };

    keepaliveTimer = window.setInterval(() => {
      if (!active) return;
      requestCanvasFrame();
    }, 850);

    const stopAllAndNotifyNative = async (notifyService: boolean) => {
      if (!active) return;
      active = false;
      window.__onNativeScreenFrame = undefined;
      window.__setNativeMicMuted = undefined;

      if (keepaliveTimer !== null) {
        window.clearInterval(keepaliveTimer);
        keepaliveTimer = null;
      }

      unsubDevice?.();
      unsubDevice = null;

      if (micStream) {
        for (const t of micStream.getTracks()) t.stop();
        micStream = null;
        micTrack = null;
      }

      const currentSession = broadcastSession;
      broadcastSession = null;
      if (currentSession) {
        await currentSession.stop().catch(() => undefined);
      }

      for (const t of canvasStream.getTracks()) t.stop();

      if (notifyService) {
        bridge.requestStopFromJs();
      }
    };

    const start = async () => {
      processPendingFrame();

      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1,
          },
          video: false,
        });
        micTrack = micStream.getAudioTracks()[0] ?? null;
        if (micTrack && bridge.isMicMuted()) {
          micTrack.enabled = false;
        }
      } catch {
        micStream = null;
        micTrack = null;
      }

      if (!active) {
        micStream?.getTracks().forEach((t) => t.stop());
        return;
      }

      const combinedStream = new MediaStream(canvasStream.getVideoTracks());
      if (micTrack) {
        combinedStream.addTrack(micTrack);
      }

      try {
        await registerOrHeartbeatDevice(deviceId, ownerName).catch(() => undefined);

        broadcastSession = await startScreenShareBroadcast(combinedStream, {
          onRemoteAudioStream: (viewerId, viewerAudioStream) => {
            if (!active) return;
            setRemoteAudioStreams((prev) => ({ ...prev, [viewerId]: viewerAudioStream }));
          },
          onRemoteAudioRemoved: (viewerId) => {
            if (!active) return;
            setRemoteAudioStreams((prev) => {
              if (!prev[viewerId]) return prev;
              const next = { ...prev };
              delete next[viewerId];
              return next;
            });
          },
        });

        if (!active) {
          await broadcastSession.stop().catch(() => undefined);
          return;
        }

        await updateDeviceCallState(deviceId, {
          callState: modeParam,
          activeRoomId: broadcastSession.roomCode,
          callId,
          name: ownerName,
        });

        if (!active) return;
        bridge.onBroadcastReady(broadcastSession.roomCode);

        // Subscribe only after writing our active call state so a stale pre-call 'idle' doc doesn't stop capture
        unsubDevice = subscribeDeviceDoc(deviceId, (profile) => {
          if (!active || !profile) return;
          if (profile.callState === 'live') {
            bridge.onCallPhaseUpdated('live');
          } else if (
            profile.callState === 'idle' ||
            profile.callState === 'declined' ||
            profile.callState === 'cancelled'
          ) {
            void stopAllAndNotifyNative(true);
          }
        });
      } catch {
        await stopAllAndNotifyNative(true);
      }
    };

    void start();

    return () => {
      void stopAllAndNotifyNative(false);
    };
  }, []);

  return (
    <div className="sr-only" aria-hidden="true">
      {Object.entries(remoteAudioStreams).map(([viewerId, stream]) => (
        <HiddenRemoteAudio key={viewerId} stream={stream} />
      ))}
    </div>
  );
}

function HiddenRemoteAudio({ stream }: { stream: MediaStream }) {
  useEffect(() => {
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.setAttribute('playsinline', 'true');
    audio.srcObject = stream;
    void audio.play().catch(() => undefined);
    return () => {
      audio.srcObject = null;
    };
  }, [stream]);

  return null;
}
