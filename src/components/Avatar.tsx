import { useState } from 'react';
import { getInitials } from '../lib/api';

interface AvatarProps {
  name: string;
  color?: string;
  imageUrl?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  online?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-8 h-8 text-xs',
  sm: 'w-10 h-10 text-sm',
  md: 'w-12 h-12 text-base',
  lg: 'w-16 h-16 text-xl',
  xl: 'w-24 h-24 text-3xl',
};

const DOT_CLASSES: Record<NonNullable<AvatarProps['size']>, string> = {
  xs: 'w-2.5 h-2.5 border-[1.5px]',
  sm: 'w-3 h-3 border-2',
  md: 'w-3.5 h-3.5 border-2',
  lg: 'w-4 h-4 border-2',
  xl: 'w-5 h-5 border-[3px]',
};

export function Avatar({
  name,
  color = '#2563EB',
  imageUrl,
  size = 'md',
  online,
  className = '',
}: AvatarProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(imageUrl && failedUrl !== imageUrl);

  return (
    <div className={`relative inline-flex shrink-0 select-none ${className}`}>
      {showImage ? (
        <img
          src={imageUrl}
          alt={name}
          onError={() => setFailedUrl(imageUrl || null)}
          className={`${SIZE_CLASSES[size]} rounded-full object-cover bg-slate-200`}
        />
      ) : (
        <div
          className={`${SIZE_CLASSES[size]} rounded-full flex items-center justify-center font-semibold text-white tracking-tight`}
          style={{ backgroundColor: color }}
          aria-hidden="true"
        >
          {getInitials(name)}
        </div>
      )}
      {online === true && (
        <span
          className={`absolute bottom-0 right-0 ${DOT_CLASSES[size]} rounded-full bg-emerald-500 border-white`}
          title="Online"
        />
      )}
    </div>
  );
}
