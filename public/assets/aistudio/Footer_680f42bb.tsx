import { CHURCH_OFFICIAL_NAME } from '../constants/churchData';
import type { AppView } from '../types/church';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="bg-[#0B0B0E] border-t border-white/10 mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-zinc-400">
        <div className="space-y-1">
          <p className="font-display text-sm font-semibold text-white">
            {CHURCH_OFFICIAL_NAME}
          </p>
          <p>
            Cadastro exclusivo de membros e famílias · Dados protegidos conforme a LGPD (Lei nº 13.709/2018).
          </p>
        </div>
        <div className="flex items-center gap-5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('public')}
            className="hover:text-[#C8A24A] transition-colors whitespace-nowrap cursor-pointer"
          >
            Cadastro de Membros
          </button>
          <span aria-hidden="true" className="text-zinc-600">
            ·
          </span>
          <button
            type="button"
            onClick={() => onNavigate('admin')}
            className="hover:text-[#C8A24A] transition-colors whitespace-nowrap cursor-pointer"
          >
            Secretaria
          </button>
        </div>
      </div>
    </footer>
  );
}
