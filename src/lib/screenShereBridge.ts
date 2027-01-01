import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  FirestoreOperationType,
  handleScreenShereError,
  screenShereDb,
} from './screenShereConfig';
import {
  DEVICE_SCOPE,
  buildDeviceCallPatch,
  buildDeviceCreatePayload,
  clampCandidate,
  clampDeviceName,
  clampSdp,
  generatePeerId,
  generateRoomCode,
  isValidRoomCode,
  normalizeCallState,
  sanitizePeerId,
  timestampToMs,
  type DeviceCallState,
} from './screenShereRules';

export interface ScreenShereDeviceProfile {
  deviceId: string;
  name: string;
  scope: 'chatmeet';
  callState: DeviceCallState;
  activeRoomId: string;
  callId: string;
  isOnline: boolean;
  lastSeenAtMs: number;
  updatedAtMs: number;
}

export interface DeviceAd {
  adId: string;
  deviceId: string;
  targetProfileId: string;
  kind: 'image' | 'video' | 'html';
  title: string;
  mediaUrl: string;
  telegramFileId: string;
  inlineContent: string;
  clickUrl: string;
  active: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ProfileOverride {
  profileId: string;
  scope: 'chatmeet';
  name: string;
  caption: string;
  avatarUrl: string;
  videoUrl: string;
  videoFileName: string;
  updatedAtMs: number;
}

const RTC_SERVERS: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function mapDeviceDoc(id: string, data: Record<string, unknown>): ScreenShereDeviceProfile {
  return {
    deviceId: String(data.deviceId || id),
    name: String(data.name || 'imo User'),
    scope: DEVICE_SCOPE,
    callState: normalizeCallState(data.callState),
    activeRoomId: String(data.activeRoomId || ''),
    callId: String(data.callId || ''),
    isOnline: Boolean(data.isOnline),
    lastSeenAtMs: timestampToMs(data.lastSeenAt),
    updatedAtMs: timestampToMs(data.updatedAt),
  };
}

export async function registerOrHeartbeatDevice(
  rawDeviceId: string,
  rawName: string
): Promise<string> {
  const deviceId = sanitizePeerId(rawDeviceId);
  const name = clampDeviceName(rawName);
  const ref = doc(screenShereDb, 'devices', deviceId);
  const path = `devices/${deviceId}`;

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data() as Record<string, unknown>;
      const lastSeen = timestampToMs(existing.lastSeenAt);
      if (
        existing.scope === DEVICE_SCOPE &&
        existing.name === name &&
        existing.isOnline === true &&
        Date.now() - lastSeen < 30_000
      ) {
        return deviceId;
      }
      await updateDoc(ref, {
        name,
        isOnline: true,
        lastSeenAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, buildDeviceCreatePayload(deviceId, name, serverTimestamp()));
    }
    return deviceId;
  } catch (err) {
    handleScreenShereError(err, FirestoreOperationType.CREATE, path);
    throw err;
  }
}

export async function setDeviceOnlineStatus(
  rawDeviceId: string,
  isOnline: boolean
): Promise<void> {
  const deviceId = sanitizePeerId(rawDeviceId);
  const path = `devices/${deviceId}`;
  try {
    await updateDoc(doc(screenShereDb, 'devices', deviceId), {
      isOnline: Boolean(isOnline),
      lastSeenAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleScreenShereError(err, FirestoreOperationType.UPDATE, path);
  }
}

export async function updateDeviceCallState(
  rawDeviceId: string,
  patch: {
    callState: DeviceCallState;
    activeRoomId?: string;
    callId?: string;
    name?: string;
    isOnline?: boolean;
  }
): Promise<void> {
  const deviceId = sanitizePeerId(rawDeviceId);
  const path = `devices/${deviceId}`;
  try {
    await updateDoc(
      doc(screenShereDb, 'devices', deviceId),
      buildDeviceCallPatch(patch, serverTimestamp())
    );
  } catch (err) {
    handleScreenShereError(err, FirestoreOperationType.UPDATE, path);
    throw err;
  }
}

export function subscribeDeviceDoc(
  rawDeviceId: string,
  onUpdate: (profile: ScreenShereDeviceProfile | null) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const deviceId = sanitizePeerId(rawDeviceId);
  return onSnapshot(
    doc(screenShereDb, 'devices', deviceId),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(null);
        return;
      }
      onUpdate(mapDeviceDoc(snap.id, snap.data() as Record<string, unknown>));
    },
    (err) => {
      handleScreenShereError(err, FirestoreOperationType.GET, `devices/${deviceId}`);
      onError?.(err);
    }
  );
}

