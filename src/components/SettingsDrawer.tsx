import { useState } from 'react';
import { Check, Globe, LogOut, QrCode, Volume2, VolumeX, X } from 'lucide-react';
import type { Language, UserProfile } from '../../shared/types';
import { saveUserProfileWithPhone } from '../lib/firestoreStore';
import { getTranslations } from '../lib/i18n';
import { Avatar } from './Avatar';
import { LiveQrModal } from './LiveQrModal';

const COLORS = [
  '#2563EB',
  '#0284C7',
  '#0D9488',
  '#16A34A',
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
];

interface SettingsDrawerProps {
  me: UserProfile;
  language: Language;
  soundEnabled: boolean;
  onChangeLanguage: (lang: Language) => void;
  onToggleSound: () => void;
  onProfileUpdated: (user: UserProfile) => void;
  onSignOut: () => void;
  onClose?: () => void;
  isModal?: boolean;
}

export function SettingsDrawer({
  me,
  language,
  soundEnabled,
  onChangeLanguage,
  onToggleSound,
  onProfileUpdated,
  onSignOut,
  onClose,
  isModal = false,
}: SettingsDrawerProps) {
  const t = getTranslations(language);
  const [displayName, setDisplayName] = useState(me.displayName);
  const [about, setAbout] = useState(me.about);
  const [avatarColor, setAvatarColor] = useState(me.avatarColor);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      const updated = await saveUserProfileWithPhone({
        uid: me.id,
        email: '',
        countryCode: me.countryCode,
        dialCode: me.dialCode,
        localNumber: me.localNumber,
        displayName: displayName.trim(),
        about: about.trim(),
        avatarColor,
        existingProfile: me,
      });
      onProfileUpdated(updated);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } finally {
      setSaving(false);
    }
  };

  const content = (
    <div className="flex flex-col h-full bg-white">
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
        <h2 className="text-base font-semibold text-slate-900">{t.settingsTitle}</h2>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
            aria-label={t.close}
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto imo-scroll p-5 space-y-6">
        <div className="flex flex-col items-center text-center">
          <Avatar name={displayName || me.displayName} color={avatarColor} size="xl" online />
          <div className="mt-3 flex items-center justify-center gap-1.5">
            <span className="text-base font-semibold text-slate-900 truncate max-w-[200px]">
              {displayName || me.displayName}
            </span>
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="w-8 h-8 rounded-full hover:bg-sky-50 text-[#2563EB] flex items-center justify-center transition-colors cursor-pointer shrink-0"
              aria-label={language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
              title={language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
            >
              <QrCode className="w-[18px] h-[18px]" />
            </button>
          </div>
          <p className="mt-0.5 text-sm font-mono tabular-nums text-slate-500">{me.phone}</p>
          <div className="mt-3 flex items-center gap-2">
            {COLORS.map((hex) => (
              <button
                key={hex}
                type="button"
                onClick={() => setAvatarColor(hex)}
                aria-label={`Color ${hex}`}
                className={`w-7 h-7 rounded-full flex items-center justify-center transition-transform cursor-pointer ${
                  avatarColor === hex ? 'scale-110 ring-2 ring-offset-2 ring-slate-400' : ''
                }`}
                style={{ backgroundColor: hex }}
              >
                {avatarColor === hex && <Check className="w-3.5 h-3.5 text-white stroke-[3]" />}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              {t.displayName}
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={48}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 focus:border-[#2563EB] focus:outline-none text-sm text-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1.5">
              {t.aboutStatus}
            </label>
            <input
              type="text"
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              maxLength={140}
              className="w-full h-11 px-3.5 rounded-xl border border-slate-200 focus:border-[#2563EB] focus:outline-none text-sm text-slate-900"
            />
          </div>

          <button
            type="submit"
            disabled={saving || !displayName.trim()}
            className="w-full min-h-[44px] rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            {savedNotice ? (
              <>
                <Check className="w-4 h-4" />
                <span>{t.saved}</span>
              </>
            ) : (
              <span>{t.saveChanges}</span>
            )}
          </button>
        </form>

        <div className="pt-4 border-t border-slate-100 space-y-3">
          <div className="flex items-center justify-between py-2">
            <span className="inline-flex items-center gap-2.5 text-sm text-slate-700">
              <Globe className="w-4 h-4 text-slate-400" />
              <span>{t.languageLabel}</span>
            </span>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => onChangeLanguage('en')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  language === 'en' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                EN
              </button>
              <button
                type="button"
                onClick={() => onChangeLanguage('bn')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  language === 'bn' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                বাংলা
              </button>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleSound}
            className="w-full min-h-[44px] px-2 rounded-xl hover:bg-slate-50 flex items-center justify-between text-sm text-slate-700 cursor-pointer"
          >
            <span className="inline-flex items-center gap-2.5">
              {soundEnabled ? (
                <Volume2 className="w-4 h-4 text-[#2563EB]" />
              ) : (
                <VolumeX className="w-4 h-4 text-slate-400" />
              )}
              <span>{t.ringtoneSound}</span>
            </span>
            <span
              className={`w-10 h-6 rounded-full p-0.5 transition-colors flex items-center ${
                soundEnabled ? 'bg-[#2563EB] justify-end' : 'bg-slate-300 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-sm" />
            </span>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[44px] px-3 rounded-xl border border-rose-200 bg-rose-50/50 hover:bg-rose-50 text-sm font-medium text-rose-600 inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>{t.signOut}</span>
          </button>
        </div>
      </div>
    </div>
  );

  if (!isModal) {
    return (
      <>
        {content}
        <LiveQrModal open={qrOpen} language={language} onClose={() => setQrOpen(false)} />
      </>
    );
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
        onClick={onClose}
      >
        <div
          className="w-full sm:max-w-md max-h-[90dvh] rounded-t-3xl sm:rounded-2xl overflow-hidden shadow-2xl border border-slate-200"
          onClick={(e) => e.stopPropagation()}
        >
          {content}
        </div>
      </div>
      <LiveQrModal open={qrOpen} language={language} onClose={() => setQrOpen(false)} />
    </>
  );
}
