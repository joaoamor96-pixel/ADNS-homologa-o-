import type { CongregationOption, MemberRecord } from '../types/adns';

export const UNINFORMED_CONGREGATION_FILTER = '__UNINFORMED__';
export const UNINFORMED_CONGREGATION_LABEL = 'Não informada';

export const INITIAL_CONGREGATIONS: CongregationOption[] = [
  { id: 'sede-adnts', name: 'SEDE ADNTS', active: true, order: 1 },
  { id: 'laranjal', name: 'LARANJAL', active: true, order: 2 },
  { id: 'bairro-alto', name: 'BAIRRO ALTO', active: true, order: 3 },
];

export interface CongregationSelectChoice {
  value: string;
  label: string;
  isPreservedLegacyOrInactive: boolean;
}

export interface CongregationVariantInfo {
  rawValue: string;
  count: number;
}

export interface CongregationGroup {
  key: string;
  label: string;
  totalCount: number;
  variants: CongregationVariantInfo[];
  hasMultipleVariants: boolean;
}

export function normalizeCongregationSpaces(value?: string): string {
  if (!value) return '';
  return value.trim().replace(/\s+/g, ' ').slice(0, 120);
}

export function getCongregationKey(value?: string): string {
  const cleaned = normalizeCongregationSpaces(value);
  if (!cleaned) return '';
  return cleaned
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function makeCongregationDocId(name: string): string {
  const slug = getCongregationKey(name)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  if (slug.length >= 3) return slug;
  return `cong-${Date.now()}`;
}

export function sortCongregationOptions(
  items: CongregationOption[],
): CongregationOption[] {
  return [...items].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' });
  });
}

export function getActiveCongregations(
  catalog: CongregationOption[],
): CongregationOption[] {
  const source = catalog.length > 0 ? catalog : INITIAL_CONGREGATIONS;
  return sortCongregationOptions(source).filter((item) => item.active);
}

export function buildCongregationSelectOptions(
  catalog: CongregationOption[],
  currentValue?: string,
): CongregationSelectChoice[] {
  const source = sortCongregationOptions(
    catalog.length > 0 ? catalog : INITIAL_CONGREGATIONS,
  );
  const activeItems = source.filter((item) => item.active);
  const choices: CongregationSelectChoice[] = activeItems.map((item) => ({
    value: item.name,
    label: item.name,
    isPreservedLegacyOrInactive: false,
  }));

  const cleanCurrent = normalizeCongregationSpaces(currentValue);
  if (!cleanCurrent) {
    return choices;
  }

  const matchesActiveExactly = activeItems.some(
    (item) => normalizeCongregationSpaces(item.name) === cleanCurrent,
  );
  if (matchesActiveExactly) {
    return choices;
  }

  const matchedInactive = source.find(
    (item) =>
      !item.active &&
      (normalizeCongregationSpaces(item.name) === cleanCurrent ||
        getCongregationKey(item.name) === getCongregationKey(cleanCurrent)),
  );

  return [
    {
      value: cleanCurrent,
      label: matchedInactive
        ? `${cleanCurrent} (desativada — preservada)`
        : `${cleanCurrent} (cadastro antigo — preservada)`,
      isPreservedLegacyOrInactive: true,
    },
    ...choices,
  ];
}

export function formatCongregationDisplay(value?: string): string {
  const cleaned = normalizeCongregationSpaces(value);
  return cleaned || UNINFORMED_CONGREGATION_LABEL;
}

function isMixedCase(label: string): boolean {
  const hasUpper = /[A-ZÁÉÍÓÚÀÂÊÔÃÕÇ]/.test(label);
  const hasLower = /[a-záéíóúàâêôãõç]/.test(label);
  return hasUpper && hasLower;
}

function pickRepresentativeLabel(variants: CongregationVariantInfo[]): string {
  const sorted = [...variants].sort((a, b) => {
    const aMixed = isMixedCase(a.rawValue) ? 1 : 0;
    const bMixed = isMixedCase(b.rawValue) ? 1 : 0;
    if (aMixed !== bMixed) return bMixed - aMixed;
    if (a.count !== b.count) return b.count - a.count;
    return a.rawValue.localeCompare(b.rawValue, 'pt-BR', {
      sensitivity: 'base',
    });
  });
  return sorted[0]?.rawValue || '';
}

export function buildCongregationGroups(
  members: Array<Pick<MemberRecord, 'congregation'>>,
): {
  groups: CongregationGroup[];
  uninformedCount: number;
} {
  const grouped = new Map<string, Map<string, number>>();
  let uninformedCount = 0;

  for (const member of members) {
    const cleaned = normalizeCongregationSpaces(member.congregation);
    if (!cleaned) {
      uninformedCount += 1;
      continue;
    }

    const key = getCongregationKey(cleaned);
    let variantsMap = grouped.get(key);
    if (!variantsMap) {
      variantsMap = new Map<string, number>();
      grouped.set(key, variantsMap);
    }
    variantsMap.set(cleaned, (variantsMap.get(cleaned) ?? 0) + 1);
  }

  const groups: CongregationGroup[] = [];
  for (const [key, variantsMap] of grouped.entries()) {
    const variants: CongregationVariantInfo[] = Array.from(
      variantsMap.entries(),
    )
      .map(([rawValue, count]) => ({ rawValue, count }))
      .sort((a, b) =>
        a.rawValue.localeCompare(b.rawValue, 'pt-BR', { sensitivity: 'base' }),
      );

    const totalCount = variants.reduce((sum, item) => sum + item.count, 0);
    groups.push({
      key,
      label: pickRepresentativeLabel(variants),
      totalCount,
      variants,
      hasMultipleVariants: variants.length > 1,
    });
  }

  groups.sort((a, b) =>
    a.label.localeCompare(b.label, 'pt-BR', { sensitivity: 'base' }),
  );

  return { groups, uninformedCount };
}

export function memberMatchesCongregationFilter(
  memberCongregation: string | undefined,
  filterKey: string,
): boolean {
  if (!filterKey || filterKey === 'ALL') return true;
  const memberKey = getCongregationKey(memberCongregation);
  if (filterKey === UNINFORMED_CONGREGATION_FILTER) {
    return memberKey === '';
  }
  return memberKey === filterKey;
}
