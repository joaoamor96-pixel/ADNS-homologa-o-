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
    if (existingSpouse) {
      return {
        allowed: false,
        reason: `Esta família já possui um cônjuge vinculado (${existingSpouse.fullName}). Desfaça o vínculo atual antes de vincular outro cônjuge.`,
      };
    }
  }

  return { allowed: true };
}
