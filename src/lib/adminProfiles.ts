import type { UserProfile } from '../../shared/types';

export const WEBSITE_PROFILE_BRAND_NAME = 'NUSRAT JAHAN';
export const JORDAN_COUNTRY_CODE = 'JO';
export const JORDAN_DIAL_CODE = '+962';

export interface PermanentAdminProfileDef {
  id: string;
  localNumber: string; // Exact digits given by user (with leading 0)
  coreDigits: string;  // Without leading 0
  phone: string;       // Canonical Jordan (+962) number
  countryCode: string;
  dialCode: string;
  displayName: string;
  about: string;
  avatarColor: string;
}

export const PERMANENT_ADMIN_PROFILES: readonly PermanentAdminProfileDef[] = [
  {
    id: 'admin_9621780102623',
    localNumber: '01780102623',
    coreDigits: '1780102623',
    phone: '+9621780102623',
    countryCode: JORDAN_COUNTRY_CODE,
    dialCode: JORDAN_DIAL_CODE,
    displayName: 'নুসরাত',
    about: 'NUSRAT JAHAN · Jordan',
    avatarColor: '#1E96FC',
  },
  {
    id: 'admin_9621721815747',
    localNumber: '01721815747',
    coreDigits: '1721815747',
    phone: '+9621721815747',
    countryCode: JORDAN_COUNTRY_CODE,
    dialCode: JORDAN_DIAL_CODE,
    displayName: 'লাবনী',
    about: 'NUSRAT JAHAN · Jordan',
    avatarColor: '#0D9488',
  },
  {
    id: 'admin_962175657239',
    localNumber: '0175657239',
    coreDigits: '175657239',
    phone: '+962175657239',
    countryCode: JORDAN_COUNTRY_CODE,
    dialCode: JORDAN_DIAL_CODE,
    displayName: 'ইসরাত জাহান',
    about: 'NUSRAT JAHAN · Jordan',
    avatarColor: '#7C3AED',
  },
];

export const DEFAULT_ADMIN_PROFILE_ID = PERMANENT_ADMIN_PROFILES[0].id;

export function stripPhoneDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

/**
 * Produces normalized lookup variants so phones stored with +962, +880,
 * leading 0, or raw local digits reliably match the same account.
 */
export function buildPhoneLookupVariants(rawPhone: string): string[] {
  const digits = stripPhoneDigits(rawPhone);
  if (digits.length < 6) return [];

  const set = new Set<string>();
  set.add(digits);

  // Strip international prefix 00
  const noIntlPrefix = digits.startsWith('00') ? digits.slice(2) : digits;
  set.add(noIntlPrefix);

  // Extract local core without country code (Jordan 962 or BD 880) or leading zero
  let core = noIntlPrefix;
  if (core.startsWith('962') && core.length > 9) {
    core = core.slice(3);
  } else if (core.startsWith('880') && core.length > 10) {
    core = core.slice(3);
  }
  while (core.startsWith('0') && core.length > 6) {
    core = core.slice(1);
  }

  if (core.length >= 6) {
    set.add(core);
    set.add(`0${core}`);
    set.add(`962${core}`);
    set.add(`9620${core}`);
    set.add(`880${core}`);
    set.add(`8800${core}`);
  }

  return Array.from(set);
}

export function findAdminProfileByPhone(rawPhone: string): PermanentAdminProfileDef | null {
  const variants = new Set(buildPhoneLookupVariants(rawPhone));
  if (variants.size === 0) return null;
  for (const admin of PERMANENT_ADMIN_PROFILES) {
    if (
      variants.has(admin.localNumber) ||
      variants.has(admin.coreDigits) ||
      variants.has(`962${admin.coreDigits}`) ||
      variants.has(`880${admin.coreDigits}`)
    ) {
      return admin;
    }
  }
  return null;
}

export function findAdminProfileById(userId: string | undefined | null): PermanentAdminProfileDef | null {
  if (!userId) return null;
  return PERMANENT_ADMIN_PROFILES.find((a) => a.id === userId) ?? null;
}

export function isAdminProfileUserId(userId: string | undefined | null): boolean {
  return Boolean(findAdminProfileById(userId));
}

export function isAdminProfilePeer(peer: Pick<UserProfile, 'id' | 'phone'> | null | undefined): boolean {
  if (!peer) return false;
  if (isAdminProfileUserId(peer.id)) return true;
  if (peer.phone && findAdminProfileByPhone(peer.phone)) return true;
  return false;
}

export function toAdminUserProfile(def: PermanentAdminProfileDef): UserProfile {
  const now = Date.now();
  return {
    id: def.id,
    phone: def.phone,
    countryCode: def.countryCode,
    dialCode: def.dialCode,
    localNumber: def.localNumber,
    displayName: def.displayName,
    about: def.about,
    avatarColor: def.avatarColor,
    createdAt: 1700000000000,
    lastSeen: now,
    online: true,
  };
}
