import React, { useState } from 'react';
import { Camera } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = '',
  fallbackLabel,
}) => {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-light-surface-container-low to-light-surface-container dark:from-dark-surface-container-low dark:to-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant ${className}`}
      >
        <Camera className="w-5 h-5 opacity-70" aria-hidden="true" />
        {fallbackLabel && (
          <span className="mt-1 text-[11px] font-mono px-1 text-center truncate max-w-full">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
