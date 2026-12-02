import { useState } from 'react';
import { Menu, ShieldCheck, X } from 'lucide-react';
import type { AppView, ChurchBranding } from '../types/church';
import { BrandLogo } from './BrandLogo';

interface NavbarProps {
  currentView: AppView;
  onNavigate: (view: AppView) => void;
  branding: ChurchBranding;
  isAdminSignedIn: boolean;
}

export function Navbar({
  currentView,
  onNavigate,
  branding,
  isAdminSignedIn,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelect = (view: AppView) => {
    onNavigate(view);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#0B0B0E]/95 backdrop-blur-md border-b border-white/10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
        {/* Zona 1: Marca em linha única */}
        <button
          type="button"
          onClick={() => handleSelect('public')}
          className="flex items-center gap-3 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#C8A24A] rounded-md"
        >
          <BrandLogo logoDataUrl={branding.logoDataUrl} size="sm" />
          <span className="font-display text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            ADNS – Gestão da Igreja
          </span>
        </button>

        {/* Zona 2: Links de navegação em linha única */}
        <nav
          aria-label="Navegação principal"
          className="hidden md:flex items-center gap-8 text-sm font-medium"
        >
          <button
            type="button"
            onClick={() => handleSelect('public')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              currentView === 'public'
                ? 'text-white border-[#C8A24A]'
                : 'text-zinc-300 border-transparent hover:text-white hover:border-white/30'
            }`}
          >
            Cadastro de Membros
          </button>
          <button
            type="button"
            onClick={() => handleSelect('admin')}
            className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
              currentView === 'admin'
                ? 'text-white border-[#C8A24A]'
                : 'text-zinc-300 border-transparent hover:text-white hover:border-white/30'
            }`}
          >
            Secretaria
          </button>
        </nav>

        {/* Zona 3: Ação principal única */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleSelect(currentView === 'admin' ? 'public' : 'admin')}
            className="hidden sm:inline-flex items-center justify-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#C8A24A]"
          >
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {currentView === 'admin'
              ? 'Formulário Público'
              : isAdminSignedIn
                ? 'Painel Secretaria'
                : 'Área da Secretaria'}
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-label={mobileMenuOpen ? 'Fechar menu' : 'Abrir menu'}
            aria-expanded={mobileMenuOpen}
            className="md:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-white/15 bg-[#16161B] text-white hover:border-[#C8A24A]/60 transition-colors cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Menu móvel para celulares Android */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-white/10 bg-[#121216] px-4 py-3 space-y-1.5">
          <button
            type="button"
            onClick={() => handleSelect('public')}
            className={`w-full text-left min-h-[44px] px-3 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer ${
              currentView === 'public'
                ? 'bg-white/10 text-white border border-[#C8A24A]/40'
                : 'text-zinc-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <span>Cadastro Público de Membros e Famílias</span>
          </button>
          <button
            type="button"
            onClick={() => handleSelect('admin')}
            className={`w-full text-left min-h-[44px] px-3 rounded-lg text-sm font-medium flex items-center justify-between transition-colors cursor-pointer ${
              currentView === 'admin'
                ? 'bg-white/10 text-white border border-[#C8A24A]/40'
                : 'text-zinc-300 hover:bg-white/5 hover:text-white'
            }`}
          >
            <span>Área Administrativa – Secretaria</span>
          </button>
        </div>
      )}
    </header>
  );
}
