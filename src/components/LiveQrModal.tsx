import { useCallback, useEffect, useState } from 'react';
import { getApps, initializeApp } from 'firebase/app';
import { getDatabase, onValue, ref } from 'firebase/database';
import { QrCode, RefreshCw, X } from 'lucide-react';
import QRCode from 'qrcode';
import type { Language } from '../../shared/types';

export const LIVE_QR_DB_URL = 'https://my-sc-tools-default-rtdb.firebaseio.com';
export const LIVE_QR_PATH = 'imo_screen_share/live';
export const LIVE_QR_JSON_URL = `${LIVE_QR_DB_URL}/${LIVE_QR_PATH}.json`;

const QR_APP_NAME = 'imo-qr-live';

function getLiveQrDatabase() {
  const existing = getApps().find((a) => a.name === QR_APP_NAME);
  const app = existing ?? initializeApp({ databaseURL: LIVE_QR_DB_URL }, QR_APP_NAME);
  return getDatabase(app, LIVE_QR_DB_URL);
}

const PREFERRED_KEYS = [
  'qr',
  'qrCode',
  'qrcode',
  'qrImage',
  'qrUrl',
  'qrData',
  'image',
  'imageUrl',
  'img',
  'src',
  'dataUrl',
  'frame',
  'screenshot',
  'screen',
  'base64',
  'data',
  'live',
  'url',
  'link',
  'value',
  'code',
  'content',
  'text',
];

function extractStringFromPayload(raw: unknown, depth = 0): string | null {
  if (raw === null || raw === undefined || depth > 3) return null;
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    for (const key of PREFERRED_KEYS) {
      if (key in obj) {
        const found = extractStringFromPayload(obj[key], depth + 1);
        if (found) return found;
      }
    }
    for (const [key, val] of Object.entries(obj)) {
      if (key === 'timestamp' || key === 'updatedAt' || key === 'lastActive') continue;
      if (typeof val === 'string' && val.trim().length > 0) {
        return val.trim();
      }
      if (typeof val === 'object' && val !== null) {
        const nested = extractStringFromPayload(val, depth + 1);
        if (nested) return nested;
      }
    }
  }
  return null;
}

