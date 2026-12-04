import type {
  CoupleAnniversary,
  FamilyRecord,
  MemberRecord,
} from '../types/adns';
import {
  calculateYearsSince,
  isTodayMonthDay,
  parseIsoDateParts,
} from './dateUtils';

export function buildCoupleAnniversaries(
  families: FamilyRecord[],
  activeMembers: MemberRecord[],
  referenceDate: Date = new Date(),
): CoupleAnniversary[] {
  const list: CoupleAnniversary[] = [];
  const seenFamilyIds = new Set<string>();

  for (const fam of families) {
    if (!fam.id || seenFamilyIds.has(fam.id)) continue;

    const famMembers = activeMembers.filter((m) => m.familyId === fam.id);
    if (famMembers.length === 0) continue;

    const primary =
      famMembers.find((m) => m.id === fam.primaryMemberId) ||
      famMembers.find((m) => m.role === 'TITULAR') ||
      famMembers[0];
    const spouseMember = famMembers.find(
      (m) => m.id !== primary.id && m.role === 'CONJUGE',
    );

    const partnerTwoRaw = (
      spouseMember?.fullName ||
      fam.spouseName ||
      ''
    ).trim();

    const effectiveMarriageDate =
      (fam.marriageDate && parseIsoDateParts(fam.marriageDate)
        ? fam.marriageDate
        : '') ||
      (primary.maritalStatus === 'Casado(a)' &&
      primary.marriageDate &&
      parseIsoDateParts(primary.marriageDate)
        ? primary.marriageDate
        : '') ||
      (spouseMember?.maritalStatus === 'Casado(a)' &&
      spouseMember.marriageDate &&
      parseIsoDateParts(spouseMember.marriageDate)
        ? spouseMember.marriageDate
        : '');

    if (!effectiveMarriageDate) continue;
    const parts = parseIsoDateParts(effectiveMarriageDate);
    if (!parts) continue;

    // Exibir se houver cônjuge registrado/vinculado OU se ao menos um dos cônjuges constar como Casado(a) com data válida
    const isMarriedContext =
      Boolean(partnerTwoRaw) ||
      primary.maritalStatus === 'Casado(a)' ||
      spouseMember?.maritalStatus === 'Casado(a)' ||
      Boolean(fam.marriageDate);
    if (!isMarriedContext) continue;

    seenFamilyIds.add(fam.id);

    const partnerOne = primary.fullName || fam.familyName;
    const partnerTwo = partnerTwoRaw || undefined;

    list.push({
      familyId: fam.id,
      partnerOne,
      partnerTwo,
      marriageDate: effectiveMarriageDate,
      yearsMarried: calculateYearsSince(effectiveMarriageDate, referenceDate),
      month: parts.month,
      day: parts.day,
      isToday: isTodayMonthDay(effectiveMarriageDate, referenceDate),
    });
  }

  return list;
}

export function formatCoupleDisplayName(couple: Pick<CoupleAnniversary, 'partnerOne' | 'partnerTwo'>): string {
  return couple.partnerTwo
    ? `${couple.partnerOne} & ${couple.partnerTwo}`
    : couple.partnerOne;
}
