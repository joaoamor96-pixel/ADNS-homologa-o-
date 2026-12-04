import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  Cake,
  CheckCircle2,
  Clock,
  Heart,
  Inbox,
  Trash2,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import type {
  AuditLogEntry,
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
import {
  extractDashboardArchiveState,
  isSubmissionArchivedFromDashboard,
  type DashboardArchiveMode,
} from '../utils/auditArchiveUtils';
import { formatCoupleDisplayName } from '../utils/anniversaryUtils';

interface DashboardPageProps {
  members: MemberRecord[];
  families: FamilyRecord[];
  submissions: RegistrationSubmission[];
  auditLogs: AuditLogEntry[];
  coupleAnniversaries: CoupleAnniversary[];
  canManageCleanup: boolean;
  onNavigate: (section: MenuSection) => void;
  onArchiveApprovals: (
    targets: RegistrationSubmission[],
    mode: DashboardArchiveMode,
  ) => Promise<void>;
}

interface PendingArchivePrompt {
  targets: RegistrationSubmission[];
  mode: DashboardArchiveMode;
}

export function DashboardPage({
  members,
  families,
  submissions,
  auditLogs,
  coupleAnniversaries,
  canManageCleanup,
  onNavigate,
  onArchiveApprovals,
}: DashboardPageProps) {
  const [pendingArchive, setPendingArchive] =
    useState<PendingArchivePrompt | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);

  const pendingSubmissions = submissions.filter((s) => s.status === 'PENDENTE');
  const birthdaysThisMonth = members.filter((m) => isCurrentMonth(m.birthDate));
  const birthdaysToday = members.filter((m) => isTodayMonthDay(m.birthDate));
  const anniversariesThisMonth = coupleAnniversaries.filter((c) =>
    isCurrentMonth(c.marriageDate),
  );
  const anniversariesToday = coupleAnniversaries.filter((c) => c.isToday);

  const activeSourceSubmissionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const fam of families) {
      if (fam.sourceSubmissionId) ids.add(fam.sourceSubmissionId);
    }
    for (const mem of members) {
      if (mem.sourceSubmissionId) ids.add(mem.sourceSubmissionId);
    }
    return ids;
  }, [families, members]);

  const archiveState = useMemo(
    () => extractDashboardArchiveState(auditLogs),
    [auditLogs],
  );

  const visibleApprovedSubmissions = useMemo(
    () =>
      submissions
        .filter((s) => s.status === 'APROVADO')
        .filter((s) => !isSubmissionArchivedFromDashboard(s, archiveState)),
    [submissions, archiveState],
  );

  const excludedHistoricalApprovals = useMemo(
    () =>
      visibleApprovedSubmissions.filter(
        (s) => !activeSourceSubmissionIds.has(s.id),
      ),
    [visibleApprovedSubmissions, activeSourceSubmissionIds],
  );

  const activeRecentFamilies = useMemo(
    () =>
      families.slice(0, 5).map((family) => ({
        family,
        memberCount: members.filter((m) => m.familyId === family.id).length,
      })),
    [families, members],
  );

  const handleConfirmArchive = async () => {
    if (!pendingArchive || archiveBusy || !canManageCleanup) return;
    setArchiveBusy(true);
    setArchiveError(null);
    try {
      await onArchiveApprovals(pendingArchive.targets, pendingArchive.mode);
      setPendingArchive(null);
    } catch (err) {
      setArchiveError(
        err instanceof Error
          ? err.message
          : 'Não foi possível arquivar os registros históricos no momento.',
      );
    } finally {
      setArchiveBusy(false);
    }
  };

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
          Assembleia de Deus – Ministério de Taubaté – Setor ADNTS
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
          Visão Geral da Secretaria
        </h1>
        <p className="text-sm text-zinc-400 max-w-2xl">
          Acompanhe os indicadores reais de membros ativos, famílias, solicitações pendentes e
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
                  Nenhum casal ou membro casado celebra aniversário de casamento hoje.
                </p>
              ) : (
                <ul className="space-y-2">
                  {anniversariesToday.map((couple) => (
                    <li
                      key={couple.familyId}
                      className="flex flex-wrap items-center justify-between gap-2 text-sm"
                    >
                      <span className="font-medium text-white">
                        {formatCoupleDisplayName(couple)}
                        {!couple.partnerTwo && (
                          <span className="ml-1.5 text-xs font-normal text-zinc-400">
                            (cônjuge não vinculado)
                          </span>
                        )}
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

      {/* Separação Visual: Aprovados Ativos vs Registros Históricos de Aprovação */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Bloco 1: Aprovados Ativos no Cadastro Oficial */}
        <section className="bg-[#141419] border border-emerald-500/25 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-4">
            <div className="flex items-start gap-2.5 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-1" />
              <div className="min-w-0">
                <h2 className="text-base font-bold text-white">
                  Aprovados ativos (Cadastro Oficial)
                </h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Contagem exclusiva de membros e famílias atualmente ativos; registros excluídos não
                  entram neste total.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold text-[#D4AF37] hover:bg-white/5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Gerenciar</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="px-5 py-3.5 bg-[#0A0A0D] border-b border-white/10 flex flex-wrap items-center gap-4 text-xs">
            <span className="text-emerald-400 font-semibold font-tabular">
              {members.length} {members.length === 1 ? 'membro ativo' : 'membros ativos'}
            </span>
            <span aria-hidden="true" className="text-zinc-600">
              ·
            </span>
            <span className="text-zinc-300 font-tabular">
              {families.length} {families.length === 1 ? 'família ativa' : 'famílias ativas'}
            </span>
          </div>

          {activeRecentFamilies.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-zinc-200">
                Nenhum membro ativo no cadastro oficial
              </p>
              <p className="text-xs text-zinc-400">
                Aprove um cadastro pendente para criar a família e os membros oficiais.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-white/10">
              {activeRecentFamilies.map(({ family, memberCount }) => (
                <li
                  key={family.id}
                  className="px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white truncate">
                      {family.familyName}
                    </p>
                    <p className="text-xs text-zinc-400 font-tabular">
                      {memberCount}{' '}
                      {memberCount === 1 ? 'integrante ativo' : 'integrantes ativos'}
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-emerald-400 shrink-0">
                    Ativo
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Bloco 2: Registros Históricos de Aprovação */}
        <section className="bg-[#141419] border border-white/10 rounded-xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 border-b border-white/10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-bold text-white">
                Registros históricos de aprovação
              </h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                Solicitações que foram aprovadas no passado. Limpar ou arquivar aqui oculta apenas
                esta lista do Dashboard.
              </p>
            </div>

            {canManageCleanup && visibleApprovedSubmissions.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {excludedHistoricalApprovals.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setArchiveError(null);
                      setPendingArchive({
                        targets: excludedHistoricalApprovals,
                        mode: 'EXCLUDED_ONLY',
                      });
                    }}
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-[#B91C1C]/60 text-[#F87171] hover:bg-[#B91C1C]/15 text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Limpar já excluídos ({excludedHistoricalApprovals.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setArchiveError(null);
                    setPendingArchive({
                      targets: visibleApprovedSubmissions,
                      mode: 'ALL_HISTORY',
                    });
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-zinc-200 hover:text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5 text-[#D4AF37]" />
                  Arquivar lista
                </button>
              </div>
            )}
          </div>

          {!canManageCleanup && visibleApprovedSubmissions.length > 0 && (
            <div className="px-5 py-2.5 bg-[#0A0A0D] border-b border-white/10 text-[11px] text-zinc-500">
              Limpeza e arquivamento de registros antigos são permitidos somente ao Administrador
              Geral.
            </div>
          )}

          {visibleApprovedSubmissions.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <p className="text-sm font-semibold text-zinc-200">
                Nenhum registro histórico pendente de limpeza
              </p>
              <p className="text-xs text-zinc-400">
                Novas aprovações ou registros históricos não arquivados aparecerão aqui separados dos
                membros ativos.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-white/10">
              {visibleApprovedSubmissions.slice(0, 6).map((sub) => {
                const isStillActive = activeSourceSubmissionIds.has(sub.id);
                return (
                  <li
                    key={sub.id}
                    className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-tabular text-zinc-400">
                          {sub.protocolId}
                        </span>
                        <span aria-hidden="true" className="text-zinc-600">
                          ·
                        </span>
                        {isStillActive ? (
                          <span className="font-semibold text-emerald-400">
                            Ativo no cadastro oficial
                          </span>
                        ) : (
                          <span className="font-semibold text-[#F87171]">
                            Membro/família já excluído do oficial
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-semibold text-white truncate">
                        {sub.primary.fullName}
                      </p>
                      <p className="text-xs text-zinc-500 font-tabular">
                        Aprovado em {formatDateTimeBr(sub.reviewedAt || sub.submittedAt)}
                      </p>
                    </div>

                    {canManageCleanup && (
                      <button
                        type="button"
                        onClick={() => {
                          setArchiveError(null);
                          setPendingArchive({
                            targets: [sub],
                            mode: 'SINGLE',
                          });
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-zinc-300 hover:text-white self-start sm:self-center shrink-0 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5 text-[#D4AF37]" />
                        Arquivar
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Modal de Confirmação de Limpeza / Arquivamento */}
      {pendingArchive && canManageCleanup && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-dashboard-archive-title"
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-[#141419] border border-[#D4AF37]/50 rounded-xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0A0A0D] border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="w-5 h-5 text-[#D4AF37] shrink-0" />
                <h2
                  id="confirm-dashboard-archive-title"
                  className="text-base font-bold text-white truncate"
                >
                  Confirmar limpeza da exibição do Dashboard
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPendingArchive(null)}
                aria-label="Fechar confirmação"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-xs sm:text-sm text-zinc-200 leading-relaxed max-h-[70vh] overflow-y-auto">
              {archiveError && (
                <div className="p-3 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-xs text-red-200">
                  {archiveError}
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#D4AF37]">
                  O que será removido da exibição do Dashboard:
                </p>
                <p className="text-xs sm:text-sm text-zinc-300">
                  Serão arquivados da lista de aprovações do Dashboard{' '}
                  <strong className="text-white">
                    {pendingArchive.targets.length}{' '}
                    {pendingArchive.targets.length === 1
                      ? 'registro histórico de aprovação'
                      : 'registros históricos de aprovação'}
                  </strong>
                  :
                </p>
                <ul className="p-3 rounded-lg bg-[#0A0A0D] border border-white/10 space-y-1 text-xs text-zinc-300 max-h-36 overflow-y-auto">
                  {pendingArchive.targets.map((sub) => (
                    <li key={sub.id} className="flex items-center justify-between gap-2">
                      <span className="truncate text-white">
                        • {sub.primary.fullName}
                      </span>
                      <span className="font-tabular text-zinc-400 shrink-0">
                        {sub.protocolId}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-emerald-400">
                  O que permanecerá intacto (NÃO será excluído):
                </p>
                <ul className="list-disc pl-5 space-y-1 text-xs text-zinc-300">
                  <li>Todos os membros ativos no cadastro oficial permanecem intactos.</li>
                  <li>Todas as famílias cadastradas permanecem intactas.</li>
                  <li>Todas as solicitações pendentes permanecem na fila de conferência.</li>
                  <li>
                    O histórico permanente de auditoria é preservado e receberá o registro desta
                    limpeza.
                  </li>
                </ul>
              </div>
            </div>

            <div className="px-5 py-4 bg-[#0A0A0D] border-t border-white/10 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingArchive(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={archiveBusy}
                onClick={() => void handleConfirmArchive()}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs font-bold cursor-pointer"
              >
                <Archive className="w-3.5 h-3.5" />
                {archiveBusy ? 'Arquivando...' : 'Confirmar arquivamento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
