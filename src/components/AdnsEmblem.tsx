interface AdnsEmblemProps {
  size?: 'sm' | 'md' | 'lg';
}

const OFFICIAL_LOGO_SRC =
  '/assets/aistudio/file_00000000520c820ebc2aa95380f0cea5_c808ad38_c808ad38.png';

export function AdnsEmblem({ size = 'md' }: AdnsEmblemProps) {
  const dimensions =
    size === 'sm'
      ? 'h-10 w-auto'
      : size === 'lg'
        ? 'h-24 sm:h-28 w-auto'
        : 'h-12 w-auto';

  return (
    <div className="shrink-0 flex items-center justify-center">
      <img
        src={OFFICIAL_LOGO_SRC}
        alt="Logomarca oficial Assembleia de Deus – Ministério de Taubaté – Setor ADNS"
        className={`${dimensions} object-contain select-none`}
      />
    </div>
  );
}
