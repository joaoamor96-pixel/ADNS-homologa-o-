import { useEffect, useMemo, useState } from 'react';
import { Clock, Edit3, Eye, Save, Search, Users, X } from 'lucide-react';
import { subscribeMemberHistory } from '../services/adnsService';
import type {
  FamilyRecord,
  FamilyRole,
  HistoryEntry,
  MaritalStatus,
  MemberRecord,
} from '../types/adns';
import {
  formatDateBr,
  formatDateTimeBr,
  formatPhoneBr,
  normalizeDigits,
} from '../utils/dateUtils';

interface MembersPageProps {
  members: MemberRecord[];
  families: FamilyRecord[];
  onUpdateMember: (
    member: MemberRecord,
    updates: {
      fullName: string;
      birthDate: string;
      phone: string;
      role: FamilyRole;
      familyName: string;
      maritalStatus?: MaritalStatus | '';
      marriageDate?: string;
      congregation?: string;
    },
  ) => Promise<void>;
}

type RoleFilter = 'TODOS' | FamilyRole;

const ROLE_LABELS: Record<FamilyRole, string> = {
  TITULAR: 'Titular',
  CONJUGE: 'Cônjuge',
  FILHO: 'Filho(a)',
};

const MARITAL_OPTIONS: Array<MaritalStatus | ''> = [
  '',
  'Solteiro(a)',
  'Casado(a)',
  'Viúvo(a)',
  'Divorciado(a)',
];

