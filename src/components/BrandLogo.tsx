import React from 'react';
import logoImage from '../assets/images/stitchwell_lane_logo.jpg';

interface BrandLogoProps {
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  light?: boolean;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  className = '',
  size = 'md',
  light = false,
}) => {
  // Sizing preserving aspect ratio and fitting standard header boundaries
  const imageSizeClasses =
    size === 'sm'
      ? 'h-9 sm:h-10 w-auto'
      : size === 'lg'
      ? 'h-14 sm:h-16 w-auto'
      : 'h-10 sm:h-12 lg:h-13 w-auto';

  if (light) {
    return (
      <div className={`inline-flex items-center gap-3 sm:gap-4 group cursor-pointer select-none ${className}`}>
        {/* Logo emblem in ivory enclosure on dark surfaces */}
        <div className="bg-[#FAF8F5] p-2 rounded shadow-xs transition-transform duration-300 group-hover:scale-[1.02] shrink-0">
          <img
            src={logoImage}
            alt="Stitchwelllane (SL)"
            className="h-14 sm:h-16 w-auto object-contain block"
          />
        </div>
        <div className="flex flex-col justify-center">
          <div className="flex items-center gap-2">
            <span className="font-editorial font-bold tracking-tight text-white text-xl sm:text-2xl leading-none">
              Stitchwelllane
            </span>
            <span className="font-editorial font-bold text-[10px] sm:text-xs px-2 py-0.5 rounded bg-[#FAF8F5] text-[#181818] tracking-widest shadow-xs">
              SL
            </span>
          </div>
          <span className="text-[10px] uppercase tracking-[0.22em] font-sans font-medium text-[#C5BBAA] mt-1">
            Fine Apparel · Atelier
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2.5 sm:gap-3 group cursor-pointer select-none ${className}`}>
      <img
        src={logoImage}
        alt="Stitchwelllane (SL)"
        className={`${imageSizeClasses} object-contain transition-transform duration-300 group-hover:scale-[1.02] mix-blend-multiply shrink-0`}
      />
      <div className="flex flex-col justify-center">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <span className="font-editorial font-bold tracking-tight text-[#181818] text-lg sm:text-xl lg:text-2xl leading-none">
            Stitchwelllane
          </span>
          <span className="font-editorial font-bold text-[10px] sm:text-xs px-1.5 sm:px-2 py-0.5 rounded bg-[#181818] text-[#FAF8F5] tracking-widest shrink-0 shadow-xs hidden min-[400px]:inline">
            SL
          </span>
        </div>
        <span className="text-[9px] sm:text-[10px] uppercase tracking-[0.2em] font-sans font-medium text-[#7A746B] mt-1 hidden sm:block">
          SL Atelier · Fine Apparel
        </span>
      </div>
    </div>
  );
};
