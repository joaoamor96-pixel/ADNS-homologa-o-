import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  Plus,
  Save,
  Search,
  Trash2,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { subscribeSubmissionHistory } from '../services/adnsService';
import type {
  CongregationOption,
  HistoryEntry,
  MaritalStatus,
  RegistrationStatus,
  RegistrationSubmission,
  SubmissionPersonInput,
  TitularGender,
} from '../types/adns';
import { buildCongregationSelectOptions } from '../utils/congregationUtils';
import {
  formatDateBr,
  formatDateTimeBr,
  formatPhoneBr,
  normalizeDigits,
} from '../utils/dateUtils';
import {
  buildOfficialFamilyName,
  resolveSubmissionGender,
} from '../utils/familyNameUtils';

interface SubmissionsPageProps {
  submissions: RegistrationSubmission[];
  congregations: CongregationOption[];
  activeSourceSubmissionIds: Set<string>;
  canDelete: boolean;
  onApprove: (
    submission: RegistrationSubmission,
    gender: TitularGender,
  ) => Promise<void>;
  onReject: (submission: RegistrationSubmission, reason: string) => Promise<void>;
  onUpdatePending: (
    submission: RegistrationSubmission,
    updates: {
      congregation?: string;
      primary: RegistrationSubmission['primary'];
      spouse?: SubmissionPersonInput;
      children: SubmissionPersonInput[];
    },
  ) => Promise<void>;
  onDeletePending: (submission: RegistrationSubmission) => Promise<void>;
}

type FilterStatus = 'TODOS' | RegistrationStatus;

const MARITAL_OPTIONS: MaritalStatus[] = [
  'Solteiro(a)',
  'Casado(a)',
  'Viúvo(a)',
  'Divorciado(a)',
];

function formatRejectErrorMessage(err: unknown): string {
  if (!(err instanceof Error) || !err.message) {
    return 'Não foi possível rejeitar a solicitação no Firestore.';
  }
  try {
    const parsed = JSON.parse(err.message) as {
      error?: string;
      path?: string;
    };
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      const raw = parsed.error.trim();
      if (raw.toLowerCase().includes('permission')) {
        return `Permissão bloqueada pelo Firestore (${raw}) ao atualizar "${parsed.path ?? 'solicitação'}".`;
      }
      return `Erro ao rejeitar a solicitação: ${raw}`;
    }
  } catch {
    // err.message não está em JSON
  }
  return err.message;
}

