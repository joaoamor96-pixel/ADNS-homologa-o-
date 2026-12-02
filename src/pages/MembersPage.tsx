import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Edit3,
  Eye,
  Save,
  Search,
  Trash2,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { subscribeMemberHistory } from '../services/adnsService';
import type {
  FamilyRecord,
  FamilyRole,
  HistoryEntry,
  MaritalStatus,
  MemberRecord,
  TitularGender,
} from '../types/adns';
import {
  formatDateBr,
  formatDateTimeBr,
  formatPhoneBr,
  normalizeDigits,
} from '../utils/dateUtils';
import {
  buildOfficialFamilyName,
  extractGenderFromFamilyName,
  inferTitularGenderFromName,
  resolveFamilyExpectedName,
} from '../utils/familyNameUtils';

interface MembersPageProps {
  members: MemberRecord[];
  families: FamilyRecord[];
  canDelete: boolean;
  onUpdateMember: (
    member: MemberRecord,
    updates: {
      fullName: string;
      birthDate: string;
      phone: string;
      role: FamilyRole;
      familyName: string;
      titularGender?: TitularGender;
      maritalStatus?: MaritalStatus | '';
      marriageDate?: string;
      congregation?: string;
    },
    familyMembers: MemberRecord[],
  ) => Promise<void>;
  onToggleFamilyGender: (
    family: FamilyRecord,
    familyMembers: MemberRecord[],
    nextGender: TitularGender,
  ) => Promise<void>;
  onDeleteMember: (
    member: MemberRecord,
    familyMembers: MemberRecord[],
  ) => Promise<void>;
  onDeleteFamily: (
    family: FamilyRecord,
    familyMembers: MemberRecord[],
  ) => Promise<void>;
}

