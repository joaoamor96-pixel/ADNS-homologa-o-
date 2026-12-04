import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Check,
  Clock,
  Edit3,
  Eye,
  FileDown,
  Link2,
  Save,
  Search,
  Trash2,
  Unlink,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { subscribeMemberHistory } from '../services/adnsService';
import type {
  CongregationOption,
  FamilyRecord,
  FamilyRole,
  HistoryEntry,
  MaritalStatus,
  MemberRecord,
  TitularGender,
} from '../types/adns';
import {
  buildCongregationGroups,
  buildCongregationSelectOptions,
  formatCongregationDisplay,
  getActiveCongregations,
  memberMatchesCongregationFilter,
  normalizeCongregationSpaces,
  UNINFORMED_CONGREGATION_FILTER,
  UNINFORMED_CONGREGATION_LABEL,
} from '../utils/congregationUtils';
import {
  formatDateBr,
  formatDateTimeBr,
  formatPhoneBr,
  normalizeDigits,
} from '../utils/dateUtils';
import {
  buildOfficialFamilyName,
  extractGenderFromFamilyName,
  formatGenderLabel,
  inferTitularGenderFromName,
  resolveFamilyExpectedName,
  resolveMemberGender,
} from '../utils/familyNameUtils';
import {
  downloadMembersPdfReport,
  sortMembersAlphabetically,
} from '../utils/memberPdfReport';
import {
  compareMarriageDatesForSpouseLink,
  validateFamilyLinkEligibility,
  type LinkableFamilyRole,
} from '../utils/familyLinkUtils';

