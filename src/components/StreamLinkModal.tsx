import { useState, type FormEvent } from 'react';
import { Link2, X } from 'lucide-react';
import type { Language } from '../../shared/types';
import {
  getFileBadgeLabel,
  inferFileNameFromUrl,
  normalizeStreamUrl,
  resolveMimeType,
} from '../lib/mediaDownload';
import { classifyFileKind, type DeviceMessageKind } from '../lib/screenShereRules';

interface StreamLinkModalProps {
  language?: Language;
  onClose: () => void;
  onSubmit: (payload: {
    streamUrl: string;
    fileName: string;
    mimeType: string;
    kind: DeviceMessageKind;
    caption?: string;
  }) => Promise<void>;
}

export function StreamLinkModal({
  language = 'bn',
  onClose,
  onSubmit,
}: StreamLinkModalProps) {
  const bn = language === 'bn';
  const [urlInput, setUrlInput] = useState('');
  const [nameInput, setNameInput] = useState('');
  const [kindOverride, setKindOverride] = useState<'auto' | Exclude<DeviceMessageKind, 'text'>>('auto');
  const [captionInput, setCaptionInput] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const normalized = normalizeStreamUrl(urlInput);
  const autoName = normalized ? inferFileNameFromUrl(normalized) : '';
  const finalName = nameInput.trim() || autoName || 'stream-file';
  const inferredMime = resolveMimeType(finalName);
  const autoKind = classifyFileKind(finalName, inferredMime);
  const finalKind: Exclude<DeviceMessageKind, 'text'> =
    kindOverride === 'auto' ? (autoKind === 'text' ? 'file' : autoKind) : kindOverride;
  const badge = getFileBadgeLabel(finalName, inferredMime);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setError('');
    if (!normalized) {
      setError(
        bn
          ? 'সঠিক http/https স্ট্রিম লিংক দিন (Google Drive, Dropbox বা ডিরেক্ট ফাইল লিংক)।'
          : 'Enter a valid http/https stream link (Google Drive, Dropbox, or direct file URL).'
      );
      return;
    }
    setSubmitting(true);
    try {
      await onSubmit({
        streamUrl: normalized,
        fileName: finalName,
        mimeType: inferredMime,
        kind: finalKind,
        caption: captionInput.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : bn ? 'লিংক পাঠানো যায়নি।' : 'Failed to send stream link.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center bg-black/55 p-4"
      onClick={onClose}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl space-y-4 text-slate-900"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-sky-50 text-[#1E96FC]">
              <Link2 className="h-4.5 w-4.5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {bn ? 'স্ট্রিম লিংক শেয়ার করুন' : 'Share Stream Link'}
              </h3>
              <p className="text-[11px] text-slate-500">
                {bn
                  ? 'কোনো এমবি সীমা নেই — Firebase-এ শুধু লিংক সংরক্ষিত থাকবে'
                  : 'No MB limit — only the lightweight stream link is stored in Firebase'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-full text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {bn ? 'ফাইল / মিডিয়া স্ট্রিম লিংক' : 'File / Media Stream Link'}
            </label>
            <input
              type="text"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                setError('');
              }}
              placeholder="https://drive.google.com/... or https://.../app.apk"
              className="w-full h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-[#1E96FC] focus:bg-white focus:outline-none"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {bn ? 'ফাইলের নাম (ঐচ্ছিক)' : 'File name (optional)'}
              </label>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder={autoName || 'video.mp4 / app.apk'}
                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-[#1E96FC] focus:bg-white focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {bn ? 'ফাইলের ধরন' : 'Type'}
              </label>
              <select
                value={kindOverride}
                onChange={(e) =>
                  setKindOverride(e.target.value as 'auto' | Exclude<DeviceMessageKind, 'text'>)
                }
                className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-2.5 text-sm text-slate-900 focus:border-[#1E96FC] focus:bg-white focus:outline-none"
              >
                <option value="auto">{bn ? `অটো (${finalKind.toUpperCase()} · ${badge})` : `Auto (${finalKind.toUpperCase()} · ${badge})`}</option>
                <option value="image">{bn ? 'ছবি (Image)' : 'Image'}</option>
                <option value="video">{bn ? 'ভিডিও (Video)' : 'Video'}</option>
                <option value="audio">{bn ? 'অডিও (Audio)' : 'Audio'}</option>
                <option value="file">{bn ? 'APK / PDF / ডকুমেন্ট' : 'APK / PDF / Document'}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              {bn ? 'ক্যাপশন (ঐচ্ছিক)' : 'Caption (optional)'}
            </label>
            <input
              type="text"
              value={captionInput}
              onChange={(e) => setCaptionInput(e.target.value)}
              placeholder={bn ? 'কোনো নোট লিখুন...' : 'Add a note...'}
              className="w-full h-10 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm text-slate-900 focus:border-[#1E96FC] focus:bg-white focus:outline-none"
            />
          </div>
        </div>

        {error && <p className="text-xs font-medium text-rose-600">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            {bn ? 'বাতিল' : 'Cancel'}
          </button>
          <button
            type="submit"
            disabled={submitting || !urlInput.trim()}
            className="h-10 rounded-xl bg-[#1E96FC] hover:bg-[#0D84EA] disabled:opacity-50 px-5 text-sm font-semibold text-white cursor-pointer"
          >
            {submitting ? (bn ? 'পাঠানো হচ্ছে...' : 'Sending...') : bn ? 'পাঠান' : 'Send'}
          </button>
        </div>
      </form>
    </div>
  );
}
