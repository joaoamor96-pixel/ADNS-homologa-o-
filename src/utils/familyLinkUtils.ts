import type { FamilyRecord, FamilyRole, MemberRecord } from '../types/adns';
import { parseIsoDateParts } from './dateUtils';

export type LinkableFamilyRole = Extract<FamilyRole, 'CONJUGE' | 'FILHO'>;

export interface MarriageDateComparison {
  hasDivergence: boolean;
  targetDate: string;
  candidateDate: string;
  suggestedDate: string;
}

export interface LinkEligibilityResult {
  allowed: boolean;
  reason?: string;
}

export function getEffectiveFamilyMarriageDate(
  family: FamilyRecord | null | undefined,
  familyMembers: MemberRecord[],
): string {
  if (family?.marriageDate && parseIsoDateParts(family.marriageDate)) {
    return family.marriageDate;
  }
  const primary =
    familyMembers.find((m) => m.id === family?.primaryMemberId) ||
    familyMembers.find((m) => m.role === 'TITULAR');
  if (
    primary?.maritalStatus === 'Casado(a)' &&
    primary.marriageDate &&
    parseIsoDateParts(primary.marriageDate)
  ) {
    return primary.marriageDate;
  }
  const spouse = familyMembers.find((m) => m.role === 'CONJUGE');
  if (
    spouse?.maritalStatus === 'Casado(a)' &&
    spouse.marriageDate &&
    parseIsoDateParts(spouse.marriageDate)
  ) {
    return spouse.marriageDate;
  }
  return '';
}

export function compareMarriageDatesForSpouseLink(
  targetFamily: FamilyRecord | null | undefined,
  targetFamilyMembers: MemberRecord[],
  candidateMember: MemberRecord,
): MarriageDateComparison {
  const targetDate = getEffectiveFamilyMarriageDate(
    targetFamily,
    targetFamilyMembers,
  );
  const candidateDate =
    candidateMember.marriageDate && parseIsoDateParts(candidateMember.marriageDate)
      ? candidateMember.marriageDate
      : '';

  const hasDivergence = Boolean(
    targetDate && candidateDate && targetDate !== candidateDate,
  );

  return {
    hasDivergence,
    targetDate,
    candidateDate,
    suggestedDate: targetDate || candidateDate || '',
  };
}

export function validateFamilyLinkEligibility(params: {
  targetFamily: FamilyRecord;
  targetFamilyMembers: MemberRecord[];
  candidateMember: MemberRecord;
  candidateFamilyMembers: MemberRecord[];
  linkRole: LinkableFamilyRole;
}): LinkEligibilityResult {
  const {
    targetFamily,
    targetFamilyMembers,
    candidateMember,
    candidateFamilyMembers,
    linkRole,
  } = params;

  if (candidateMember.familyId === targetFamily.id) {
    return {
      allowed: false,
      reason: 'Este membro já pertence a esta mesma família.',
    };
  }

  if (candidateFamilyMembers.length > 1) {
    return {
      allowed: false,
      reason:
        'Este membro já está vinculado a outra família com mais integrantes. Desfaça o vínculo anterior antes de vinculá-lo aqui.',
    };
  }

  if (linkRole === 'CONJUGE') {
    const existingSpouse = targetFamilyMembers.find(
      (m) => m.role === 'CONJUGE' && m.id !== candidateMember.id,
    );
    const existingSpouseNameOnFamily = (targetFamily.spouseName ?? '').trim();
    if (existingSpouse || existingSpouseNameOnFamily !== '') {
      const spouseLabel = existingSpouse?.fullName || existingSpouseNameOnFamily;
      return {
        allowed: false,
        reason: `Esta família já possui um cônjuge vinculado (${spouseLabel}). Desfaça o vínculo atual antes de vincular outro cônjuge.`,
      };
    }

    if (candidateMember.maritalStatus !== 'Casado(a)') {
      return {
        allowed: false,
        reason:
          'Para vincular como Cônjuge, o membro selecionado precisa estar com o estado civil "Casado(a)". Atualize a ficha cadastral antes de concluir a vinculação.',
      };
    }

    const targetTitular =
      targetFamilyMembers.find((m) => m.id === targetFamily.primaryMemberId) ||
      targetFamilyMembers.find((m) => m.role === 'TITULAR');
    if (targetTitular && targetTitular.maritalStatus !== 'Casado(a)') {
      return {
        allowed: false,
        reason: `Para vincular um cônjuge, o titular da família (${targetTitular.fullName}) também precisa estar com o estado civil "Casado(a)". Atualize a ficha cadastral antes de concluir a vinculação.`,
      };
    }
  } else {
    const existingChildrenCount = targetFamilyMembers.filter(
      (m) => m.id !== candidateMember.id && m.role === 'FILHO',
    ).length;
    if (existingChildrenCount >= 10) {
      return {
        allowed: false,
        reason:
          'Esta família já atingiu o limite máximo de 10 filhos vinculados.',
      };
    }
  }

  return { allowed: true };
}

export function resolveSpouseMarriageDateForLink(params: {
  targetFamily: FamilyRecord | null | undefined;
  targetFamilyMembers: MemberRecord[];
  candidateMember: MemberRecord;
  resolvedMarriageDate?: string;
}): string {
  const {
    targetFamily,
    targetFamilyMembers,
    candidateMember,
    resolvedMarriageDate,
  } = params;

  const comparison = compareMarriageDatesForSpouseLink(
    targetFamily,
    targetFamilyMembers,
    candidateMember,
  );

  const explicitDate =
    resolvedMarriageDate !== undefined
      ? resolvedMarriageDate.trim().slice(0, 10)
      : '';

  if (explicitDate && !parseIsoDateParts(explicitDate)) {
    throw new Error(
      'A data oficial de casamento informada é inválida. Informe uma data válida antes de concluir.',
    );
  }

  if (comparison.hasDivergence) {
    if (!explicitDate) {
      throw new Error(
        'Há divergência entre as datas de casamento dos cônjuges. Confirme manualmente na Secretaria qual data oficial deve prevalecer antes de concluir a vinculação.',
      );
    }
    return explicitDate;
  }

  return explicitDate || comparison.suggestedDate || '';
}