interface MembersPageProps {
  members: MemberRecord[];
  families: FamilyRecord[];
  congregations: CongregationOption[];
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
  onStandardizeCongregations: (
    targetMembers: MemberRecord[],
    targetCongregationName: string,
  ) => Promise<number>;
  onDeleteMember: (
    member: MemberRecord,
    familyMembers: MemberRecord[],
  ) => Promise<void>;
  onDeleteFamily: (
    family: FamilyRecord,
    familyMembers: MemberRecord[],
  ) => Promise<void>;
  onLinkMemberToFamily: (payload: {
    targetFamily: FamilyRecord;
    targetFamilyMembers: MemberRecord[];
    candidateMember: MemberRecord;
    candidateFamilyMembers: MemberRecord[];
    linkRole: LinkableFamilyRole;
    resolvedMarriageDate?: string;
  }) => Promise<void>;
  onUnlinkMemberFromFamily: (payload: {
    member: MemberRecord;
    sourceFamily: FamilyRecord;
    sourceFamilyMembers: MemberRecord[];
  }) => Promise<void>;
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
  congregations,
  canDelete,
  onUpdateMember,
  onToggleFamilyGender,
  onStandardizeCongregations,
  onDeleteMember,
  onDeleteFamily,
  onLinkMemberToFamily,
  onUnlinkMemberFromFamily,
}: MembersPageProps) {
  const [viewTab, setViewTab] = useState<ViewTab>('MEMBERS');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<RoleFilter>('TODOS');
  const [congregationFilter, setCongregationFilter] = useState<string>('ALL');
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [togglingFamilyId, setTogglingFamilyId] = useState<string | null>(null);
  const [editError, setEditError] = useState<string | null>(null);
  const [history, setHistory] = useState<HistoryEntry[]>([]);

  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [showPdfModal, setShowPdfModal] = useState(false);
  const [pdfScopeMode, setPdfScopeMode] = useState<'ALL' | 'CONGREGATION'>('ALL');
  const [pdfCongregationKey, setPdfCongregationKey] = useState<string>('');

  const [showStandardizeModal, setShowStandardizeModal] = useState(false);
  const [selectedRawVariants, setSelectedRawVariants] = useState<string[]>([]);
  const [standardizeTargetName, setStandardizeTargetName] = useState('');
  const [isStandardizing, setIsStandardizing] = useState(false);
  const [standardizeError, setStandardizeError] = useState<string | null>(null);

  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkDirection, setLinkDirection] = useState<
    'PULL_INTO_CURRENT' | 'MOVE_CURRENT_TO_OTHER'
  >('PULL_INTO_CURRENT');
  const [linkSearchTerm, setLinkSearchTerm] = useState('');
  const [linkRole, setLinkRole] = useState<LinkableFamilyRole>('CONJUGE');
  const [pickedMemberId, setPickedMemberId] = useState<string | null>(null);
  const [chosenMarriageDate, setChosenMarriageDate] = useState('');
  const [divergenceConfirmed, setDivergenceConfirmed] = useState(false);
  const [isLinking, setIsLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [pendingUnlinkMember, setPendingUnlinkMember] =
    useState<MemberRecord | null>(null);
  const [isUnlinking, setIsUnlinking] = useState(false);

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

  const familyById = useMemo(() => {
    const map = new Map<string, FamilyRecord>();
    for (const family of families) {
      map.set(family.id, family);
    }
    return map;
  }, [families]);

  const sortedUniqueMembers = useMemo(
    () => sortMembersAlphabetically(members),
    [members],
  );

  const congregationSummary = useMemo(
    () => buildCongregationGroups(sortedUniqueMembers),
    [sortedUniqueMembers],
  );

  const multiVariantCount = useMemo(
    () =>
      congregationSummary.groups.filter((g) => g.hasMultipleVariants).length,
    [congregationSummary.groups],
  );

  const activeCongregations = useMemo(
    () => getActiveCongregations(congregations),
    [congregations],
  );

  useEffect(() => {
    if (congregationFilter === 'ALL') return;
    if (congregationFilter === UNINFORMED_CONGREGATION_FILTER) {
      if (congregationSummary.uninformedCount === 0) {
        setCongregationFilter('ALL');
      }
      return;
    }
    const stillExists = congregationSummary.groups.some(
      (g) => g.key === congregationFilter,
    );
    if (!stillExists) {
      setCongregationFilter('ALL');
    }
  }, [congregationFilter, congregationSummary]);

  const selectedMember = useMemo(
    () => sortedUniqueMembers.find((m) => m.id === selectedMemberId) || null,
    [sortedUniqueMembers, selectedMemberId],
  );

  const selectedFamily = useMemo(() => {
    if (!selectedMember) return null;
    return familyById.get(selectedMember.familyId) || null;
  }, [familyById, selectedMember]);

  useEffect(() => {
    if (!selectedMemberId) {
      setHistory([]);
      return;
    }
    const unsub = subscribeMemberHistory(selectedMemberId, setHistory);
    return () => unsub();
  }, [selectedMemberId]);

  const getEffectiveMarriageDate = (member: MemberRecord): string => {
    if (member.role === 'FILHO') return '';
    if (member.marriageDate) return member.marriageDate;
    if (member.maritalStatus === 'Casado(a)') {
      return familyById.get(member.familyId)?.marriageDate || '';
    }
    return '';
  };

  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const digits = normalizeDigits(searchTerm);

    return sortedUniqueMembers.filter((m) => {
      if (roleFilter !== 'TODOS' && m.role !== roleFilter) return false;
      if (!memberMatchesCongregationFilter(m.congregation, congregationFilter)) {
        return false;
      }
      if (!q) return true;

      return (
        m.fullName.toLowerCase().includes(q) ||
        m.familyName.toLowerCase().includes(q) ||
        m.phone.toLowerCase().includes(q) ||
        (m.maritalStatus || '').toLowerCase().includes(q) ||
        (m.congregation || '').toLowerCase().includes(q) ||
        (digits.length >= 2 && normalizeDigits(m.phone).includes(digits))
      );
    });
  }, [sortedUniqueMembers, searchTerm, roleFilter, congregationFilter]);

  const familyGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return families
      .map((family) => {
        const famMembers = sortedUniqueMembers.filter(
          (m) => m.familyId === family.id,
        );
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
  }, [families, sortedUniqueMembers, searchTerm]);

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
    setShowLinkModal(false);
    setPendingUnlinkMember(null);
    setLinkError(null);
  };

  const openFamilyLinkModal = (member: MemberRecord) => {
    setSelectedMemberId(member.id);
    setIsEditing(false);
    setEditError(null);
    setDeleteTarget(null);
    setLinkDirection('PULL_INTO_CURRENT');
    setLinkSearchTerm('');
    setLinkRole('CONJUGE');
    setPickedMemberId(null);
    setChosenMarriageDate('');
    setDivergenceConfirmed(false);
    setLinkError(null);
    setPendingUnlinkMember(null);
    setShowLinkModal(true);
  };

  const membersByFamilyId = useMemo(() => {
    const map = new Map<string, MemberRecord[]>();
    for (const m of members) {
      const list = map.get(m.familyId) || [];
      list.push(m);
      map.set(m.familyId, list);
    }
    return map;
  }, [members]);

  const pickedMember = useMemo(
    () =>
      pickedMemberId
        ? sortedUniqueMembers.find((m) => m.id === pickedMemberId) || null
        : null,
    [sortedUniqueMembers, pickedMemberId],
  );

  const linkCandidates = useMemo(() => {
    if (!selectedMember) return [];
    const q = linkSearchTerm.trim().toLowerCase();
    const digits = normalizeDigits(linkSearchTerm);

    return sortedUniqueMembers
      .filter((m) => m.familyId !== selectedMember.familyId)
      .filter((m) => {
        if (!q) return true;
        return (
          m.fullName.toLowerCase().includes(q) ||
          m.familyName.toLowerCase().includes(q) ||
          m.phone.toLowerCase().includes(q) ||
          (m.congregation || '').toLowerCase().includes(q) ||
          (digits.length >= 2 && normalizeDigits(m.phone).includes(digits))
        );
      });
  }, [sortedUniqueMembers, selectedMember, linkSearchTerm]);

  const activeLinkPlan = useMemo(() => {
    if (!selectedMember || !selectedFamily || !pickedMember) return null;

    if (linkDirection === 'PULL_INTO_CURRENT') {
      const candidateFamilyMembers =
        membersByFamilyId.get(pickedMember.familyId) || [pickedMember];
      const eligibility = validateFamilyLinkEligibility({
        targetFamily: selectedFamily,
        targetFamilyMembers: selectedFamilyMembers,
        candidateMember: pickedMember,
        candidateFamilyMembers,
        linkRole,
      });
      const marriageComparison =
        linkRole === 'CONJUGE'
          ? compareMarriageDatesForSpouseLink(
              selectedFamily,
              selectedFamilyMembers,
              pickedMember,
            )
          : null;
      return {
        targetFamily: selectedFamily,
        targetFamilyMembers: selectedFamilyMembers,
        candidateMember: pickedMember,
        candidateFamilyMembers,
        eligibility,
        marriageComparison,
      };
    }

    const otherFamily = familyById.get(pickedMember.familyId) || null;
    if (!otherFamily) return null;
    const otherFamilyMembers =
      membersByFamilyId.get(otherFamily.id) || [pickedMember];
    const currentSoloFamilyMembers = selectedFamilyMembers;
    const eligibility = validateFamilyLinkEligibility({
      targetFamily: otherFamily,
      targetFamilyMembers: otherFamilyMembers,
      candidateMember: selectedMember,
      candidateFamilyMembers: currentSoloFamilyMembers,
      linkRole,
    });
    const marriageComparison =
      linkRole === 'CONJUGE'
        ? compareMarriageDatesForSpouseLink(
            otherFamily,
            otherFamilyMembers,
            selectedMember,
          )
        : null;
    return {
      targetFamily: otherFamily,
      targetFamilyMembers: otherFamilyMembers,
      candidateMember: selectedMember,
      candidateFamilyMembers: currentSoloFamilyMembers,
      eligibility,
      marriageComparison,
    };
  }, [
    selectedMember,
    selectedFamily,
    selectedFamilyMembers,
    pickedMember,
    linkDirection,
    linkRole,
    membersByFamilyId,
    familyById,
  ]);

  useEffect(() => {
    if (!activeLinkPlan?.marriageComparison) {
      setChosenMarriageDate('');
      setDivergenceConfirmed(false);
      return;
    }
    setChosenMarriageDate(activeLinkPlan.marriageComparison.suggestedDate);
    setDivergenceConfirmed(false);
  }, [
    pickedMemberId,
    linkDirection,
    linkRole,
    activeLinkPlan?.marriageComparison?.targetDate,
    activeLinkPlan?.marriageComparison?.candidateDate,
    activeLinkPlan?.marriageComparison?.suggestedDate,
  ]);

  const handleConfirmLink = async () => {
    if (!activeLinkPlan || !activeLinkPlan.eligibility.allowed || isLinking) {
      return;
    }
    if (
      activeLinkPlan.marriageComparison?.hasDivergence &&
      (!chosenMarriageDate || !divergenceConfirmed)
    ) {
      setLinkError(
        'Selecione a data de casamento oficial que deve prevalecer e marque a confirmação antes de concluir.',
      );
      return;
    }

    setLinkError(null);
    setIsLinking(true);
    try {
      await onLinkMemberToFamily({
        targetFamily: activeLinkPlan.targetFamily,
        targetFamilyMembers: activeLinkPlan.targetFamilyMembers,
        candidateMember: activeLinkPlan.candidateMember,
        candidateFamilyMembers: activeLinkPlan.candidateFamilyMembers,
        linkRole,
        resolvedMarriageDate:
          linkRole === 'CONJUGE' && activeLinkPlan.marriageComparison?.hasDivergence
            ? chosenMarriageDate
            : undefined,
      });
      setPickedMemberId(null);
      setLinkSearchTerm('');
      setDivergenceConfirmed(false);
      setShowLinkModal(false);
    } catch (err) {
      setLinkError(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir a vinculação familiar no Firestore.',
      );
    } finally {
      setIsLinking(false);
    }
  };

  const handleConfirmUnlink = async () => {
    if (
      !pendingUnlinkMember ||
      !selectedFamily ||
      selectedFamilyMembers.length <= 1 ||
      isUnlinking
    ) {
      return;
    }
    setLinkError(null);
    setIsUnlinking(true);
    try {
      await onUnlinkMemberFromFamily({
        member: pendingUnlinkMember,
        sourceFamily: selectedFamily,
        sourceFamilyMembers: selectedFamilyMembers,
      });
      setPendingUnlinkMember(null);
    } catch (err) {
      setLinkError(
        err instanceof Error
          ? err.message
          : 'Não foi possível desfazer o vínculo familiar no Firestore.',
      );
    } finally {
      setIsUnlinking(false);
    }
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

  const resolvedPdfFilterKey =
    pdfScopeMode === 'CONGREGATION' ? pdfCongregationKey : 'ALL';

  const resolvedPdfCongregationLabel = useMemo(() => {
    if (resolvedPdfFilterKey === 'ALL') return 'Todas';
    if (resolvedPdfFilterKey === UNINFORMED_CONGREGATION_FILTER) {
      return UNINFORMED_CONGREGATION_LABEL;
    }
    return (
      congregationSummary.groups.find((g) => g.key === resolvedPdfFilterKey)
        ?.label || resolvedPdfFilterKey
    );
  }, [resolvedPdfFilterKey, congregationSummary.groups]);

  const pdfTargetMembersCount = useMemo(() => {
    if (resolvedPdfFilterKey === 'ALL') return sortedUniqueMembers.length;
    return sortedUniqueMembers.filter((m) =>
      memberMatchesCongregationFilter(m.congregation, resolvedPdfFilterKey),
    ).length;
  }, [sortedUniqueMembers, resolvedPdfFilterKey]);

  const openPdfExportModal = () => {
    if (sortedUniqueMembers.length === 0) return;
    setPdfError(null);
    const firstOption =
      congregationSummary.groups[0]?.key ||
      (congregationSummary.uninformedCount > 0
        ? UNINFORMED_CONGREGATION_FILTER
        : '');
    if (congregationFilter !== 'ALL') {
      setPdfScopeMode('CONGREGATION');
      setPdfCongregationKey(congregationFilter);
    } else {
      setPdfScopeMode('ALL');
      setPdfCongregationKey(firstOption);
    }
    setShowPdfModal(true);
  };

  const handleConfirmGeneratePdf = () => {
    if (isGeneratingPdf || pdfTargetMembersCount === 0) return;
    setPdfError(null);
    setIsGeneratingPdf(true);
    try {
      downloadMembersPdfReport(sortedUniqueMembers, families, {
        congregationFilter: resolvedPdfFilterKey,
        congregationLabel: resolvedPdfCongregationLabel,
      });
      setShowPdfModal(false);
    } catch {
      setPdfError(
        'Não foi possível gerar o relatório em PDF. Tente novamente.',
      );
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  const openStandardizeModal = () => {
    setStandardizeError(null);
    const firstMulti = congregationSummary.groups.find(
      (g) => g.hasMultipleVariants,
    );
    if (firstMulti) {
      setSelectedRawVariants(firstMulti.variants.map((v) => v.rawValue));
      setStandardizeTargetName(firstMulti.label);
    } else {
      setSelectedRawVariants([]);
      setStandardizeTargetName('');
    }
    setShowStandardizeModal(true);
  };

  const allRawVariants = useMemo(() => {
    const list: Array<{ rawValue: string; count: number; groupKey: string }> =
      [];
    for (const group of congregationSummary.groups) {
      for (const variant of group.variants) {
        list.push({
          rawValue: variant.rawValue,
          count: variant.count,
          groupKey: group.key,
        });
      }
    }
    return list;
  }, [congregationSummary.groups]);

  const membersMatchedForStandardize = useMemo(() => {
    if (selectedRawVariants.length === 0) return [];
    const selectedSet = new Set(selectedRawVariants);
    return sortedUniqueMembers.filter((m) =>
      selectedSet.has(normalizeCongregationSpaces(m.congregation)),
    );
  }, [sortedUniqueMembers, selectedRawVariants]);

  const handleConfirmStandardize = async () => {
    if (isStandardizing) return;
    setStandardizeError(null);
    const cleanTarget = normalizeCongregationSpaces(standardizeTargetName);
    if (selectedRawVariants.length === 0) {
      setStandardizeError(
        'Selecione ao menos um nome de congregação para padronizar.',
      );
      return;
    }
    if (cleanTarget.length < 2) {
      setStandardizeError(
        'Informe o nome padronizado da congregação (mínimo 2 caracteres).',
      );
      return;
    }

    setIsStandardizing(true);
    try {
      await onStandardizeCongregations(membersMatchedForStandardize, cleanTarget);
      setShowStandardizeModal(false);
    } catch {
      setStandardizeError(
        'Não foi possível padronizar as congregações no Firestore.',
      );
    } finally {
      setIsStandardizing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#D4AF37]">
            Secretaria · Registro Oficial
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Membros e Famílias
          </h1>
          <p className="text-sm text-zinc-400">
            Listagem individual dos membros ativos aprovados, mantendo os vínculos familiares na ficha detalhada.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-tabular text-zinc-400">
            {sortedUniqueMembers.length} membros · {families.length} famílias
          </span>
          <button
            type="button"
            disabled={isGeneratingPdf || sortedUniqueMembers.length === 0}
            onClick={openPdfExportModal}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs font-bold tracking-wide uppercase transition-colors cursor-pointer shrink-0"
          >
            <FileDown className="w-4 h-4 shrink-0" />
            <span>
              {isGeneratingPdf ? 'Gerando PDF...' : 'GERAR RELATÓRIO EM PDF'}
            </span>
          </button>
        </div>
      </div>

      {pdfError && (
        <div className="p-3.5 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-xs text-red-200">
          {pdfError}
        </div>
      )}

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
              <span>Membros ({sortedUniqueMembers.length})</span>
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

          {viewTab === 'MEMBERS' && congregationSummary.groups.length > 0 && (
            <button
              type="button"
              onClick={openStandardizeModal}
              className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
            >
              <Building2 className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span>Padronizar congregações</span>
              {multiVariantCount > 0 && (
                <span className="font-tabular text-[#D4AF37]">
                  ({multiVariantCount})
                </span>
              )}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div
            className={`${viewTab === 'MEMBERS' ? 'md:col-span-6' : 'md:col-span-12'} relative`}
          >
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                viewTab === 'MEMBERS'
                  ? 'Pesquisar por nome completo, congregação, telefone ou estado civil...'
                  : 'Pesquisar por nome da família ou integrante...'
              }
              className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {viewTab === 'MEMBERS' && (
            <>
              <div className="md:col-span-3">
                <select
                  value={congregationFilter}
                  onChange={(e) => setCongregationFilter(e.target.value)}
                  aria-label="Filtrar por congregação"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="ALL">Todas as congregações</option>
                  {congregationSummary.groups.map((group) => (
                    <option key={group.key} value={group.key}>
                      {group.label} ({group.totalCount})
                    </option>
                  ))}
                  {congregationSummary.uninformedCount > 0 && (
                    <option value={UNINFORMED_CONGREGATION_FILTER}>
                      {UNINFORMED_CONGREGATION_LABEL} (
                      {congregationSummary.uninformedCount})
                    </option>
                  )}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value as RoleFilter)}
                  aria-label="Filtrar por vínculo familiar"
                  className="w-full min-h-[44px] px-3.5 py-2 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="TODOS">Todos os integrantes</option>
                  <option value="TITULAR">Titulares</option>
                  <option value="CONJUGE">Cônjuges</option>
                  <option value="FILHO">Filhos</option>
                </select>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Lista Individual de Membros ou Núcleos Familiares */}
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
                      <th className="py-3.5 px-4">Nascimento</th>
                      <th className="py-3.5 px-4">Telefone</th>
                      <th className="py-3.5 px-4">Sexo</th>
                      <th className="py-3.5 px-4">Estado civil</th>
                      <th className="py-3.5 px-4">Casamento</th>
                      <th className="py-3.5 px-5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10 text-sm">
                    {filteredMembers.map((member) => {
                      const memberFamily = familyById.get(member.familyId) ?? null;
                      const genderLabel = formatGenderLabel(
                        resolveMemberGender(member, memberFamily),
                      );
                      const marriageDate = getEffectiveMarriageDate(member);
                      const hasCongregation = Boolean(
                        normalizeCongregationSpaces(member.congregation),
                      );

                      return (
                        <tr
                          key={member.id}
                          className="hover:bg-white/[0.02] transition-colors"
                        >
                          <td className="py-3.5 px-5">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                              <span className="font-semibold text-white">
                                {member.fullName}
                              </span>
                              <span
                                className={
                                  hasCongregation
                                    ? 'text-xs font-medium text-[#D4AF37]'
                                    : 'text-xs text-zinc-500'
                                }
                              >
                                · {formatCongregationDisplay(member.congregation)}
                              </span>
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-tabular text-zinc-300">
                            {formatDateBr(member.birthDate)}
                          </td>
                          <td className="py-3.5 px-4 font-tabular text-zinc-300">
                            {member.phone || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-zinc-300">
                            {genderLabel}
                          </td>
                          <td className="py-3.5 px-4 text-zinc-300">
                            {member.maritalStatus || 'Não informado'}
                          </td>
                          <td className="py-3.5 px-4 font-tabular text-zinc-300">
                            {marriageDate ? formatDateBr(marriageDate) : '—'}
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
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="md:hidden divide-y divide-white/10">
                {filteredMembers.map((member) => {
                  const memberFamily = familyById.get(member.familyId) ?? null;
                  const genderLabel = formatGenderLabel(
                    resolveMemberGender(member, memberFamily),
                  );
                  const marriageDate = getEffectiveMarriageDate(member);
                  const hasCongregation = Boolean(
                    normalizeCongregationSpaces(member.congregation),
                  );

                  return (
                    <li key={member.id} className="p-4 space-y-2">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                            <h2 className="text-sm font-bold text-white">
                              {member.fullName}
                            </h2>
                            <span
                              className={
                                hasCongregation
                                  ? 'text-xs font-medium text-[#D4AF37]'
                                  : 'text-xs text-zinc-500'
                              }
                            >
                              · {formatCongregationDisplay(member.congregation)}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-300 font-medium mt-0.5">
                            {genderLabel} · {member.maritalStatus || 'Estado civil não informado'}
                          </p>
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
                        <span>Tel.: {member.phone || 'Não informado'}</span>
                        {marriageDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>Casamento: {formatDateBr(marriageDate)}</span>
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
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
                        <>
                          <button
                            type="button"
                            onClick={() => openFamilyLinkModal(famMembers[0])}
                            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D4AF37]/45 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 cursor-pointer"
                          >
                            <Link2 className="w-3.5 h-3.5" />
                            Vincular à família
                          </button>
                          <button
                            type="button"
                            onClick={() => openMemberModal(famMembers[0])}
                            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-white cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#D4AF37]" />
                            Abrir ficha
                          </button>
                        </>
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
          <div className="w-full sm:max-w-2xl bg-[#141419] border border-white/15 rounded-t-2xl sm:rounded-xl max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-4 sm:px-6 pt-4 sm:pt-5 pb-4 bg-[#0A0A0D] border-b border-white/10 space-y-3.5 shrink-0">
              <div className="flex items-start justify-between gap-3">
                <div className="flex-1 min-w-0 space-y-1.5">
                  <h2
                    id="member-detail-title"
                    className="text-lg sm:text-xl font-bold text-white leading-snug break-words"
                  >
                    {isEditing ? 'Editar Ficha de Membro' : selectedMember.fullName}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                    <span className="font-semibold text-[#D4AF37]">
                      {ROLE_LABELS[selectedMember.role]}
                    </span>
                    <span aria-hidden="true" className="text-zinc-600">
                      ·
                    </span>
                    <span className="text-zinc-400 leading-relaxed break-words">
                      {selectedMember.familyName}
                    </span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedMemberId(null)}
                  aria-label="Fechar ficha"
                  className="shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/15 bg-[#141419] text-zinc-300 hover:text-white hover:border-white/30 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {!isEditing && (
                <div className="pt-3 border-t border-white/10 flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => openFamilyLinkModal(selectedMember)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 hover:bg-[#D4AF37]/20 text-xs font-semibold text-[#D4AF37] whitespace-nowrap transition-colors cursor-pointer flex-1 sm:flex-none"
                  >
                    <Link2 className="w-3.5 h-3.5 shrink-0" />
                    <span>Vincular à família</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startEditing(selectedMember)}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 hover:bg-white/5 text-xs font-semibold text-white whitespace-nowrap transition-colors cursor-pointer flex-1 sm:flex-none"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                    <span>Editar</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 min-h-0 p-4 sm:p-6 overflow-y-auto space-y-5 sm:space-y-6">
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
                    <label
                      htmlFor="member-edit-congregation"
                      className="block text-xs text-zinc-400 mb-1"
                    >
                      Congregação
                    </label>
                    <select
                      id="member-edit-congregation"
                      value={formState.congregation}
                      onChange={(e) =>
                        setFormState((p) => ({ ...p, congregation: e.target.value }))
                      }
                      className="w-full min-h-[44px] px-3 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="">Não informada</option>
                      {buildCongregationSelectOptions(
                        congregations,
                        formState.congregation,
                      ).map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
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
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-4 text-sm border-b border-white/10 pb-5">
                    <div>
                      <dt className="text-xs font-medium text-zinc-400">
                        Data de nascimento
                      </dt>
                      <dd className="font-tabular text-white mt-1">
                        {formatDateBr(selectedMember.birthDate)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-zinc-400">
                        Telefone / WhatsApp
                      </dt>
                      <dd className="font-tabular text-white mt-1">
                        {selectedMember.phone || 'Não informado'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-zinc-400">Sexo</dt>
                      <dd className="text-white mt-1">
                        {formatGenderLabel(
                          resolveMemberGender(selectedMember, selectedFamily),
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-zinc-400">
                        Estado civil
                      </dt>
                      <dd className="text-white mt-1">
                        {selectedMember.maritalStatus || 'Não informado'}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-medium text-zinc-400">
                        Vínculo familiar
                      </dt>
                      <dd className="text-white mt-1">
                        {ROLE_LABELS[selectedMember.role]}
                      </dd>
                    </div>
                    {getEffectiveMarriageDate(selectedMember) && (
                      <div>
                        <dt className="text-xs font-medium text-zinc-400">
                          Data de casamento
                        </dt>
                        <dd className="font-tabular text-white mt-1">
                          {formatDateBr(getEffectiveMarriageDate(selectedMember))}
                        </dd>
                      </div>
                    )}
                    <div className="sm:col-span-2">
                      <dt className="text-xs font-medium text-zinc-400">
                        Congregação
                      </dt>
                      <dd className="text-white mt-1 break-words">
                        {formatCongregationDisplay(selectedMember.congregation)}
                      </dd>
                    </div>
                  </dl>

                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-[#D4AF37] flex items-center gap-2">
                        <Users className="w-3.5 h-3.5" />
                        <span>Integrantes da mesma família</span>
                      </h3>
                      <button
                        type="button"
                        onClick={() => openFamilyLinkModal(selectedMember)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D4AF37] hover:underline underline-offset-2 cursor-pointer"
                      >
                        <Link2 className="w-3.5 h-3.5" />
                        <span>Gerenciar vínculos</span>
                      </button>
                    </div>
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
              <div className="px-4 sm:px-6 py-4 bg-[#0A0A0D] border-t border-white/10 flex items-center justify-end gap-3 shrink-0">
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
              <div className="px-4 sm:px-6 py-4 bg-[#0A0A0D] border-t border-white/10 flex flex-col sm:flex-row sm:flex-wrap sm:items-center sm:justify-between gap-2.5 shrink-0">
                {canDelete ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget({ kind: 'MEMBER', member: selectedMember });
                      }}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-lg border border-[#B91C1C]/60 text-[#F87171] hover:bg-[#B91C1C]/15 text-xs font-semibold w-full sm:w-auto cursor-pointer"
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
                        className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-lg bg-[#B91C1C]/20 border border-[#B91C1C]/60 text-[#F87171] hover:bg-[#B91C1C]/30 text-xs font-semibold w-full sm:w-auto cursor-pointer"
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
      {/* Modal de Emissão de Relatório PDF (Geral ou por Congregação) */}
      {showPdfModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="pdf-report-modal-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg bg-[#141419] border border-white/15 rounded-t-2xl sm:rounded-xl overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0A0A0D] border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileDown className="w-5 h-5 text-[#D4AF37] shrink-0" />
                <h2
                  id="pdf-report-modal-title"
                  className="text-base font-bold text-white truncate"
                >
                  Gerar Relatório de Membros em PDF
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPdfModal(false)}
                aria-label="Fechar janela de PDF"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="space-y-2.5">
                <label className="flex items-start gap-3 p-3.5 rounded-lg bg-[#0A0A0D] border border-white/10 cursor-pointer">
                  <input
                    type="radio"
                    name="pdf-scope"
                    checked={pdfScopeMode === 'ALL'}
                    onChange={() => setPdfScopeMode('ALL')}
                    className="mt-0.5 accent-[#D4AF37]"
                  />
                  <div className="text-xs sm:text-sm">
                    <p className="font-semibold text-white">
                      Relatório geral de membros
                    </p>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Inclui todos os {sortedUniqueMembers.length} membros ativos em ordem alfabética.
                    </p>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3.5 rounded-lg bg-[#0A0A0D] border border-white/10 cursor-pointer">
                  <input
                    type="radio"
                    name="pdf-scope"
                    checked={pdfScopeMode === 'CONGREGATION'}
                    onChange={() => {
                      setPdfScopeMode('CONGREGATION');
                      if (!pdfCongregationKey) {
                        const first =
                          congregationSummary.groups[0]?.key ||
                          (congregationSummary.uninformedCount > 0
                            ? UNINFORMED_CONGREGATION_FILTER
                            : '');
                        setPdfCongregationKey(first);
                      }
                    }}
                    className="mt-0.5 accent-[#D4AF37]"
                  />
                  <div className="flex-1 min-w-0 text-xs sm:text-sm space-y-2">
                    <div>
                      <p className="font-semibold text-white">
                        Filtrar por congregação específica
                      </p>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Lista apenas os membros pertencentes à congregação selecionada.
                      </p>
                    </div>
                    {pdfScopeMode === 'CONGREGATION' && (
                      <select
                        value={pdfCongregationKey}
                        onChange={(e) => setPdfCongregationKey(e.target.value)}
                        aria-label="Selecionar congregação para o relatório PDF"
                        className="w-full min-h-[42px] px-3 py-2 text-xs sm:text-sm text-white bg-[#141419] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                      >
                        {congregationSummary.groups.map((group) => (
                          <option key={group.key} value={group.key}>
                            {group.label} ({group.totalCount})
                          </option>
                        ))}
                        {congregationSummary.uninformedCount > 0 && (
                          <option value={UNINFORMED_CONGREGATION_FILTER}>
                            {UNINFORMED_CONGREGATION_LABEL} (
                            {congregationSummary.uninformedCount})
                          </option>
                        )}
                      </select>
                    )}
                  </div>
                </label>
              </div>

              <p className="text-xs text-zinc-400 font-tabular">
                Total que será exportado no PDF:{' '}
                <strong className="text-[#D4AF37]">{pdfTargetMembersCount}</strong>{' '}
                {pdfTargetMembersCount === 1 ? 'membro ativo' : 'membros ativos'}.
              </p>
            </div>

            <div className="px-5 py-4 bg-[#0A0A0D] border-t border-white/10 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowPdfModal(false)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isGeneratingPdf || pdfTargetMembersCount === 0}
                onClick={handleConfirmGeneratePdf}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs font-bold cursor-pointer"
              >
                <FileDown className="w-4 h-4" />
                {isGeneratingPdf ? 'Gerando PDF...' : 'Baixar PDF'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Padronização de Nomes de Congregações pela Secretaria */}
      {showStandardizeModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="standardize-congregation-title"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-xl bg-[#141419] border border-white/15 rounded-t-2xl sm:rounded-xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0A0A0D] border-b border-white/10 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Building2 className="w-5 h-5 text-[#D4AF37] shrink-0" />
                <h2
                  id="standardize-congregation-title"
                  className="text-base font-bold text-white truncate"
                >
                  Padronizar Nomes de Congregações
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowStandardizeModal(false)}
                aria-label="Fechar janela de padronização"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-4">
              <p className="text-xs text-zinc-300 leading-relaxed">
                Selecione os nomes digitados pelos membros que representam a mesma congregação
                e informe abaixo o nome oficial desejado. Os vínculos familiares não são alterados.
              </p>

              {standardizeError && (
                <div className="p-3 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-xs text-red-200">
                  {standardizeError}
                </div>
              )}

              {multiVariantCount > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#D4AF37]">
                    Variações equivalentes detectadas (maiúsculas/minúsculas ou acentos)
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {congregationSummary.groups
                      .filter((g) => g.hasMultipleVariants)
                      .map((group) => (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() => {
                            setSelectedRawVariants(
                              group.variants.map((v) => v.rawValue),
                            );
                            setStandardizeTargetName(group.label);
                          }}
                          className="min-h-[34px] px-3 py-1.5 rounded-lg border border-[#D4AF37]/45 bg-[#D4AF37]/10 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/20 cursor-pointer"
                        >
                          {group.label} ({group.variants.length} grafias)
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <p className="text-xs font-semibold text-zinc-300">
                  Grafias encontradas nos membros ativos
                </p>
                <ul className="max-h-52 overflow-y-auto divide-y divide-white/10 border border-white/10 rounded-lg bg-[#0A0A0D]">
                  {allRawVariants.map((item) => {
                    const checked = selectedRawVariants.includes(item.rawValue);
                    return (
                      <li key={item.rawValue}>
                        <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs sm:text-sm cursor-pointer hover:bg-white/[0.02]">
                          <span className="flex items-center gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setSelectedRawVariants((prev) => {
                                  if (e.target.checked) {
                                    const next = [...prev, item.rawValue];
                                    if (!standardizeTargetName.trim()) {
                                      setStandardizeTargetName(item.rawValue);
                                    }
                                    return next;
                                  }
                                  return prev.filter((v) => v !== item.rawValue);
                                });
                              }}
                              className="h-4 w-4 rounded accent-[#D4AF37] shrink-0"
                            />
                            <span className="text-white truncate">
                              {item.rawValue}
                            </span>
                          </span>
                          <span className="text-xs font-tabular text-zinc-400 shrink-0">
                            {item.count} {item.count === 1 ? 'membro' : 'membros'}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="standardize-target-input"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  Nome padronizado de destino *
                </label>
                {activeCongregations.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {activeCongregations.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStandardizeTargetName(opt.name)}
                        className={`min-h-[32px] px-2.5 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                          normalizeCongregationSpaces(standardizeTargetName) ===
                          opt.name
                            ? 'border-[#D4AF37] bg-[#D4AF37]/20 text-[#D4AF37]'
                            : 'border-white/15 bg-[#0A0A0D] text-zinc-300 hover:text-white hover:border-[#D4AF37]/50'
                        }`}
                      >
                        {opt.name}
                      </button>
                    ))}
                  </div>
                )}
                <input
                  id="standardize-target-input"
                  type="text"
                  maxLength={120}
                  value={standardizeTargetName}
                  onChange={(e) => setStandardizeTargetName(e.target.value)}
                  placeholder="Ex.: SEDE ADNTS, LARANJAL, BAIRRO ALTO"
                  className="w-full min-h-[44px] px-3.5 text-sm text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <p className="text-xs text-zinc-400 font-tabular">
                Membros alcançados pelas grafias selecionadas:{' '}
                <strong className="text-white">
                  {membersMatchedForStandardize.length}
                </strong>
                .
              </p>
            </div>

            <div className="px-5 py-4 bg-[#0A0A0D] border-t border-white/10 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowStandardizeModal(false)}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  isStandardizing ||
                  selectedRawVariants.length === 0 ||
                  normalizeCongregationSpaces(standardizeTargetName).length < 2
                }
                onClick={() => void handleConfirmStandardize()}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs font-bold cursor-pointer"
              >
                <Check className="w-4 h-4" />
                {isStandardizing ? 'Padronizando...' : 'Aplicar padronização'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Vinculação e Desvinculação Familiar */}
      {showLinkModal && selectedMember && selectedFamily && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="family-link-modal-title"
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-2xl bg-[#141419] border border-white/15 rounded-t-2xl sm:rounded-xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 bg-[#0A0A0D] border-b border-white/10 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#D4AF37] truncate">
                  {selectedFamily.familyName}
                </p>
                <h2
                  id="family-link-modal-title"
                  className="text-base sm:text-lg font-bold text-white truncate"
                >
                  Vincular à família
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowLinkModal(false);
                  setPendingUnlinkMember(null);
                  setLinkError(null);
                }}
                aria-label="Fechar vinculação familiar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {linkError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-xs text-red-200 leading-relaxed"
                >
                  {linkError}
                </div>
              )}

              {/* Seção 1: Integrantes atuais da família e opção de desfazer vínculo */}
              <section className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-[#D4AF37] flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    <span>
                      Integrantes atuais ({selectedFamilyMembers.length})
                    </span>
                  </h3>
                  {selectedFamily.marriageDate && (
                    <span className="text-xs font-tabular text-zinc-400">
                      Casamento: {formatDateBr(selectedFamily.marriageDate)}
                    </span>
                  )}
                </div>

                <ul className="divide-y divide-white/10 border border-white/10 rounded-lg overflow-hidden bg-[#0A0A0D]">
                  {selectedFamilyMembers.map((fm) => (
                    <li
                      key={fm.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {fm.fullName}
                        </p>
                        <p className="text-xs text-zinc-400">
                          {ROLE_LABELS[fm.role]} ·{' '}
                          {formatCongregationDisplay(fm.congregation)}
                        </p>
                      </div>

                      {selectedFamilyMembers.length > 1 && (
                        <button
                          type="button"
                          onClick={() => {
                            setLinkError(null);
                            setPendingUnlinkMember(fm);
                          }}
                          className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border border-[#B91C1C]/50 text-[#F87171] hover:bg-[#B91C1C]/15 text-xs font-semibold self-start sm:self-center shrink-0 cursor-pointer"
                        >
                          <Unlink className="w-3.5 h-3.5" />
                          Desfazer vínculo
                        </button>
                      )}
                    </li>
                  ))}
                </ul>

                {pendingUnlinkMember && (
                  <div className="p-4 rounded-xl bg-[#B91C1C]/10 border border-[#B91C1C]/50 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-[#F87171] shrink-0 mt-0.5" />
                      <div className="space-y-1 text-xs text-zinc-200 leading-relaxed">
                        <p className="font-bold text-white">
                          Confirmar desvinculação de {pendingUnlinkMember.fullName}
                        </p>
                        <p>
                          Este integrante passará para um cadastro familiar próprio,
                          sem apagar nem duplicar nenhum membro. Data de nascimento,
                          congregação, telefone e demais dados pessoais serão
                          totalmente preservados e o evento ficará registrado no
                          histórico e na auditoria.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setPendingUnlinkMember(null)}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg border border-white/15 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={isUnlinking}
                        onClick={() => void handleConfirmUnlink()}
                        className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                      >
                        <Unlink className="w-3.5 h-3.5" />
                        {isUnlinking
                          ? 'Desfazendo...'
                          : 'Confirmar desvinculação'}
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Seção 2: Selecionar e confirmar vinculação de membro aprovado */}
              <section className="space-y-3.5 pt-3 border-t border-white/10">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-[#D4AF37]">
                    Vincular membro aprovado manualmente
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Pesquise um membro já aprovado para formar ou complementar a
                    família. Nenhuma vinculação é feita automaticamente por
                    sobrenome.
                  </p>
                </div>

                {selectedFamilyMembers.length === 1 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLinkDirection('PULL_INTO_CURRENT');
                        setPickedMemberId(null);
                        setLinkError(null);
                      }}
                      className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs font-semibold text-left transition-colors cursor-pointer ${
                        linkDirection === 'PULL_INTO_CURRENT'
                          ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                          : 'border-white/15 bg-[#0A0A0D] text-zinc-300 hover:text-white'
                      }`}
                    >
                      Trazer membro para {selectedFamily.familyName}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLinkDirection('MOVE_CURRENT_TO_OTHER');
                        setPickedMemberId(null);
                        setLinkError(null);
                      }}
                      className={`min-h-[40px] px-3 py-2 rounded-lg border text-xs font-semibold text-left transition-colors cursor-pointer ${
                        linkDirection === 'MOVE_CURRENT_TO_OTHER'
                          ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-white'
                          : 'border-white/15 bg-[#0A0A0D] text-zinc-300 hover:text-white'
                      }`}
                    >
                      Vincular {selectedMember.fullName} a outra família
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-8 relative">
                    <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="search"
                      value={linkSearchTerm}
                      onChange={(e) => setLinkSearchTerm(e.target.value)}
                      placeholder="Pesquisar membro por nome, congregação ou telefone..."
                      className="w-full min-h-[42px] pl-10 pr-3.5 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div className="sm:col-span-4">
                    <select
                      value={linkRole}
                      onChange={(e) =>
                        setLinkRole(e.target.value as LinkableFamilyRole)
                      }
                      aria-label="Vínculo familiar a atribuir"
                      className="w-full min-h-[42px] px-3 py-2 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    >
                      <option value="CONJUGE">Vincular como Cônjuge</option>
                      <option value="FILHO">Vincular como Filho(a)</option>
                    </select>
                  </div>
                </div>

                {linkCandidates.length === 0 ? (
                  <div className="p-5 rounded-lg bg-[#0A0A0D] border border-white/10 text-center text-xs text-zinc-400">
                    Nenhum membro aprovado disponível para a pesquisa informada.
                  </div>
                ) : (
                  <ul className="max-h-52 overflow-y-auto divide-y divide-white/10 border border-white/10 rounded-lg bg-[#0A0A0D]">
                    {linkCandidates.map((cand) => {
                      const candFamMembers =
                        membersByFamilyId.get(cand.familyId) || [cand];
                      const isSelected = pickedMemberId === cand.id;
                      const candInMultiFamily =
                        linkDirection === 'PULL_INTO_CURRENT' &&
                        candFamMembers.length > 1;

                      return (
                        <li key={cand.id}>
                          <button
                            type="button"
                            onClick={() => {
                              setPickedMemberId(cand.id);
                              setLinkError(null);
                            }}
                            className={`w-full px-4 py-3 text-left flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-[#D4AF37]/15'
                                : 'hover:bg-white/[0.03]'
                            }`}
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-white">
                                  {cand.fullName}
                                </span>
                                <span className="text-xs text-[#D4AF37]">
                                  · {formatCongregationDisplay(cand.congregation)}
                                </span>
                              </div>
                              <p className="text-xs text-zinc-400 font-tabular">
                                Nasc.: {formatDateBr(cand.birthDate)} · Atual:{' '}
                                {cand.familyName} ({candFamMembers.length}{' '}
                                {candFamMembers.length === 1
                                  ? 'integrante'
                                  : 'integrantes'}
                                )
                              </p>
                            </div>

                            <div className="shrink-0">
                              {candInMultiFamily ? (
                                <span className="text-[11px] font-semibold text-[#F87171]">
                                  Já em família compartilhada
                                </span>
                              ) : isSelected ? (
                                <span className="inline-flex items-center gap-1 text-xs font-bold text-[#D4AF37]">
                                  <Check className="w-3.5 h-3.5" />
                                  Selecionado
                                </span>
                              ) : (
                                <span className="text-xs font-semibold text-zinc-300">
                                  Selecionar
                                </span>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {activeLinkPlan && (
                  <div className="p-4 rounded-xl bg-[#0A0A0D] border border-white/15 space-y-3">
                    {!activeLinkPlan.eligibility.allowed ? (
                      <div className="flex items-start gap-2.5 text-xs text-[#F87171]">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <p>{activeLinkPlan.eligibility.reason}</p>
                      </div>
                    ) : (
                      <>
                        <div className="space-y-1 text-xs text-zinc-300 leading-relaxed">
                          <p className="font-semibold text-[#D4AF37]">
                            Resumo da vinculação (confirmação obrigatória):
                          </p>
                          <p>
                            <strong className="text-white">
                              {activeLinkPlan.candidateMember.fullName}
                            </strong>{' '}
                            será vinculado(a) à{' '}
                            <strong className="text-white">
                              {activeLinkPlan.targetFamily.familyName}
                            </strong>{' '}
                            como{' '}
                            <strong className="text-white">
                              {ROLE_LABELS[linkRole]}
                            </strong>
                            . Todos os dados individuais (nascimento, congregação e
                            telefone) serão preservados sem duplicação.
                          </p>
                          {linkRole === 'CONJUGE' &&
                            activeLinkPlan.marriageComparison &&
                            !activeLinkPlan.marriageComparison.hasDivergence &&
                            activeLinkPlan.marriageComparison.suggestedDate && (
                              <p className="font-tabular text-emerald-400">
                                Data de casamento do casal:{' '}
                                {formatDateBr(
                                  activeLinkPlan.marriageComparison.suggestedDate,
                                )}
                              </p>
                            )}
                        </div>

                        {linkRole === 'CONJUGE' &&
                          activeLinkPlan.marriageComparison?.hasDivergence && (
                            <div className="p-3.5 rounded-lg bg-[#D4AF37]/10 border border-[#D4AF37]/45 space-y-2.5 text-xs">
                              <div className="flex items-start gap-2 text-[#D4AF37] font-semibold">
                                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                <span>
                                  Divergência nas datas de casamento informadas
                                </span>
                              </div>
                              <p className="text-zinc-200">
                                Escolha qual data oficial de casamento deve prevalecer
                                para o casal:
                              </p>
                              <div className="space-y-1.5">
                                <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                                  <input
                                    type="radio"
                                    name="marriage-divergence"
                                    checked={
                                      chosenMarriageDate ===
                                      activeLinkPlan.marriageComparison.targetDate
                                    }
                                    onChange={() =>
                                      setChosenMarriageDate(
                                        activeLinkPlan.marriageComparison!.targetDate,
                                      )
                                    }
                                    className="accent-[#D4AF37]"
                                  />
                                  <span>
                                    Manter data da família de destino:{' '}
                                    <strong className="font-tabular text-white">
                                      {formatDateBr(
                                        activeLinkPlan.marriageComparison.targetDate,
                                      )}
                                    </strong>
                                  </span>
                                </label>
                                <label className="flex items-center gap-2 text-zinc-200 cursor-pointer">
                                  <input
                                    type="radio"
                                    name="marriage-divergence"
                                    checked={
                                      chosenMarriageDate ===
                                      activeLinkPlan.marriageComparison.candidateDate
                                    }
                                    onChange={() =>
                                      setChosenMarriageDate(
                                        activeLinkPlan.marriageComparison!.candidateDate,
                                      )
                                    }
                                    className="accent-[#D4AF37]"
                                  />
                                  <span>
                                    Usar data de{' '}
                                    {activeLinkPlan.candidateMember.fullName}:{' '}
                                    <strong className="font-tabular text-white">
                                      {formatDateBr(
                                        activeLinkPlan.marriageComparison.candidateDate,
                                      )}
                                    </strong>
                                  </span>
                                </label>
                              </div>
                              <label className="flex items-start gap-2 pt-1 text-zinc-200 cursor-pointer">
                                <input
                                  type="checkbox"
                                  checked={divergenceConfirmed}
                                  onChange={(e) =>
                                    setDivergenceConfirmed(e.target.checked)
                                  }
                                  className="mt-0.5 accent-[#D4AF37]"
                                />
                                <span>
                                  Confirmo manualmente a atualização da data de
                                  casamento oficial do casal acima.
                                </span>
                              </label>
                            </div>
                          )}
                      </>
                    )}
                  </div>
                )}
              </section>
            </div>

            <div className="px-5 py-4 bg-[#0A0A0D] border-t border-white/10 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowLinkModal(false);
                  setPendingUnlinkMember(null);
                }}
                className="min-h-[42px] px-4 py-2 rounded-lg border border-white/15 text-xs font-semibold text-zinc-300 hover:text-white cursor-pointer"
              >
                Fechar
              </button>
              <button
                type="button"
                disabled={
                  isLinking ||
                  !activeLinkPlan ||
                  !activeLinkPlan.eligibility.allowed ||
                  (linkRole === 'CONJUGE' &&
                    Boolean(activeLinkPlan.marriageComparison?.hasDivergence) &&
                    (!chosenMarriageDate || !divergenceConfirmed))
                }
                onClick={() => void handleConfirmLink()}
                className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs font-bold cursor-pointer"
              >
                <Link2 className="w-4 h-4" />
                {isLinking ? 'Vinculando...' : 'Confirmar vinculação'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
