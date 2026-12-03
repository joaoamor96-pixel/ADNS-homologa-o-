import type {
  FamilyRecord,
  MemberRecord,
  RegistrationSubmission,
  TitularGender,
} from '../types/adns';

const FEMALE_EXCEPTIONS = new Set([
  'abigail',
  'adriane',
  'alice',
  'aline',
  'anne',
  'ariane',
  'arlene',
  'astrid',
  'beatrice',
  'beatriz',
  'bernadete',
  'bete',
  'bethe',
  'camile',
  'camille',
  'carine',
  'carmen',
  'carol',
  'caroline',
  'catherine',
  'celine',
  'charlene',
  'chloe',
  'claire',
  'clarice',
  'cleide',
  'cleonice',
  'cristiane',
  'dafne',
  'daiane',
  'daniele',
  'danielle',
  'darlene',
  'dayane',
  'debora',
  'deborah',
  'deise',
  'denise',
  'deyse',
  'dolores',
  'edilene',
  'edineide',
  'eliane',
  'elis',
  'elisabete',
  'elisabeth',
  'elise',
  'elizabeth',
  'elizabete',
  'ellen',
  'eloise',
  'emanuele',
  'emanuelle',
  'ester',
  'esther',
  'eunice',
  'evelyn',
  'fabiane',
  'flor',
  'franciele',
  'francine',
  'gabriele',
  'gabrielle',
  'gisele',
  'giselle',
  'gleice',
  'gorete',
  'grace',
  'graziele',
  'hannah',
  'helen',
  'heloise',
  'iasmim',
  'iasmin',
  'ilse',
  'ilze',
  'ines',
  'inez',
  'ingrid',
  'irene',
  'iris',
  'isabel',
  'isabele',
  'isabelle',
  'isis',
  'ivanilde',
  'ivete',
  'ivone',
  'jacqueline',
  'janice',
  'jaqueline',
  'jeane',
  'jennifer',
  'josiane',
  'josiele',
  'joyce',
  'juliane',
  'juliette',
  'karen',
  'karine',
  'katherine',
  'katrine',
  'keity',
  'kelle',
  'kelly',
  'lais',
  'laise',
  'larisse',
  'leide',
  'lidiane',
  'lilian',
  'liliane',
  'liz',
  'loide',
  'lorraine',
  'lourdes',
  'luciane',
  'luise',
  'luz',
  'madeleine',
  'maise',
  'maite',
  'margarete',
  'mariane',
  'marie',
  'marileide',
  'marilene',
  'marjorie',
  'marlene',
  'mary',
  'mayane',
  'meline',
  'mercedes',
  'michele',
  'michelle',
  'miriam',
  'mirian',
  'monique',
  'nadine',
  'nailde',
  'nair',
  'naomi',
  'neide',
  'nicole',
  'noemi',
  'odete',
  'poliane',
  'raquel',
  'rebecah',
  'regiane',
  'regine',
  'rosane',
  'rose',
  'roseane',
  'roseli',
  'rosely',
  'rosiele',
  'rute',
  'ruth',
  'sabrine',
  'salete',
  'salome',
  'sarah',
  'selene',
  'shirley',
  'simone',
  'solaine',
  'solange',
  'stefany',
  'stephanie',
  'stephany',
  'suelen',
  'sueli',
  'suellen',
  'suely',
  'suzane',
  'suzy',
  'tais',
  'tamires',
  'tatiane',
  'thais',
  'thamires',
  'tiffany',
  'valdirene',
  'veronique',
  'vivian',
  'viviane',
  'yasmim',
  'yasmin',
  'zoe',
  'zuleide',
]);

const MALE_A_EXCEPTIONS = new Set([
  'abdalla',
  'asa',
  'baptista',
  'batista',
  'buba',
  'caua',
  'costa',
  'duca',
  'esdra',
  'evangelista',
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

export function resolveMemberGender(
  member: Pick<MemberRecord, 'role' | 'fullName' | 'familyName'>,
  family?: Pick<FamilyRecord, 'familyName'> | null,
): TitularGender {
  if (member.role === 'TITULAR') {
    return (
      extractGenderFromFamilyName(family?.familyName || member.familyName) ??
      inferTitularGenderFromName(member.fullName)
    );
  }
  return inferTitularGenderFromName(member.fullName);
}

export function formatGenderLabel(
  gender: TitularGender,
): 'Masculino' | 'Feminino' {
  return gender === 'FEMININO' ? 'Feminino' : 'Masculino';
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