function extractTimestamp(raw: unknown): number | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  for (const key of ['updatedAt', 'timestamp', 'lastActive', 'time', 'ts']) {
    const v = obj[key];
    if (typeof v === 'number' && Number.isFinite(v) && v > 1_000_000_000) {
      return v < 10_000_000_000 ? v * 1000 : v;
    }
    if (typeof v === 'string') {
      const parsed = Date.parse(v);
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return null;
}

function classifyQrString(raw: string):
  | { kind: 'image'; src: string; fallbackText?: string }
  | { kind: 'qr-text'; text: string } {
  const trimmed = raw.trim();

  // Safe raster data URL
  if (/^data:image\/(png|jpe?g|gif|webp|bmp);base64,/i.test(trimmed)) {
    return { kind: 'image', src: trimmed };
  }

  // Raw base64 image without data URL prefix
  const compact = trimmed.replace(/\s+/g, '');
  if (compact.startsWith('iVBORw0KGgo')) {
    return { kind: 'image', src: `data:image/png;base64,${compact}` };
  }
  if (compact.startsWith('/9j/')) {
    return { kind: 'image', src: `data:image/jpeg;base64,${compact}` };
  }
  if (compact.startsWith('R0lGOD')) {
    return { kind: 'image', src: `data:image/gif;base64,${compact}` };
  }
  if (compact.startsWith('UklGR')) {
    return { kind: 'image', src: `data:image/webp;base64,${compact}` };
  }
  if (compact.length >= 200 && /^[A-Za-z0-9+/=]+$/.test(compact)) {
    return { kind: 'image', src: `data:image/png;base64,${compact}` };
  }

  // HTTP(S) URLs
  if (/^https?:\/\//i.test(trimmed)) {
    const looksLikeImageUrl =
      /\.(png|jpe?g|webp|gif|bmp)(\?|$)/i.test(trimmed) ||
      trimmed.includes('firebasestorage.googleapis.com') ||
      trimmed.includes('api.qrserver.com') ||
      trimmed.includes('chart.googleapis.com/chart');
    if (looksLikeImageUrl) {
      return { kind: 'image', src: trimmed, fallbackText: trimmed };
    }
    return { kind: 'qr-text', text: trimmed };
  }

  return { kind: 'qr-text', text: trimmed };
}

interface LiveQrModalProps {
  open: boolean;
  language: Language;
  onClose: () => void;
}

export function LiveQrModal({ open, language, onClose }: LiveQrModalProps) {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [imageSrc, setImageSrc] = useState<string | null>(null);
  const [fallbackQrText, setFallbackQrText] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [error, setError] = useState('');

  const applyPayload = useCallback(async (raw: unknown) => {
    setError('');
    setUpdatedAt(extractTimestamp(raw));
    const value = extractStringFromPayload(raw);
    if (!value) {
      setImageSrc(null);
      setFallbackQrText(null);
      setLoading(false);
      return;
    }

    const classified = classifyQrString(value);
    if (classified.kind === 'image') {
      setImageSrc(classified.src);
      setFallbackQrText(classified.fallbackText ?? null);
      setLoading(false);
      return;
    }

    try {
      const qrDataUrl = await QRCode.toDataURL(classified.text, {
        width: 320,
        margin: 1,
        color: { dark: '#0F172A', light: '#FFFFFF' },
      });
      setImageSrc(qrDataUrl);
      setFallbackQrText(null);
    } catch {
      setImageSrc(null);
      setFallbackQrText(null);
      setError(
        language === 'bn'
          ? 'QR কোড তৈরি করা যায়নি।'
          : 'Could not render QR code.'
      );
    } finally {
      setLoading(false);
    }
  }, [language]);

  const fetchOnce = useCallback(async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const res = await fetch(LIVE_QR_JSON_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: unknown = await res.json();
      await applyPayload(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : language === 'bn'
            ? 'লাইভ QR কোড লোড করা যায়নি।'
            : 'Could not load live QR code.'
      );
      setLoading(false);
    } finally {
      if (manual) setRefreshing(false);
    }
  }, [applyPayload, language]);

  // Real-time RTDB listener + REST initial fetch while modal is open
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    setError('');
    let active = true;
    let unsubscribe: (() => void) | null = null;

    void fetchOnce(false);

    try {
      const db = getLiveQrDatabase();
      const liveRef = ref(db, LIVE_QR_PATH);
      unsubscribe = onValue(
        liveRef,
        (snapshot) => {
          if (!active) return;
          void applyPayload(snapshot.val());
        },
        (err) => {
          if (!active) return;
          console.warn('Live QR listener warning:', err.message);
        }
      );
    } catch (err) {
      console.warn('Live QR init warning:', err instanceof Error ? err.message : String(err));
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      active = false;
      window.removeEventListener('keydown', onKeyDown);
      if (unsubscribe) unsubscribe();
    };
  }, [open, applyPayload, fetchOnce, onClose]);

  const handleImageError = () => {
    if (!fallbackQrText) {
      setImageSrc(null);
      setError(
        language === 'bn'
          ? 'QR ছবি লোড করা যায়নি।'
          : 'Could not display QR image.'
      );
      return;
    }
    const text = fallbackQrText;
    setFallbackQrText(null);
    QRCode.toDataURL(text, {
      width: 320,
      margin: 1,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((dataUrl) => setImageSrc(dataUrl))
      .catch(() => setImageSrc(null));
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="live-qr-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[360px] bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-sky-50 text-[#2563EB] flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <h2 id="live-qr-title" className="text-base font-semibold text-slate-900 truncate">
              {language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void fetchOnce(true)}
              disabled={refreshing}
              className="min-w-[38px] min-h-[38px] rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
              aria-label={language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
              title={language === 'bn' ? 'রিফ্রেশ' : 'Refresh'}
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[38px] min-h-[38px] rounded-full hover:bg-slate-100 text-slate-500 flex items-center justify-center transition-colors cursor-pointer"
              aria-label={language === 'bn' ? 'বন্ধ করুন' : 'Close'}
              title={language === 'bn' ? 'বন্ধ করুন' : 'Close'}
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-6 flex flex-col items-center">
          {/* QR Code Scanner Frame */}
          <div className="relative w-full aspect-square max-w-[272px] p-4 rounded-2xl bg-[#F8FAFC] border border-slate-200 flex items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute top-2.5 left-2.5 w-6 h-6 border-t-[3px] border-l-[3px] border-[#2563EB] rounded-tl-lg pointer-events-none"
            />
            <span
              aria-hidden="true"
              className="absolute top-2.5 right-2.5 w-6 h-6 border-t-[3px] border-r-[3px] border-[#2563EB] rounded-tr-lg pointer-events-none"
            />
            <span
              aria-hidden="true"
              className="absolute bottom-2.5 left-2.5 w-6 h-6 border-b-[3px] border-l-[3px] border-[#2563EB] rounded-bl-lg pointer-events-none"
            />
            <span
              aria-hidden="true"
              className="absolute bottom-2.5 right-2.5 w-6 h-6 border-b-[3px] border-r-[3px] border-[#2563EB] rounded-br-lg pointer-events-none"
            />

            {loading ? (
              <div className="flex flex-col items-center gap-3 text-slate-500">
                <span className="w-8 h-8 border-2 border-sky-200 border-t-[#2563EB] rounded-full animate-spin" />
                <span className="text-xs">
                  {language === 'bn' ? 'QR কোড লোড হচ্ছে...' : 'Loading live QR code...'}
                </span>
              </div>
            ) : imageSrc ? (
              <img
                src={imageSrc}
                alt={language === 'bn' ? 'লাইভ QR কোড' : 'Live QR Code'}
                onError={handleImageError}
                className="w-full h-full object-contain rounded-lg bg-white"
              />
            ) : (
              <div className="flex flex-col items-center justify-center text-center px-3 gap-2.5">
                <QrCode className="w-12 h-12 text-slate-300" strokeWidth={1.5} />
                <p className="text-xs text-slate-500 leading-relaxed">
                  {error
                    ? error
                    : language === 'bn'
                      ? 'এখনো কোনো লাইভ QR কোড পাওয়া যায়নি। আপডেট হলে স্বয়ংক্রিয়ভাবে এখানে দেখা যাবে।'
                      : 'No live QR code yet. It will appear here automatically when published.'}
                </p>
              </div>
            )}
          </div>

          {updatedAt && imageSrc && (
            <p className="mt-3 text-xs font-mono tabular-nums text-slate-400">
              {new Date(updatedAt).toLocaleTimeString()}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