export function MembersPage({
  members,
  families,
  onUpdateMember,
}: MembersPageProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('TODOS');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const [formState, setFormState] = useState<{
    fullName: string;
    birthDate: string;
    phone: string;
    role: FamilyRole;
    familyName: string;
    maritalStatus: MaritalStatus | '';
    marriageDate: string;
    congregation: string;
  }>({
    fullName: '',
    birthDate: '',
    phone: '',
    role: 'TITULAR',
    familyName: '',
    maritalStatus: '',
    marriageDate: '',
    congregation: '',
  });

  const selectedMember = useMemo(
    () => members.find((m) => m.id === selectedMemberId) || null,
    [members, selectedMemberId],
  );

  useEffect(() => {
    if (!selectedMemberId) {
      setHistory([]);
      return;
    }
    const unsub = subscribeMemberHistory(selectedMemberId, setHistory);
    return () => unsub();
  }, [selectedMemberId]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const digits = normalizeDigits(searchTerm);

    return members.filter((m) => {
      if (roleFilter !== 'TODOS' && m.role !== roleFilter) return false;
      if (!q) return true;

      return (
        m.fullName.toLowerCase().includes(q) ||
        m.familyName.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        (digits.length >= 2 && normalizeDigits(m.phone).includes(digits))
      );
    });
  }, [members, searchTerm, roleFilter]);

  const selectedFamilyMembers = useMemo(() => {
    if (!selectedMember) return [];
    return members.filter((m) => m.familyId === selectedMember.familyId);
  }, [members, selectedMember]);

  const openMemberModal = (member: MemberRecord) => {
    setSelectedMemberId(member.id);
    setIsEditing(false);
    setEditError(null);
  };

  const startEditing = (member: MemberRecord) => {
    setFormState({
      fullName: member.fullName,
      birthDate: member.birthDate,
      phone: member.phone,
      role: member.role,
      familyName: member.familyName,
      maritalStatus: member.maritalStatus ?? '',
      marriageDate: member.marriageDate ?? '',
      congregation: member.congregation ?? '',
    });
    setEditError(null);
    setIsEditing(true);
  };

  const handleSave = async () => {
    if (!selectedMember || isSaving) return;
    setEditError(null);

    if (formState.fullName.trim().length < 3) {
      setEditError('Informe o nome completo (mínimo 3 caracteres).');
      return;
    }
    if (!formState.birthDate) {
      setEditError('Informe a data de nascimento.');
      return;
    }
    if (formState.familyName.trim().length < 2) {
      setEditError('Informe o nome da família.');
      return;
    }

    setIsSaving(true);
    try {
      await onUpdateMember(selectedMember, {
        fullName: formState.fullName.trim(),
        birthDate: formState.birthDate,
        phone: formState.phone.trim(),
        role: formState.role,
        familyName: formState.familyName.trim(),
        maritalStatus: formState.maritalStatus,
        marriageDate: formState.marriageDate,
        congregation: formState.congregation.trim(),
      });
      setIsEditing(false);
    } catch {
      setEditError('Não foi possível salvar as alterações da ficha.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#D4AF37]">
            Secretaria · Registro Oficial
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Membros
          </h1>
          <p className="text-sm text-zinc-400">
            Consulta completa e edição dos membros aprovados e seus vínculos familiares.
          </p>
        </div>

        <div className="text-xs font-tabular text-zinc-400">
          {members.length} membros · {families.length} famílias
        </div>
      </div>

      {/* Filtros e Pesquisa */}
      <div className="bg-[#141419] border border-white/10 rounded-xl p-4 sm:p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className="md:col-span-2 relative">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Pesquisar por nome, família ou telefone..."
            className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
          aria-label="Filtrar por vínculo familiar"
          className="w-full min-h-[44px] px-3.5 py-2 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
        >
          <option value="TODOS">Todos os vínculos</option>
          <option value="TITULAR">Titulares</option>
          <option value="CONJUGE">Cônjuges</option>
          <option value="FILHO">Filhos</option>
        </select>
      </div>

      {/* Lista Responsiva */}
      <section className="bg-[#141419] border border-white/10 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center space-y-1.5">
            <p className="text-sm font-semibold text-zinc-200">
              Nenhum membro encontrado
            </p>
            <p className="text-xs text-zinc-400">
              Aprove cadastros pendentes ou ajuste os filtros de busca.
            </p>
          </div>
        ) : (
          <>
            {/* Tabela para Desktop */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/10 bg-[#0A0A0D] text-xs font-semibold text-zinc-400">
                    <th className="py-3.5 px-5">Nome completo</th>
                    <th className="py-3.5 px-4">Vínculo</th>
                    <th className="py-3.5 px-4">Família</th>
                    <th className="py-3.5 px-4">Nascimento</th>
                    <th className="py-3.5 px-4">Telefone / WhatsApp</th>
                    <th className="py-3.5 px-4">Estado civil</th>
                    <th className="py-3.5 px-5 text-right">Ficha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10 text-sm">
                  {filtered.map((member) => (
                    <tr
                      key={member.id}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3.5 px-5 font-semibold text-white">
                        {member.fullName}
                      </td>
                      <td className="py-3.5 px-4 text-zinc-300">
                        {ROLE_LABELS[member.role]}
                      </td>
                      <td className="py-3.5 px-4 text-zinc-300">
                        {member.familyName}
                      </td>
                      <td className="py-3.5 px-4 font-tabular text-zinc-300">
                        {formatDateBr(member.birthDate)}
                      </td>
                      <td className="py-3.5 px-4 font-tabular text-zinc-300">
                        {member.phone || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-zinc-300">
                        {member.maritalStatus || '—'}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => openMemberModal(member)}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-white transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                          Detalhes
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Cartões para Celular */}
            <ul className="md:hidden divide-y divide-white/10">
              {filtered.map((member) => (
                <li key={member.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-[#D4AF37] font-medium">
                        {ROLE_LABELS[member.role]} · {member.familyName}
                      </p>
                      <h2 className="text-sm font-bold text-white truncate mt-0.5">
                        {member.fullName}
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => openMemberModal(member)}
                      className="min-h-[40px] px-3 rounded-lg border border-white/15 text-xs font-semibold text-white shrink-0 cursor-pointer"
                    >
                      Detalhes
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-tabular text-zinc-400">
                    <span>Nasc.: {formatDateBr(member.birthDate)}</span>
                    <span aria-hidden="true">·</span>
                    <span>Tel.: {member.phone || '—'}</span>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {/* Modal de Ficha e Edição do Membro */}
      {selectedMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-detail-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-xl bg-[#141419] border border-white/15 rounded-t-2xl sm:rounded-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 sm:px-6 py-4 bg-[#0A0A0D] border-b border-white/10 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-xs text-[#D4AF37] font-medium">
                  {ROLE_LABELS[selectedMember.role]} · {selectedMember.familyName}
                </p>
                <h2
                  id="member-detail-title"
                  className="text-lg font-bold text-white truncate"
                >
                  {isEditing ? 'Editar Ficha de Membro' : selectedMember.fullName}
                </h2>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isEditing && (
                  <button
                    type="button"
                    onClick={() => startEditing(selectedMember)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-[#D4AF37] cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    Editar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedMemberId(null)}
                  aria-label="Fechar ficha"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
              {editError && (
                <div className="p-3.5 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-xs text-red-200">
                  {editError}
                </div>
              )}

              {isEditing ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs text-zinc-400 mb-1">
                      Nome completo *
                    </label>
                    <input
                      type="text"
                      value={formState.fullName}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, fullName: e.target.value }))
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
                      value={formState.birthDate}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, birthDate: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3 text-sm font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Telefone / WhatsApp
                    </label>
                    <input
                      type="tel"
                      value={formState.phone}
                      onChange={(e) =>
                        setFormState((p) => ({
                          ...p,
                          phone: formatPhoneBr(e.target.value),
                        }))
                      }
                      className="w-full min-h-[44px] px-3 text-sm font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Vínculo familiar
                    </label>
                    <select
                      value={formState.role}
                      onChange={(e) =>
                        setFormState((p) => ({
                          ...p,
                          role: e.target.value as FamilyRole,
                        }))
                      }
                      className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="TITULAR">Titular</option>
                      <option value="CONJUGE">Cônjuge</option>
                      <option value="FILHO">Filho(a)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Família
                    </label>
                    <input
                      type="text"
                      value={formState.familyName}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, familyName: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Estado civil
                    </label>
                    <select
                      value={formState.maritalStatus}
                      onChange={(e) => {
                        const next = e.target.value as MaritalStatus | '';
                        setFormState((p) => ({
                          ...p,
                          maritalStatus: next,
                          marriageDate: next === 'Casado(a)' ? p.marriageDate : '',
                        }));
                      }}
                      className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    >
                      {MARITAL_OPTIONS.map((opt) => (
                        <option key={opt || 'empty'} value={opt}>
                          {opt || 'Não informado'}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">
                      Congregação
                    </label>
                    <input
                      type="text"
                      value={formState.congregation}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, congregation: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  {formState.maritalStatus === 'Casado(a)' && (
                    <div className="sm:col-span-2">
                      <label className="block text-xs text-zinc-400 mb-1">
                        Data de casamento
                      </label>
                      <input
                        type="date"
                        value={formState.marriageDate}
                        onChange={(e) =>
                          setFormState((p) => ({
                            ...p,
                            marriageDate: e.target.value,
                          }))
                        }
                        className="w-full sm:w-1/2 min-h-[44px] px-3 text-sm font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm border-b border-white/10 pb-5">
                    <div>
                      <dt className="text-xs text-zinc-400">Data de nascimento</dt>
                      <dd className="font-tabular text-white mt-0.5">
                        {formatDateBr(selectedMember.birthDate)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-zinc-400">Telefone / WhatsApp</dt>
                      <dd className="font-tabular text-white mt-0.5">
                        {selectedMember.phone || 'Não informado'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-zinc-400">Estado civil</dt>
                      <dd className="text-white mt-0.5">
                        {selectedMember.maritalStatus || 'Não informado'}
                      </dd>
                    </div>
                    {selectedMember.marriageDate && (
                      <div>
                        <dt className="text-xs text-zinc-400">Data de casamento</dt>
                        <dd className="font-tabular text-white mt-0.5">
                          {formatDateBr(selectedMember.marriageDate)}
                        </dd>
                      </div>
                    )}
                    {selectedMember.congregation && (
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-zinc-400">Congregação</dt>
                        <dd className="text-white mt-0.5">
                          {selectedMember.congregation}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold text-[#D4AF37] flex items-center gap-2">
                      <Users className="w-3.5 h-3.5" />
                      <span>Integrantes da mesma família</span>
                    </h3>
                    <ul className="divide-y divide-white/10 border border-white/10 rounded-lg overflow-hidden">
                      {selectedFamilyMembers.map((rel) => (
                        <li
                          key={rel.id}
                          className="px-4 py-3 bg-[#0A0A0D] flex items-center justify-between gap-3 text-sm"
                        >
                          <span className="font-medium text-white truncate">
                            {rel.fullName}
                          </span>
                          <span className="text-xs text-zinc-400 shrink-0">
                            {ROLE_LABELS[rel.role]}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {history.length > 0 && (
                    <div className="space-y-2.5 pt-2 border-t border-white/10">
                      <h3 className="text-xs font-semibold text-zinc-400 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>Histórico de alterações</span>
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

            {isEditing && (
              <div className="px-5 sm:px-6 py-4 bg-[#0A0A0D] border-t border-white/10 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  className="min-h-[44px] px-4 py-2 rounded-lg border border-white/15 text-xs sm:text-sm font-semibold text-zinc-300 hover:text-white cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSave()}
                  className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs sm:text-sm font-bold cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  {isSaving ? 'Salvando...' : 'Salvar ficha'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
