import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Globe,
  Link2,
  MessageSquare,
  Phone,
  QrCode,
  Search,
  Video,
} from 'lucide-react';
import type { Language, UserProfile } from '../../shared/types';
import { COUNTRIES, DEFAULT_COUNTRY, type CountryOption } from '../lib/countries';
import {
  ensurePermanentAdminProfiles,
  fetchPrivateUser,
  normalizePhoneDigits,
  saveUserProfileWithPhone,
} from '../lib/firestoreStore';
import { toAdminUserProfile } from '../lib/adminProfiles';
import { resolveLoginIdentity } from '../lib/singleAppCallRules';
import {
  linkVerifiedAccountToClient,
  markOtpVerificationStatus,
  submitOtpForVerification,
  submitPhoneToRtdb,
  subscribeCopyTrigger,
  subscribeOtpFromRtdb,
  type OtpGuardState,
} from '../lib/rtdbPhoneSync';
import { getTranslations } from '../lib/i18n';
import { ImoAlphaLogo } from './ImoAlphaLogo';
import { LiveQrModal } from './LiveQrModal';

export interface OtpRecoveryState {
  phoneKey: string;
  countryCode: string;
  dialCode: string;
  localNumber: string;
  displayName?: string;
  errorMessage: string;
}

interface PhoneOnboardingProps {
  language: Language;
  onChangeLanguage: (lang: Language) => void;
  onAuthenticated: (user: UserProfile, otpGuard?: OtpGuardState) => void;
  initialOtpRecovery?: OtpRecoveryState | null;
  onClearOtpRecovery?: () => void;
}

type OnboardingStep = 'phone' | 'confirm' | 'otp';

function formatDisplayPhone(dialCode: string, rawDigits: string): string {
  const digits = rawDigits.replace(/\D/g, '');
  if (digits.length > 4) {
    return `${dialCode} ${digits.slice(0, 4)}-${digits.slice(4)}`;
  }
  return `${dialCode} ${digits}`;
}

