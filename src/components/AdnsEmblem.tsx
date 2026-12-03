interface AdnsEmblemProps {
  size?: 'sm' | 'md' | 'lg';
}

const OFFICIAL_LOGO_SRC =
  '/assets/aistudio/file_000000006264820e8dc654be24449463_a1b16cc1.png';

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
        alt="Logomarca oficial Assembleia de Deus – Ministério de Taubaté – Setor ADNTS"
        className={`${dimensions} object-contain select-none`}
      />
    </div>
  );
}