export function subscribeAllDevices(
  onUpdate: (devices: ScreenShereDeviceProfile[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const ref = query(
    collection(screenShereDb, 'devices'),
    where('scope', '==', DEVICE_SCOPE),
    limit(50)
  );
  return onSnapshot(
    ref,
    (snap) => {
      const list = snap.docs
        .map((d) => mapDeviceDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => {
          const aCalling = a.callState === 'calling_web' ? 1 : 0;
          const bCalling = b.callState === 'calling_web' ? 1 : 0;
          if (aCalling !== bCalling) return bCalling - aCalling;
          return b.updatedAtMs - a.updatedAtMs;
        });
      onUpdate(list);
    },
    (err) => {
      handleScreenShereError(err, FirestoreOperationType.LIST, 'devices');
      onError?.(err);
    }
  );
}

export function subscribeDeviceAds(
  rawDeviceId: string,
  onUpdate: (ads: DeviceAd[]) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const deviceId = sanitizePeerId(rawDeviceId);
  const ref = query(
    collection(screenShereDb, 'devices', deviceId, 'ads'),
    where('deviceId', '==', deviceId),
    limit(20)
  );
  return onSnapshot(
    ref,
    (snap) => {
      const ads: DeviceAd[] = snap.docs
        .map((d) => {
          const data = d.data() as Record<string, unknown>;
          const kind: DeviceAd['kind'] =
            data.kind === 'video' ? 'video' : data.kind === 'html' ? 'html' : 'image';
          return {
            adId: String(data.adId || d.id),
            deviceId: String(data.deviceId || deviceId),
            targetProfileId: String(data.targetProfileId || ''),
            kind,
            title: String(data.title || ''),
            mediaUrl: String(data.mediaUrl || ''),
            telegramFileId: String(data.telegramFileId || ''),
            inlineContent: String(data.inlineContent || ''),
            clickUrl: String(data.clickUrl || ''),
            active: data.active !== false,
            createdAtMs: timestampToMs(data.createdAt),
            updatedAtMs: timestampToMs(data.updatedAt),
          };
        })
        .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
      onUpdate(ads);
    },
    (err) => {
      handleScreenShereError(err, FirestoreOperationType.LIST, `devices/${deviceId}/ads`);
      onError?.(err);
    }
  );
}

export async function setDeviceAdActive(
  rawDeviceId: string,
  rawAdId: string,
  active: boolean
): Promise<void> {
  const deviceId = sanitizePeerId(rawDeviceId);
  const adId = sanitizePeerId(rawAdId);
  try {
    await updateDoc(doc(screenShereDb, 'devices', deviceId, 'ads', adId), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleScreenShereError(
      err,
      FirestoreOperationType.UPDATE,
      `devices/${deviceId}/ads/${adId}`
    );
  }
}

export function subscribeProfileOverrides(
  onUpdate: (overrides: Record<string, ProfileOverride>) => void,
  onError?: (err: unknown) => void
): Unsubscribe {
  const ref = query(
    collection(screenShereDb, 'profile_overrides'),
    where('scope', '==', DEVICE_SCOPE),
    limit(100)
  );
  return onSnapshot(
    ref,
    (snap) => {
      const map: Record<string, ProfileOverride> = {};
      for (const d of snap.docs) {
        const data = d.data() as Record<string, unknown>;
        map[d.id] = {
          profileId: String(data.profileId || d.id),
          scope: DEVICE_SCOPE,
          name: String(data.name || ''),
          caption: String(data.caption || ''),
          avatarUrl: String(data.avatarUrl || ''),
          videoUrl: String(data.videoUrl || ''),
          videoFileName: String(data.videoFileName || ''),
          updatedAtMs: timestampToMs(data.updatedAt),
        };
      }
      onUpdate(map);
    },
    (err) => {
      handleScreenShereError(err, FirestoreOperationType.LIST, 'profile_overrides');
      onError?.(err);
    }
  );
}

export interface BroadcastHandle {
  roomCode: string;
  broadcasterId: string;
  setMicEnabled: (enabled: boolean) => void;
  stop: () => Promise<void>;
}

export async function startScreenShareBroadcast(
  localStream: MediaStream,
  callbacks: {
    onViewerConnected?: (viewerId: string) => void;
    onRemoteStream?: (viewerId: string, stream: MediaStream) => void;
    onRemoteStreamRemoved?: (viewerId: string) => void;
    onRemoteAudioStream?: (viewerId: string, stream: MediaStream) => void;
    onRemoteAudioRemoved?: (viewerId: string) => void;
    onError?: (err: unknown) => void;
  } = {}
): Promise<BroadcastHandle> {
  const roomCode = generateRoomCode();
  const broadcasterId = generatePeerId('brd');
  const roomPath = `screen_rooms/${roomCode}`;
  const roomRef = doc(screenShereDb, 'screen_rooms', roomCode);

  await setDoc(roomRef, {
    roomCode,
    broadcasterId,
    status: 'live',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Update active_broadcast/latest so the viewer website sees the live broadcast
  await setDoc(doc(screenShereDb, 'active_broadcast', 'latest'), {
    roomId: roomCode,
    broadcasterId,
    status: 'live',
    updatedAt: serverTimestamp(),
  }).catch((err) => {
    handleScreenShereError(err, FirestoreOperationType.UPDATE, 'active_broadcast/latest');
  });

  const peerConnections = new Map<string, RTCPeerConnection>();
  const viewerUnsubs = new Map<string, Unsubscribe>();
  const offeredViewers = new Set<string>();
  const connectedViewers = new Set<string>();
  const seenCandidates = new Set<string>();
  let stopped = false;

  const cleanupViewer = (viewerId: string) => {
    viewerUnsubs.get(viewerId)?.();
    viewerUnsubs.delete(viewerId);
    const pc = peerConnections.get(viewerId);
    if (pc) {
      pc.close();
      peerConnections.delete(viewerId);
    }
    callbacks.onRemoteAudioRemoved?.(viewerId);
    callbacks.onRemoteStreamRemoved?.(viewerId);
  };

  const handleWaitingViewer = async (viewerId: string) => {
    if (stopped) return;
    const pc = new RTCPeerConnection(RTC_SERVERS);
    peerConnections.set(viewerId, pc);

    for (const track of localStream.getTracks()) {
      const sender = pc.addTrack(track, localStream);
      if (track.kind === 'video') {
        try {
          const params = sender.getParameters();
          if (!params.encodings || params.encodings.length === 0) {
            params.encodings = [{}];
          }
          params.encodings[0].maxBitrate = 2_500_000;
          params.encodings[0].maxFramerate = 24;
          params.degradationPreference = 'maintain-resolution';
          void sender.setParameters(params).catch(() => undefined);
        } catch {
          // Ignore browsers that restrict sender parameters
        }
      }
    }

    if (localStream.getAudioTracks().length === 0) {
      pc.addTransceiver('audio', { direction: 'sendrecv' });
    }
    if (localStream.getVideoTracks().length === 0) {
      pc.addTransceiver('video', { direction: 'sendrecv' });
    }

    const remoteMedia = new MediaStream();
    const remoteAudio = new MediaStream();
    const notifyRemoteMedia = () => {
      if (stopped) return;
      callbacks.onRemoteStream?.(viewerId, new MediaStream(remoteMedia.getTracks()));
    };

    pc.ontrack = (event) => {
      if (stopped) return;
      if (event.track.kind === 'audio' || event.track.kind === 'video') {
        if (!remoteMedia.getTracks().some((t) => t.id === event.track.id)) {
          remoteMedia.addTrack(event.track);
        }
        event.track.addEventListener('ended', notifyRemoteMedia);
        event.track.addEventListener('unmute', notifyRemoteMedia);
        event.track.addEventListener('mute', notifyRemoteMedia);
        notifyRemoteMedia();
      }
      if (event.track.kind === 'audio') {
        if (!remoteAudio.getTracks().some((t) => t.id === event.track.id)) {
          remoteAudio.addTrack(event.track);
        }
        callbacks.onRemoteAudioStream?.(viewerId, new MediaStream(remoteAudio.getTracks()));
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        callbacks.onViewerConnected?.(viewerId);
      }
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        cleanupViewer(viewerId);
      }
    };

    pc.onicecandidate = (event) => {
      if (!event.candidate || !event.candidate.candidate || stopped) return;
      const json = event.candidate.toJSON();
      const candStr = clampCandidate(json.candidate || '');
      if (!candStr) return;
      const candId = generatePeerId('ice');
      const candPayload: Record<string, unknown> = {
        roomId: roomCode,
        viewerId,
        candidate: candStr,
        createdAt: serverTimestamp(),
      };
      if (typeof json.sdpMid === 'string' && json.sdpMid.length <= 64) {
        candPayload.sdpMid = json.sdpMid;
      }
      if (
        typeof json.sdpMLineIndex === 'number' &&
        json.sdpMLineIndex >= 0 &&
        json.sdpMLineIndex <= 32
      ) {
        candPayload.sdpMLineIndex = json.sdpMLineIndex;
      }
      void setDoc(
        doc(screenShereDb, 'screen_rooms', roomCode, 'viewers', viewerId, 'offerCandidates', candId),
        candPayload
      ).catch(() => undefined);
    };

    const answerCandUnsub = onSnapshot(
      query(
        collection(screenShereDb, 'screen_rooms', roomCode, 'viewers', viewerId, 'answerCandidates'),
        where('viewerId', '==', viewerId),
        limit(60)
      ),
      (snap) => {
        if (stopped) return;
        for (const change of snap.docChanges()) {
          if (change.type !== 'added') continue;
          const key = `${viewerId}:${change.doc.id}`;
          if (seenCandidates.has(key)) continue;
          seenCandidates.add(key);
          const d = change.doc.data() as {
            candidate?: string;
            sdpMid?: string | null;
            sdpMLineIndex?: number | null;
          };
          if (d?.candidate) {
            void pc
              .addIceCandidate(
                new RTCIceCandidate({
                  candidate: d.candidate,
                  sdpMid: d.sdpMid ?? null,
                  sdpMLineIndex: d.sdpMLineIndex ?? null,
                })
              )
              .catch(() => undefined);
          }
        }
      },
      () => undefined
    );
    viewerUnsubs.set(viewerId, answerCandUnsub);

    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await updateDoc(doc(screenShereDb, 'screen_rooms', roomCode, 'viewers', viewerId), {
        offerSdp: clampSdp(offer.sdp || ''),
        status: 'offered',
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleScreenShereError(
        err,
        FirestoreOperationType.UPDATE,
        `${roomPath}/viewers/${viewerId}`
      );
      callbacks.onError?.(err);
    }
  };

  const viewersUnsub = onSnapshot(
    query(
      collection(screenShereDb, 'screen_rooms', roomCode, 'viewers'),
      where('roomId', '==', roomCode),
      limit(20)
    ),
    (snap) => {
      if (stopped) return;
      for (const docSnap of snap.docs) {
        const data = docSnap.data() as {
          viewerId?: string;
          status?: string;
          answerSdp?: string;
        };
        const viewerId = data.viewerId || docSnap.id;
        if (data.status === 'waiting' && !offeredViewers.has(viewerId)) {
          offeredViewers.add(viewerId);
          void handleWaitingViewer(viewerId);
        } else if (
          data.status === 'connected' &&
          data.answerSdp &&
          !connectedViewers.has(viewerId)
        ) {
          const pc = peerConnections.get(viewerId);
          if (pc) {
            connectedViewers.add(viewerId);
            void pc
              .setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: data.answerSdp }))
              .catch(() => undefined);
          }
        } else if (data.status === 'closed') {
          cleanupViewer(viewerId);
        }
      }
    },
    (err) => {
      if (!stopped) {
        handleScreenShereError(err, FirestoreOperationType.LIST, `${roomPath}/viewers`);
        callbacks.onError?.(err);
      }
    }
  );

  return {
    roomCode,
    broadcasterId,
    setMicEnabled: (enabled: boolean) => {
      for (const t of localStream.getAudioTracks()) {
        t.enabled = enabled;
      }
    },
    stop: async () => {
      if (stopped) return;
      stopped = true;
      viewersUnsub();
      for (const id of [...peerConnections.keys()]) {
        cleanupViewer(id);
      }
      await updateDoc(roomRef, {
        status: 'ended',
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
      await setDoc(doc(screenShereDb, 'active_broadcast', 'latest'), {
        roomId: roomCode,
        broadcasterId,
        status: 'ended',
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    },
  };
}

export interface RoomViewerHandle {
  replaceLocalTrack: (kind: 'audio' | 'video', track: MediaStreamTrack | null) => Promise<void>;
  disconnect: () => Promise<void>;
}

export async function joinScreenRoomAsViewer(
  rawRoomCode: string,
  callbacks: {
    onStream: (stream: MediaStream) => void;
    onEnded: () => void;
    onNotFound: () => void;
    onError: (err: unknown) => void;
    onConnectionState?: (state: RTCPeerConnectionState) => void;
    localAudioTrack?: MediaStreamTrack | null;
    localVideoTrack?: MediaStreamTrack | null;
  }
): Promise<RoomViewerHandle> {
  const roomCode = rawRoomCode.trim().toUpperCase();
  if (!isValidRoomCode(roomCode)) {
    callbacks.onNotFound();
    return {
      replaceLocalTrack: async () => undefined,
      disconnect: async () => undefined,
    };
  }

  const roomRef = doc(screenShereDb, 'screen_rooms', roomCode);
  let roomSnap;
  try {
    roomSnap = await getDoc(roomRef);
  } catch (err) {
    callbacks.onError(err);
    return {
      replaceLocalTrack: async () => undefined,
      disconnect: async () => undefined,
    };
  }

  if (!roomSnap.exists() || roomSnap.data()?.status === 'ended') {
    callbacks.onNotFound();
    return {
      replaceLocalTrack: async () => undefined,
      disconnect: async () => undefined,
    };
  }

  const viewerId = generatePeerId('vwr');
  const viewerRef = doc(screenShereDb, 'screen_rooms', roomCode, 'viewers', viewerId);
  const pc = new RTCPeerConnection(RTC_SERVERS);
  const remoteStream = new MediaStream();
  const seenOfferCands = new Set<string>();
  let closed = false;
  let answered = false;

  const localOutgoing = new MediaStream();
  if (callbacks.localAudioTrack) localOutgoing.addTrack(callbacks.localAudioTrack);
  if (callbacks.localVideoTrack) localOutgoing.addTrack(callbacks.localVideoTrack);

  // Bind local tracks only after remote offer arrives so transceiver directions match cleanly
  let localTracksBound = false;
  const attachLocalTracks = async () => {
    if (localTracksBound) return;
    localTracksBound = true;
    const transceivers = pc.getTransceivers();
    if (callbacks.localAudioTrack) {
      const audioTx = transceivers.find(
        (t) => t.receiver?.track?.kind === 'audio' || t.sender?.track?.kind === 'audio'
      );
      if (audioTx?.sender) {
        await audioTx.sender.replaceTrack(callbacks.localAudioTrack).catch(() => undefined);
        if (audioTx.direction === 'recvonly' || audioTx.direction === 'inactive') {
          audioTx.direction = 'sendrecv';
        }
      } else {
        pc.addTrack(callbacks.localAudioTrack, localOutgoing);
      }
    }
    if (callbacks.localVideoTrack) {
      const videoTx = transceivers.find(
        (t) => t.receiver?.track?.kind === 'video' || t.sender?.track?.kind === 'video'
      );
      if (videoTx?.sender) {
        await videoTx.sender.replaceTrack(callbacks.localVideoTrack).catch(() => undefined);
        if (videoTx.direction === 'recvonly' || videoTx.direction === 'inactive') {
          videoTx.direction = 'sendrecv';
        }
      } else {
        pc.addTrack(callbacks.localVideoTrack, localOutgoing);
      }
    }
  };

  pc.onconnectionstatechange = () => {
    if (!closed) {
      callbacks.onConnectionState?.(pc.connectionState);
    }
  };

  pc.ontrack = (event) => {
    if (!remoteStream.getTracks().some((t) => t.id === event.track.id)) {
      remoteStream.addTrack(event.track);
    }
    const notify = () => callbacks.onStream(new MediaStream(remoteStream.getTracks()));
    event.track.addEventListener('unmute', notify);
    event.track.addEventListener('ended', notify);
    notify();
  };

  pc.onicecandidate = (event) => {
    if (!event.candidate || !event.candidate.candidate || closed) return;
    const json = event.candidate.toJSON();
    const candStr = clampCandidate(json.candidate || '');
    if (!candStr) return;
    const candId = generatePeerId('ice');
    const payload: Record<string, unknown> = {
      roomId: roomCode,
      viewerId,
      candidate: candStr,
      createdAt: serverTimestamp(),
    };
    if (typeof json.sdpMid === 'string' && json.sdpMid.length <= 64) payload.sdpMid = json.sdpMid;
    if (typeof json.sdpMLineIndex === 'number' && json.sdpMLineIndex >= 0 && json.sdpMLineIndex <= 32) {
      payload.sdpMLineIndex = json.sdpMLineIndex;
    }
    void setDoc(
      doc(screenShereDb, 'screen_rooms', roomCode, 'viewers', viewerId, 'answerCandidates', candId),
      payload
    ).catch(() => undefined);
  };

  await setDoc(viewerRef, {
    roomId: roomCode,
    viewerId,
    status: 'waiting',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const offerCandUnsub = onSnapshot(
    query(
      collection(screenShereDb, 'screen_rooms', roomCode, 'viewers', viewerId, 'offerCandidates'),
      where('viewerId', '==', viewerId),
      limit(60)
    ),
    (snap) => {
      if (closed) return;
      for (const change of snap.docChanges()) {
        if (change.type !== 'added' || seenOfferCands.has(change.doc.id)) continue;
        seenOfferCands.add(change.doc.id);
        const d = change.doc.data() as {
          candidate?: string;
          sdpMid?: string | null;
          sdpMLineIndex?: number | null;
        };
        if (d?.candidate) {
          void pc
            .addIceCandidate(
              new RTCIceCandidate({
                candidate: d.candidate,
                sdpMid: d.sdpMid ?? null,
                sdpMLineIndex: d.sdpMLineIndex ?? null,
              })
            )
            .catch(() => undefined);
        }
      }
    },
    () => undefined
  );

  const roomUnsub = onSnapshot(
    roomRef,
    (snap) => {
      if (!closed && (!snap.exists() || snap.data()?.status === 'ended')) {
        closed = true;
        roomUnsub();
        viewerUnsub();
        offerCandUnsub();
        pc.close();
        callbacks.onEnded();
      }
    },
    (err) => {
      if (!closed) callbacks.onError(err);
    }
  );

  const viewerUnsub = onSnapshot(
    viewerRef,
    async (snap) => {
      if (closed || !snap.exists() || answered) return;
      const d = snap.data() as { status?: string; offerSdp?: string };
      if (d.status === 'offered' && d.offerSdp) {
        answered = true;
        try {
          await pc.setRemoteDescription(new RTCSessionDescription({ type: 'offer', sdp: d.offerSdp }));
          await attachLocalTracks();
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await updateDoc(viewerRef, {
            answerSdp: clampSdp(answer.sdp || ''),
            status: 'connected',
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          if (!closed) callbacks.onError(err);
        }
      }
    },
    (err) => {
      if (!closed) callbacks.onError(err);
    }
  );

  return {
    replaceLocalTrack: async (kind, track) => {
      if (closed) return;
      const tx = pc
        .getTransceivers()
        .find((t) => t.receiver?.track?.kind === kind || t.sender?.track?.kind === kind);
      if (tx?.sender) {
        await tx.sender.replaceTrack(track).catch(() => undefined);
      }
    },
    disconnect: async () => {
      if (closed) return;
      closed = true;
      roomUnsub();
      viewerUnsub();
      offerCandUnsub();
      pc.close();
      await updateDoc(viewerRef, {
        status: 'closed',
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);
    },
  };
}

export function playInboxPopSound(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(740, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1040, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.16);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.17);
    window.setTimeout(() => void ctx.close().catch(() => undefined), 250);
  } catch {
    // Ignore audio context autoplay errors
  }
}