export function SubmissionsPage({
  submissions,
  congregations,
  activeSourceSubmissionIds,
  canDelete,
  onApprove,
  onReject,
  onUpdatePending,
  onDeletePending,
}: SubmissionsPageProps) {
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('PENDENTE');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);

  const [isEditing, setIsEditing] = useState(false);
  const [editCongregation, setEditCongregation] = useState('');
  const [editPrimary, setEditPrimary] = useState<RegistrationSubmission['primary']>({
    fullName: '',
    birthDate: '',
    phone: '',
    maritalStatus: 'Solteiro(a)',
    marriageDate: '',
  });
  const [editHasSpouse, setEditHasSpouse] = useState(false);
  const [editSpouse, setEditSpouse] = useState<SubmissionPersonInput>({
    fullName: '',
    birthDate: '',
    phone: '',
    congregation: '',
  });
  const [editChildren, setEditChildren] = useState<SubmissionPersonInput[]>([]);
  const [approvalGender, setApprovalGender] = useState<TitularGender>('MASCULINO');
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const rejectBoxRef = useRef<HTMLDivElement | null>(null);
  const rejectInputRef = useRef<HTMLTextAreaElement | null>(null);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return submissions.filter((sub) => {
      if (statusFilter !== 'TODOS' && sub.status !== statusFilter) return false;
      if (!q) return true;
      const inPrimary =
        sub.primary.fullName.toLowerCase().includes(q) ||
        sub.primary.phone.toLowerCase().includes(q) ||
        (sub.congregation || '').toLowerCase().includes(q);
      const inSpouse =
        sub.spouse?.fullName.toLowerCase().includes(q) ||
        sub.spouse?.phone.toLowerCase().includes(q) ||
        (sub.spouse?.congregation || '').toLowerCase().includes(q);
      const inChildren = sub.children.some(
        (c) =>
          c.fullName.toLowerCase().includes(q) ||
          (c.congregation || '').toLowerCase().includes(q),
      );
      return (
        inPrimary ||
        Boolean(inSpouse) ||
        inChildren ||
        sub.protocolId.toLowerCase().includes(q)
      );
    });
  }, [submissions, statusFilter, searchTerm]);

  const selectedSubmission =
    submissions.find((s) => s.id === selectedId) || null;

  useEffect(() => {
    if (!selectedId) {
      setHistory([]);
      return;
    }
    const unsub = subscribeSubmissionHistory(selectedId, setHistory);
    return () => unsub();
  }, [selectedId]);

  useEffect(() => {
    if (!showRejectInput) return;
    const raf = window.requestAnimationFrame(() => {
      rejectBoxRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
      rejectInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(raf);
  }, [showRejectInput]);

  const counts = {
    PENDENTE: submissions.filter((s) => s.status === 'PENDENTE').length,
    APROVADO: submissions.filter((s) => s.status === 'APROVADO').length,
    REJEITADO: submissions.filter((s) => s.status === 'REJEITADO').length,
    TODOS: submissions.length,
  };

  const openModal = (sub: RegistrationSubmission) => {
    setSelectedId(sub.id);
    setApprovalGender(resolveSubmissionGender(sub));
    setShowRejectInput(false);
    setShowDeleteConfirm(false);
    setRejectReason('');
    setIsEditing(false);
    setModalError(null);
  };

  const startEditing = (sub: RegistrationSubmission) => {
    setEditCongregation(sub.congregation ?? '');
    setEditPrimary({
      ...sub.primary,
      marriageDate: sub.primary.marriageDate ?? '',
    });
    setEditHasSpouse(Boolean(sub.spouse));
    setEditSpouse(
      sub.spouse
        ? { ...sub.spouse, congregation: sub.spouse.congregation ?? '' }
        : { fullName: '', birthDate: '', phone: '', congregation: '' },
    );
    setEditChildren(
      sub.children.map((c) => ({ ...c, congregation: c.congregation ?? '' })),
    );
    setShowRejectInput(false);
    setShowDeleteConfirm(false);
    setModalError(null);
    setIsEditing(true);
  };

  const handleSaveEdit = async () => {
    if (!selectedSubmission || busyAction) return;
    setModalError(null);

    if (editPrimary.fullName.trim().length < 3 || !editPrimary.birthDate) {
      setModalError('Informe nome completo e data de nascimento válidos para o titular.');
      return;
    }
    if (normalizeDigits(editPrimary.phone).length < 8) {
      setModalError('Informe um telefone válido para o titular.');
      return;
    }
    if (editHasSpouse && (editSpouse.fullName.trim().length < 3 || !editSpouse.birthDate)) {
      setModalError('Informe nome e nascimento do cônjuge ou remova o cônjuge.');
      return;
    }
    for (let i = 0; i < editChildren.length; i += 1) {
      if (editChildren[i].fullName.trim().length < 3 || !editChildren[i].birthDate) {
        setModalError(`Preencha nome e nascimento do ${i + 1}º filho(a).`);
        return;
      }
    }

    setBusyAction('edit');
    try {
      await onUpdatePending(
        selectedSubmission,
        {
          congregation: editCongregation.trim() || undefined,
          primary: {
            fullName: editPrimary.fullName.trim(),
            birthDate: editPrimary.birthDate,
            phone: editPrimary.phone.trim(),
            maritalStatus: editPrimary.maritalStatus,
            marriageDate:
              editPrimary.maritalStatus === 'Casado(a)' && editPrimary.marriageDate
                ? editPrimary.marriageDate
                : undefined,
          },
          spouse: editHasSpouse
            ? {
                fullName: editSpouse.fullName.trim(),
                birthDate: editSpouse.birthDate,
                phone: editSpouse.phone.trim(),
                congregation: editSpouse.congregation?.trim() || undefined,
              }
            : undefined,
          children: editChildren.map((c) => ({
            fullName: c.fullName.trim(),
            birthDate: c.birthDate,
            phone: c.phone.trim(),
            congregation: c.congregation?.trim() || undefined,
          })),
        },
      );
      setIsEditing(false);
    } catch {
      setModalError('Não foi possível salvar as alterações desta solicitação.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!selectedSubmission || busyAction) return;
    setBusyAction('reject');
    setModalError(null);
    try {
      await onReject(selectedSubmission, rejectReason.trim());
      setRejectReason('');
      setShowRejectInput(false);
      setSelectedId(null);
    } catch (err) {
      setModalError(formatRejectErrorMessage(err));
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmApprove = async (
    sub: RegistrationSubmission,
    genderOverride?: TitularGender,
  ) => {
    if (busyAction) return;
    setBusyAction(sub.id);
    setModalError(null);
    try {
      await onApprove(sub, genderOverride ?? resolveSubmissionGender(sub));
      setSelectedId(null);
    } catch {
      setModalError('Erro ao aprovar o cadastro no Firestore.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmDeletePending = async () => {
    if (!selectedSubmission || busyAction) return;
    setBusyAction('delete');
    setModalError(null);
    try {
      await onDeletePending(selectedSubmission);
      setShowDeleteConfirm(false);
      setSelectedId(null);
    } catch (err) {
      setModalError(
        err instanceof Error
          ? err.message
          : 'Erro ao excluir a solicitação pendente.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#D4AF37]">
          Secretaria · Conferência e Validação
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Cadastros recebidos
        </h1>
        <p className="text-sm text-zinc-400">
          Visualize as solicitações enviadas pelo formulário público, confira ou ajuste os dados da
          família e aprove ou rejeite cada registro.
        </p>
      </div>

      {/* Controles de Filtro e Busca */}
      <div className="bg-[#141419] border border-white/10 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-[#0A0A0D] border border-white/10 rounded-lg w-full lg:w-fit">
          {(
            [
              { id: 'PENDENTE', label: 'Pendentes' },
              { id: 'APROVADO', label: 'Aprovados' },
              { id: 'REJEITADO', label: 'Rejeitados' },
              { id: 'TODOS', label: 'Todos' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`min-h-[40px] px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#D4AF37] text-[#0A0A0D]'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              {tab.label} ({counts[tab.id]})
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar por nome, telefone ou protocolo..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
          />
        </div>
      </div>

      {/* Lista de Solicitações */}
      <section className="bg-[#141419] border border-white/10 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-semibold text-zinc-200">
              Nenhum cadastro encontrado nesta visualização.
            </p>
            <p className="text-xs text-zinc-400">
              Ajuste o filtro ou aguarde novos envios pelo Cadastro Público.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-white/10">
            {filtered.map((sub) => {
              const memberTotal =
                1 + (sub.spouse ? 1 : 0) + sub.children.length;
              return (
                <li
                  key={sub.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <span
                        className={`font-semibold ${
                          sub.status === 'APROVADO'
                            ? activeSourceSubmissionIds.has(sub.id)
                              ? 'text-emerald-400'
                              : 'text-amber-400'
                            : sub.status === 'PENDENTE'
                              ? 'text-[#F87171]'
                              : 'text-zinc-400'
                        }`}
                      >
                        {sub.status === 'PENDENTE'
                          ? 'Pendente'
                          : sub.status === 'APROVADO'
                            ? activeSourceSubmissionIds.has(sub.id)
                              ? 'Aprovado · Ativo no oficial'
                              : 'Aprovado (membro/família excluído)'
                            : 'Rejeitado'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-tabular">{sub.protocolId}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-tabular">
                        {memberTotal} {memberTotal === 1 ? 'integrante' : 'integrantes'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-tabular">
                        {formatDateTimeBr(sub.submittedAt)}
                      </span>
                    </div>

                    <h2 className="text-base font-bold text-white truncate">
                      {sub.primary.fullName}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-300">
                      <span className="font-tabular">{sub.primary.phone}</span>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span>{sub.primary.maritalStatus}</span>
                      <span aria-hidden="true" className="text-zinc-600">
                        ·
                      </span>
                      <span className={sub.congregation ? 'text-[#D4AF37]' : 'text-zinc-500'}>
                        {sub.congregation || 'Não informada'}
                      </span>
                      {sub.spouse && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">
                            ·
                          </span>
                          <span>Cônjuge: {sub.spouse.fullName}</span>
                        </>
                      )}
                      {sub.children.length > 0 && (
                        <>
                          <span aria-hidden="true" className="text-zinc-600">
                            ·
                          </span>
                          <span className="font-tabular">
                            {sub.children.length}{' '}
                            {sub.children.length === 1 ? 'filho(a)' : 'filhos'}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openModal(sub)}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Eye className="w-4 h-4 text-[#D4AF37]" />
                      Conferir dados
                    </button>

                    {sub.status === 'PENDENTE' && (
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => void handleConfirmApprove(sub)}
                        className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {busyAction === sub.id ? 'Aprovando...' : 'Aprovar'}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Modal de Conferência, Edição e Decisão da Secretaria */}
      {selectedSubmission && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="submission-detail-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-2xl bg-[#141419] border border-white/15 rounded-t-2xl sm:rounded-xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 sm:px-6 py-4 bg-[#0A0A0D] border-b border-white/10 flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <p className="text-xs font-tabular text-[#D4AF37]">
                  {selectedSubmission.protocolId} · {selectedSubmission.status}
                </p>
                <h2
                  id="submission-detail-title"
                  className="text-lg font-bold text-white truncate"
                >
                  {isEditing ? 'Editar Cadastro Pendente' : 'Conferência de Cadastro'}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {selectedSubmission.status === 'PENDENTE' && !isEditing && (
                  <button
                    type="button"
                    onClick={() => startEditing(selectedSubmission)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-[#D4AF37] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedId(null)}
                  aria-label="Fechar janela"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {modalError && (
              <div
                role="alert"
                className="mx-5 sm:mx-6 mt-4 p-3.5 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-xs text-red-200 shrink-0 break-words"
              >
                {modalError}
              </div>
            )}

            <div className="flex-1 min-h-0 p-5 sm:p-6 overflow-y-auto space-y-6">

              {isEditing ? (
                <div className="space-y-6">
                  <div className="space-y-4 border-b border-white/10 pb-5">
                    <h3 className="text-xs font-semibold text-[#D4AF37]">
                      Titular / Pessoa Principal
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="sm:col-span-2">
                        <label className="block text-xs text-zinc-400 mb-1">
                          Nome completo *
                        </label>
                        <input
                          type="text"
                          value={editPrimary.fullName}
                          onChange={(e) =>
                            setEditPrimary((p) => ({ ...p, fullName: e.target.value }))
                          }
                          className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">
                          Data de nascimento *
                        </label>
                        <input
                          type="date"
                          value={editPrimary.birthDate}
                          onChange={(e) =>
                            setEditPrimary((p) => ({ ...p, birthDate: e.target.value }))
                          }
                          className="w-full min-h-[44px] px-3 text-sm font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">
                          Telefone / WhatsApp *
                        </label>
                        <input
                          type="tel"
                          value={editPrimary.phone}
                          onChange={(e) =>
                            setEditPrimary((p) => ({
                              ...p,
                              phone: formatPhoneBr(e.target.value),
                            }))
                          }
                          className="w-full min-h-[44px] px-3 text-sm font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-zinc-400 mb-1">
                          Estado civil
                        </label>
                        <select
                          value={editPrimary.maritalStatus}
                          onChange={(e) => {
                            const next = e.target.value as MaritalStatus;
                            setEditPrimary((p) => ({
                              ...p,
                              maritalStatus: next,
                              marriageDate: next === 'Casado(a)' ? p.marriageDate : '',
                            }));
                            if (next !== 'Casado(a)') setEditHasSpouse(false);
                          }}
                          className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                        >
                          {MARITAL_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label
                          htmlFor="edit-submission-congregation"
                          className="block text-xs text-zinc-400 mb-1"
                        >
                          Congregação
                        </label>
                        <select
                          id="edit-submission-congregation"
                          value={editCongregation}
                          onChange={(e) => setEditCongregation(e.target.value)}
                          className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                        >
                          <option value="">Não informada</option>
                          {buildCongregationSelectOptions(
                            congregations,
                            editCongregation,
                          ).map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      {editPrimary.maritalStatus === 'Casado(a)' && (
                        <div className="sm:col-span-2">
                          <label className="block text-xs text-zinc-400 mb-1">
                            Data de casamento
                          </label>
                          <input
                            type="date"
                            value={editPrimary.marriageDate ?? ''}
                            onChange={(e) =>
                              setEditPrimary((p) => ({
                                ...p,
                                marriageDate: e.target.value,
                              }))
                            }
                            className="w-full sm:w-1/2 min-h-[44px] px-3 text-sm font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Cônjuge na edição */}
                  {editPrimary.maritalStatus === 'Casado(a)' && (
                    <div className="space-y-3 border-b border-white/10 pb-5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-xs font-semibold text-[#D4AF37]">
                          Cônjuge
                        </h3>
                        <button
                          type="button"
                          onClick={() => setEditHasSpouse((p) => !p)}
                          className="text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                        >
                          {editHasSpouse ? 'Remover cônjuge' : 'Adicionar cônjuge'}
                        </button>
                      </div>
                      {editHasSpouse && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div className="sm:col-span-2">
                            <input
                              type="text"
                              placeholder="Nome do cônjuge"
                              value={editSpouse.fullName}
                              onChange={(e) =>
                                setEditSpouse((p) => ({ ...p, fullName: e.target.value }))
                              }
                              className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                            />
                          </div>
                          <input
                            type="date"
                            value={editSpouse.birthDate}
                            onChange={(e) =>
                              setEditSpouse((p) => ({ ...p, birthDate: e.target.value }))
                            }
                            className="w-full min-h-[44px] px-3 text-sm font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                          />
                          <input
                            type="tel"
                            placeholder="Telefone"
                            value={editSpouse.phone}
                            onChange={(e) =>
                              setEditSpouse((p) => ({
                                ...p,
                                phone: formatPhoneBr(e.target.value),
                              }))
                            }
                            className="w-full min-h-[44px] px-3 text-sm font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                          />
                          <div className="sm:col-span-2">
                            <label
                              htmlFor="edit-submission-spouse-congregation"
                              className="block text-xs text-zinc-400 mb-1"
                            >
                              Congregação do cônjuge
                            </label>
                            <select
                              id="edit-submission-spouse-congregation"
                              value={editSpouse.congregation ?? ''}
                              onChange={(e) =>
                                setEditSpouse((p) => ({
                                  ...p,
                                  congregation: e.target.value,
                                }))
                              }
                              className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                            >
                              <option value="">Não informada</option>
                              {buildCongregationSelectOptions(
                                congregations,
                                editSpouse.congregation,
                              ).map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Filhos na edição */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-xs font-semibold text-[#D4AF37]">
                        Filhos ({editChildren.length})
                      </h3>
                      {editChildren.length < 10 && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditChildren((prev) => [
                              ...prev,
                              { fullName: '', birthDate: '', phone: '', congregation: '' },
                            ])
                          }
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#D4AF37] cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Adicionar
                        </button>
                      )}
                    </div>
                    {editChildren.map((child, idx) => (
                      <div
                        key={idx}
                        className="p-3.5 rounded-lg bg-[#0A0A0D] border border-white/10 space-y-2.5"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-400">{idx + 1}º Filho(a)</span>
                          <button
                            type="button"
                            onClick={() =>
                              setEditChildren((prev) =>
                                prev.filter((_, i) => i !== idx),
                              )
                            }
                            className="text-[#F87171] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remover
                          </button>
                        </div>
                        <input
                          type="text"
                          placeholder="Nome completo"
                          value={child.fullName}
                          onChange={(e) =>
                            setEditChildren((prev) =>
                              prev.map((c, i) =>
                                i === idx ? { ...c, fullName: e.target.value } : c,
                              ),
                            )
                          }
                          className="w-full min-h-[42px] px-3 text-sm text-white bg-[#141419] border border-white/15 rounded-lg"
                        />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="date"
                            value={child.birthDate}
                            onChange={(e) =>
                              setEditChildren((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, birthDate: e.target.value } : c,
                                ),
                              )
                            }
                            className="w-full min-h-[42px] px-3 text-sm font-tabular text-white bg-[#141419] border border-white/15 rounded-lg"
                          />
                          <input
                            type="tel"
                            placeholder="Telefone"
                            value={child.phone}
                            onChange={(e) =>
                              setEditChildren((prev) =>
                                prev.map((c, i) =>
                                  i === idx
                                    ? { ...c, phone: formatPhoneBr(e.target.value) }
                                    : c,
                                ),
                              )
                            }
                            className="w-full min-h-[42px] px-3 text-sm font-tabular text-white bg-[#141419] border border-white/15 rounded-lg"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`edit-submission-child-congregation-${idx}`}
                            className="block text-xs text-zinc-400 mb-1"
                          >
                            Congregação do filho(a)
                          </label>
                          <select
                            id={`edit-submission-child-congregation-${idx}`}
                            value={child.congregation ?? ''}
                            onChange={(e) =>
                              setEditChildren((prev) =>
                                prev.map((c, i) =>
                                  i === idx ? { ...c, congregation: e.target.value } : c,
                                ),
                              )
                            }
                            className="w-full min-h-[42px] px-3 text-sm text-white bg-[#141419] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                          >
                            <option value="">Não informada</option>
                            {buildCongregationSelectOptions(
                              congregations,
                              child.congregation,
                            ).map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {/* Titular */}
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold text-[#D4AF37]">
                      Titular / Pessoa Principal
                    </h3>
                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-b border-white/10 pb-5">
                      <div>
                        <dt className="text-xs text-zinc-400">Nome completo</dt>
                        <dd className="font-semibold text-white mt-0.5">
                          {selectedSubmission.primary.fullName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-zinc-400">Data de nascimento</dt>
                        <dd className="font-tabular text-white mt-0.5">
                          {formatDateBr(selectedSubmission.primary.birthDate)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-zinc-400">Telefone / WhatsApp</dt>
                        <dd className="font-tabular text-white mt-0.5">
                          {selectedSubmission.primary.phone}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-zinc-400">Estado civil</dt>
                        <dd className="text-white mt-0.5">
                          {selectedSubmission.primary.maritalStatus}
                          {selectedSubmission.primary.marriageDate
                            ? ` · Casamento em ${formatDateBr(selectedSubmission.primary.marriageDate)}`
                            : ''}
                        </dd>
                      </div>
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-zinc-400">Congregação</dt>
                        <dd className="text-white mt-0.5">
                          {selectedSubmission.congregation || 'Não informada'}
                        </dd>
                      </div>
                    </dl>

                    {selectedSubmission.status === 'PENDENTE' && (
                      <div className="p-3.5 rounded-lg bg-[#0A0A0D] border border-[#D4AF37]/30 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                        <div className="space-y-0.5 min-w-0">
                          <p className="text-xs text-zinc-400">
                            Nome da família ao aprovar
                          </p>
                          <p className="text-sm font-bold text-[#D4AF37] truncate">
                            {buildOfficialFamilyName(
                              selectedSubmission.primary.fullName,
                              approvalGender,
                            )}
                          </p>
                        </div>
                        <select
                          aria-label="Tratamento na família"
                          value={approvalGender}
                          onChange={(e) =>
                            setApprovalGender(e.target.value as TitularGender)
                          }
                          className="min-h-[38px] px-3 py-1.5 text-xs font-semibold text-white bg-[#141419] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37] shrink-0"
                        >
                          <option value="MASCULINO">Irmão (Masculino)</option>
                          <option value="FEMININO">Irmã (Feminino)</option>
                        </select>
                      </div>
                    )}
                  </div>

                  {/* Cônjuge */}
                  {selectedSubmission.spouse && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold text-[#D4AF37]">Cônjuge</h3>
                      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-b border-white/10 pb-5">
                        <div>
                          <dt className="text-xs text-zinc-400">Nome completo</dt>
                          <dd className="font-semibold text-white mt-0.5">
                            {selectedSubmission.spouse.fullName}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-zinc-400">Data de nascimento</dt>
                          <dd className="font-tabular text-white mt-0.5">
                            {formatDateBr(selectedSubmission.spouse.birthDate)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-zinc-400">Telefone / WhatsApp</dt>
                          <dd className="font-tabular text-white mt-0.5">
                            {selectedSubmission.spouse.phone || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-xs text-zinc-400">Congregação</dt>
                          <dd className="text-white mt-0.5">
                            {selectedSubmission.spouse.congregation || 'Não informada'}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  )}

                  {/* Filhos */}
                  {selectedSubmission.children.length > 0 && (
                    <div className="space-y-3">
                      <h3 className="text-xs font-semibold text-[#D4AF37] flex items-center gap-2">
                        <Users className="w-3.5 h-3.5" />
                        <span>Filhos ({selectedSubmission.children.length})</span>
                      </h3>
                      <ul className="divide-y divide-white/10 border border-white/10 rounded-lg overflow-hidden">
                        {selectedSubmission.children.map((child, idx) => (
                          <li
                            key={idx}
                            className="px-4 py-3 bg-[#0A0A0D] flex flex-wrap items-center justify-between gap-2 text-sm"
                          >
                            <div className="min-w-0">
                              <span className="font-medium text-white">
                                {child.fullName}
                              </span>
                              <span className="block text-xs text-zinc-400 mt-0.5">
                                Congregação: {child.congregation || 'Não informada'}
                              </span>
                            </div>
                            <span className="text-xs font-tabular text-zinc-400">
                              Nasc.: {formatDateBr(child.birthDate)}
                              {child.phone ? ` · ${child.phone}` : ''}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Motivo se rejeitado */}
                  {selectedSubmission.status === 'REJEITADO' &&
                    selectedSubmission.rejectionReason && (
                      <div className="p-4 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/40 text-xs text-red-200">
                        <strong>Motivo da rejeição:</strong>{' '}
                        {selectedSubmission.rejectionReason}
                      </div>
                    )}

                  {/* Caixa de confirmação de exclusão de cadastro pendente */}
                  {showDeleteConfirm &&
                    canDelete &&
                    selectedSubmission.status === 'PENDENTE' && (
                      <div className="p-4 rounded-lg bg-[#B91C1C]/10 border border-[#B91C1C]/50 space-y-3">
                        <p className="text-xs font-bold text-[#F87171]">
                          Confirmar exclusão de cadastro pendente
                        </p>
                        <div className="text-xs text-zinc-200 space-y-1.5 leading-relaxed">
                          <p>
                            O que será afetado ao confirmar:
                          </p>
                          <ul className="list-disc pl-5 space-y-1 text-zinc-300">
                            <li>
                              Exclusão permanente da solicitação{' '}
                              <span className="font-tabular text-white">
                                {selectedSubmission.protocolId}
                              </span>{' '}
                              em nome de{' '}
                              <strong className="text-white">
                                {selectedSubmission.primary.fullName}
                              </strong>
                              {selectedSubmission.spouse
                                ? ` (incluindo cônjuge ${selectedSubmission.spouse.fullName})`
                                : ''}
                              {selectedSubmission.children.length > 0
                                ? ` e ${selectedSubmission.children.length} ${selectedSubmission.children.length === 1 ? 'filho(a)' : 'filhos'}`
                                : ''}
                              .
                            </li>
                            <li>
                              Nenhum membro oficial nem família foi criado a partir desta
                              solicitação.
                            </li>
                            <li>
                              A exclusão será registrada de forma permanente no histórico de
                              auditoria.
                            </li>
                          </ul>
                        </div>
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setShowDeleteConfirm(false)}
                            className="min-h-[40px] px-3 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            disabled={busyAction !== null}
                            onClick={() => void handleConfirmDeletePending()}
                            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {busyAction === 'delete'
                              ? 'Excluindo...'
                              : 'Confirmar exclusão'}
                          </button>
                        </div>
                      </div>
                    )}

                  {/* Histórico da Solicitação */}
                  {history.length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-white/10">
                      <h3 className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>Histórico de ações</span>
                      </h3>
                      <ul className="space-y-2">
                        {history.map((entry) => (
                          <li
                            key={entry.id}
                            className="p-3 rounded-lg bg-[#0A0A0D] border border-white/10 text-xs space-y-1"
                          >
                            <p className="text-zinc-200">{entry.summary}</p>
                            <p className="text-zinc-500 font-tabular">
                              {entry.actorEmail} · {formatDateTimeBr(entry.createdAt)}
                            </p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>

            {selectedSubmission.status === 'PENDENTE' && !isEditing && showRejectInput && (
              <div
                ref={rejectBoxRef}
                className="px-5 sm:px-6 py-4 bg-[#110D10] border-t border-[#B91C1C]/50 space-y-3 shrink-0"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="rejectReasonInput"
                    className="block text-xs font-semibold text-red-200"
                  >
                    Motivo da rejeição (opcional)
                  </label>
                  <span className="text-[11px] font-tabular text-zinc-400">
                    {selectedSubmission.protocolId}
                  </span>
                </div>
                <textarea
                  ref={rejectInputRef}
                  id="rejectReasonInput"
                  rows={2}
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  placeholder="Ex.: Cadastro duplicado ou dados incompletos."
                  className="w-full px-3 py-2 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#B91C1C]"
                />
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    disabled={busyAction === 'reject'}
                    onClick={() => setShowRejectInput(false)}
                    className="min-h-[40px] px-3.5 rounded-lg border border-white/15 text-xs font-semibold text-zinc-300 hover:text-white disabled:opacity-50 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleConfirmReject()}
                    className="min-h-[40px] px-4 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                  >
                    {busyAction === 'reject'
                      ? 'Rejeitando...'
                      : 'Confirmar rejeição'}
                  </button>
                </div>
              </div>
            )}

            {selectedSubmission.status === 'PENDENTE' && (
              <div className="px-5 sm:px-6 py-4 bg-[#0A0A0D] border-t border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
                {isEditing ? (
                  <div className="w-full flex items-center justify-end gap-3">
                    <button
                      type="button"
                      onClick={() => setIsEditing(false)}
                      className="min-h-[44px] px-4 py-2 rounded-lg border border-white/15 text-xs sm:text-sm font-semibold text-zinc-300 hover:text-white cursor-pointer"
                    >
                      Cancelar edição
                    </button>
                    <button
                      type="button"
                      disabled={busyAction !== null}
                      onClick={() => void handleSaveEdit()}
                      className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs sm:text-sm font-bold cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      {busyAction === 'edit' ? 'Salvando...' : 'Salvar alterações'}
                    </button>
                  </div>
                ) : (
                  <>
                    <div>
                      {canDelete ? (
                        <button
                          type="button"
                          onClick={() => {
                            setShowRejectInput(false);
                            setShowDeleteConfirm((prev) => !prev);
                          }}
                          className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#B91C1C]/60 text-[#F87171] hover:bg-[#B91C1C]/15 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          Excluir cadastro
                        </button>
                      ) : (
                        <span className="text-xs text-zinc-500">
                          Exclusões restritas ao Administrador Geral
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setShowDeleteConfirm(false);
                          setModalError(null);
                          setShowRejectInput(true);
                        }}
                        className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-[#B91C1C]/60 text-[#F87171] hover:bg-[#B91C1C]/15 text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <XCircle className="w-4 h-4" />
                        Rejeitar
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() =>
                          void handleConfirmApprove(selectedSubmission, approvalGender)
                        }
                        className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        {busyAction === selectedSubmission.id
                          ? 'Aprovando...'
                          : 'Aprovar cadastro'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
