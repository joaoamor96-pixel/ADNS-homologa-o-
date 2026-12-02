import {
  ArrowRight,
  Cake,
  Clock,
  Heart,
  Inbox,
  Users,
  UsersRound,
} from 'lucide-react';
import type {
  CoupleAnniversary,
  FamilyRecord,
  MemberRecord,
  MenuSection,
  RegistrationSubmission,
} from '../types/adns';
import {
  formatDateTimeBr,
  formatDayMonthBr,
  isCurrentMonth,
  isTodayMonthDay,
} from '../utils/dateUtils';

interface DashboardPageProps {
  members: MemberRecord[];
  families: FamilyRecord[];
  submissions: RegistrationSubmission[];
  coupleAnniversaries: CoupleAnniversary[];
  onNavigate: (section: MenuSection) => void;
}

export function DashboardPage({
  members,
  families,
  submissions,
  coupleAnniversaries,
  onNavigate,
}: DashboardPageProps) {
  const pendingSubmissions = submissions.filter((s) => s.status === 'PENDENTE');
  const birthdaysThisMonth = members.filter((m) => isCurrentMonth(m.birthDate));
  const birthdaysToday = members.filter((m) => isTodayMonthDay(m.birthDate));
  const anniversariesThisMonth = coupleAnniversaries.filter((c) =>
    isCurrentMonth(c.marriageDate),
  );
  const anniversariesToday = coupleAnniversaries.filter((c) => c.isToday);

  const kpis = [
    {
      label: 'Total de membros aprovados',
      value: members.length,
      icon: Users,
      accent: 'text-white',
      iconColor: 'text-[#D4AF37]',
      target: 'members' as MenuSection,
    },
    {
      label: 'Total de famílias',
      value: families.length,
      icon: UsersRound,
      accent: 'text-white',
      iconColor: 'text-[#D4AF37]',
      target: 'members' as MenuSection,
    },
    {
      label: 'Cadastros pendentes',
      value: pendingSubmissions.length,
      icon: Inbox,
      accent: pendingSubmissions.length > 0 ? 'text-[#F87171]' : 'text-white',
      iconColor: 'text-[#EF4444]',
      target: 'submissions' as MenuSection,
    },
    {
      label: 'Aniversariantes do mês',
      value: birthdaysThisMonth.length,
      icon: Cake,
      accent: 'text-[#D4AF37]',
      iconColor: 'text-[#D4AF37]',
      target: 'birthdays' as MenuSection,
    },
    {
      label: 'Aniversários de casamento do mês',
      value: anniversariesThisMonth.length,
      icon: Heart,
      accent: 'text-[#D4AF37]',
      iconColor: 'text-[#EF4444]',
      target: 'anniversaries' as MenuSection,
    },
  ];

  return (
    <div className="space-y-8">
      {/* Cabeçalho da página */}
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#D4AF37]">
          Assembleia de Deus – Ministério de Taubaté – Setor ADNS
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
          Visão Geral da Secretaria
        </h1>
        <p className="text-sm text-zinc-400 max-w-2xl">
          Acompanhe os indicadores principais de membros, famílias, solicitações pendentes e
          celebrações do setor.
        </p>
      </div>

      {/* 5 Cartões Informativos */}
      <section
        aria-label="Indicadores do Dashboard"
        className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-5 gap-4"
      >
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <button
              key={kpi.label}
              type="button"
              onClick={() => onNavigate(kpi.target)}
              className="text-left bg-[#141419] hover:bg-[#191920] border border-white/10 hover:border-[#D4AF37]/40 rounded-xl p-5 transition-colors cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <span className="text-xs font-medium text-zinc-300 leading-snug">
                  {kpi.label}
                </span>
                <Icon className={`w-4 h-4 shrink-0 ${kpi.iconColor}`} />
              </div>
              <p className={`text-3xl font-extrabold font-tabular ${kpi.accent}`}>
                {kpi.value}
              </p>
            </button>
          );
        })}
      </section>

      {/* Painéis operacionais */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Cadastros Pendentes Recentes */}
        <section className="bg-[#141419] border border-white/10 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white">
                Cadastros aguardando aprovação
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Envios recebidos pelo formulário público da Secretaria
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('submissions')}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#D4AF37] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Ver todos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {pendingSubmissions.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-zinc-200">
                Nenhuma solicitação pendente
              </p>
              <p className="text-xs text-zinc-400">
                Novos cadastros enviados pelo link público aparecerão aqui para conferência.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-white/10">
              {pendingSubmissions.slice(0, 4).map((item) => {
                const totalPeople =
                  1 + (item.spouse ? 1 : 0) + item.children.length;
                return (
                  <li
                    key={item.id}
                    className="px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                        <span className="font-semibold text-[#F87171]">Pendente</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-tabular">{item.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-tabular">
                          {totalPeople} {totalPeople === 1 ? 'pessoa' : 'pessoas'}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-white truncate">
                        {item.primary.fullName}
                      </p>
                      <p className="text-xs text-zinc-400 flex items-center gap-1.5 font-tabular">
                        <Clock className="w-3.5 h-3.5 text-zinc-500 shrink-0" />
                        <span>Recebido em {formatDateTimeBr(item.submittedAt)}</span>
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate('submissions')}
                      className="min-h-[40px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold whitespace-nowrap shrink-0 self-start sm:self-center transition-colors cursor-pointer"
                    >
                      Analisar solicitação
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Celebrações de Hoje */}
        <section className="bg-[#141419] border border-white/10 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-bold text-white">
                Datas comemorativas de hoje
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Aniversários de membros e bodas de casamento do dia
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('birthdays')}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#D4AF37] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Calendário</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-white/10">
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#D4AF37]">
                  Aniversariantes de hoje
                </span>
                <span className="text-xs font-tabular text-zinc-400">
                  {birthdaysToday.length}
                </span>
              </div>
              {birthdaysToday.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  Nenhum membro faz aniversário na data de hoje.
                </p>
              ) : (
                <ul className="space-y-2">
                  {birthdaysToday.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center justify-between gap-3 text-sm"
                    >
                      <span className="font-medium text-white truncate">
                        {m.fullName}
                      </span>
                      <span className="font-tabular text-xs text-[#D4AF37] shrink-0">
                        {formatDayMonthBr(m.birthDate)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#F87171]">
                  Aniversários de casamento de hoje
                </span>
                <span className="text-xs font-tabular text-zinc-400">
                  {anniversariesToday.length}
                </span>
              </div>
              {anniversariesToday.length === 0 ? (
                <p className="text-xs text-zinc-400">
                  Nenhum casal celebra aniversário de casamento hoje.
                </p>
              ) : (
                <ul className="space-y-2">
                  {anniversariesToday.map((couple) => (
                    <li
                      key={couple.familyId}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span className="font-medium text-white">
                        {couple.partnerOne} &amp; {couple.partnerTwo}
                      </span>
                      <span className="font-tabular text-xs text-[#D4AF37] shrink-0">
                        {couple.yearsMarried}{' '}
                        {couple.yearsMarried === 1 ? 'ano de união' : 'anos de união'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
