import React, { useEffect, useState } from 'react';
import { Truck } from 'lucide-react';

interface BrandLogoProps {
  logoUrl?: string | null;
  brandName?: string;
  size?: 'sm' | 'md' | 'lg';
  useAccentBackground?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  logoUrl,
  brandName = 'FleetCore OS',
  size = 'md',
  useAccentBackground = false,
}) => {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [logoUrl]);

  const boxSize =
    size === 'sm' ? 'w-7 h-7 rounded-md' : size === 'lg' ? 'w-11 h-11 rounded-xl' : 'w-9 h-9 rounded-lg';
  const iconSize = size === 'sm' ? 'w-4 h-4' : size === 'lg' ? 'w-6 h-6' : 'w-4 h-4';

  if (logoUrl && !imgError) {
    return (
      <div
        className={`${boxSize} bg-white border border-slate-200 overflow-hidden flex items-center justify-center shrink-0 p-1`}
      >
        <img
          src={logoUrl}
          alt={`Logo de ${brandName}`}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }

  return (
    <div
      className={`${boxSize} flex items-center justify-center shrink-0`}
      style={{
        backgroundColor: useAccentBackground ? 'var(--secondary-color)' : 'var(--primary-color)',
        color: useAccentBackground ? 'var(--secondary-foreground)' : 'var(--primary-foreground)',
      }}
    >
      <Truck className={iconSize} />
    </div>
  );
};
