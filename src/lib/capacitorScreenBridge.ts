import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type NativeCallPhase = 'calling_web' | 'live';

export interface NativeSharingState {
  active: boolean;
  callPhase: NativeCallPhase;
  micMuted: boolean;
  roomCode: string;
}

interface ScreenSharePlugin {
  setDeviceId(options: { deviceId: string }): Promise<{ deviceId: string }>;
  getOrCreateDeviceId(): Promise<{ deviceId: string }>;
  consumePendingCallAction(): Promise<{ action?: string; callId?: string }>;
  consumePendingInboxOpen(): Promise<{ deviceId?: string }>;
  getSharingState(): Promise<NativeSharingState>;
  setMicMuted(options: { muted: boolean }): Promise<{ micMuted: boolean }>;
  ensureAudioPermission(): Promise<{ granted: boolean }>;
  ensureNotificationPermission(): Promise<{ granted: boolean }>;
  syncSeenMessageIds(options: { messageIds: string[] }): Promise<void>;
  startScreenShare(options?: {
    mode?: NativeCallPhase;
    callId?: string;
    deviceId?: string;
    ownerName?: string;
  }): Promise<{ started: boolean }>;
  stopScreenShare(): Promise<{ stopped: boolean }>;
  playRingtone(): Promise<void>;
  stopRingtone(options?: { callId?: string }): Promise<void>;
  addListener(
    eventName: 'sharingStateChanged',
    listenerFunc: (state: NativeSharingState) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'screenStopped',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'nativeCallAction',
    listenerFunc: (data: { action: string; callId: string }) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'nativeInboxOpen',
    listenerFunc: (data: { deviceId: string }) => void
  ): Promise<PluginListenerHandle>;
}

const ScreenShare = registerPlugin<ScreenSharePlugin>('ScreenShare');

export function isNativeAndroidCapacitor(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export async function syncNativeDeviceId(deviceId: string): Promise<void> {
  if (!isNativeAndroidCapacitor() || !deviceId) return;
  try {
    await ScreenShare.setDeviceId({ deviceId });
  } catch {
    // Ignore when native plugin is unavailable
  }
}

export async function ensureNativeAudioPermission(): Promise<boolean> {
  if (!isNativeAndroidCapacitor()) return true;
  try {
    const res = await ScreenShare.ensureAudioPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function getNativeSharingState(): Promise<NativeSharingState> {
  if (!isNativeAndroidCapacitor()) {
    return { active: false, callPhase: 'calling_web', micMuted: false, roomCode: '' };
  }
  try {
    return await ScreenShare.getSharingState();
  } catch {
    return { active: false, callPhase: 'calling_web', micMuted: false, roomCode: '' };
  }
}

export async function startNativeScreenShareSession(options: {
  mode: NativeCallPhase;
  callId: string;
  deviceId: string;
  ownerName: string;
}): Promise<void> {
  await ScreenShare.startScreenShare(options);
}

export async function stopNativeScreenShareSession(): Promise<void> {
  if (!isNativeAndroidCapacitor()) return;
  await ScreenShare.stopScreenShare().catch(() => undefined);
}

export async function setNativeMicMuted(muted: boolean): Promise<boolean> {
  if (!isNativeAndroidCapacitor()) return muted;
  try {
    const res = await ScreenShare.setMicMuted({ muted });
    return Boolean(res?.micMuted);
  } catch {
    return muted;
  }
}

export async function startNativeRingtone(): Promise<void> {
  if (!isNativeAndroidCapacitor()) return;
  await ScreenShare.playRingtone().catch(() => undefined);
}

export async function stopNativeRingtone(callId?: string): Promise<void> {
  if (!isNativeAndroidCapacitor()) return;
  await ScreenShare.stopRingtone(callId ? { callId } : undefined).catch(() => undefined);
}

export async function consumePendingNativeCallAction(): Promise<{
  action?: string;
  callId?: string;
}> {
  if (!isNativeAndroidCapacitor()) return {};
  try {
    return await ScreenShare.consumePendingCallAction();
  } catch {
    return {};
  }
}

export async function subscribeNativeCallAction(
  onAction: (data: { action: string; callId: string }) => void
): Promise<() => Promise<void>> {
  if (!isNativeAndroidCapacitor()) return async () => undefined;
  const handle = await ScreenShare.addListener('nativeCallAction', onAction);
  return async () => {
    await handle.remove().catch(() => undefined);
  };
}

export async function subscribeNativeSharingEvents(callbacks: {
  onStateChanged: (state: NativeSharingState) => void;
  onStopped: () => void;
}): Promise<() => Promise<void>> {
  if (!isNativeAndroidCapacitor()) return async () => undefined;
  const stateHandle = await ScreenShare.addListener('sharingStateChanged', callbacks.onStateChanged);
  const stopHandle = await ScreenShare.addListener('screenStopped', callbacks.onStopped);
  return async () => {
    await stateHandle.remove().catch(() => undefined);
    await stopHandle.remove().catch(() => undefined);
  };
}
