import type {
  FamilyRecord,
  MemberRecord,
  RegistrationSubmission,
  TitularGender,
} from '../types/adns';

const FEMALE_EXCEPTIONS = new Set([
  'abigail',
  'alice',
  'aline',
  'arlene',
  'astrid',
  'beatriz',
  'bernadete',
  'bete',
  'camile',
  'camille',
  'carmen',
  'carol',
  'caroline',
  'celine',
  'chloe',
  'clarice',
  'cleide',
  'cristiane',
  'dafne',
  'daiane',
  'daniele',
  'danielle',
  'darlene',
  'dayane',
  'debora',
  'dolores',
  'eliane',
  'elisabete',
  'elizabete',
  'ellen',
  'emanuele',
  'emanuelle',
  'ester',
  'eunice',
  'evelyn',
  'fabiane',
  'flor',
  'francine',
  'gabriele',
  'gabrielle',
  'gisele',
  'giselle',
  'gorete',
  'helen',
  'iasmin',
  'ines',
  'inez',
  'ingrid',
  'irene',
  'iris',
  'isabel',
  'isabele',
  'isabelle',
  'ivete',
  'ivone',
  'jacqueline',
  'janice',
  'jaqueline',
  'jennifer',
  'josiane',
  'joyce',
  'juliane',
  'karen',
  'kelly',
  'lais',
  'leide',
  'lidiane',
  'liliane',
  'loide',
  'lourdes',
  'luciane',
  'luz',
  'margarete',
  'marlene',
  'mercedes',
  'michele',
  'michelle',
  'miriam',
  'mirian',
  'monique',
  'nadine',
  'nair',
  'naomi',
  'neide',
  'nicole',
  'noemi',
  'odete',
  'raquel',
  'regiane',
  'regine',
  'rosane',
  'rose',
  'roseli',
  'rosely',
  'rute',
  'ruth',
  'sabrine',
  'salete',
  'selene',
  'shirley',
  'simone',
  'solange',
  'stefany',
  'stephanie',
  'suelen',
  'sueli',
  'suellen',
  'suely',
  'tais',
  'tatiane',
  'thais',
  'veronique',
  'viviane',
  'yasmin',
  'zoe',
  'zuleide',
]);

const MALE_A_EXCEPTIONS = new Set([
  'abdalla',
  'asa',
  'buba',
  'caua',
  'costa',
  'duca',
  'esdra',
  'ezra',
  'guga',
  'ira',
  'issa',
  'jonah',
  'joshua',
  'juca',
  'kaka',
  'luca',
  'lula',
  'musa',
  'mustafa',
  'nikita',
  'noa',
  'uira',
  'uria',
  'zeca',
]);

function stripAccentsLower(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function normalizeFullName(fullName: string): string {
  return fullName.trim().replace(/\s+/g, ' ');
}

export function inferTitularGenderFromName(fullName: string): TitularGender {
  const clean = normalizeFullName(fullName);
  if (!clean) return 'MASCULINO';

  const firstToken = stripAccentsLower(clean.split(' ')[0] || '');
  if (!firstToken) return 'MASCULINO';

  if (FEMALE_EXCEPTIONS.has(firstToken)) return 'FEMININO';
  if (MALE_A_EXCEPTIONS.has(firstToken)) return 'MASCULINO';

  if (firstToken.endsWith('a')) return 'FEMININO';
  return 'MASCULINO';
}

export function buildOfficialFamilyName(
  fullName: string,
  gender: TitularGender,
): string {
  const cleanName = normalizeFullName(fullName);
  const prefix =
    gender === 'FEMININO' ? 'Família da irmã' : 'Família do irmão';
  const combined = cleanName ? `${prefix} ${cleanName}` : prefix;
  return combined.slice(0, 120);
}

export function extractGenderFromFamilyName(
  familyName?: string,
): TitularGender | null {
  if (!familyName) return null;
  const normalized = stripAccentsLower(familyName);
  if (normalized.startsWith('familia da irma ')) return 'FEMININO';
  if (normalized.startsWith('familia do irmao ')) return 'MASCULINO';
  return null;
}

export function extractGenderFromProtocolId(
  protocolId?: string,
): TitularGender | null {
  if (!protocolId) return null;
  const match = /^SOL_\d{8}_([MF])_[A-Z0-9]+$/i.exec(protocolId.trim());
  if (!match) return null;
  return match[1].toUpperCase() === 'F' ? 'FEMININO' : 'MASCULINO';
}

export function resolveSubmissionGender(
  submission: Pick<RegistrationSubmission, 'protocolId' | 'primary'>,
): TitularGender {
  return (
    extractGenderFromProtocolId(submission.protocolId) ??
    inferTitularGenderFromName(submission.primary.fullName)
  );
}

export function resolveFamilyExpectedName(
  family: FamilyRecord,
  familyMembers: MemberRecord[],
): {
  titular: MemberRecord | null;
  gender: TitularGender;
  expectedFamilyName: string;
} {
  const titular =
    familyMembers.find((m) => m.id === family.primaryMemberId) ||
    familyMembers.find((m) => m.role === 'TITULAR') ||
    null;

  if (!titular || !titular.fullName.trim()) {
    const fallbackGender =
      extractGenderFromFamilyName(family.familyName) ?? 'MASCULINO';
    return {
      titular: null,
      gender: fallbackGender,
      expectedFamilyName: family.familyName,
    };
  }

  const gender =
    extractGenderFromFamilyName(family.familyName) ??
    inferTitularGenderFromName(titular.fullName);

  return {
    titular,
    gender,
    expectedFamilyName: buildOfficialFamilyName(titular.fullName, gender),
  };
}
