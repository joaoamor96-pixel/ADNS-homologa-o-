import { OFFICIAL_LOGO_PATH } from '../constants/churchData';

interface BrandLogoProps {
  logoDataUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function BrandLogo({ logoDataUrl, size = 'md' }: BrandLogoProps) {
  const dimensions =
    size === 'sm'
      ? 'h-11 w-auto'
      : size === 'lg'
        ? 'h-28 sm:h-32 w-auto'
        : 'h-14 w-auto';

  const resolvedSrc = logoDataUrl || OFFICIAL_LOGO_PATH;

  return (
    <div className="shrink-0 flex items-center justify-center">
      <img
        src={resolvedSrc}
        alt="Logomarca oficial Assembleia de Deus – Ministério de Taubaté – Setor ADNS"
        className={`${dimensions} object-contain select-none`}
      />
    </div>
  );
}
