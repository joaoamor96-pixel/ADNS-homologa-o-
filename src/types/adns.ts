export type MenuSection =
  | 'dashboard'
  | 'submissions'
  | 'members'
  | 'birthdays'
  | 'anniversaries'
  | 'settings';

export type AppMode = 'secretariat' | 'public_form';

export type RegistrationStatus = 'PENDENTE' | 'APROVADO' | 'REJEITADO';

export type MaritalStatus =
  | 'Solteiro(a)'
  | 'Casado(a)'
  | 'Viúvo(a)'
  | 'Divorciado(a)';

export type FamilyRole = 'TITULAR' | 'CONJUGE' | 'FILHO';

export type TitularGender = 'MASCULINO' | 'FEMININO';

export type AdminRole = 'SECRETARIO' | 'ADMIN_GERAL';

export type AuditAction =
  | 'APROVACAO'
  | 'REJEICAO'
  | 'EDICAO'
  | 'EXCLUSAO_CADASTRO'
  | 'EXCLUSAO_MEMBRO'
  | 'EXCLUSAO_FAMILIA';

export type AuditTargetType = 'SUBMISSION' | 'MEMBER' | 'FAMILY';

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId: string;
  targetLabel: string;
  summary: string;
  actorUid: string;
  actorEmail: string;
  actorRole: AdminRole;
  createdAt: string;
}

export interface HistoryEntry {
  id: string;
  action: 'APROVACAO' | 'REJEICAO' | 'EDICAO';
  summary: string;
  actorUid: string;
  actorEmail: string;
  createdAt: string;
}

export interface MemberRecord {
  id: string;
  familyId: string;
  familyName: string;
  role: FamilyRole;
  fullName: string;
  birthDate: string; // YYYY-MM-DD
  phone: string;
  maritalStatus?: MaritalStatus;
  marriageDate?: string; // YYYY-MM-DD
  congregation?: string;
  sourceSubmissionId?: string;
  approvedByUid?: string;
  approvedByEmail?: string;
  approvedAt: string;
  updatedAt?: string;
}

export interface FamilyRecord {
  id: string;
  familyName: string;
  primaryMemberId: string;
  spouseName?: string;
  marriageDate?: string;
  childrenCount: number;
  sourceSubmissionId?: string;
  createdByUid?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface SubmissionPersonInput {
  fullName: string;
  birthDate: string;
  phone: string;
  congregation?: string;
}

export interface RegistrationSubmission {
  id: string;
  protocolId: string;
  submittedAt: string;
  updatedAt?: string;
  status: RegistrationStatus;
  rejectionReason?: string;
  reviewedByUid?: string;
  reviewedByEmail?: string;
  reviewedAt?: string;
  congregation?: string;
  primary: SubmissionPersonInput & {
    gender?: TitularGender;
    maritalStatus: MaritalStatus;
    marriageDate?: string;
  };
  spouse?: SubmissionPersonInput;
  children: SubmissionPersonInput[];
  lgpdConsent: boolean;
}

export interface CoupleAnniversary {
  familyId: string;
  partnerOne: string;
  partnerTwo?: string;
  marriageDate: string;
  yearsMarried: number;
  month: number; // 1-12
  day: number; // 1-31
  isToday: boolean;
}

export interface ChurchSettings {
  churchName: string;
  sectorName: string;
  publicFormHash: string;
}

export interface CongregationOption {
  id: string;
  name: string;
  active: boolean;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  active: boolean;
  createdByUid: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AuthenticatedAdminProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL?: string;
  role: AdminRole;
  isBootstrapped: boolean;
}
