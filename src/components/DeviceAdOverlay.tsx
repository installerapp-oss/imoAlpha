import { ExternalLink, X } from 'lucide-react';
import type { DeviceAd } from '../lib/screenShereBridge';
import { isSafeHttpUrl } from '../lib/screenShereRules';

interface DeviceAdOverlayProps {
  ad: DeviceAd;
  onDismiss: () => void;
}

export function DeviceAdOverlay({ ad, onDismiss }: DeviceAdOverlayProps) {
  const safeClickHref = isSafeHttpUrl(ad.clickUrl) ? ad.clickUrl : '';
  const safeMediaUrl = isSafeHttpUrl(ad.mediaUrl) ? ad.mediaUrl : '';
  const imageSrc = ad.inlineContent || safeMediaUrl;

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={ad.title || 'Sponsored Message'}
    >
      <div className="relative flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-3xl bg-white text-slate-900 shadow-2xl">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[#1E96FC]">
              Sponsored Message
            </p>
            {ad.title && <p className="truncate text-sm font-bold text-slate-900">{ad.title}</p>}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Close ad"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-auto bg-slate-100 flex items-center justify-center">
          {ad.kind === 'html' ? (
            <iframe
              title={ad.title || 'Sponsored HTML Ad'}
              sandbox="allow-scripts"
              srcDoc={ad.inlineContent}
              className="h-[380px] w-full border-0 bg-white"
            />
          ) : ad.kind === 'video' && safeMediaUrl ? (
            <video
              src={safeMediaUrl}
              controls
              playsInline
              className="max-h-[420px] w-full bg-black object-contain"
            />
          ) : imageSrc ? (
            <img
              src={imageSrc}
              alt={ad.title || 'Sponsored image'}
              className="max-h-[440px] w-full object-contain bg-white"
            />
          ) : (
            <p className="p-6 text-xs text-slate-500">No preview available.</p>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 bg-white px-4 py-3">
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-[40px] rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Close
          </button>
          {safeClickHref && (
            <a
              href={safeClickHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#1E96FC] px-4 text-xs font-semibold text-white hover:bg-[#0D84EA]"
            >
              <span>Learn More</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
