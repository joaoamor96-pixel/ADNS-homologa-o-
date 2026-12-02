import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  CheckCircle2,
  Clock,
  Edit3,
  History,
  Loader2,
  Save,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { FAMILY_ROLE_LABELS, FIELD_LIMITS, MARITAL_STATUS_OPTIONS } from '../../constants/churchData';
import {
  approveSingleMember,
  rejectSingleMember,
  subscribeEntityAuditLogs,
  updateMemberWithAudit,
} from '../../services/memberService';
import type {
  AuditLogEntry,
  Family,
  FamilyRole,
  MaritalStatus,
  MemberPerson,
} from '../../types/church';
import {
  formatDatePtBr,
  formatPhoneBrazil,
  formatTimestampPtBr,
} from '../../utils/formatters';

interface MemberEditModalProps {
  member: MemberPerson;
  family: Family | undefined;
  familyMembers: MemberPerson[];
  adminUser: User;
  onClose: () => void;
  onOpenFamily: (familyId: string) => void;
  onActionSuccess: (message: string) => void;
}

export function MemberEditModal({
  member,
  family,
  familyMembers,
  adminUser,
  onClose,
  onOpenFamily,
  onActionSuccess,
}: MemberEditModalProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectionReason, setRejectionReason] = useState(member.rejectionReason || '');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);

  const [editForm, setEditForm] = useState<{
    fullName: string;
    birthDate: string;
    phone: string;
    familyRole: FamilyRole;
    maritalStatus: MaritalStatus | '';
    marriageDate: string;
  }>({
    fullName: member.fullName,
    birthDate: member.birthDate,
    phone: member.phone || '',
    familyRole: member.familyRole,
    maritalStatus: member.maritalStatus || '',
    marriageDate: member.marriageDate || '',
  });

  useEffect(() => {
    setEditForm({
      fullName: member.fullName,
      birthDate: member.birthDate,
      phone: member.phone || '',
      familyRole: member.familyRole,
      maritalStatus: member.maritalStatus || '',
      marriageDate: member.marriageDate || '',
    });
    setRejectionReason(member.rejectionReason || '');
  }, [member]);

  useEffect(() => {
    const unsub = subscribeEntityAuditLogs('members', member.id, setLogs);
    return () => unsub();
  }, [member.id]);

  const handleSave = async (e: FormEvent) => {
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
      setIsEditing(false);
      onActionSuccess('Dados do integrante atualizados e registrados no histórico.');
    } catch {
      setErrorMsg('Não foi possível salvar as alterações.');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await approveSingleMember(member, familyMembers, adminUser);
      onActionSuccess(`${member.fullName} aprovado com sucesso.`);
      onClose();
    } catch {
      setErrorMsg('Erro ao aprovar o cadastro.');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async () => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await rejectSingleMember(member, rejectionReason, familyMembers, adminUser);
      onActionSuccess(`${member.fullName} marcado como rejeitado.`);
      onClose();
    } catch {
      setErrorMsg('Erro ao rejeitar o cadastro.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="member-modal-title"
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
    >
      <div className="w-full sm:max-w-2xl bg-white text-zinc-900 rounded-t-2xl sm:rounded-xl border border-zinc-200 max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 sm:px-6 py-4 bg-[#16161B] text-white flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#C8A24A]">
              {FAMILY_ROLE_LABELS[member.familyRole]} · {member.status} · {member.id}
            </p>
            <h2 id="member-modal-title" className="text-lg font-bold text-white truncate">
              {member.fullName}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="min-h-[44px] min-w-[44px] rounded-lg border border-white/15 flex items-center justify-center text-zinc-300 hover:text-white cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 text-sm">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-zinc-200">
            <button
              type="button"
              onClick={() => onOpenFamily(member.familyId)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-900 text-xs font-semibold cursor-pointer"
            >
              <Users className="w-4 h-4 text-[#B91C1C]" />
              Ver família completa ({family?.primaryName || member.familyId})
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {!isEditing && (
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(true);
                    setShowRejectBox(false);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-zinc-300 text-zinc-800 text-xs font-semibold cursor-pointer"
                >
                  <Edit3 className="w-4 h-4" />
                  Editar
                </button>
              )}
              {!isEditing && member.status !== 'APROVADO' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleApprove}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Aprovar
                </button>
              )}
              {!isEditing && member.status !== 'REJEITADO' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowRejectBox((p) => !p)}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold cursor-pointer"
                >
                  <XCircle className="w-4 h-4" />
                  Rejeitar
                </button>
              )}
            </div>
          </div>

          {showRejectBox && !isEditing && (
            <div className="p-4 rounded-lg bg-red-50 border border-red-200 space-y-3">
              <label className="block text-xs font-semibold text-red-950">
                Motivo da rejeição (opcional)
              </label>
              <input
                type="text"
                maxLength={FIELD_LIMITS.rejectionReason.max}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-white border border-red-200 rounded-lg"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowRejectBox(false)}
                  className="min-h-[38px] px-3 text-xs font-semibold text-zinc-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReject}
                  className="min-h-[38px] px-4 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold cursor-pointer"
                >
                  Confirmar rejeição
                </button>
              </div>
            </div>
          )}

          {isEditing ? (
            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Nome completo *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={FIELD_LIMITS.fullName.max}
                    value={editForm.fullName}
                    onChange={(e) => setEditForm((p) => ({ ...p, fullName: e.target.value }))}
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-zinc-300 rounded-lg"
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
                    onChange={(e) => setEditForm((p) => ({ ...p, birthDate: e.target.value }))}
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg"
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
                    className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg"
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
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-zinc-300 rounded-lg"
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
                    className="w-full min-h-[44px] px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                  >
                    {!member.maritalStatus && <option value="">Não informado</option>}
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
                      Data do casamento <span className="font-normal text-zinc-500">(opcional)</span>
                    </label>
                    <input
                      type="date"
                      value={editForm.marriageDate}
                      onChange={(e) =>
                        setEditForm((p) => ({ ...p, marriageDate: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg"
                    />
                  </div>
                )}
              </div>
              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="min-h-[42px] px-4 text-sm text-zinc-600 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-2 min-h-[42px] px-5 rounded-lg bg-[#0B0B0E] text-white text-sm font-semibold cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4 text-[#C8A24A]" />}
                  Salvar alterações
                </button>
              </div>
            </form>
          ) : (
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-xs text-zinc-500">Data de nascimento</dt>
                <dd className="font-mono-tabular font-medium text-zinc-950 mt-0.5">
                  {formatDatePtBr(member.birthDate)}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Telefone / WhatsApp</dt>
                <dd className="font-mono-tabular font-medium text-zinc-950 mt-0.5">
                  {member.phone || 'Não informado'}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Estado civil</dt>
                <dd className="font-medium text-zinc-950 mt-0.5">
                  {member.maritalStatus || 'Não informado'}
                </dd>
              </div>
              {member.maritalStatus === 'Casado(a)' && (
                <div>
                  <dt className="text-xs text-zinc-500">Data do casamento</dt>
                  <dd className="font-mono-tabular font-medium text-zinc-950 mt-0.5">
                    {member.marriageDate ? formatDatePtBr(member.marriageDate) : 'Não informada'}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-xs text-zinc-500">Família vinculada</dt>
                <dd className="text-zinc-950 mt-0.5">
                  {family?.primaryName || member.familyId}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-zinc-500">Cadastrado em</dt>
                <dd className="font-mono-tabular text-zinc-950 mt-0.5">
                  {formatTimestampPtBr(member.createdAt)}
                </dd>
              </div>
              {member.status === 'REJEITADO' && member.rejectionReason && (
                <div className="sm:col-span-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-900">
                  <strong>Motivo da rejeição:</strong> {member.rejectionReason}
                </div>
              )}
            </dl>
          )}

          <div className="pt-4 border-t border-zinc-200 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-950">
              <History className="w-4 h-4 text-[#C8A24A]" />
              <span>Histórico de Alterações</span>
            </div>
            {logs.length === 0 ? (
              <p className="text-xs text-zinc-500">Nenhuma alteração registrada ainda.</p>
            ) : (
              <ul className="divide-y divide-zinc-100 border border-zinc-200 rounded-lg overflow-hidden">
                {logs.map((log) => (
                  <li key={log.id} className="p-3 bg-zinc-50 text-xs space-y-1">
                    <div className="flex justify-between gap-2">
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
          </div>
        </div>
      </div>
    </div>
  );
}
