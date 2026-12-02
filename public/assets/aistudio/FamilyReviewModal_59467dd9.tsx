import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Link2,
  Loader2,
  Save,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { FAMILY_ROLE_LABELS, FIELD_LIMITS, MARITAL_STATUS_OPTIONS } from '../../constants/churchData';
import {
  approveSingleMember,
  approveWholeFamily,
  findDuplicatesForMember,
  linkMemberToExistingFamily,
  rejectSingleMember,
  rejectWholeFamily,
  subscribeEntityAuditLogs,
  updateMemberWithAudit,
} from '../../services/memberService';
import type {
  AuditLogEntry,
  Family,
  FamilyRole,
  LegacyMemberRegistration,
  MaritalStatus,
  MemberPerson,
} from '../../types/church';
import {
  formatDatePtBr,
  formatPhoneBrazil,
  formatTimestampPtBr,
} from '../../utils/formatters';

interface FamilyReviewModalProps {
  family: Family;
  familyMembers: MemberPerson[];
  allFamilies: Family[];
  allMembers: MemberPerson[];
  legacyRegistrations: LegacyMemberRegistration[];
  adminUser: User;
  onClose: () => void;
  onActionSuccess: (message: string) => void;
}

export function FamilyReviewModal({
  family,
  familyMembers,
  allFamilies,
  allMembers,
  legacyRegistrations,
  adminUser,
  onClose,
  onActionSuccess,
}: FamilyReviewModalProps) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [familyLogs, setFamilyLogs] = useState<AuditLogEntry[]>([]);

  const [showFamilyRejectBox, setShowFamilyRejectBox] = useState(false);
  const [familyRejectReason, setFamilyRejectReason] = useState(family.rejectionReason || '');

  // Estado por integrante (edição, rejeição, vínculo, histórico)
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    fullName: string;
    birthDate: string;
    phone: string;
    familyRole: FamilyRole;
    maritalStatus: MaritalStatus | '';
    marriageDate: string;
  }>({
    fullName: '',
    birthDate: '',
    phone: '',
    familyRole: 'RESPONSAVEL',
    maritalStatus: '',
    marriageDate: '',
  });

  const [rejectingMemberId, setRejectingMemberId] = useState<string | null>(null);
  const [memberRejectReason, setMemberRejectReason] = useState('');

  const [linkingMemberId, setLinkingMemberId] = useState<string | null>(null);
  const [targetFamilyId, setTargetFamilyId] = useState('');
  const [approveOnLink, setApproveOnLink] = useState(true);

  const [expandedLogsMemberId, setExpandedLogsMemberId] = useState<string | null>(null);
  const [memberLogs, setMemberLogs] = useState<AuditLogEntry[]>([]);

  const familiesById = new Map(allFamilies.map((f) => [f.id, f]));
  const otherFamilies = allFamilies.filter(
    (f) => f.id !== family.id && f.status !== 'REJEITADO',
  );

  useEffect(() => {
    const unsub = subscribeEntityAuditLogs('families', family.id, setFamilyLogs);
    return () => unsub();
  }, [family.id]);

  useEffect(() => {
    if (!expandedLogsMemberId) {
      setMemberLogs([]);
      return;
    }
    const unsub = subscribeEntityAuditLogs('members', expandedLogsMemberId, setMemberLogs);
    return () => unsub();
  }, [expandedLogsMemberId]);

  const sortedMembers = [...familyMembers].sort((a, b) => a.slotIndex - b.slotIndex);
  const hasPendingMembers = sortedMembers.some((m) => m.status === 'PENDENTE');

  const handleApproveFamily = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await approveWholeFamily(family, sortedMembers, adminUser);
      onActionSuccess(`Família de ${family.primaryName} aprovada.`);
      onClose();
    } catch {
      setErrorMsg('Não foi possível aprovar a família.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectFamily = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await rejectWholeFamily(family, sortedMembers, familyRejectReason, adminUser);
      onActionSuccess(`Família de ${family.primaryName} rejeitada.`);
      onClose();
    } catch {
      setErrorMsg('Não foi possível rejeitar a família.');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveOne = async (member: MemberPerson) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await approveSingleMember(member, sortedMembers, adminUser);
      onActionSuccess(`Integrante ${member.fullName} aprovado individualmente.`);
    } catch {
      setErrorMsg('Erro ao aprovar o integrante.');
    } finally {
      setBusy(false);
    }
  };

  const handleRejectOne = async (member: MemberPerson, customReason?: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await rejectSingleMember(
        member,
        customReason ?? memberRejectReason,
        sortedMembers,
        adminUser,
      );
      setRejectingMemberId(null);
      setMemberRejectReason('');
      onActionSuccess(`Integrante ${member.fullName} marcado como rejeitado.`);
    } catch {
      setErrorMsg('Erro ao rejeitar o integrante.');
    } finally {
      setBusy(false);
    }
  };

  const startEditingMember = (member: MemberPerson) => {
    setEditingMemberId(member.id);
    setRejectingMemberId(null);
    setLinkingMemberId(null);
    setEditForm({
      fullName: member.fullName,
      birthDate: member.birthDate,
      phone: member.phone || '',
      familyRole: member.familyRole,
      maritalStatus: member.maritalStatus || '',
      marriageDate: member.marriageDate || '',
    });
  };

  const handleSaveMemberEdit = async (e: FormEvent, member: MemberPerson) => {
    e.preventDefault();
    if (editForm.fullName.trim().length < FIELD_LIMITS.fullName.min) {
      setErrorMsg('Nome completo deve ter ao menos 3 caracteres.');
      return;
    }
    if (editForm.familyRole !== 'FILHO' && editForm.phone.replace(/\D/g, '').length < 8) {
      setErrorMsg('Responsável e Cônjuge precisam de telefone válido.');
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    try {
      await updateMemberWithAudit(member, editForm, adminUser);
      setEditingMemberId(null);
      onActionSuccess(`Dados de ${editForm.fullName} atualizados e registrados no histórico.`);
    } catch {
      setErrorMsg('Erro ao salvar alterações do integrante.');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkMember = async (member: MemberPerson) => {
    const target = familiesById.get(targetFamilyId);
    if (!target) {
      setErrorMsg('Selecione a família de destino para vincular este integrante.');
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await linkMemberToExistingFamily(
        member,
        target,
        sortedMembers,
        approveOnLink,
        adminUser,
      );
      setLinkingMemberId(null);
      setTargetFamilyId('');
      onActionSuccess(`${member.fullName} vinculado à família ${target.primaryName}.`);
    } catch {
      setErrorMsg('Não foi possível vincular o integrante à família selecionada.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="family-modal-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      <div className="w-full sm:max-w-4xl bg-white text-zinc-900 rounded-t-2xl sm:rounded-xl border border-zinc-200 max-h-[92vh] flex flex-col overflow-hidden">
        {/* Cabeçalho */}
        <div className="px-5 sm:px-6 py-4 bg-[#16161B] text-white flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#C8A24A]">
              Família {family.id} · {family.registrationType} · {family.status}
            </p>
            <h2 id="family-modal-title" className="text-lg font-bold text-white truncate">
              Família de {family.primaryName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar janela"
            className="min-h-[44px] min-w-[44px] rounded-lg border border-white/15 flex items-center justify-center text-zinc-300 hover:text-white hover:border-white/40 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-900 text-sm">
              {errorMsg}
            </div>
          )}

          {/* Barra geral da família */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b border-zinc-200">
            <div className="text-xs text-zinc-600 space-y-0.5">
              <p>
                Enviado em{' '}
                <span className="font-mono-tabular font-medium text-zinc-900">
                  {formatTimestampPtBr(family.createdAt)}
                </span>{' '}
                · <span className="font-mono-tabular">{sortedMembers.length}</span> integrante(s)
              </p>
              {family.reviewedByEmail && (
                <p>Última análise por {family.reviewedByEmail}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasPendingMembers && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleApproveFamily}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Aprovar toda a família
                </button>
              )}
              {family.status !== 'REJEITADO' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowFamilyRejectBox((p) => !p)}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  Rejeitar família
                </button>
              )}
            </div>
          </div>

          {showFamilyRejectBox && (
            <div className="p-4 rounded-lg bg-red-50 border border-red-200 space-y-3">
              <label className="block text-xs font-semibold text-red-950">
                Motivo da rejeição da família (opcional)
              </label>
              <textarea
                rows={2}
                maxLength={FIELD_LIMITS.rejectionReason.max}
                value={familyRejectReason}
                onChange={(e) => setFamilyRejectReason(e.target.value)}
                placeholder="Ex.: Cadastro duplicado completo."
                className="w-full px-3 py-2 text-sm bg-white border border-red-200 rounded-lg focus:outline-none focus:border-[#B91C1C]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowFamilyRejectBox(false)}
                  className="min-h-[38px] px-3 text-xs font-semibold text-zinc-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleRejectFamily}
                  className="min-h-[38px] px-4 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
                >
                  Confirmar rejeição da família
                </button>
              </div>
            </div>
          )}

          {/* Lista de Integrantes com Aprovação Individual + Análise de Duplicidade */}
          <section className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-950">
              <Users className="w-4 h-4 text-[#C8A24A]" />
              <span>Integrantes da Família (análise e aprovação individual)</span>
            </div>

            {sortedMembers.length === 0 ? (
              <p className="text-sm text-zinc-500">
                Nenhum integrante vinculado diretamente a esta família no momento.
              </p>
            ) : (
              <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xl overflow-hidden">
                {sortedMembers.map((member) => {
                  const duplicates = findDuplicatesForMember(
                    member,
                    allMembers,
                    legacyRegistrations,
                  );
                  const firstMatchedFamilyId = duplicates.find((d) => d.matchedMember)?.matchedMember
                    ?.familyId;
                  const isEditing = editingMemberId === member.id;
                  const isRejecting = rejectingMemberId === member.id;
                  const isLinking = linkingMemberId === member.id;
                  const isLogsOpen = expandedLogsMemberId === member.id;

                  return (
                    <div key={member.id} className="p-4 sm:p-5 bg-white space-y-3">
                      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-bold text-zinc-900">
                              {FAMILY_ROLE_LABELS[member.familyRole]}
                            </span>
                            <span aria-hidden="true" className="text-zinc-300">
                              ·
                            </span>
                            <span
                              className={`font-bold ${
                                member.status === 'APROVADO'
                                  ? 'text-emerald-700'
                                  : member.status === 'PENDENTE'
                                    ? 'text-[#B91C1C]'
                                    : 'text-zinc-500'
                              }`}
                            >
                              {member.status}
                            </span>
                            <span aria-hidden="true" className="text-zinc-300">
                              ·
                            </span>
                            <span className="font-mono-tabular text-zinc-500">{member.id}</span>
                          </div>

                          <h3 className="text-base font-bold text-zinc-950">{member.fullName}</h3>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-zinc-600">
                            <span className="font-mono-tabular">
                              Nascimento: {formatDatePtBr(member.birthDate)}
                            </span>
                            <span aria-hidden="true" className="text-zinc-300">
                              ·
                            </span>
                            <span className="font-mono-tabular">
                              Telefone/WhatsApp: {member.phone || 'Não informado'}
                            </span>
                            <span aria-hidden="true" className="text-zinc-300">
                              ·
                            </span>
                            <span>
                              Estado civil: {member.maritalStatus || 'Não informado'}
                            </span>
                            {member.maritalStatus === 'Casado(a)' && (
                              <>
                                <span aria-hidden="true" className="text-zinc-300">
                                  ·
                                </span>
                                <span className="font-mono-tabular">
                                  Casamento:{' '}
                                  {member.marriageDate
                                    ? formatDatePtBr(member.marriageDate)
                                    : 'Não informada'}
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Ações individuais por integrante */}
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {member.status !== 'APROVADO' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleApproveOne(member)}
                              className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Aprovar
                            </button>
                          )}

                          {member.status !== 'REJEITADO' && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => {
                                setRejectingMemberId(isRejecting ? null : member.id);
                                setEditingMemberId(null);
                                setLinkingMemberId(null);
                                setMemberRejectReason('');
                              }}
                              className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Rejeitar
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              isEditing ? setEditingMemberId(null) : startEditingMember(member)
                            }
                            className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-zinc-300 hover:bg-zinc-50 text-zinc-800 text-xs font-semibold cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar
                          </button>

                          {otherFamilies.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setLinkingMemberId(isLinking ? null : member.id);
                                setTargetFamilyId(
                                  firstMatchedFamilyId && firstMatchedFamilyId !== family.id
                                    ? firstMatchedFamilyId
                                    : otherFamilies[0]?.id || '',
                                );
                                setEditingMemberId(null);
                                setRejectingMemberId(null);
                              }}
                              className="inline-flex items-center gap-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-zinc-300 hover:bg-zinc-50 text-zinc-800 text-xs font-semibold cursor-pointer"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              Vincular família
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLogsMemberId(isLogsOpen ? null : member.id)
                            }
                            className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1.5 rounded-lg text-zinc-600 hover:text-zinc-950 text-xs font-medium cursor-pointer"
                          >
                            <History className="w-3.5 h-3.5" />
                            Histórico
                          </button>
                        </div>
                      </div>

                      {/* Alerta automático de duplicidade (exclusivo Secretaria) */}
                      {duplicates.length > 0 && (
                        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-xs space-y-2">
                          <div className="flex items-center gap-1.5 font-bold">
                            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
                            <span>
                              Possível cadastro duplicado detectado ({duplicates.length})
                            </span>
                          </div>
                          <ul className="space-y-1.5">
                            {duplicates.map((dup, idx) => {
                              if (dup.source === 'MEMBER' && dup.matchedMember) {
                                const matchedFam = familiesById.get(dup.matchedMember.familyId);
                                return (
                                  <li key={idx} className="leading-relaxed">
                                    Correspondência por{' '}
                                    <strong>
                                      {dup.matchReason === 'TELEFONE'
                                        ? 'Telefone idêntico'
                                        : 'Nome + Data de nascimento'}
                                    </strong>{' '}
                                    com <strong>{dup.matchedMember.fullName}</strong> (
                                    {dup.matchedMember.status} · Família:{' '}
                                    {matchedFam?.primaryName || dup.matchedMember.familyId}).
                                  </li>
                                );
                              }
                              if (dup.source === 'LEGACY' && dup.matchedLegacy) {
                                return (
                                  <li key={idx} className="leading-relaxed">
                                    Correspondência em <strong>Cadastro Anterior</strong> por{' '}
                                    <strong>
                                      {dup.matchReason === 'TELEFONE'
                                        ? 'Telefone idêntico'
                                        : 'Nome + Data de nascimento'}
                                    </strong>{' '}
                                    com <strong>{dup.matchedLegacy.fullName}</strong> (
                                    {dup.matchedLegacy.status}).
                                  </li>
                                );
                              }
                              return null;
                            })}
                          </ul>
                          {member.status === 'PENDENTE' && (
                            <div className="pt-1 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  handleRejectOne(
                                    member,
                                    'Duplicidade confirmada pela secretaria; cadastro original preservado.',
                                  )
                                }
                                className="min-h-[34px] px-3 py-1 rounded bg-amber-900 hover:bg-amber-950 text-white text-xs font-semibold cursor-pointer"
                              >
                                Rejeitar como duplicado (manter original)
                              </button>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Formulário inline de edição do integrante */}
                      {isEditing && (
                        <form
                          onSubmit={(e) => handleSaveMemberEdit(e, member)}
                          className="p-4 rounded-lg bg-zinc-50 border border-zinc-200 space-y-3"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="sm:col-span-2">
                              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                                Nome completo *
                              </label>
                              <input
                                type="text"
                                required
                                maxLength={FIELD_LIMITS.fullName.max}
                                value={editForm.fullName}
                                onChange={(e) =>
                                  setEditForm((p) => ({ ...p, fullName: e.target.value }))
                                }
                                className="w-full min-h-[42px] px-3 py-1.5 text-sm bg-white border border-zinc-300 rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                                Data de nascimento *
                              </label>
                              <input
                                type="date"
                                required
                                value={editForm.birthDate}
                                onChange={(e) =>
                                  setEditForm((p) => ({ ...p, birthDate: e.target.value }))
                                }
                                className="w-full min-h-[42px] px-3 py-1.5 text-sm font-mono-tabular bg-white border border-zinc-300 rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                                Telefone / WhatsApp
                              </label>
                              <input
                                type="tel"
                                maxLength={FIELD_LIMITS.phone.max}
                                value={editForm.phone}
                                onChange={(e) =>
                                  setEditForm((p) => ({
                                    ...p,
                                    phone: formatPhoneBrazil(e.target.value),
                                  }))
                                }
                                className="w-full min-h-[42px] px-3 py-1.5 text-sm font-mono-tabular bg-white border border-zinc-300 rounded-lg"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                                Vínculo familiar
                              </label>
                              <select
                                value={editForm.familyRole}
                                onChange={(e) =>
                                  setEditForm((p) => ({
                                    ...p,
                                    familyRole: e.target.value as FamilyRole,
                                  }))
                                }
                                className="w-full min-h-[42px] px-3 py-1.5 text-sm bg-white border border-zinc-300 rounded-lg"
                              >
                                <option value="RESPONSAVEL">Responsável</option>
                                <option value="CONJUGE">Cônjuge</option>
                                <option value="FILHO">Filho(a)</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                                Estado civil
                              </label>
                              <select
                                value={editForm.maritalStatus}
                                onChange={(e) => {
                                  const next = e.target.value as MaritalStatus | '';
                                  setEditForm((p) => ({
                                    ...p,
                                    maritalStatus: next,
                                    marriageDate: next === 'Casado(a)' ? p.marriageDate : '',
                                  }));
                                }}
                                className="w-full min-h-[42px] px-3 py-1.5 text-sm bg-white border border-zinc-300 rounded-lg"
                              >
                                {!member.maritalStatus && (
                                  <option value="">Não informado</option>
                                )}
                                {MARITAL_STATUS_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </div>
                            {editForm.maritalStatus === 'Casado(a)' && (
                              <div className="sm:col-span-2">
                                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                                  Data do casamento{' '}
                                  <span className="font-normal text-zinc-500">(opcional)</span>
                                </label>
                                <input
                                  type="date"
                                  value={editForm.marriageDate}
                                  onChange={(e) =>
                                    setEditForm((p) => ({
                                      ...p,
                                      marriageDate: e.target.value,
                                    }))
                                  }
                                  className="w-full min-h-[42px] px-3 py-1.5 text-sm font-mono-tabular bg-white border border-zinc-300 rounded-lg"
                                />
                              </div>
                            )}
                          </div>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingMemberId(null)}
                              className="min-h-[38px] px-3 text-xs font-semibold text-zinc-600 cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="submit"
                              disabled={busy}
                              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 rounded-lg bg-[#0B0B0E] text-white text-xs font-semibold cursor-pointer"
                            >
                              <Save className="w-3.5 h-3.5 text-[#C8A24A]" />
                              Salvar alterações
                            </button>
                          </div>
                        </form>
                      )}

                      {/* Caixa inline de rejeição individual */}
                      {isRejecting && (
                        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 space-y-2.5">
                          <label className="block text-xs font-semibold text-red-950">
                            Motivo da rejeição deste integrante (opcional)
                          </label>
                          <input
                            type="text"
                            maxLength={FIELD_LIMITS.rejectionReason.max}
                            value={memberRejectReason}
                            onChange={(e) => setMemberRejectReason(e.target.value)}
                            placeholder="Ex.: Pessoa já cadastrada anteriormente."
                            className="w-full min-h-[40px] px-3 py-1.5 text-sm bg-white border border-red-200 rounded-lg"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setRejectingMemberId(null)}
                              className="min-h-[36px] px-3 text-xs font-semibold text-zinc-600 cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRejectOne(member)}
                              className="min-h-[36px] px-4 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirmar rejeição
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Vincular a família já existente */}
                      {isLinking && (
                        <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-300 space-y-3">
                          <p className="text-xs font-bold text-zinc-900">
                            Vincular {member.fullName} a uma família já existente
                          </p>
                          <select
                            value={targetFamilyId}
                            onChange={(e) => setTargetFamilyId(e.target.value)}
                            className="w-full min-h-[42px] px-3 py-1.5 text-sm bg-white border border-zinc-300 rounded-lg"
                          >
                            {otherFamilies.map((f) => (
                              <option key={f.id} value={f.id}>
                                {f.primaryName} ({f.status} · {f.id})
                              </option>
                            ))}
                          </select>
                          <label className="flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={approveOnLink}
                              onChange={(e) => setApproveOnLink(e.target.checked)}
                              className="h-4 w-4 rounded border-zinc-400 text-emerald-700"
                            />
                            <span>Aprovar este integrante automaticamente ao vincular</span>
                          </label>
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setLinkingMemberId(null)}
                              className="min-h-[36px] px-3 text-xs font-semibold text-zinc-600 cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleLinkMember(member)}
                              className="min-h-[36px] px-4 rounded-lg bg-[#0B0B0E] text-white text-xs font-semibold cursor-pointer"
                            >
                              Confirmar vínculo familiar
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Histórico individual do integrante */}
                      {isLogsOpen && (
                        <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 space-y-2 text-xs">
                          <p className="font-bold text-zinc-800">
                            Histórico de alterações de {member.fullName}
                          </p>
                          {memberLogs.length === 0 ? (
                            <p className="text-zinc-500">Nenhuma alteração registrada ainda.</p>
                          ) : (
                            <ul className="space-y-1.5">
                              {memberLogs.map((log) => (
                                <li key={log.id} className="text-zinc-700">
                                  <span className="font-mono-tabular text-zinc-500">
                                    {formatTimestampPtBr(log.createdAt)}
                                  </span>{' '}
                                  · {log.summary}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Histórico da Família */}
          <section className="pt-4 border-t border-zinc-200 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-950">
              <History className="w-4 h-4 text-[#C8A24A]" />
              <span>Histórico da Família</span>
            </div>

            {familyLogs.length === 0 ? (
              <p className="text-xs text-zinc-500">
                Nenhuma alteração registrada para esta família até o momento.
              </p>
            ) : (
              <ul className="divide-y divide-zinc-100 border border-zinc-200 rounded-lg overflow-hidden">
                {familyLogs.map((log) => (
                  <li key={log.id} className="p-3.5 bg-zinc-50/50 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-zinc-900">
                        {log.action} {log.changedFields ? `· ${log.changedFields}` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-tabular text-zinc-500">
                        <Clock className="w-3 h-3" />
                        {formatTimestampPtBr(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-zinc-700">{log.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {busy && (
            <div className="flex items-center gap-2 text-xs text-zinc-600">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Processando operação...
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
