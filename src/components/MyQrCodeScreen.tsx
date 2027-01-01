import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowLeft,
  ChevronRight,
  Clock,
  Download,
  Forward,
  Link2,
  RotateCw,
  ScanLine,
} from 'lucide-react';
import type { Language, UserProfile } from '../../shared/types';
import { saveUserQrToken } from '../lib/firestoreStore';
import { Avatar } from './Avatar';

interface MyQrCodeScreenProps {
  open: boolean;
  me: UserProfile;
  language: Language;
  dark?: boolean;
  isDemoPreview?: boolean;
  onClose: () => void;
  onOpenLiveQr: () => void;
  onNotify: (message: string) => void;
}

function makeQrToken(prefix: string): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return `${prefix}_${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function MyQrCodeScreen({
  open,
  me,
  language,
  dark = false,
  isDemoPreview = false,
  onClose,
  onOpenLiveQr,
  onNotify,
}: MyQrCodeScreenProps) {
  const bn = language === 'bn';
  const [permanentToken, setPermanentToken] = useState<string>(() => `p_${me.id.slice(0, 8)}`);
  const [tempMode, setTempMode] = useState(false);
  const [tempToken, setTempToken] = useState('');
  const [tempExpiresAt, setTempExpiresAt] = useState<number>(0);
  const [remainingSec, setRemainingSec] = useState(0);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const activeToken = tempMode && tempToken ? tempToken : permanentToken;
  const qrLink = `${window.location.origin}/?call=${encodeURIComponent(me.phone)}&qr=${encodeURIComponent(activeToken)}`;

  useEffect(() => {
    if (!open) return;
    let active = true;
    QRCode.toDataURL(qrLink, {
      width: 520,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#0B0F19', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [open, qrLink]);

  useEffect(() => {
    if (!open || !tempMode || !tempExpiresAt) return;
    const tick = () => {
      const diff = Math.max(0, Math.floor((tempExpiresAt - Date.now()) / 1000));
      setRemainingSec(diff);
      if (diff === 0) {
        setTempMode(false);
        setTempToken('');
        setTempExpiresAt(0);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [open, tempMode, tempExpiresAt]);

  if (!open) return null;

  const handleReset = async () => {
    const next = makeQrToken(tempMode ? 'tmp' : 'perm');
    if (tempMode) {
      const expires = Date.now() + 5 * 60 * 1000;
      setTempToken(next);
      setTempExpiresAt(expires);
      if (!isDemoPreview) {
        await saveUserQrToken(me.id, next, expires).catch(() => {});
      }
    } else {
      setPermanentToken(next);
      if (!isDemoPreview) {
        await saveUserQrToken(me.id, next).catch(() => {});
      }
    }
    onNotify(bn ? 'নতুন QR কোড তৈরি হয়েছে' : 'QR code reset successfully');
  };

  const handleToggleTemp = async () => {
    if (tempMode) {
      setTempMode(false);
      setTempToken('');
      setTempExpiresAt(0);
      return;
    }
    const next = makeQrToken('tmp');
    const expires = Date.now() + 5 * 60 * 1000;
    setTempToken(next);
    setTempExpiresAt(expires);
    setTempMode(true);
    if (!isDemoPreview) {
      await saveUserQrToken(me.id, next, expires).catch(() => {});
    }
    onNotify(bn ? '৫ মিনিটের অস্থায়ী QR কোড চালু হয়েছে' : 'Temporary 5-minute QR activated');
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(qrLink);
      onNotify(bn ? 'QR লিংক কপি হয়েছে' : 'QR link copied');
    } catch {
      onNotify(bn ? 'কপি করা যায়নি' : 'Copy failed');
    }
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${me.displayName} — imo alpha`,
          text: bn ? 'imo-তে আমাকে যোগ করতে স্ক্যান বা ওপেন করুন:' : 'Add me on imo alpha:',
          url: qrLink,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopy();
  };

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `imo-qr-${me.id.slice(0, 8)}.png`;
    a.click();
    onNotify(bn ? 'QR কোড ডাউনলোড হয়েছে' : 'QR code downloaded');
  };

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');

  return (
    <div
      className={`fixed inset-0 z-[65] flex flex-col ${
        dark ? 'bg-[#12161A] text-white' : 'bg-[#F5F7FA] text-slate-900'
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={bn ? 'আমার QR কোড' : 'My QR code'}
    >
      {/* Top Bar */}
      <header
        className={`shrink-0 h-[56px] px-2 flex items-center justify-between pt-safe ${
          dark ? 'bg-[#12161A]' : 'bg-[#F5F7FA]'
        }`}
      >
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onClose}
            aria-label={bn ? 'ফিরে যান' : 'Back'}
            className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
              dark ? 'hover:bg-white/10' : 'hover:bg-slate-200/70'
            }`}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h2 className="text-[18px] font-semibold">{bn ? 'আমার QR কোড' : 'My QR code'}</h2>
        </div>

        <button
          type="button"
          onClick={onOpenLiveQr}
          aria-label={bn ? 'লাইভ QR / স্ক্যান' : 'Scan / Live QR'}
          title={bn ? 'লাইভ QR / স্ক্যান' : 'Scan / Live QR'}
          className={`w-10 h-10 rounded-full flex items-center justify-center cursor-pointer ${
            dark ? 'hover:bg-white/10' : 'hover:bg-slate-200/70'
          }`}
        >
          <ScanLine className="w-5 h-5" />
        </button>
      </header>

      {/* Center Card */}
      <main className="flex-1 flex flex-col items-center justify-center px-6 pb-4 overflow-y-auto">
        <div className="w-full max-w-[330px] space-y-3.5">
          <div
            className={`relative rounded-3xl p-6 shadow-sm border overflow-hidden ${
              dark ? 'bg-[#1A2026] border-slate-800' : 'bg-white border-slate-100'
            }`}
          >
            {/* Subtle imo watermark bubble */}
            <div
              aria-hidden="true"
              className={`absolute -top-3 -right-4 w-28 h-28 rounded-full border-[10px] flex items-center justify-center font-extrabold text-3xl tracking-tight select-none pointer-events-none ${
                dark ? 'border-white/[0.04] text-white/[0.04]' : 'border-slate-900/[0.04] text-slate-900/[0.04]'
              }`}
            >
              imo
            </div>

            <div className="relative flex items-center gap-3.5 mb-6">
              <Avatar
                name={me.displayName}
                color={me.avatarColor}
                imageUrl={me.avatarUrl}
                size="md"
              />
              <div className="min-w-0">
                <p className="text-[17px] font-semibold truncate">{me.displayName}</p>
                {tempMode && (
                  <p className="text-[11.5px] font-mono text-[#1E96FC] font-semibold">
                    {bn ? `মেয়াদ: ${mm}:${ss}` : `Expires in ${mm}:${ss}`}
                  </p>
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl p-3 flex items-center justify-center aspect-square max-w-[248px] mx-auto">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={bn ? 'আমার QR কোড' : 'My QR code'}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-8 h-8 border-2 border-sky-200 border-t-[#1E96FC] rounded-full animate-spin" />
              )}
            </div>

            <p className={`mt-5 text-center text-[12.5px] ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
              {bn
                ? 'imo-তে আমাকে যোগ করতে QR কোড স্ক্যান করুন'
                : 'Scan the QR code to add me on imo'}
            </p>
          </div>

          {/* Temporary QR Code Row */}
          <button
            type="button"
            onClick={() => void handleToggleTemp()}
            className={`w-full rounded-2xl px-4 py-4 flex items-center gap-3.5 border shadow-xs cursor-pointer transition-colors ${
              dark
                ? 'bg-[#1A2026] border-slate-800 hover:bg-white/5'
                : 'bg-white border-slate-100 hover:bg-slate-50'
            }`}
          >
            <Clock className={`w-5 h-5 shrink-0 ${tempMode ? 'text-emerald-500' : 'text-[#1E96FC]'}`} />
            <span className="flex-1 text-left text-[15px] font-medium">
              {tempMode
                ? bn
                  ? 'স্থায়ী QR কোডে ফিরুন'
                  : 'Back to Permanent QR'
                : bn
                  ? 'অস্থায়ী QR কোড'
                  : 'Temporary QR Code'}
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
          </button>
        </div>
      </main>

      {/* Bottom 4 Circular Action Buttons */}
      <footer className="shrink-0 px-6 pb-8 pt-2 pb-safe">
        <div className="max-w-[340px] mx-auto grid grid-cols-4 gap-3 text-center">
          {(
            [
              { label: bn ? 'রিসেট' : 'Reset', icon: RotateCw, onClick: () => void handleReset() },
              { label: bn ? 'কপি লিংক' : 'Copy Link', icon: Link2, onClick: () => void handleCopy() },
              { label: bn ? 'শেয়ার' : 'Share', icon: Forward, onClick: () => void handleShare() },
              { label: bn ? 'ডাউনলোড' : 'Download', icon: Download, onClick: handleDownload },
            ] as const
          ).map(({ label, icon: Icon, onClick }) => (
            <button
              key={label}
              type="button"
              onClick={onClick}
              className="flex flex-col items-center gap-1.5 cursor-pointer group"
            >
              <span
                className={`w-12 h-12 rounded-full border flex items-center justify-center transition-transform group-active:scale-95 ${
                  dark
                    ? 'border-slate-700 bg-[#1A2026] text-slate-100 hover:bg-white/10'
                    : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={1.75} />
              </span>
              <span className={`text-[11px] font-medium ${dark ? 'text-slate-400' : 'text-slate-500'}`}>
                {label}
              </span>
            </button>
          ))}
        </div>
      </footer>
    </div>
  );
}