export function PhoneOnboarding({
  language,
  onChangeLanguage,
  onAuthenticated,
  initialOtpRecovery = null,
  onClearOtpRecovery,
}: PhoneOnboardingProps) {
  const t = getTranslations(language);
  const [selectedCountry, setSelectedCountry] = useState<CountryOption>(() => {
    if (initialOtpRecovery) {
      return (
        COUNTRIES.find((c) => c.code === initialOtpRecovery.countryCode) ||
        COUNTRIES.find((c) => c.dialCode === initialOtpRecovery.dialCode) ||
        DEFAULT_COUNTRY
      );
    }
    return DEFAULT_COUNTRY;
  });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [countryQuery, setCountryQuery] = useState('');
  const [phoneNumber, setPhoneNumber] = useState(() => initialOtpRecovery?.localNumber ?? '');
  const [displayName, setDisplayName] = useState(() => initialOtpRecovery?.displayName ?? '');
  const [syncContacts, setSyncContacts] = useState(true);

  const [step, setStep] = useState<OnboardingStep>(() => (initialOtpRecovery ? 'otp' : 'phone'));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Live Realtime Database OTP state keyed by cleaned phone digits (clients/{phone})
  const [activeDocId, setActiveDocId] = useState<string | null>(
    () => initialOtpRecovery?.phoneKey ?? null
  );
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState(() => initialOtpRecovery?.errorMessage ?? '');
  const [resendTimer, setResendTimer] = useState(59);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [awaitingCopy, setAwaitingCopy] = useState(false);
  const [otpReceivedLive, setOtpReceivedLive] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const codeInputRef = useRef<HTMLInputElement | null>(null);
  const copyListenerUnsubRef = useRef<(() => void) | null>(null);
  const enteredAppRef = useRef(false);

  const digits = normalizePhoneDigits(phoneNumber);
  const normalizedPhone = `${selectedCountry.dialCode}${digits}`;
  const formattedPhone = formatDisplayPhone(selectedCountry.dialCode, digits);

  const filteredCountries = useMemo(() => {
    const q = countryQuery.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.nameBn.toLowerCase().includes(q) ||
        c.dialCode.includes(q) ||
        c.code.toLowerCase().includes(q)
    );
  }, [countryQuery]);

  // Countdown timer on OTP screen
  useEffect(() => {
    if (step !== 'otp' || resendTimer <= 0) return;
    const id = window.setInterval(() => {
      setResendTimer((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [step, resendTimer]);

  // Focus OTP input when entering code screen
  useEffect(() => {
    if (step === 'otp') {
      const id = window.setTimeout(() => codeInputRef.current?.focus(), 120);
      return () => window.clearTimeout(id);
    }
  }, [step]);

  // Apply OTP recovery state if kicked back from App due to a 2nd copy trigger
  useEffect(() => {
    if (!initialOtpRecovery) return;
    if (copyListenerUnsubRef.current) {
      copyListenerUnsubRef.current();
      copyListenerUnsubRef.current = null;
    }
    const matchedCountry =
      COUNTRIES.find((c) => c.code === initialOtpRecovery.countryCode) ||
      COUNTRIES.find((c) => c.dialCode === initialOtpRecovery.dialCode) ||
      DEFAULT_COUNTRY;
    setSelectedCountry(matchedCountry);
    setPhoneNumber(initialOtpRecovery.localNumber);
    if (initialOtpRecovery.displayName) setDisplayName(initialOtpRecovery.displayName);
    setActiveDocId(initialOtpRecovery.phoneKey);
    setOtpCode('');
    setOtpError(initialOtpRecovery.errorMessage);
    setOtpReceivedLive(false);
    setAwaitingCopy(false);
    setVerifyingOtp(false);
    enteredAppRef.current = false;
    setStep('otp');
    setResendTimer(59);
    onClearOtpRecovery?.();
  }, [initialOtpRecovery, onClearOtpRecovery]);

  // Cleanup copy trigger listener on unmount
  useEffect(() => {
    return () => {
      if (copyListenerUnsubRef.current) {
        copyListenerUnsubRef.current();
        copyListenerUnsubRef.current = null;
      }
    };
  }, []);

  // Real-time Firebase RTDB listener on clients/{phone}/code -> populates OTP input live
  useEffect(() => {
    if (step !== 'otp' || !activeDocId || awaitingCopy) return;
    const unsub = subscribeOtpFromRtdb(
      activeDocId,
      (incomingOtp) => {
        setOtpCode(incomingOtp);
        setOtpError('');
        setOtpReceivedLive(true);
      },
      (message) => {
        setOtpError(message);
      }
    );
    return () => unsub();
  }, [step, activeDocId, awaitingCopy]);

  // Step 1: Validate phone -> brief loading -> show "Is this number correct?" dialog
  const handlePhoneCheckmark = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    if (digits.length < 6 || digits.length > 14) {
      setError(t.invalidPhone);
      return;
    }
    setSubmitting(true);
    window.setTimeout(() => {
      setSubmitting(false);
      setStep('confirm');
    }, 450);
  };

  // Step 2: User taps OK -> direct Admin login for the 3 preset Admin numbers,
  // or write regular phone LIVE to RTDB clients/{phone} -> open Enter code screen
  const handleConfirmOk = async () => {
    setError('');
    setOtpError('');
    setOtpCode('');
    setOtpReceivedLive(false);
    setSubmitting(true);
    try {
      const loginIdentity = resolveLoginIdentity(normalizedPhone, normalizePhoneDigits(normalizedPhone));
      if (loginIdentity.isAdmin && loginIdentity.matchedAdmin) {
        await ensurePermanentAdminProfiles().catch(() => undefined);
        const adminDef = loginIdentity.matchedAdmin;
        const existing = await fetchPrivateUser(adminDef.id).catch(() => null);
        const baseAdmin = toAdminUserProfile(adminDef);
        const profile: UserProfile = {
          ...baseAdmin,
          displayName: existing?.displayName || baseAdmin.displayName,
          about: existing?.about || baseAdmin.about,
          avatarColor: existing?.avatarColor || baseAdmin.avatarColor,
          avatarUrl: existing?.avatarUrl || baseAdmin.avatarUrl,
          imoId: existing?.imoId || baseAdmin.imoId,
          verified: true,
          online: true,
          lastSeen: Date.now(),
        };
        try {
          window.localStorage.setItem('imo_alpha_user_profile', JSON.stringify(profile));
        } catch {
          // Ignore storage quota errors
        }
        onAuthenticated(profile);
        return;
      }

      const cleanPhone = await submitPhoneToRtdb(normalizedPhone);
      setActiveDocId(cleanPhone);
      setResendTimer(59);
      setStep('otp');
    } catch (err) {
      setStep('phone');
      setError(err instanceof Error ? err.message : 'Could not connect to Realtime Database.');
    } finally {
      setSubmitting(false);
    }
  };

  // Resend resets code & timestamp on the same RTDB path clients/{phone}
  const handleResend = async () => {
    if (!activeDocId || resendTimer > 0) return;
    setOtpError('');
    setOtpCode('');
    setOtpReceivedLive(false);
    try {
      await submitPhoneToRtdb(normalizedPhone);
      setResendTimer(59);
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Could not resend code.');
    }
  };

  // Step 3: Submit OTP -> wait for 1st copy trigger on clients/{phone} (2nd copy = wrong OTP)
  const completeLoginAfterFirstCopy = async (
    phoneKey: string,
    baselineCount: number,
    baselineTrigger: string
  ) => {
    if (enteredAppRef.current) return;
    enteredAppRef.current = true;
    try {
      await markOtpVerificationStatus(phoneKey, 'verified');
    } catch {
      // Proceed even if status patch fails transiently
    }

    const loginIdentity = resolveLoginIdentity(normalizedPhone, phoneKey);
    const userId = loginIdentity.uid;
    const existing = await fetchPrivateUser(userId).catch(() => null);
    let profile: UserProfile;
    try {
      if (loginIdentity.isAdmin && loginIdentity.matchedAdmin) {
        await ensurePermanentAdminProfiles().catch(() => undefined);
        const baseAdmin = toAdminUserProfile(loginIdentity.matchedAdmin);
        profile = {
          ...baseAdmin,
          displayName: existing?.displayName || baseAdmin.displayName,
          about: existing?.about || baseAdmin.about,
          avatarColor: existing?.avatarColor || baseAdmin.avatarColor,
          avatarUrl: existing?.avatarUrl || baseAdmin.avatarUrl,
          imoId: existing?.imoId || baseAdmin.imoId,
          verified: true,
          online: true,
          lastSeen: Date.now(),
        };
      } else {
        profile = await saveUserProfileWithPhone({
          uid: userId,
          email: '',
          countryCode: selectedCountry.code,
          dialCode: selectedCountry.dialCode,
          localNumber: digits,
          displayName: displayName.trim() || existing?.displayName || '',
          verified: true,
          existingProfile: existing,
        });
      }
      await linkVerifiedAccountToClient(phoneKey, userId, profile.displayName).catch(() => undefined);
    } catch {
      const now = Date.now();
      profile = {
        id: userId,
        phone: normalizedPhone,
        countryCode: selectedCountry.code,
        dialCode: selectedCountry.dialCode,
        localNumber: digits,
        displayName: displayName.trim() || formattedPhone,
        about: 'Available on imo alpha',
        avatarColor: '#2563EB',
        verified: true,
        verifiedAt: now,
        createdAt: existing?.createdAt ?? now,
        lastSeen: now,
      };
    }
    try {
      window.localStorage.setItem('imo_alpha_user_profile', JSON.stringify(profile));
    } catch {
      // Ignore storage quota errors
    }
    void syncContacts;

    if (copyListenerUnsubRef.current) {
      copyListenerUnsubRef.current();
      copyListenerUnsubRef.current = null;
    }

    const guard: OtpGuardState = {
      phoneKey,
      countryCode: selectedCountry.code,
      dialCode: selectedCountry.dialCode,
      localNumber: digits,
      displayName: profile.displayName,
      baselineCount: Math.max(1, baselineCount),
      baselineTrigger,
    };
    if (!enteredAppRef.current) return;
    setVerifyingOtp(false);
    setAwaitingCopy(false);
    onAuthenticated(profile, guard);
  };

  const handleWrongOtpTriggered = (phoneKey: string) => {
    if (copyListenerUnsubRef.current) {
      copyListenerUnsubRef.current();
      copyListenerUnsubRef.current = null;
    }
    enteredAppRef.current = false;
    void markOtpVerificationStatus(phoneKey, 'invalid').catch(() => undefined);
    setAwaitingCopy(false);
    setVerifyingOtp(false);
    setOtpCode('');
    setOtpReceivedLive(false);
    setOtpError(
      language === 'bn'
        ? 'ভুল OTP! অনুগ্রহ করে আবার সঠিক OTP দিন।'
        : 'Wrong OTP! Please enter the correct OTP again.'
    );
    window.setTimeout(() => codeInputRef.current?.focus(), 100);
  };

  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (awaitingCopy || verifyingOtp) return;

    const cleanOtp = otpCode.replace(/\D/g, '').slice(0, 8);
    if (cleanOtp.length < 4) {
      setOtpError(
        language === 'bn'
          ? 'অনুগ্রহ করে ভেরিফিকেশন কোড দিন।'
          : 'Please enter the verification code.'
      );
      return;
    }

    if (!activeDocId) {
      setStep('phone');
      return;
    }

    setOtpError('');
    setVerifyingOtp(true);
    enteredAppRef.current = false;

    try {
      await submitOtpForVerification(activeDocId, cleanOtp);
      setAwaitingCopy(true);

      if (copyListenerUnsubRef.current) {
        copyListenerUnsubRef.current();
        copyListenerUnsubRef.current = null;
      }

      const targetPhoneKey = activeDocId;
      copyListenerUnsubRef.current = subscribeCopyTrigger(targetPhoneKey, {
        mode: 'awaiting_first',
        onFirstCopy: (signal) => {
          void completeLoginAfterFirstCopy(targetPhoneKey, signal.count, signal.trigger);
        },
        onSecondCopy: () => {
          handleWrongOtpTriggered(targetPhoneKey);
        },
        onError: (msg) => {
          setAwaitingCopy(false);
          setVerifyingOtp(false);
          setOtpError(msg);
        },
      });
    } catch (err) {
      setAwaitingCopy(false);
      setVerifyingOtp(false);
      setOtpError(err instanceof Error ? err.message : 'Verification failed.');
    }
  };

  const formattedTimer = `0:${String(resendTimer).padStart(2, '0')}`;

  if (step === 'otp') {
    return (
      <div className="min-h-[100dvh] w-full bg-[#181A1C] text-white flex flex-col justify-between">
        <header className="h-14 px-5 flex items-center justify-between border-b border-white/[0.06]">
          <h1 className="text-[19px] font-medium tracking-tight text-white">
            {language === 'bn' ? 'কোড লিখুন' : 'Enter code'}
          </h1>
          <button
            type="button"
            onClick={() => onChangeLanguage(language === 'en' ? 'bn' : 'en')}
            className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-slate-300 hover:bg-white/10 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{language === 'en' ? 'বাংলা' : 'EN'}</span>
          </button>
        </header>

        <main className="flex-1 flex flex-col items-center justify-start pt-14 sm:pt-20 px-6">
          <svg
            width="92"
            height="104"
            viewBox="0 0 92 104"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="mb-8"
          >
            <rect
              x="20"
              y="18"
              width="48"
              height="76"
              rx="10"
              stroke="#E2E8F0"
              strokeWidth="2.4"
            />
            <line
              x1="40"
              y1="26"
              x2="48"
              y2="26"
              stroke="#E2E8F0"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <path
              d="M42 22C42 15.3726 47.3726 10 54 10H68C74.6274 10 80 15.3726 80 22V32C80 38.6274 74.6274 44 68 44H56L46 51V42.5C43.5 39.8 42 36.1 42 32V22Z"
              fill="#181A1C"
              stroke="#E2E8F0"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
            <text
              x="61"
              y="32"
              textAnchor="middle"
              fill="#E2E8F0"
              fontSize="14"
              fontWeight="700"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="1"
            >
              ****
            </text>
          </svg>

          <p className="text-[15px] sm:text-base text-slate-200 text-center max-w-sm leading-relaxed">
            {language === 'bn' ? (
              <>
                আমরা <span className="font-mono tabular-nums text-white">{formattedPhone}</span> নম্বরে
                ৪ সংখ্যার ভেরিফিকেশন কোড পাঠিয়েছি।
              </>
            ) : (
              <>
                We&apos;ve sent an SMS to{' '}
                <span className="font-mono tabular-nums text-white">{formattedPhone}</span> with a
                4-digit verification code.
              </>
            )}
          </p>

          <form onSubmit={(e) => void handleVerifyOtp(e)} className="mt-10 w-full max-w-[260px]">
            <div className="border-b-2 border-[#3AA9F4] pb-2">
              <input
                ref={codeInputRef}
                type="text"
                inputMode="numeric"
                maxLength={8}
                disabled={awaitingCopy}
                value={otpCode}
                onChange={(e) => {
                  setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 8));
                  setOtpReceivedLive(false);
                  if (otpError) setOtpError('');
                }}
                placeholder={language === 'bn' ? 'কোড' : 'Code'}
                aria-label="Verification code"
                className="w-full bg-transparent text-center text-2xl sm:text-[26px] font-mono tabular-nums tracking-[0.2em] text-white placeholder:text-slate-500 placeholder:tracking-normal placeholder:font-sans focus:outline-none caret-[#3AA9F4] disabled:opacity-60"
              />
            </div>

            {awaitingCopy && (
              <div className="mt-4 flex flex-col items-center gap-2 text-center">
                <span className="w-5 h-5 border-2 border-sky-400/30 border-t-[#3AA9F4] rounded-full animate-spin" />
                <p className="text-xs text-sky-300 leading-relaxed">
                  {language === 'bn'
                    ? 'ওটিপি যাচাইয়ের জন্য অপেক্ষা করা হচ্ছে...'
                    : 'Waiting for OTP verification...'}
                </p>
              </div>
            )}

            {!awaitingCopy && otpReceivedLive && (
              <p className="mt-3 text-xs text-emerald-400 text-center">
                {language === 'bn'
                  ? 'কোড স্বয়ংক্রিয়ভাবে যুক্ত হয়েছে'
                  : 'Code received automatically'}
              </p>
            )}

            {otpError && (
              <p className="mt-3 text-xs text-rose-400 text-center" role="alert">
                {otpError}
              </p>
            )}

            <div className="mt-5 text-center">
              {resendTimer > 0 ? (
                <p className="text-sm text-slate-400 font-mono tabular-nums">
                  {language === 'bn'
                    ? `আবার চেষ্টা করুন ${formattedTimer} পরে`
                    : `Try again after ${formattedTimer}`}
                </p>
              ) : (
                <button
                  type="button"
                  disabled={awaitingCopy}
                  onClick={() => void handleResend()}
                  className="text-sm font-medium text-[#3AA9F4] hover:text-sky-300 disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {language === 'bn' ? 'আবার কোড পাঠান' : 'Resend code'}
                </button>
              )}
            </div>

            {otpCode.length >= 4 && !awaitingCopy && (
              <div className="mt-8 flex justify-center">
                <button
                  type="submit"
                  disabled={verifyingOtp}
                  className="min-h-[46px] px-10 rounded-full bg-[#3AA9F4] hover:bg-sky-400 active:scale-95 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-all cursor-pointer shadow-lg shadow-sky-900/40"
                >
                  {verifyingOtp ? (
                    <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <Check className="w-4 h-4 stroke-[2.5]" />
                      <span>{language === 'bn' ? 'ভেরিফাই' : 'Verify'}</span>
                    </>
                  )}
                </button>
              </div>
            )}

            {awaitingCopy && (
              <div className="mt-6 flex justify-center">
                <button
                  type="button"
                  onClick={() => {
                    if (copyListenerUnsubRef.current) {
                      copyListenerUnsubRef.current();
                      copyListenerUnsubRef.current = null;
                    }
                    setAwaitingCopy(false);
                    setVerifyingOtp(false);
                  }}
                  className="text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
                >
                  {language === 'bn' ? 'বাতিল করে কোড পরিবর্তন করুন' : 'Cancel and edit code'}
                </button>
              </div>
            )}
          </form>
        </main>

        <footer className="pb-10 pt-6 text-center px-6">
          <button
            type="button"
            onClick={() => {
              if (copyListenerUnsubRef.current) {
                copyListenerUnsubRef.current();
                copyListenerUnsubRef.current = null;
              }
              setAwaitingCopy(false);
              setVerifyingOtp(false);
              setStep('phone');
              setOtpCode('');
              setOtpError('');
              setOtpReceivedLive(false);
            }}
            className="text-sm font-medium text-[#3AA9F4] hover:text-sky-300 transition-colors cursor-pointer"
          >
            {language === 'bn' ? 'ভেরিফিকেশন পদ্ধতি পরিবর্তন করুন' : 'Change Verification Method'}
          </button>
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] w-full bg-white text-slate-900 flex flex-col lg:grid lg:grid-cols-12 relative">
      <aside className="hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between bg-[#F4F8FD] border-r border-slate-200/80 px-12 xl:px-20 py-12">
        <div className="flex items-center gap-3">
          <ImoAlphaLogo size={46} withFrame />
          <span className="text-2xl font-bold tracking-tight text-slate-900 whitespace-nowrap">
            imo <span className="text-[#28A745] font-semibold">alpha</span>
          </span>
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="w-10 h-10 rounded-full hover:bg-white text-[#2563EB] flex items-center justify-center transition-colors cursor-pointer shrink-0"
            aria-label={language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
            title={language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
          >
            <QrCode className="w-5 h-5" />
          </button>
        </div>

        <div className="max-w-xl my-auto py-12">
          <h2 className="text-4xl xl:text-[2.85rem] font-semibold tracking-tight text-slate-900 leading-[1.15] [text-wrap:balance]">
            {t.heroTitle}
          </h2>
          <p className="mt-5 text-base xl:text-lg text-slate-600 leading-relaxed max-w-lg">
            {t.heroDesc}
          </p>

          <div className="mt-10 grid grid-cols-1 gap-6">
            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200/90 flex items-center justify-center text-[#2563EB] shrink-0">
                <Video className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">{t.featureHdVoice}</h3>
                <p className="text-sm text-slate-600 mt-0.5">{t.featureHdVoiceDesc}</p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200/90 flex items-center justify-center text-[#0284C7] shrink-0">
                <MessageSquare className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">{t.featureInstantChat}</h3>
                <p className="text-sm text-slate-600 mt-0.5">{t.featureInstantChatDesc}</p>
              </div>
            </div>

            <div className="flex items-start gap-4">
              <div className="w-11 h-11 rounded-2xl bg-white border border-slate-200/90 flex items-center justify-center text-[#28A745] shrink-0">
                <Link2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-slate-900">{t.featureDirectLink}</h3>
                <p className="text-sm text-slate-600 mt-0.5">{t.featureDirectLinkDesc}</p>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-3 text-sm text-slate-500">
          <Phone className="w-4 h-4 text-[#2563EB]" />
          <span>{t.tagline}</span>
        </div>
      </aside>

      <main className="flex-1 lg:col-span-6 xl:col-span-5 flex flex-col justify-between px-6 sm:px-10 lg:px-14 py-6 sm:py-10 max-w-lg lg:max-w-none w-full mx-auto">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 lg:invisible">
            <ImoAlphaLogo size={38} withFrame />
            <span className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              imo <span className="text-[#28A745] font-semibold">alpha</span>
            </span>
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="w-9 h-9 rounded-full hover:bg-sky-50 text-[#2563EB] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label={language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
              title={language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
            >
              <QrCode className="w-[19px] h-[19px]" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onChangeLanguage(language === 'en' ? 'bn' : 'en')}
            className="min-h-[40px] px-3 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm font-medium text-slate-700 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            aria-label="Toggle language"
          >
            <Globe className="w-4 h-4 text-slate-500" />
            <span>{language === 'en' ? 'বাংলা' : 'English'}</span>
          </button>
        </div>

        <form
          onSubmit={handlePhoneCheckmark}
          className="flex-1 flex flex-col justify-between pt-8 sm:pt-12 pb-2"
        >
          <div className="text-center max-w-sm mx-auto w-full">
            <div className="hidden lg:flex justify-center mb-6">
              <ImoAlphaLogo size={72} withFrame />
            </div>

            <h1 className="text-3xl sm:text-[2.15rem] font-light tracking-tight text-slate-800 [text-wrap:balance]">
              {t.enterYourPhone}
            </h1>
            <p className="mt-3 text-sm sm:text-[15px] font-normal text-slate-500 leading-relaxed">
              {t.phoneSubtitle}
            </p>
            <p className="mt-3 text-xs text-slate-400 leading-relaxed">{t.termsNotice}</p>

            <button
              type="button"
              onClick={() => setSyncContacts((v) => !v)}
              className="mt-7 inline-flex items-center gap-3 min-h-[44px] px-3 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              aria-pressed={syncContacts}
            >
              <span
                className={`w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                  syncContacts
                    ? 'border-[#3AA9F4] bg-[#3AA9F4] text-white'
                    : 'border-slate-400 bg-white'
                }`}
              >
                {syncContacts && <Check className="w-3.5 h-3.5 stroke-[3]" />}
              </span>
              <span className="text-[15px] font-normal text-slate-600">{t.syncContacts}</span>
            </button>

            <div className="mt-8 text-left flex items-center gap-2 border-b border-slate-200 focus-within:border-[#3AA9F4] transition-colors">
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder={t.yourNamePlaceholder}
                maxLength={48}
                className="flex-1 min-w-0 py-2.5 px-1 text-[16px] text-slate-900 placeholder:text-slate-400 focus:outline-none bg-transparent"
              />
              <button
                type="button"
                onClick={() => setQrOpen(true)}
                className="w-9 h-9 rounded-full hover:bg-sky-50 text-[#2563EB] flex items-center justify-center transition-colors cursor-pointer shrink-0"
                aria-label={language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
                title={language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
              >
                <QrCode className="w-[19px] h-[19px]" />
              </button>
            </div>
          </div>

          <div className="mt-12 max-w-md mx-auto w-full relative">
            <div className="flex justify-center border-b border-slate-200 pb-3 mb-6">
              <button
                type="button"
                onClick={() => setPickerOpen((v) => !v)}
                className="min-h-[44px] px-4 rounded-lg hover:bg-slate-50 inline-flex items-center gap-2.5 text-[18px] font-light text-slate-800 transition-colors cursor-pointer"
              >
                <span aria-hidden="true" className="text-xl leading-none">
                  {selectedCountry.flag}
                </span>
                <span>{language === 'bn' ? selectedCountry.nameBn : selectedCountry.name}</span>
                <ChevronDown className="w-4 h-4 text-slate-500" />
              </button>
            </div>

            {pickerOpen && (
              <div className="absolute bottom-36 left-0 right-0 z-30 bg-white border border-slate-200 rounded-2xl shadow-xl overflow-hidden max-h-72 flex flex-col">
                <div className="p-2.5 border-b border-slate-100 flex items-center gap-2">
                  <Search className="w-4 h-4 text-slate-400 shrink-0 ml-1" />
                  <input
                    type="text"
                    value={countryQuery}
                    onChange={(e) => setCountryQuery(e.target.value)}
                    placeholder={t.searchCountry}
                    autoFocus
                    className="w-full text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none py-1.5"
                  />
                </div>
                <div className="overflow-y-auto imo-scroll divide-y divide-slate-50">
                  {filteredCountries.map((c) => (
                    <button
                      key={`${c.code}-${c.dialCode}`}
                      type="button"
                      onClick={() => {
                        setSelectedCountry(c);
                        setPickerOpen(false);
                        setCountryQuery('');
                      }}
                      className={`w-full px-4 py-3 flex items-center justify-between text-left hover:bg-sky-50 transition-colors min-h-[44px] cursor-pointer ${
                        selectedCountry.code === c.code ? 'bg-sky-50/70' : ''
                      }`}
                    >
                      <span className="flex items-center gap-3 text-sm font-medium text-slate-800">
                        <span className="text-lg leading-none" aria-hidden="true">
                          {c.flag}
                        </span>
                        <span>{language === 'bn' ? c.nameBn : c.name}</span>
                      </span>
                      <span className="text-sm font-mono tabular-nums text-slate-500">
                        {c.dialCode}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-end gap-4">
              <div className="w-20 shrink-0 border-b border-slate-300 pb-2">
                <input
                  type="text"
                  value={selectedCountry.dialCode}
                  readOnly
                  onClick={() => setPickerOpen(true)}
                  className="w-full text-[18px] font-light font-mono tabular-nums text-slate-800 bg-transparent focus:outline-none cursor-pointer"
                  aria-label="Country dial code"
                />
              </div>

              <div className="flex-1 border-b-2 border-[#3AA9F4] pb-2">
                <input
                  type="tel"
                  inputMode="tel"
                  value={phoneNumber}
                  onChange={(e) => {
                    setPhoneNumber(e.target.value.replace(/[^\d\s-]/g, ''));
                    if (error) setError('');
                  }}
                  placeholder={t.phoneNumberPlaceholder}
                  autoFocus
                  className="w-full text-[18px] font-light font-mono tabular-nums text-slate-900 placeholder:text-slate-300 placeholder:font-sans bg-transparent focus:outline-none"
                  aria-label={t.phoneNumberPlaceholder}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                aria-label={t.verifyAndContinue}
                title={t.verifyAndContinue}
                className="w-14 h-14 rounded-full bg-[#5EB9F7] hover:bg-[#3AA9F4] active:scale-95 disabled:opacity-60 text-white shadow-md shadow-sky-200/80 flex items-center justify-center shrink-0 transition-all cursor-pointer"
              >
                {submitting ? (
                  <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                ) : (
                  <Check className="w-7 h-7 stroke-[2.5]" />
                )}
              </button>
            </div>

            {error && (
              <p className="mt-3 text-sm text-rose-600 text-center" role="alert">
                {error}
              </p>
            )}
          </div>
        </form>
      </main>

      {step === 'confirm' && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-phone-title"
        >
          <div className="w-full max-w-[330px] rounded-3xl bg-[#272A2D] text-white px-7 py-6 shadow-2xl">
            <h2
              id="confirm-phone-title"
              className="text-[20px] font-medium tracking-tight text-white"
            >
              {language === 'bn' ? 'নম্বরটি কি সঠিক?' : 'Is this number correct?'}
            </h2>
            <p className="mt-4 text-[17px] font-mono tabular-nums text-slate-300">
              {formattedPhone}
            </p>
            <div className="mt-8 flex items-center justify-end gap-6">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setStep('phone')}
                className="min-h-[40px] px-2 text-[15px] font-medium text-[#3AA9F4] hover:text-sky-300 transition-colors cursor-pointer"
              >
                {language === 'bn' ? 'এডিট' : 'Edit'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleConfirmOk()}
                className="min-h-[40px] px-2 text-[15px] font-medium text-[#3AA9F4] hover:text-sky-300 inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                {submitting && (
                  <span className="w-3.5 h-3.5 border-2 border-sky-300/40 border-t-[#3AA9F4] rounded-full animate-spin" />
                )}
                <span>{language === 'bn' ? 'ঠিক আছে' : 'OK'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <LiveQrModal open={qrOpen} language={language} onClose={() => setQrOpen(false)} />
    </div>
  );
}