type RoleFilter = 'TODOS' | FamilyRole;
type ViewTab = 'MEMBERS' | 'FAMILIES';
type DeleteTarget =
  | { kind: 'MEMBER'; member: MemberRecord }
  | { kind: 'FAMILY'; family: FamilyRecord; familyMembers: MemberRecord[] }
  | null;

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
  canDelete,
  onUpdateMember,
  onToggleFamilyGender,
  onDeleteMember,
  onDeleteFamily,
}: MembersPageProps) {
  const [viewTab, setViewTab] = useState<ViewTab>('MEMBERS');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('TODOS');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [togglingFamilyId, setTogglingFamilyId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [formState, setFormState] = useState<{
    fullName: string;
    birthDate: string;
    phone: string;
    role: FamilyRole;
    familyName: string;
    titularGender: TitularGender;
    maritalStatus: MaritalStatus | '';
    marriageDate: string;
    congregation: string;
  }>({
    fullName: '',
    birthDate: '',
    phone: '',
    role: 'TITULAR',
    familyName: '',
    titularGender: 'MASCULINO',
    maritalStatus: '',
    marriageDate: '',
    congregation: '',
  });

  const selectedMember = useMemo(
    () => members.find((m) => m.id === selectedMemberId) || null,
    [members, selectedMemberId],
  );

  const selectedFamily = useMemo(() => {
    if (!selectedMember) return null;
    return families.find((f) => f.id === selectedMember.familyId) || null;
  }, [families, selectedMember]);

  useEffect(() => {
    if (!selectedMemberId) {
      setHistory([]);
      return;
    }
    const unsub = subscribeMemberHistory(selectedMemberId, setHistory);
    return () => unsub();
  }, [selectedMemberId]);

  const filteredMembers = useMemo(() => {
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

  const familyGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return families
      .map((family) => {
        const famMembers = members.filter((m) => m.familyId === family.id);
        const primary =
          famMembers.find((m) => m.id === family.primaryMemberId) ||
          famMembers.find((m) => m.role === 'TITULAR');
        return {
          family,
          members: famMembers,
          primaryName: primary?.fullName || family.familyName,
        };
      })
      .filter((group) => {
        if (!q) return true;
        return (
          group.family.familyName.toLowerCase().includes(q) ||
          group.members.some((m) => m.fullName.toLowerCase().includes(q))
        );
      });
  }, [families, members, searchTerm]);

  const selectedFamilyMembers = useMemo(() => {
    if (!selectedMember) return [];
    return members.filter((m) => m.familyId === selectedMember.familyId);
  }, [members, selectedMember]);

  const openMemberModal = (member: MemberRecord) => {
    setSelectedMemberId(member.id);
    setIsEditing(false);
    setEditError(null);
    setDeleteTarget(null);
    setDeleteError(null);
  };

  const startEditing = (member: MemberRecord) => {
    const detectedGender =
      extractGenderFromFamilyName(member.familyName) ??
      inferTitularGenderFromName(member.fullName);
    const initialFamilyName =
      member.role === 'TITULAR'
        ? buildOfficialFamilyName(member.fullName, detectedGender)
        : member.familyName;

    setFormState({
      fullName: member.fullName,
      birthDate: member.birthDate,
      phone: member.phone,
      role: member.role,
      familyName: initialFamilyName,
      titularGender: detectedGender,
      maritalStatus: member.maritalStatus ?? '',
      marriageDate: member.marriageDate ?? '',
      congregation: member.congregation ?? '',
    });
    setEditError(null);
    setDeleteTarget(null);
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

    const isTitularEdit =
      selectedMember.role === 'TITULAR' || formState.role === 'TITULAR';
    const computedFamilyName = isTitularEdit
      ? buildOfficialFamilyName(formState.fullName, formState.titularGender)
      : formState.familyName.trim();

    setIsSaving(true);
    try {
      await onUpdateMember(
        selectedMember,
        {
          fullName: formState.fullName.trim(),
          birthDate: formState.birthDate,
          phone: formState.phone.trim(),
          role: formState.role,
          familyName: computedFamilyName,
          titularGender: isTitularEdit ? formState.titularGender : undefined,
          maritalStatus: formState.maritalStatus,
          marriageDate: formState.marriageDate,
          congregation: formState.congregation.trim(),
        },
        selectedFamilyMembers,
      );
      setIsEditing(false);
    } catch {
      setEditError('Não foi possível salvar as alterações da ficha.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || isDeleting || !canDelete) return;
    setIsDeleting(true);
    setDeleteError(null);
    try {
      if (deleteTarget.kind === 'MEMBER') {
        const famMembers = members.filter(
          (m) => m.familyId === deleteTarget.member.familyId,
        );
        await onDeleteMember(deleteTarget.member, famMembers);
        if (selectedMemberId === deleteTarget.member.id) {
          setSelectedMemberId(null);
        }
      } else {
        await onDeleteFamily(deleteTarget.family, deleteTarget.familyMembers);
        if (
          selectedMember &&
          selectedMember.familyId === deleteTarget.family.id
        ) {
          setSelectedMemberId(null);
        }
      }
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a exclusão no Firestore.',
      );
    } finally {
      setIsDeleting(false);
    }
  };

  const memberDeleteImpact = useMemo(() => {
    if (!deleteTarget || deleteTarget.kind !== 'MEMBER') return null;
    const target = deleteTarget.member;
    const famMembers = members.filter((m) => m.familyId === target.familyId);
    const remaining = famMembers.filter((m) => m.id !== target.id);
    const fam = families.find((f) => f.id === target.familyId);
    const isPrimary = fam ? fam.primaryMemberId === target.id : target.role === 'TITULAR';
    const nextPrimary =
      remaining.find((m) => m.role === 'CONJUGE') || remaining[0] || null;
    return { target, remaining, fam, isPrimary, nextPrimary };
  }, [deleteTarget, members, families]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#D4AF37]">
            Secretaria · Registro Oficial
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Membros e Famílias
          </h1>
          <p className="text-sm text-zinc-400">
            Consulta, edição e gestão dos membros aprovados e seus núcleos familiares.
          </p>
        </div>

        <div className="text-xs font-tabular text-zinc-400">
          {members.length} membros · {families.length} famílias
        </div>
      </div>

      {/* Alternância Membros / Famílias + Filtros */}
      <div className="bg-[#141419] border border-white/10 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 p-1 bg-[#0A0A0D] border border-white/10 rounded-lg w-fit">
            <button
              type="button"
              onClick={() => setViewTab('MEMBERS')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewTab === 'MEMBERS'
                  ? 'bg-[#D4AF37] text-[#0A0A0D]'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Membros ({members.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setViewTab('FAMILIES')}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                viewTab === 'FAMILIES'
                  ? 'bg-[#D4AF37] text-[#0A0A0D]'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <UsersRound className="w-3.5 h-3.5" />
              <span>Famílias ({families.length})</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className={`${viewTab === 'MEMBERS' ? 'md:col-span-2' : 'md:col-span-3'} relative`}>
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                viewTab === 'MEMBERS'
                  ? 'Pesquisar por nome, família ou telefone...'
                  : 'Pesquisar por nome da família ou integrante...'
              }
              className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {viewTab === 'MEMBERS' && (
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
          )}
        </div>
      </div>

      {/* Lista de Membros ou Famílias */}
      {viewTab === 'MEMBERS' ? (
        <section className="bg-[#141419] border border-white/10 rounded-xl overflow-hidden">
          {filteredMembers.length === 0 ? (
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
                      <th className="py-3.5 px-5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 text-sm">
                    {filteredMembers.map((member) => (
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
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openMemberModal(member)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-white transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                              Detalhes
                            </button>
                            {canDelete && (
                              <button
                                type="button"
                                aria-label={`Excluir ${member.fullName}`}
                                onClick={() => {
                                  setDeleteError(null);
                                  setDeleteTarget({ kind: 'MEMBER', member });
                                }}
                                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg border border-[#B91C1C]/45 text-[#F87171] hover:bg-[#B91C1C]/15 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <ul className="md:hidden divide-y divide-white/10">
                {filteredMembers.map((member) => (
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
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => openMemberModal(member)}
                          className="min-h-[40px] px-3 rounded-lg border border-white/15 text-xs font-semibold text-white cursor-pointer"
                        >
                          Detalhes
                        </button>
                        {canDelete && (
                          <button
                            type="button"
                            aria-label={`Excluir ${member.fullName}`}
                            onClick={() => {
                              setDeleteError(null);
                              setDeleteTarget({ kind: 'MEMBER', member });
                            }}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#B91C1C]/45 text-[#F87171] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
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
      ) : (
        <section className="bg-[#141419] border border-white/10 rounded-xl overflow-hidden">
          {familyGroups.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <p className="text-sm font-semibold text-zinc-200">
                Nenhuma família encontrada
              </p>
              <p className="text-xs text-zinc-400">
                Famílias aparecem automaticamente após a aprovação dos cadastros.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-white/10">
              {familyGroups.map(({ family, members: famMembers, primaryName }) => {
                const { titular, gender } = resolveFamilyExpectedName(
                  family,
                  famMembers,
                );
                const nextGender: TitularGender =
                  gender === 'MASCULINO' ? 'FEMININO' : 'MASCULINO';
                return (
                  <li
                    key={family.id}
                    className="p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 hover:bg-white/[0.02] transition-colors"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 font-tabular">
                        <span className="text-[#D4AF37] font-semibold">
                          {famMembers.length}{' '}
                          {famMembers.length === 1 ? 'integrante' : 'integrantes'}
                        </span>
                        {family.marriageDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Casamento: {formatDateBr(family.marriageDate)}</span>
                          </>
                        )}
                      </div>
                      <h2 className="text-base font-bold text-white truncate">
                        {family.familyName}
                      </h2>
                      <p className="text-xs text-zinc-300">
                        Titular: <strong className="text-white">{primaryName}</strong>
                        {family.spouseName ? ` · Cônjuge: ${family.spouseName}` : ''}
                      </p>
                      {famMembers.length > 0 && (
                        <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-xs text-zinc-400">
                          {famMembers.map((fm) => (
                            <button
                              key={fm.id}
                              type="button"
                              onClick={() => openMemberModal(fm)}
                              className="hover:text-[#D4AF37] underline-offset-2 hover:underline cursor-pointer"
                            >
                              {fm.fullName} ({ROLE_LABELS[fm.role]})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      {titular && (
                        <button
                          type="button"
                          disabled={togglingFamilyId === family.id}
                          onClick={async () => {
                            setTogglingFamilyId(family.id);
                            try {
                              await onToggleFamilyGender(
                                family,
                                famMembers,
                                nextGender,
                              );
                            } finally {
                              setTogglingFamilyId(null);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 disabled:opacity-50 text-xs font-semibold text-zinc-200 hover:text-white cursor-pointer"
                        >
                          {togglingFamilyId === family.id
                            ? 'Ajustando...'
                            : nextGender === 'FEMININO'
                              ? 'Usar irmã'
                              : 'Usar irmão'}
                        </button>
                      )}
                      {famMembers[0] && (
                        <button
                          type="button"
                          onClick={() => openMemberModal(famMembers[0])}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-white cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                          Abrir ficha
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteError(null);
                            setDeleteTarget({
                              kind: 'FAMILY',
                              family,
                              familyMembers: famMembers,
                            });
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#B91C1C]/55 text-[#F87171] hover:bg-[#B91C1C]/15 text-xs font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Excluir família
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      {/* Modal de Ficha e Edição do Membro */}
      {selectedMember && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-detail-title"
          className="fixed inset-0 z-40 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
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
                      onChange={(e) => {
                        const nextName = e.target.value;
                        setFormState((p) => {
                          const isTitular =
                            selectedMember?.role === 'TITULAR' ||
                            p.role === 'TITULAR';
                          return {
                            ...p,
                            fullName: nextName,
                            familyName: isTitular
                              ? buildOfficialFamilyName(nextName, p.titularGender)
                              : p.familyName,
                          };
                        });
                      }}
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
                      onChange={(e) => {
                        const nextRole = e.target.value as FamilyRole;
                        setFormState((p) => {
                          const isTitular =
                            selectedMember?.role === 'TITULAR' ||
                            nextRole === 'TITULAR';
                          return {
                            ...p,
                            role: nextRole,
                            familyName: isTitular
                              ? buildOfficialFamilyName(
                                  p.fullName,
                                  p.titularGender,
                                )
                              : selectedMember?.familyName || p.familyName,
                          };
                        });
                      }}
                      className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="TITULAR">Titular</option>
                      <option value="CONJUGE">Cônjuge</option>
                      <option value="FILHO">Filho(a)</option>
                    </select>
                  </div>

                  {(selectedMember.role === 'TITULAR' ||
                    formState.role === 'TITULAR') && (
                    <div>
                      <label className="block text-xs text-zinc-400 mb-1">
                        Tratamento na família *
                      </label>
                      <select
                        value={formState.titularGender}
                        onChange={(e) => {
                          const nextGender = e.target.value as TitularGender;
                          setFormState((p) => ({
                            ...p,
                            titularGender: nextGender,
                            familyName: buildOfficialFamilyName(
                              p.fullName,
                              nextGender,
                            ),
                          }));
                        }}
                        className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                      >
                        <option value="MASCULINO">Irmão (Masculino)</option>
                        <option value="FEMININO">Irmã (Feminino)</option>
                      </select>
                    </div>
                  )}

                  <div className="sm:col-span-2">
                    <label className="block text-xs text-zinc-400 mb-1">
                      Nome automático da família
                    </label>
                    <div className="w-full min-h-[44px] px-3 py-2.5 text-sm font-semibold text-[#D4AF37] bg-[#0A0A0D] border border-white/10 rounded-lg flex items-center">
                      {selectedMember.role === 'TITULAR' ||
                      formState.role === 'TITULAR'
                        ? buildOfficialFamilyName(
                            formState.fullName,
                            formState.titularGender,
                          )
                        : formState.familyName}
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-1">
                      {selectedMember.role === 'TITULAR' ||
                      formState.role === 'TITULAR'
                        ? 'Atualizado automaticamente com o nome completo e tratamento do titular para toda a família.'
                        : 'Definido automaticamente pelo titular da família.'}
                    </p>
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
                          <button
                            type="button"
                            onClick={() => openMemberModal(rel)}
                            className="font-medium text-white hover:text-[#D4AF37] truncate text-left cursor-pointer"
                          >
                            {rel.fullName}
                          </button>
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

            {isEditing ? (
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
            ) : (
              <div className="px-5 sm:px-6 py-4 bg-[#0A0A0D] border-t border-white/10 flex flex-wrap items-center justify-between gap-2.5">
                {canDelete ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget({ kind: 'MEMBER', member: selectedMember });
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-lg border border-[#B91C1C]/60 text-[#F87171] hover:bg-[#B91C1C]/15 text-xs font-semibold cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Excluir membro individual
                    </button>

                    {selectedFamily && (
                      <button
                        type="button"
                        onClick={() => {
                          setDeleteError(null);
                          setDeleteTarget({
                            kind: 'FAMILY',
                            family: selectedFamily,
                            familyMembers: selectedFamilyMembers,
                          });
                        }}
                        className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-lg bg-[#B91C1C]/20 border border-[#B91C1C]/60 text-[#F87171] hover:bg-[#B91C1C]/30 text-xs font-semibold cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Excluir família inteira
                      </button>
                    )}
                  </>
                ) : (
                  <p className="text-xs text-zinc-500">
                    Exclusões de membros e famílias são permitidas somente ao Administrador Geral.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal de Confirmação Detalhada de Exclusão */}
      {deleteTarget && canDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-title"
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-[#141419] border border-[#B91C1C]/60 rounded-xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0A0A0D] border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <AlertTriangle className="w-5 h-5 text-[#F87171] shrink-0" />
                <h2
                  id="confirm-delete-title"
                  className="text-base font-bold text-white truncate"
                >
                  {deleteTarget.kind === 'MEMBER'
                    ? 'Confirmar exclusão de membro'
                    : 'Confirmar exclusão de família'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                aria-label="Cancelar exclusão"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-zinc-200 leading-relaxed">
              {deleteError && (
                <div className="p-3 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-xs text-red-200">
                  {deleteError}
                </div>
              )}

              {deleteTarget.kind === 'MEMBER' && memberDeleteImpact && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-[#D4AF37]">
                    O que será afetado nesta operação:
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-zinc-300">
                    <li>
                      O membro{' '}
                      <strong className="text-white">
                        {memberDeleteImpact.target.fullName}
                      </strong>{' '}
                      ({ROLE_LABELS[memberDeleteImpact.target.role]} ·{' '}
                      {memberDeleteImpact.target.familyName}) será removido
                      permanentemente das telas Membros e Aniversários.
                    </li>

                    {memberDeleteImpact.remaining.length === 0 ? (
                      <li>
                        Como não restarão outros integrantes em{' '}
                        <strong className="text-white">
                          {memberDeleteImpact.target.familyName}
                        </strong>
                        , o registro da família também será removido.
                      </li>
                    ) : (
                      <>
                        <li>
                          A família{' '}
                          <strong className="text-white">
                            {memberDeleteImpact.target.familyName}
                          </strong>{' '}
                          será <strong className="text-emerald-400">preservada</strong> com{' '}
                          {memberDeleteImpact.remaining.length}{' '}
                          {memberDeleteImpact.remaining.length === 1
                            ? 'integrante restante'
                            : 'integrantes restantes'}
                          :{' '}
                          <span className="text-white">
                            {memberDeleteImpact.remaining
                              .map((r) => r.fullName)
                              .join(', ')}
                          </span>
                          .
                        </li>

                        {memberDeleteImpact.isPrimary &&
                          memberDeleteImpact.nextPrimary && (
                            <li>
                              <strong className="text-white">
                                {memberDeleteImpact.nextPrimary.fullName}
                              </strong>{' '}
                              passará a figurar como titular de referência da família.
                            </li>
                          )}

                        {(memberDeleteImpact.target.role === 'CONJUGE' ||
                          memberDeleteImpact.isPrimary) &&
                          memberDeleteImpact.fam?.marriageDate && (
                            <li>
                              O vínculo conjugal e a exibição em Aniversários de casamento
                              desta família serão encerrados.
                            </li>
                          )}
                      </>
                    )}

                    <li>
                      Esta exclusão será gravada no histórico permanente de auditoria.
                    </li>
                  </ul>
                </div>
              )}

              {deleteTarget.kind === 'FAMILY' && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-[#D4AF37]">
                    O que será afetado ao excluir{' '}
                    <span className="text-white">{deleteTarget.family.familyName}</span>:
                  </p>
                  <ul className="list-disc pl-5 space-y-1.5 text-xs sm:text-sm text-zinc-300">
                    <li>
                      O núcleo familiar{' '}
                      <strong className="text-white">
                        {deleteTarget.family.familyName}
                      </strong>{' '}
                      será removido permanentemente.
                    </li>
                    <li>
                      Todos os{' '}
                      <strong className="text-white">
                        {deleteTarget.familyMembers.length}
                      </strong>{' '}
                      membros vinculados serão excluídos junto com a família:
                      {deleteTarget.familyMembers.length > 0 && (
                        <ul className="mt-1.5 pl-4 space-y-0.5 text-xs text-zinc-200">
                          {deleteTarget.familyMembers.map((fm) => (
                            <li key={fm.id}>
                              • {fm.fullName} ({ROLE_LABELS[fm.role]})
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                    {deleteTarget.family.marriageDate && (
                      <li>
                        O aniversário de casamento deste casal deixará de aparecer no
                        calendário.
                      </li>
                    )}
                    <li>
                      Esta exclusão será gravada no histórico permanente de auditoria.
                    </li>
                  </ul>
                </div>
              )}
            </div>

            <div className="px-5 py-4 bg-[#0A0A0D] border-t border-white/10 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isDeleting ? 'Excluindo...' : 'Confirmar exclusão'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
