import { ExternalLink, Globe, Play } from 'lucide-react';
import type { LinkPreviewData } from '../../shared/types';
import { isSafeExternalUrl } from '../lib/linkPreview';

interface LinkPreviewCardProps {
  preview: LinkPreviewData;
  isMine?: boolean;
  compact?: boolean;
}

const PLATFORM_STYLE: Record<
  LinkPreviewData['platform'],
  { label: string; badgeBg: string; badgeText: string; accent: string }
> = {
  facebook: {
    label: 'Facebook',
    badgeBg: 'bg-[#1877F2]',
    badgeText: 'text-white',
    accent: 'border-l-[#1877F2]',
  },
  tiktok: {
    label: 'TikTok',
    badgeBg: 'bg-slate-900',
    badgeText: 'text-white',
    accent: 'border-l-slate-900',
  },
  youtube: {
    label: 'YouTube',
    badgeBg: 'bg-[#FF0000]',
    badgeText: 'text-white',
    accent: 'border-l-[#FF0000]',
  },
  instagram: {
    label: 'Instagram',
    badgeBg: 'bg-gradient-to-r from-[#F58529] via-[#DD2A7B] to-[#8134AF]',
    badgeText: 'text-white',
    accent: 'border-l-[#DD2A7B]',
  },
  web: {
    label: 'Web',
    badgeBg: 'bg-slate-200',
    badgeText: 'text-slate-700',
    accent: 'border-l-[#1E96FC]',
  },
};

export function LinkPreviewCard({ preview, isMine = false, compact = false }: LinkPreviewCardProps) {
  if (!isSafeExternalUrl(preview.url)) return null;
  const style = PLATFORM_STYLE[preview.platform] || PLATFORM_STYLE.web;
  const showImage = !compact && preview.imageUrl && isSafeExternalUrl(preview.imageUrl);
  const isVideoPlatform =
    preview.platform === 'tiktok' ||
    preview.platform === 'youtube' ||
    (preview.platform === 'facebook' && /video|reel|watch/i.test(preview.url + ' ' + preview.title));

  return (
    <a
      href={preview.url}
      target="_blank"
      rel="noopener noreferrer"
      className={`mt-1.5 block overflow-hidden rounded-xl border border-l-4 transition-opacity hover:opacity-95 ${
        style.accent
      } ${
        isMine
          ? 'bg-white text-slate-900 border-blue-200/80'
          : 'bg-slate-50 text-slate-900 border-slate-200'
      }`}
    >
      {showImage && (
        <div className="relative h-36 w-full bg-slate-200 overflow-hidden">
          <img
            src={preview.imageUrl}
            alt={preview.title}
            referrerPolicy="no-referrer"
            className="h-full w-full object-cover"
            onError={(e) => {
              (e.currentTarget.parentElement as HTMLElement).style.display = 'none';
            }}
          />
          {isVideoPlatform && (
            <span className="absolute inset-0 flex items-center justify-center bg-black/25">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/70 text-white shadow">
                <Play className="h-4 w-4 fill-white ml-0.5" />
              </span>
            </span>
          )}
        </div>
      )}

      <div className={compact ? 'px-2.5 py-2 flex items-center gap-2.5' : 'px-3 py-2.5'}>
        {compact && preview.imageUrl && isSafeExternalUrl(preview.imageUrl) && (
          <img
            src={preview.imageUrl}
            alt={preview.title}
            referrerPolicy="no-referrer"
            className="h-11 w-11 rounded-lg object-cover shrink-0 bg-slate-200"
          />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${style.badgeBg} ${style.badgeText}`}
            >
              {preview.platform === 'web' && <Globe className="h-2.5 w-2.5" />}
              {preview.siteName || style.label}
            </span>
            <ExternalLink className="h-3 w-3 text-slate-400 shrink-0" />
          </div>
          <p className="mt-1 text-[13px] font-semibold leading-snug text-slate-900 line-clamp-2">
            {preview.title}
          </p>
          {preview.description && (
            <p className="mt-0.5 text-[11.5px] leading-snug text-slate-500 line-clamp-2">
              {preview.description}
            </p>
          )}
          <p className="mt-1 text-[10.5px] font-mono text-slate-400 truncate">{preview.domain}</p>
        </div>
      </div>
    </a>
  );
}
