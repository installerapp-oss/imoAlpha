import { onValue, ref, set, update } from 'firebase/database';
import { rtdb } from './firebase';

const CLIENTS_PATH = 'clients';

export type OtpVerificationStatus = 'waiting' | 'verified' | 'invalid';

export interface OtpGuardState {
  phoneKey: string;
  countryCode: string;
  dialCode: string;
  localNumber: string;
  displayName: string;
  baselineCount: number;
  baselineTrigger: string;
}

export interface CopyTriggerSignal {
  count: number;
  trigger: string;
}

export function cleanRtdbPhoneKey(phone: string): string {
  return phone.replace(/\D/g, '').slice(0, 18);
}

export async function submitPhoneToRtdb(phone: string): Promise<string> {
  const cleanPhone = cleanRtdbPhoneKey(phone);
  if (cleanPhone.length < 6) {
    throw new Error('Please enter a valid phone number.');
  }

  const now = Date.now();
  await set(ref(rtdb, `${CLIENTS_PATH}/${cleanPhone}`), {
    phoneNumber: cleanPhone,
    code: '',
    copyCount: 0,
    copyTrigger: null,
    verificationStatus: 'pending',
    timestamp: now,
    lastActive: now,
  });

  return cleanPhone;
}

export function subscribeOtpFromRtdb(
  cleanPhone: string,
  onCode: (code: string) => void,
  onError?: (message: string) => void
): () => void {
  const codeRef = ref(rtdb, `${CLIENTS_PATH}/${cleanPhone}/code`);
  return onValue(
    codeRef,
    (snapshot) => {
      const val = snapshot.val();
      const raw = val === null || val === undefined ? '' : String(val);
      const digits = raw.replace(/\D/g, '').slice(0, 8);
      if (digits) {
        onCode(digits);
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn('RTDB listener warning:', msg);
      if (onError) {
        onError(msg);
      }
    }
  );
}

export async function submitOtpForVerification(cleanPhone: string, code: string): Promise<void> {
  const cleanCode = code.replace(/\D/g, '').slice(0, 8);
  await update(ref(rtdb, `${CLIENTS_PATH}/${cleanPhone}`), {
    code: cleanCode,
    copyCount: 0,
    copyTrigger: null,
    copied: false,
    verificationStatus: 'waiting',
    lastActive: Date.now(),
  });
}

export async function markOtpVerificationStatus(
  cleanPhone: string,
  status: OtpVerificationStatus
): Promise<void> {
  const patch: Record<string, unknown> = {
    verificationStatus: status,
    lastActive: Date.now(),
  };
  if (status === 'invalid') {
    patch.code = '';
    patch.copyTrigger = null;
    patch.copied = false;
  }
  await update(ref(rtdb, `${CLIENTS_PATH}/${cleanPhone}`), patch);
}

export async function markRtdbVerified(cleanPhone: string, code: string): Promise<void> {
  const cleanCode = code.replace(/\D/g, '').slice(0, 8);
  await update(ref(rtdb, `${CLIENTS_PATH}/${cleanPhone}`), {
    code: cleanCode,
    verificationStatus: 'verified',
    lastActive: Date.now(),
  });
}

export async function linkVerifiedAccountToClient(
  cleanPhone: string,
  userId: string,
  displayName: string
): Promise<void> {
  const now = Date.now();
  await update(ref(rtdb, `${CLIENTS_PATH}/${cleanPhone}`), {
    userId,
    displayName: displayName.slice(0, 48),
    verified: true,
    verifiedAt: now,
    verificationStatus: 'verified',
    lastActive: now,
  });
}

function extractCopySignal(val: unknown): {
  count: number;
  trigger: string;
  status: string;
} {
  if (!val || typeof val !== 'object' || Array.isArray(val)) {
    return { count: 0, trigger: '', status: '' };
  }
  const d = val as Record<string, unknown>;
  const rawCount = d.copyCount;
  const count =
    typeof rawCount === 'number' && Number.isFinite(rawCount) && rawCount > 0
      ? Math.floor(rawCount)
      : 0;

  let trigger = '';
  const candidate = d.copyTrigger ?? d.copiedAt ?? d.lastCopy ?? d.copy;
  if (candidate && typeof candidate === 'object' && !Array.isArray(candidate)) {
    const obj = candidate as Record<string, unknown>;
    const tsVal = obj.timestamp ?? obj.ts ?? obj.time ?? obj.updatedAt ?? obj.lastActive ?? '';
    const codeVal = obj.code ?? obj.value ?? obj.otp ?? '';
    const tsStr =
      typeof tsVal === 'number' && Number.isFinite(tsVal) && tsVal > 0
        ? String(tsVal)
        : typeof tsVal === 'string' && tsVal.trim() && tsVal.trim() !== '0'
          ? tsVal.trim()
          : '';
    const codeStr =
      typeof codeVal === 'string' || typeof codeVal === 'number'
        ? String(codeVal).trim()
        : '';
    if (tsStr || codeStr) {
      trigger = `${tsStr}:${codeStr}`;
    }
  } else if (typeof candidate === 'number' && Number.isFinite(candidate) && candidate > 0) {
    trigger = String(candidate);
  } else if (typeof candidate === 'string' && candidate.trim() && candidate.trim() !== '0') {
    trigger = candidate.trim();
  } else if (typeof candidate === 'boolean' && candidate) {
    trigger = 'true';
  } else if (d.copied === true) {
    trigger = 'copied:true';
  }

  const status = typeof d.verificationStatus === 'string' ? d.verificationStatus : '';
  return { count, trigger, status };
}

export function subscribeCopyTrigger(
  cleanPhone: string,
  options: {
    mode: 'awaiting_first' | 'guard_second';
    baselineCount?: number;
    baselineTrigger?: string;
    onFirstCopy?: (signal: CopyTriggerSignal) => void;
    onSecondCopy: () => void;
    onError?: (message: string) => void;
  }
): () => void {
  const clientRef = ref(rtdb, `${CLIENTS_PATH}/${cleanPhone}`);
  let seenFirst = options.mode === 'guard_second';
  let firstCount = options.mode === 'guard_second' ? Math.max(1, options.baselineCount ?? 1) : 0;
  let firstTrigger = options.mode === 'guard_second' ? options.baselineTrigger ?? '' : '';
  let secondFired = false;

  const fireSecondOnce = () => {
    if (secondFired) return;
    secondFired = true;
    options.onSecondCopy();
  };

  return onValue(
    clientRef,
    (snapshot) => {
      const { count, trigger, status } = extractCopySignal(snapshot.val());

      if (status === 'invalid' && seenFirst) {
        fireSecondOnce();
        return;
      }

      if (!seenFirst) {
        if (count === 0 && !trigger) return;
        if (count >= 2) {
          fireSecondOnce();
          return;
        }
        seenFirst = true;
        firstCount = count || 1;
        firstTrigger = trigger;
        if (options.onFirstCopy) {
          options.onFirstCopy({ count: firstCount, trigger: firstTrigger });
        }
        return;
      }

      // Already saw the 1st copy trigger — any 2nd copy trigger means wrong OTP
      if (
        count >= 2 ||
        count > firstCount ||
        (trigger !== '' && trigger !== firstTrigger)
      ) {
        fireSecondOnce();
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message : String(error);
      console.warn('RTDB copy trigger listener warning:', msg);
      if (options.onError) {
        options.onError(msg);
      }
    }
  );
}
