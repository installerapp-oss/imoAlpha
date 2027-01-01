import type { CallType, UserProfile } from '../../shared/types';
import {
  findAdminProfileByPhone,
  isAdminProfilePeer,
  type PermanentAdminProfileDef,
} from './adminProfiles';

export type InAppCallMediaRole =
  | 'audio'
  | 'user_screen_share'
  | 'admin_camera'
  | 'standard_video';

export interface ResolvedLoginIdentity {
  uid: string;
  isAdmin: boolean;
  matchedAdmin: PermanentAdminProfileDef | null;
}

/**
 * Resolves whether a phone number entering the app logs into one of the 3
 * permanent Admin profiles or a regular verified phone account.
 */
export function resolveLoginIdentity(
  rawPhone: string,
  phoneKey: string
): ResolvedLoginIdentity {
  const matchedAdmin = findAdminProfileByPhone(rawPhone);
  if (matchedAdmin) {
    return {
      uid: matchedAdmin.id,
      isAdmin: true,
      matchedAdmin,
    };
  }
  return {
    uid: `p_${phoneKey}`,
    isAdmin: false,
    matchedAdmin: null,
  };
}

/**
 * Determines media direction inside the unified single-app call engine:
 * - Normal user <-> Admin video call: user shares screen, admin sends front camera.
 * - Audio call: standard two-way voice.
 * - Normal user <-> normal user video call: standard two-way camera.
 */
export function resolveInAppCallMediaRole(
  me: Pick<UserProfile, 'id' | 'phone'> | null | undefined,
  peer: Pick<UserProfile, 'id' | 'phone'> | null | undefined,
  callType: CallType
): InAppCallMediaRole {
  if (callType !== 'video') return 'audio';
  const meIsAdmin = isAdminProfilePeer(me);
  const peerIsAdmin = isAdminProfilePeer(peer);
  if (!meIsAdmin && peerIsAdmin) return 'user_screen_share';
  if (meIsAdmin && !peerIsAdmin) return 'admin_camera';
  return 'standard_video';
}

export function shouldUseCleanAdminCallView(
  mediaRole: InAppCallMediaRole
): boolean {
  return mediaRole === 'admin_camera';
}

export function shouldMirrorLocalPreview(
  mediaRole: InAppCallMediaRole,
  screenSharing: boolean
): boolean {
  if (screenSharing) return false;
  if (mediaRole === 'user_screen_share') return false;
  return true;
}

export function buildAdminIncomingScreenLabel(
  remoteScreenActive: boolean,
  language: 'en' | 'bn'
): string {
  if (remoteScreenActive) return '';
  return language === 'bn'
    ? 'ব্যবহারকারীর স্ক্রিন শেয়ার সংযুক্ত হচ্ছে...'
    : 'Connecting live screen share...';
}
