import {
  Cake,
  ExternalLink,
  Heart,
  Inbox,
  LayoutDashboard,
  LogOut,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { AuthenticatedAdminProfile, MenuSection } from '../types/adns';
import { AdnsEmblem } from './AdnsEmblem';

interface SidebarProps {
  activeSection: MenuSection;
  pendingCount: number;
  mobileOpen: boolean;
  adminProfile?: AuthenticatedAdminProfile;
  onSelectSection: (section: MenuSection) => void;
  onCloseMobile: () => void;
  onOpenPublicForm: () => void;
  onSignOut?: () => void;
}

const MENU_ITEMS: Array<{
  id: MenuSection;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'submissions', label: 'Cadastros recebidos', icon: Inbox },
  { id: 'members', label: 'Membros', icon: Users },
  { id: 'birthdays', label: 'Aniversários', icon: Cake },
  { id: 'anniversaries', label: 'Aniversários de casamento', icon: Heart },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

export function Sidebar({
  activeSection,
  pendingCount,
  mobileOpen,
  adminProfile,
  onSelectSection,
  onCloseMobile,
  onOpenPublicForm,
  onSignOut,
}: SidebarProps) {
  const handlePick = (section: MenuSection) => {
    onSelectSection(section);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#111116] border-r border-white/10">
      {/* Cabeçalho institucional da barra lateral */}
      <div className="px-5 py-5 border-b border-white/10 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <AdnsEmblem size="md" />
          <div className="min-w-0">
            <p className="font-display text-sm font-bold text-white truncate">
              ADNTS – Gestão
            </p>
            <p className="text-xs text-[#D4AF37] truncate">
              Ministério de Taubaté
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Fechar menu"
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white hover:bg-white/5 cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Menu Principal */}
      <nav
        aria-label="Menu principal da secretaria"
        className="flex-1 px-3 py-5 space-y-1 overflow-y-auto"
      >
        <p className="px-3 pb-2 text-xs font-medium text-zinc-500">
          Menu Principal
        </p>

        {MENU_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handlePick(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full min-h-[44px] px-3 py-2.5 rounded-lg flex items-center justify-between gap-2 text-left text-sm font-medium transition-colors cursor-pointer ${
                isActive
                  ? 'bg-[#1D1D25] text-white border border-[#D4AF37]/45'
                  : 'text-zinc-300 border border-transparent hover:bg-white/5 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    isActive ? 'text-[#D4AF37]' : 'text-zinc-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'submissions' && pendingCount > 0 && (
                <span className="font-tabular text-xs font-semibold text-[#F87171] shrink-0">
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Atalho para o link público e sessão autenticada */}
      <div className="p-4 border-t border-white/10 space-y-3">
        <p className="text-xs text-zinc-400 leading-relaxed">
          Link permanente para envio pela Secretaria aos membros:
        </p>
        <button
          type="button"
          onClick={() => {
            onOpenPublicForm();
            onCloseMobile();
          }}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
        >
          <ExternalLink className="w-4 h-4 shrink-0" />
          <span>Abrir Cadastro Público</span>
        </button>

        {adminProfile && onSignOut && (
          <div className="pt-3 border-t border-white/10 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">
                {adminProfile.displayName}
              </p>
              <p className="text-[11px] text-zinc-400 truncate">
                {adminProfile.email}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onSignOut();
                onCloseMobile();
              }}
              aria-label="Sair da conta"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:text-white hover:border-[#B91C1C]/60 shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Barra lateral fixa no desktop */}
      <aside className="hidden lg:block w-64 shrink-0">{navContent}</aside>

      {/* Drawer móvel em celulares e tablets */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">
            {navContent}
          </div>
        </div>
      )}
    </>
  );
}
