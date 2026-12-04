import type { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
  type Unsubscribe,
  type WriteBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  OperationType,
  handleFirestoreError,
} from '../firebase';
import type {
  AdminRole,
  AdminUser,
  AuditAction,
  AuditLogEntry,
  AuditTargetType,
  AuthenticatedAdminProfile,
  ChurchSettings,
  CongregationOption,
  FamilyRecord,
  FamilyRole,
  HistoryEntry,
  MaritalStatus,
  MemberRecord,
  RegistrationSubmission,
  SubmissionPersonInput,
  TitularGender,
} from '../types/adns';
import {
  buildOfficialFamilyName,
  extractGenderFromFamilyName,
  inferTitularGenderFromName,
  normalizeFullName,
  resolveFamilyExpectedName,
  resolveMemberGender,
  resolveSubmissionGender,
} from '../utils/familyNameUtils';
import {
  getEffectiveFamilyMarriageDate,
  resolveSpouseMarriageDateForLink,
  validateFamilyLinkEligibility,
  type LinkableFamilyRole,
} from '../utils/familyLinkUtils';
import {
  ARCHIVE_ALL_MARKER,
  ARCHIVE_BULK_TARGET_ID,
  ARCHIVE_ITEM_MARKER,
  type DashboardArchiveMode,
} from '../utils/auditArchiveUtils';
import {
  INITIAL_CONGREGATIONS,
  getCongregationKey,
  makeCongregationDocId,
  normalizeCongregationSpaces,
  sortCongregationOptions,
} from '../utils/congregationUtils';

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function makeShortId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}_${Date.now()}_${rand}`;
}

function makeSubmissionProtocolId(gender?: TitularGender): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  if (gender === 'FEMININO' || gender === 'MASCULINO') {
    const code = gender === 'FEMININO' ? 'F' : 'M';
    return `SOL_${y}${m}${d}_${code}_${rand}`;
  }
  return `SOL_${y}${m}${d}_${rand}`;
}

function buildAuditDocPayload(
  input: {
    action: AuditAction;
    targetType: AuditTargetType;
    targetId: string;
    targetLabel: string;
    summary: string;
  },
  admin: AuthenticatedAdminProfile,
) {
  const safeLabel = input.targetLabel.trim().slice(0, 160) || 'Registro ADNTS';
  const safeSummary = input.summary.trim().slice(0, 500) || 'Operação registrada.';
  return {
    action: input.action,
    targetType: input.targetType,
    targetId: input.targetId.trim().slice(0, 128),
    targetLabel: safeLabel.length >= 2 ? safeLabel : 'ADNTS',
    summary: safeSummary.length >= 3 ? safeSummary : 'Operação',
    actorUid: admin.uid,
    actorEmail: admin.email,
    actorRole: admin.role,
    createdAt: serverTimestamp(),
  };
}

function addAuditLogToBatch(
  batch: WriteBatch,
  input: {
    action: AuditAction;
    targetType: AuditTargetType;
    targetId: string;
    targetLabel: string;
    summary: string;
  },
  admin: AuthenticatedAdminProfile,
): void {
  const auditId = makeShortId('aud');
  batch.set(doc(db, 'auditLogs', auditId), buildAuditDocPayload(input, admin));
}

export async function checkAdminAuthorization(
  user: User,
): Promise<AuthenticatedAdminProfile | null> {
  const email = user.email?.trim() || '';
  if (!user.emailVerified || !email) {
    return null;
  }

  if (email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return {
      uid: user.uid,
      email,
      displayName: user.displayName || 'Administrador Geral',
      photoURL: user.photoURL || undefined,
      role: 'ADMIN_GERAL',
      isBootstrapped: true,
    };
  }

  const adminPath = `admins/${user.uid}`;
  try {
    const snap = await getDoc(doc(db, 'admins', user.uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data.active !== true) return null;
    const role: AdminRole =
      data.role === 'ADMIN_GERAL' ? 'ADMIN_GERAL' : 'SECRETARIO';
    return {
      uid: user.uid,
      email,
      displayName:
        (typeof data.displayName === 'string' && data.displayName) ||
        user.displayName ||
        email,
      photoURL: user.photoURL || undefined,
      role,
      isBootstrapped: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, adminPath);
  }
}

export async function fetchPublicChurchSettings(): Promise<Partial<ChurchSettings> | null> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'church'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      churchName:
        typeof data.churchName === 'string' ? data.churchName : undefined,
      sectorName:
        typeof data.sectorName === 'string' ? data.sectorName : undefined,
    };
  } catch {
    return null;
  }
}

export async function saveChurchSettings(
  next: ChurchSettings,
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  const path = 'settings/church';
  try {
    await setDoc(doc(db, 'settings', 'church'), {
      churchName: next.churchName.trim().slice(0, 160),
      sectorName: next.sectorName.trim().slice(0, 100),
      updatedByUid: admin.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function submitPublicRegistration(
  payload: Omit<
    RegistrationSubmission,
    'id' | 'protocolId' | 'submittedAt' | 'status'
  >,
): Promise<string> {
  const resolvedGender =
    payload.primary.gender ??
    inferTitularGenderFromName(payload.primary.fullName);
  const protocolId = makeSubmissionProtocolId(resolvedGender);
  const path = `submissions/${protocolId}`;

  const spouseCongregation = normalizeCongregationSpaces(
    payload.spouse?.congregation,
  );
  const cleanSpouse = payload.spouse
    ? {
        fullName: payload.spouse.fullName.trim().slice(0, 120),
        birthDate: payload.spouse.birthDate.trim().slice(0, 10),
        phone: payload.spouse.phone.trim().slice(0, 30),
        ...(spouseCongregation ? { congregation: spouseCongregation } : {}),
      }
    : undefined;

  const cleanChildren = payload.children.slice(0, 10).map((child) => {
    const childCongregation = normalizeCongregationSpaces(child.congregation);
    return {
      fullName: child.fullName.trim().slice(0, 120),
      birthDate: child.birthDate.trim().slice(0, 10),
      phone: child.phone.trim().slice(0, 30),
      ...(childCongregation ? { congregation: childCongregation } : {}),
    };
  });

  const docBody = {
    protocolId,
    status: 'PENDENTE',
    congregation: normalizeCongregationSpaces(payload.congregation),
    primary: {
      fullName: payload.primary.fullName.trim().slice(0, 120),
      birthDate: payload.primary.birthDate.trim().slice(0, 10),
      phone: payload.primary.phone.trim().slice(0, 30),
      maritalStatus: payload.primary.maritalStatus,
      marriageDate:
        payload.primary.maritalStatus === 'Casado(a)' &&
        payload.primary.marriageDate
          ? payload.primary.marriageDate.trim().slice(0, 10)
          : '',
    },
    hasSpouse: Boolean(cleanSpouse),
    ...(cleanSpouse ? { spouse: cleanSpouse } : {}),
    childrenCount: cleanChildren.length,
    children: cleanChildren,
    lgpdConsent: true,
    submittedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(doc(db, 'submissions', protocolId), docBody);
    return protocolId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export function subscribeSubmissions(
  onData: (items: RegistrationSubmission[]) => void,
): Unsubscribe {
  const path = 'submissions';
  const q = query(collection(db, path), orderBy('submittedAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: RegistrationSubmission[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        const primary = d.primary ?? {};
        const spouse = d.hasSpouse && d.spouse ? d.spouse : undefined;
        return {
          id: snap.id,
          protocolId:
            typeof d.protocolId === 'string' ? d.protocolId : snap.id,
          submittedAt: toIsoString(d.submittedAt),
          updatedAt: d.updatedAt ? toIsoString(d.updatedAt) : undefined,
          status:
            d.status === 'APROVADO' || d.status === 'REJEITADO'
              ? d.status
              : 'PENDENTE',
          rejectionReason:
            typeof d.rejectionReason === 'string' && d.rejectionReason
              ? d.rejectionReason
              : undefined,
          reviewedByUid:
            typeof d.reviewedByUid === 'string' ? d.reviewedByUid : undefined,
          reviewedByEmail:
            typeof d.reviewedByEmail === 'string'
              ? d.reviewedByEmail
              : undefined,
          reviewedAt: d.reviewedAt ? toIsoString(d.reviewedAt) : undefined,
          congregation:
            typeof d.congregation === 'string' && d.congregation
              ? d.congregation
              : undefined,
          primary: {
            fullName: String(primary.fullName ?? ''),
            birthDate: String(primary.birthDate ?? ''),
            phone: String(primary.phone ?? ''),
            maritalStatus:
              (primary.maritalStatus as MaritalStatus) ?? 'Solteiro(a)',
            marriageDate:
              typeof primary.marriageDate === 'string' && primary.marriageDate
                ? primary.marriageDate
                : undefined,
          },
          spouse: spouse
            ? {
                fullName: String(spouse.fullName ?? ''),
                birthDate: String(spouse.birthDate ?? ''),
                phone: String(spouse.phone ?? ''),
                congregation:
                  typeof spouse.congregation === 'string' && spouse.congregation
                    ? spouse.congregation
                    : undefined,
              }
            : undefined,
          children: Array.isArray(d.children)
            ? d.children.map((c: Record<string, unknown>) => ({
                fullName: String(c.fullName ?? ''),
                birthDate: String(c.birthDate ?? ''),
                phone: String(c.phone ?? ''),
                congregation:
                  typeof c.congregation === 'string' && c.congregation
                    ? c.congregation
                    : undefined,
              }))
            : [],
          lgpdConsent: Boolean(d.lgpdConsent),
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeFamilies(
  onData: (items: FamilyRecord[]) => void,
): Unsubscribe {
  const path = 'families';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: FamilyRecord[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        return {
          id: snap.id,
          familyName: String(d.familyName ?? ''),
          primaryMemberId: String(d.primaryMemberId ?? ''),
          spouseName:
            typeof d.spouseName === 'string' && d.spouseName
              ? d.spouseName
              : undefined,
          marriageDate:
            typeof d.marriageDate === 'string' && d.marriageDate
              ? d.marriageDate
              : undefined,
          childrenCount:
            typeof d.childrenCount === 'number' ? d.childrenCount : 0,
          sourceSubmissionId:
            typeof d.sourceSubmissionId === 'string'
              ? d.sourceSubmissionId
              : undefined,
          createdByUid:
            typeof d.createdByUid === 'string' ? d.createdByUid : undefined,
          createdAt: toIsoString(d.createdAt),
          updatedAt: d.updatedAt ? toIsoString(d.updatedAt) : undefined,
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeMembers(
  onData: (items: MemberRecord[]) => void,
): Unsubscribe {
  const path = 'members';
  const q = query(collection(db, path), orderBy('approvedAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: MemberRecord[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        return {
          id: snap.id,
          familyId: String(d.familyId ?? ''),
          familyName: String(d.familyName ?? ''),
          role:
            d.role === 'CONJUGE' || d.role === 'FILHO' ? d.role : 'TITULAR',
          fullName: String(d.fullName ?? ''),
          birthDate: String(d.birthDate ?? ''),
          phone: String(d.phone ?? ''),
          maritalStatus:
            typeof d.maritalStatus === 'string' && d.maritalStatus
              ? (d.maritalStatus as MaritalStatus)
              : undefined,
          marriageDate:
            typeof d.marriageDate === 'string' && d.marriageDate
              ? d.marriageDate
              : undefined,
          congregation:
            typeof d.congregation === 'string' && d.congregation
              ? d.congregation
              : undefined,
          sourceSubmissionId:
            typeof d.sourceSubmissionId === 'string'
              ? d.sourceSubmissionId
              : undefined,
          approvedByUid:
            typeof d.approvedByUid === 'string' ? d.approvedByUid : undefined,
          approvedByEmail:
            typeof d.approvedByEmail === 'string'
              ? d.approvedByEmail
              : undefined,
          approvedAt: toIsoString(d.approvedAt),
          updatedAt: d.updatedAt ? toIsoString(d.updatedAt) : undefined,
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeAdmins(
  onData: (items: AdminUser[]) => void,
): Unsubscribe {
  const path = 'admins';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      const list: AdminUser[] = snapshot.docs.map((snap) => {
        const d = snap.data();
        return {
          uid: snap.id,
          email: String(d.email ?? ''),
          displayName: String(d.displayName ?? ''),
          role: d.role === 'ADMIN_GERAL' ? 'ADMIN_GERAL' : 'SECRETARIO',
          active: Boolean(d.active),
          createdByUid: String(d.createdByUid ?? ''),
          createdAt: toIsoString(d.createdAt),
          updatedAt: d.updatedAt ? toIsoString(d.updatedAt) : undefined,
        };
      });
      onData(list);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeChurchSettings(
  onData: (partial: Partial<ChurchSettings>) => void,
): Unsubscribe {
  const path = 'settings/church';
  return onSnapshot(
    doc(db, 'settings', 'church'),
    (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      onData({
        churchName:
          typeof data.churchName === 'string' ? data.churchName : undefined,
        sectorName:
          typeof data.sectorName === 'string' ? data.sectorName : undefined,
      });
    },
    (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    },
  );
}

export function subscribeSubmissionHistory(
  submissionId: string,
  onData: (items: HistoryEntry[]) => void,
): Unsubscribe {
  const path = `submissions/${submissionId}/history`;
  const q = query(collection(db, 'submissions', submissionId, 'history'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((snap) => {
          const d = snap.data();
          return {
            id: snap.id,
            action:
              d.action === 'APROVACAO' || d.action === 'REJEICAO'
                ? d.action
                : 'EDICAO',
            summary: String(d.summary ?? ''),
            actorUid: String(d.actorUid ?? ''),
            actorEmail: String(d.actorEmail ?? ''),
            createdAt: toIsoString(d.createdAt),
          };
        }),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeMemberHistory(
  memberId: string,
  onData: (items: HistoryEntry[]) => void,
): Unsubscribe {
  const path = `members/${memberId}/history`;
  const q = query(collection(db, 'members', memberId, 'history'), orderBy('createdAt', 'desc'));
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((snap) => {
          const d = snap.data();
          return {
            id: snap.id,
            action:
              d.action === 'APROVACAO' || d.action === 'REJEICAO'
                ? d.action
                : 'EDICAO',
            summary: String(d.summary ?? ''),
            actorUid: String(d.actorUid ?? ''),
            actorEmail: String(d.actorEmail ?? ''),
            createdAt: toIsoString(d.createdAt),
          };
        }),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export function subscribeAuditLogs(
  onData: (items: AuditLogEntry[]) => void,
): Unsubscribe {
  const path = 'auditLogs';
  const q = query(
    collection(db, path),
    orderBy('createdAt', 'desc'),
    limit(300),
  );
  return onSnapshot(
    q,
    (snapshot) => {
      onData(
        snapshot.docs.map((snap) => {
          const d = snap.data();
          const rawAction = String(d.action ?? 'EDICAO');
          const action: AuditAction =
            rawAction === 'APROVACAO' ||
            rawAction === 'REJEICAO' ||
            rawAction === 'EXCLUSAO_CADASTRO' ||
            rawAction === 'EXCLUSAO_MEMBRO' ||
            rawAction === 'EXCLUSAO_FAMILIA'
              ? rawAction
              : 'EDICAO';
          const rawTarget = String(d.targetType ?? 'MEMBER');
          const targetType: AuditTargetType =
            rawTarget === 'SUBMISSION' || rawTarget === 'FAMILY'
              ? rawTarget
              : 'MEMBER';
          return {
            id: snap.id,
            action,
            targetType,
            targetId: String(d.targetId ?? ''),
            targetLabel: String(d.targetLabel ?? ''),
            summary: String(d.summary ?? ''),
            actorUid: String(d.actorUid ?? ''),
            actorEmail: String(d.actorEmail ?? ''),
            actorRole: d.actorRole === 'ADMIN_GERAL' ? 'ADMIN_GERAL' : 'SECRETARIO',
            createdAt: toIsoString(d.createdAt),
          };
        }),
      );
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    },
  );
}

export async function approveSubmission(
  submission: RegistrationSubmission,
  admin: AuthenticatedAdminProfile,
  genderOverride?: TitularGender,
): Promise<void> {
  const batch = writeBatch(db);
  const familyId = makeShortId('fam');
  const primaryId = makeShortId('mem0');
  const resolvedGender = genderOverride ?? resolveSubmissionGender(submission);
  const familyName = buildOfficialFamilyName(
    submission.primary.fullName,
    resolvedGender,
  );
  const primaryCongregation = normalizeCongregationSpaces(
    submission.congregation,
  );
  const spouseCongregation = normalizeCongregationSpaces(
    submission.spouse?.congregation,
  );
  const marriageDate = (submission.primary.marriageDate ?? '').trim().slice(0, 10);

  batch.set(doc(db, 'families', familyId), {
    familyName: familyName.slice(0, 120),
    primaryMemberId: primaryId,
    spouseName: submission.spouse ? submission.spouse.fullName.trim().slice(0, 120) : '',
    marriageDate,
    childrenCount: submission.children.length,
    sourceSubmissionId: submission.id,
    createdByUid: admin.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'members', primaryId), {
    familyId,
    familyName: familyName.slice(0, 120),
    role: 'TITULAR',
    fullName: submission.primary.fullName.trim().slice(0, 120),
    birthDate: submission.primary.birthDate.trim().slice(0, 10),
    phone: submission.primary.phone.trim().slice(0, 30),
    maritalStatus: submission.primary.maritalStatus,
    marriageDate,
    congregation: primaryCongregation,
    sourceSubmissionId: submission.id,
    approvedByUid: admin.uid,
    approvedByEmail: admin.email,
    approvedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (submission.spouse) {
    const spouseId = makeShortId('mem1');
    batch.set(doc(db, 'members', spouseId), {
      familyId,
      familyName: familyName.slice(0, 120),
      role: 'CONJUGE',
      fullName: submission.spouse.fullName.trim().slice(0, 120),
      birthDate: submission.spouse.birthDate.trim().slice(0, 10),
      phone: submission.spouse.phone.trim().slice(0, 30),
      maritalStatus: 'Casado(a)',
      marriageDate,
      congregation: spouseCongregation,
      sourceSubmissionId: submission.id,
      approvedByUid: admin.uid,
      approvedByEmail: admin.email,
      approvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  submission.children.forEach((child, idx) => {
    const childId = makeShortId(`memc${idx}`);
    const childCongregation = normalizeCongregationSpaces(child.congregation);
    batch.set(doc(db, 'members', childId), {
      familyId,
      familyName: familyName.slice(0, 120),
      role: 'FILHO',
      fullName: child.fullName.trim().slice(0, 120),
      birthDate: child.birthDate.trim().slice(0, 10),
      phone: child.phone.trim().slice(0, 30),
      maritalStatus: '',
      marriageDate: '',
      congregation: childCongregation,
      sourceSubmissionId: submission.id,
      approvedByUid: admin.uid,
      approvedByEmail: admin.email,
      approvedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  batch.update(doc(db, 'submissions', submission.id), {
    status: 'APROVADO',
    reviewedByUid: admin.uid,
    reviewedByEmail: admin.email,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const logId = makeShortId('log');
  const totalCount = 1 + (submission.spouse ? 1 : 0) + submission.children.length;
  const approvalSummary = `Cadastro aprovado para ${familyName} (${totalCount} ${totalCount === 1 ? 'integrante' : 'integrantes'}).`;
  batch.set(doc(db, 'submissions', submission.id, 'history', logId), {
    action: 'APROVACAO',
    summary: approvalSummary.slice(0, 400),
    actorUid: admin.uid,
    actorEmail: admin.email,
    createdAt: serverTimestamp(),
  });
  addAuditLogToBatch(
    batch,
    {
      action: 'APROVACAO',
      targetType: 'SUBMISSION',
      targetId: submission.id,
      targetLabel: `${submission.primary.fullName} (${submission.protocolId})`,
      summary: approvalSummary,
    },
    admin,
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `submissions/${submission.id}`);
  }
}

export async function rejectSubmission(
  submission: RegistrationSubmission,
  reason: string,
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  const cleanReason = reason.trim().slice(0, 500);
  const batch = writeBatch(db);

  batch.update(doc(db, 'submissions', submission.id), {
    status: 'REJEITADO',
    rejectionReason: cleanReason,
    reviewedByUid: admin.uid,
    reviewedByEmail: admin.email,
    reviewedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const logId = makeShortId('log');
  const rejectSummary = cleanReason
    ? `Solicitação rejeitada: ${cleanReason}`
    : 'Solicitação marcada como rejeitada pela Secretaria.';
  batch.set(doc(db, 'submissions', submission.id, 'history', logId), {
    action: 'REJEICAO',
    summary: rejectSummary.slice(0, 400),
    actorUid: admin.uid,
    actorEmail: admin.email,
    createdAt: serverTimestamp(),
  });
  addAuditLogToBatch(
    batch,
    {
      action: 'REJEICAO',
      targetType: 'SUBMISSION',
      targetId: submission.id,
      targetLabel: `${submission.primary.fullName} (${submission.protocolId})`,
      summary: rejectSummary,
    },
    admin,
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `submissions/${submission.id}`);
  }
}

export async function updatePendingSubmission(
  submission: RegistrationSubmission,
  updates: {
    congregation?: string;
    primary: RegistrationSubmission['primary'];
    spouse?: SubmissionPersonInput;
    children: SubmissionPersonInput[];
  },
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  const batch = writeBatch(db);
  const cleanSpouseCongregation = normalizeCongregationSpaces(
    updates.spouse?.congregation,
  );
  const cleanSpouse = updates.spouse
    ? {
        fullName: updates.spouse.fullName.trim().slice(0, 120),
        birthDate: updates.spouse.birthDate.trim().slice(0, 10),
        phone: updates.spouse.phone.trim().slice(0, 30),
        ...(cleanSpouseCongregation
          ? { congregation: cleanSpouseCongregation }
          : {}),
      }
    : undefined;
  const cleanChildren = updates.children.slice(0, 10).map((c) => {
    const cleanChildCongregation = normalizeCongregationSpaces(c.congregation);
    return {
      fullName: c.fullName.trim().slice(0, 120),
      birthDate: c.birthDate.trim().slice(0, 10),
      phone: c.phone.trim().slice(0, 30),
      ...(cleanChildCongregation
        ? { congregation: cleanChildCongregation }
        : {}),
    };
  });

  batch.update(doc(db, 'submissions', submission.id), {
    congregation: normalizeCongregationSpaces(updates.congregation),
    primary: {
      fullName: updates.primary.fullName.trim().slice(0, 120),
      birthDate: updates.primary.birthDate.trim().slice(0, 10),
      phone: updates.primary.phone.trim().slice(0, 30),
      maritalStatus: updates.primary.maritalStatus,
      marriageDate:
        updates.primary.maritalStatus === 'Casado(a)' &&
        updates.primary.marriageDate
          ? updates.primary.marriageDate.trim().slice(0, 10)
          : '',
    },
    hasSpouse: Boolean(cleanSpouse),
    spouse: cleanSpouse ?? deleteField(),
    childrenCount: cleanChildren.length,
    children: cleanChildren,
    updatedAt: serverTimestamp(),
  });

  const logId = makeShortId('log');
  const editSubSummary = `Dados da solicitação de ${updates.primary.fullName.trim()} revisados pela Secretaria.`;
  batch.set(doc(db, 'submissions', submission.id, 'history', logId), {
    action: 'EDICAO',
    summary: editSubSummary.slice(0, 400),
    actorUid: admin.uid,
    actorEmail: admin.email,
    createdAt: serverTimestamp(),
  });
  addAuditLogToBatch(
    batch,
    {
      action: 'EDICAO',
      targetType: 'SUBMISSION',
      targetId: submission.id,
      targetLabel: `${updates.primary.fullName.trim()} (${submission.protocolId})`,
      summary: editSubSummary,
    },
    admin,
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `submissions/${submission.id}`);
  }
}

export async function updateMemberRecord(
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
  admin: AuthenticatedAdminProfile,
  familyMembers: MemberRecord[] = [],
): Promise<void> {
  const cleanFullName = normalizeFullName(updates.fullName).slice(0, 120);
  const cleanMarriageDate =
    updates.maritalStatus === 'Casado(a)' && updates.marriageDate
      ? updates.marriageDate.trim().slice(0, 10)
      : '';

  const isTitularUpdate =
    member.role === 'TITULAR' || updates.role === 'TITULAR';

  let nextFamilyName: string;
  if (isTitularUpdate) {
    const resolvedGender =
      updates.titularGender ??
      extractGenderFromFamilyName(updates.familyName) ??
      extractGenderFromFamilyName(member.familyName) ??
      inferTitularGenderFromName(cleanFullName);
    nextFamilyName = buildOfficialFamilyName(cleanFullName, resolvedGender);
  } else {
    nextFamilyName =
      normalizeFullName(updates.familyName).slice(0, 120) || member.familyName;
  }

  const isPartner =
    member.role === 'TITULAR' ||
    member.role === 'CONJUGE' ||
    updates.role === 'TITULAR' ||
    updates.role === 'CONJUGE';

  const siblingMembers = familyMembers.filter(
    (m) => m.id !== member.id && m.familyId === member.familyId,
  );

  const memberRef = doc(db, 'members', member.id);
  const familyRef = member.familyId ? doc(db, 'families', member.familyId) : null;
  const logId = makeShortId('log');
  const logRef = doc(db, 'members', member.id, 'history', logId);
  const auditRef = doc(db, 'auditLogs', makeShortId('aud'));
  const familyRenamed = nextFamilyName !== member.familyName;
  const editSummary = familyRenamed
    ? `Ficha de ${cleanFullName} atualizada pela Secretaria; família padronizada para ${nextFamilyName}.`
    : `Ficha de ${cleanFullName} atualizada pela Secretaria.`;

  try {
    await runTransaction(db, async (tx) => {
      const familySnap = familyRef ? await tx.get(familyRef) : null;
      const siblingSnaps = await Promise.all(
        siblingMembers.map((sib) => tx.get(doc(db, 'members', sib.id))),
      );
      const famPrimaryIdBefore =
        familySnap && familySnap.exists() && typeof familySnap.data().primaryMemberId === 'string'
          ? familySnap.data().primaryMemberId
          : '';
      const extraPrimarySnap =
        famPrimaryIdBefore &&
        famPrimaryIdBefore !== member.id &&
        !siblingSnaps.some((s) => s.id === famPrimaryIdBefore)
          ? await tx.get(doc(db, 'members', famPrimaryIdBefore))
          : null;

      tx.update(memberRef, {
        familyName: nextFamilyName,
        role: updates.role,
        fullName: cleanFullName,
        birthDate: updates.birthDate.trim().slice(0, 10),
        phone: updates.phone.trim().slice(0, 30),
        maritalStatus: updates.maritalStatus ?? '',
        marriageDate: cleanMarriageDate,
        congregation: normalizeCongregationSpaces(updates.congregation),
        updatedAt: serverTimestamp(),
      });

      const updatedSiblingIds = new Set<string>();

      if (familySnap && familySnap.exists() && familyRef) {
        const famData = familySnap.data();
        const familyPatch: Record<string, unknown> = {};

        if (famData.familyName !== nextFamilyName) {
          familyPatch.familyName = nextFamilyName;
        }

        if (isPartner) {
          const currentFamilyMarriageDate =
            typeof famData.marriageDate === 'string' ? famData.marriageDate : '';
          if (
            cleanMarriageDate !== (member.marriageDate ?? '') ||
            currentFamilyMarriageDate !== cleanMarriageDate
          ) {
            familyPatch.marriageDate = cleanMarriageDate;
          }
        }

        if (
          member.role === 'CONJUGE' &&
          updates.role === 'CONJUGE' &&
          cleanFullName !== normalizeFullName(member.fullName)
        ) {
          familyPatch.spouseName = cleanFullName;
        }

        if (member.role !== 'TITULAR' && updates.role === 'TITULAR') {
          familyPatch.primaryMemberId = member.id;
        }

        const hasStructuralFamilyChange =
          'primaryMemberId' in familyPatch ||
          'spouseName' in familyPatch ||
          'marriageDate' in familyPatch ||
          'childrenCount' in familyPatch;

        if (Object.keys(familyPatch).length > 0) {
          tx.update(familyRef, {
            ...familyPatch,
            updatedAt: serverTimestamp(),
          });

          const effectivePrimaryId =
            typeof familyPatch.primaryMemberId === 'string'
              ? familyPatch.primaryMemberId
              : famPrimaryIdBefore;

          if (hasStructuralFamilyChange && effectivePrimaryId && effectivePrimaryId !== member.id) {
            const primarySnap =
              siblingSnaps.find((s) => s.id === effectivePrimaryId) || extraPrimarySnap;
            if (primarySnap && primarySnap.exists()) {
              const primaryUpdate: Record<string, unknown> = {
                updatedAt: serverTimestamp(),
              };
              if (primarySnap.data().familyName !== nextFamilyName) {
                primaryUpdate.familyName = nextFamilyName;
              }
              tx.update(primarySnap.ref, primaryUpdate);
              updatedSiblingIds.add(primarySnap.id);
            }
          }
        }
      }

      for (const sibSnap of siblingSnaps) {
        if (
          !updatedSiblingIds.has(sibSnap.id) &&
          sibSnap.exists() &&
          sibSnap.data().familyName !== nextFamilyName
        ) {
          tx.update(sibSnap.ref, {
            familyName: nextFamilyName,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.set(logRef, {
        action: 'EDICAO',
        summary: editSummary.slice(0, 400),
        actorUid: admin.uid,
        actorEmail: admin.email,
        createdAt: serverTimestamp(),
      });

      tx.set(
        auditRef,
        buildAuditDocPayload(
          {
            action: 'EDICAO',
            targetType: 'MEMBER',
            targetId: member.id,
            targetLabel: cleanFullName,
            summary: editSummary,
          },
          admin,
        ),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${member.id}`);
  }
}

export async function standardizeCongregationNames(
  targetMembers: MemberRecord[],
  targetCongregationName: string,
  admin: AuthenticatedAdminProfile,
): Promise<number> {
  const cleanTarget = normalizeCongregationSpaces(targetCongregationName);
  const membersToUpdate = targetMembers.filter(
    (m) => normalizeCongregationSpaces(m.congregation) !== cleanTarget,
  );
  if (membersToUpdate.length === 0) return 0;

  const targetLabelDisplay = cleanTarget || 'Não informada';
  const previousVariants = Array.from(
    new Set(
      membersToUpdate.map(
        (m) => normalizeCongregationSpaces(m.congregation) || 'Não informada',
      ),
    ),
  );

  const ops: Array<(batch: WriteBatch) => void> = [];
  for (const m of membersToUpdate) {
    const oldVal = normalizeCongregationSpaces(m.congregation) || 'Não informada';
    ops.push((batch) => {
      batch.update(doc(db, 'members', m.id), {
        congregation: cleanTarget,
        updatedAt: serverTimestamp(),
      });
    });
    ops.push((batch) => {
      const logId = makeShortId('log');
      batch.set(doc(db, 'members', m.id, 'history', logId), {
        action: 'EDICAO',
        summary: `Congregação padronizada de "${oldVal}" para "${targetLabelDisplay}".`.slice(
          0,
          400,
        ),
        actorUid: admin.uid,
        actorEmail: admin.email,
        createdAt: serverTimestamp(),
      });
    });
  }

  ops.push((batch) => {
    addAuditLogToBatch(
      batch,
      {
        action: 'EDICAO',
        targetType: 'MEMBER',
        targetId: membersToUpdate[0].id,
        targetLabel: targetLabelDisplay,
        summary: `Padronização de congregação para "${targetLabelDisplay}" aplicada em ${membersToUpdate.length} ${membersToUpdate.length === 1 ? 'membro' : 'membros'} (origem: ${previousVariants.join(', ')}).`,
      },
      admin,
    );
  });

  const CHUNK_SIZE = 350;
  try {
    for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = ops.slice(i, i + CHUNK_SIZE);
      for (const apply of chunk) {
        apply(batch);
      }
      await batch.commit();
    }
    return membersToUpdate.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'members');
  }
}

export async function updateFamilyGenderTitle(
  family: FamilyRecord,
  familyMembers: MemberRecord[],
  nextGender: TitularGender,
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  const { titular } = resolveFamilyExpectedName(family, familyMembers);
  if (!titular) return;

  const nextFamilyName = buildOfficialFamilyName(titular.fullName, nextGender);
  const membersToUpdate = familyMembers.filter(
    (m) => m.familyName !== nextFamilyName,
  );
  if (family.familyName === nextFamilyName && membersToUpdate.length === 0) {
    return;
  }

  const batch = writeBatch(db);
  if (family.familyName !== nextFamilyName) {
    batch.update(doc(db, 'families', family.id), {
      familyName: nextFamilyName,
      updatedAt: serverTimestamp(),
    });
  }
  for (const m of membersToUpdate) {
    batch.update(doc(db, 'members', m.id), {
      familyName: nextFamilyName,
      updatedAt: serverTimestamp(),
    });
  }

  addAuditLogToBatch(
    batch,
    {
      action: 'EDICAO',
      targetType: 'FAMILY',
      targetId: family.id,
      targetLabel: nextFamilyName,
      summary: `Tratamento da família ajustado de "${family.familyName}" para "${nextFamilyName}" preservando todos os vínculos.`,
    },
    admin,
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `families/${family.id}`);
  }
}

export async function syncExistingFamilyNames(
  families: FamilyRecord[],
  members: MemberRecord[],
  admin: AuthenticatedAdminProfile,
): Promise<number> {
  type PendingOp = (batch: WriteBatch) => void;
  const familyOpGroups: PendingOp[][] = [];
  let updatedFamiliesCount = 0;

  for (const family of families) {
    const famMembers = members.filter((m) => m.familyId === family.id);
    const { titular, expectedFamilyName } = resolveFamilyExpectedName(
      family,
      famMembers,
    );
    if (!titular || !expectedFamilyName) continue;

    const familyNeedsUpdate = family.familyName !== expectedFamilyName;
    const membersNeedingUpdate = famMembers.filter(
      (m) => m.familyName !== expectedFamilyName,
    );

    if (!familyNeedsUpdate && membersNeedingUpdate.length === 0) continue;

    updatedFamiliesCount += 1;
    const group: PendingOp[] = [];

    if (familyNeedsUpdate) {
      group.push((batch) => {
        batch.update(doc(db, 'families', family.id), {
          familyName: expectedFamilyName,
          updatedAt: serverTimestamp(),
        });
      });
    }

    for (const m of membersNeedingUpdate) {
      group.push((batch) => {
        batch.update(doc(db, 'members', m.id), {
          familyName: expectedFamilyName,
          updatedAt: serverTimestamp(),
        });
      });
    }

    group.push((batch) => {
      addAuditLogToBatch(
        batch,
        {
          action: 'EDICAO',
          targetType: 'FAMILY',
          targetId: family.id,
          targetLabel: expectedFamilyName,
          summary: `Nome da família padronizado de "${family.familyName}" para "${expectedFamilyName}" mantendo todos os vínculos familiares.`,
        },
        admin,
      );
    });

    familyOpGroups.push(group);
  }

  if (familyOpGroups.length === 0) return 0;

  const CHUNK_SIZE = 350;
  try {
    let currentBatch = writeBatch(db);
    let currentCount = 0;
    for (const group of familyOpGroups) {
      if (currentCount > 0 && currentCount + group.length > CHUNK_SIZE) {
        await currentBatch.commit();
        currentBatch = writeBatch(db);
        currentCount = 0;
      }
      for (const apply of group) {
        apply(currentBatch);
        currentCount += 1;
      }
    }
    if (currentCount > 0) {
      await currentBatch.commit();
    }
    return updatedFamiliesCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'families');
  }
}

export async function archiveDashboardApprovals(
  submissionsToArchive: RegistrationSubmission[],
  mode: DashboardArchiveMode,
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  if (admin.role !== 'ADMIN_GERAL') {
    throw new Error(
      'Apenas o Administrador Geral pode limpar ou arquivar registros do Dashboard.',
    );
  }
  if (submissionsToArchive.length === 0) return;

  if (mode === 'ALL_HISTORY') {
    const batch = writeBatch(db);
    addAuditLogToBatch(
      batch,
      {
        action: 'EDICAO',
        targetType: 'SUBMISSION',
        targetId: ARCHIVE_BULK_TARGET_ID,
        targetLabel: 'Histórico de aprovações no Dashboard',
        summary: `${ARCHIVE_ALL_MARKER} ${submissionsToArchive.length} ${submissionsToArchive.length === 1 ? 'registro histórico de aprovação arquivado' : 'registros históricos de aprovação arquivados'} da exibição do Dashboard. Membros ativos, famílias, solicitações pendentes e auditoria preservados.`,
      },
      admin,
    );
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'auditLogs');
    }
    return;
  }

  const CHUNK_SIZE = 350;
  try {
    for (let i = 0; i < submissionsToArchive.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = submissionsToArchive.slice(i, i + CHUNK_SIZE);
      for (const sub of chunk) {
        addAuditLogToBatch(
          batch,
          {
            action: 'EDICAO',
            targetType: 'SUBMISSION',
            targetId: sub.id,
            targetLabel: `${sub.primary.fullName} (${sub.protocolId})`,
            summary: `${ARCHIVE_ITEM_MARKER} Registro histórico de aprovação ${sub.protocolId} (${sub.primary.fullName}) arquivado da exibição do Dashboard. Membros ativos, famílias, pendentes e auditoria preservados.`,
          },
          admin,
        );
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'auditLogs');
  }
}

export async function deletePendingSubmission(
  submission: RegistrationSubmission,
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  if (admin.role !== 'ADMIN_GERAL') {
    throw new Error('Apenas o Administrador Geral pode excluir cadastros.');
  }
  if (submission.status !== 'PENDENTE') {
    throw new Error('Somente cadastros pendentes podem ser excluídos nesta tela.');
  }

  const batch = writeBatch(db);
  const totalPeople =
    1 + (submission.spouse ? 1 : 0) + submission.children.length;

  batch.delete(doc(db, 'submissions', submission.id));
  addAuditLogToBatch(
    batch,
    {
      action: 'EXCLUSAO_CADASTRO',
      targetType: 'SUBMISSION',
      targetId: submission.id,
      targetLabel: `${submission.primary.fullName} (${submission.protocolId})`,
      summary: `Cadastro pendente de ${submission.primary.fullName} (${totalPeople} ${totalPeople === 1 ? 'integrante' : 'integrantes'}) excluído antes da aprovação.`,
    },
    admin,
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `submissions/${submission.id}`);
  }
}

export async function deleteIndividualMember(
  member: MemberRecord,
  allFamilyMembers: MemberRecord[],
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  if (admin.role !== 'ADMIN_GERAL') {
    throw new Error('Apenas o Administrador Geral pode excluir membros.');
  }

  const remaining = allFamilyMembers.filter((m) => m.id !== member.id);
  const memberRef = doc(db, 'members', member.id);
  const familyRef = member.familyId ? doc(db, 'families', member.familyId) : null;
  const auditRef = doc(db, 'auditLogs', makeShortId('aud'));

  try {
    await runTransaction(db, async (tx) => {
      const familySnap = familyRef ? await tx.get(familyRef) : null;
      const remainingSnaps = await Promise.all(
        remaining.map((r) => tx.get(doc(db, 'members', r.id))),
      );
      const famPrimaryId =
        familySnap && familySnap.exists() && typeof familySnap.data().primaryMemberId === 'string'
          ? familySnap.data().primaryMemberId
          : '';
      const extraPrimarySnap =
        remaining.length > 0 &&
        famPrimaryId &&
        famPrimaryId !== member.id &&
        !remainingSnaps.some((s) => s.id === famPrimaryId)
          ? await tx.get(doc(db, 'members', famPrimaryId))
          : null;

      tx.delete(memberRef);

      let summaryText = `Membro individual ${member.fullName} (${member.familyName}) excluído.`;

      if (familySnap && familySnap.exists() && familyRef) {
        if (remaining.length === 0) {
          tx.delete(familyRef);
          summaryText = `Membro ${member.fullName} excluído; como era o único integrante restante, a família ${member.familyName} também foi removida.`;
        } else {
          const isPrimary = familySnap.data().primaryMemberId === member.id;
          if (isPrimary) {
            const nextPrimary =
              remaining.find((m) => m.role === 'CONJUGE') || remaining[0];
            const remainingChildren = remaining.filter(
              (m) => m.id !== nextPrimary.id && m.role === 'FILHO',
            ).length;
            const promotedFamilyName = buildOfficialFamilyName(
              nextPrimary.fullName,
              inferTitularGenderFromName(nextPrimary.fullName),
            );

            for (const remSnap of remainingSnaps) {
              if (!remSnap.exists()) continue;
              if (remSnap.id === nextPrimary.id) {
                tx.update(remSnap.ref, {
                  role: 'TITULAR',
                  familyName: promotedFamilyName,
                  updatedAt: serverTimestamp(),
                });
              } else if (remSnap.data().familyName !== promotedFamilyName) {
                tx.update(remSnap.ref, {
                  familyName: promotedFamilyName,
                  updatedAt: serverTimestamp(),
                });
              }
            }

            tx.update(familyRef, {
              familyName: promotedFamilyName,
              primaryMemberId: nextPrimary.id,
              spouseName: '',
              marriageDate: '',
              childrenCount: remainingChildren,
              updatedAt: serverTimestamp(),
            });

            summaryText = `Titular ${member.fullName} excluído individualmente de ${member.familyName}. ${nextPrimary.fullName} assumiu como titular (${promotedFamilyName}) e ${remaining.length} ${remaining.length === 1 ? 'integrante foi preservado' : 'integrantes foram preservados'}.`;
          } else {
            const remainingPrimarySnap =
              remainingSnaps.find((s) => s.id === famPrimaryId) || extraPrimarySnap;
            if (remainingPrimarySnap && remainingPrimarySnap.exists()) {
              tx.update(remainingPrimarySnap.ref, {
                updatedAt: serverTimestamp(),
              });
            }

            if (member.role === 'CONJUGE') {
              const remainingChildren = remaining.filter(
                (m) => m.role === 'FILHO',
              ).length;
              tx.update(familyRef, {
                spouseName: '',
                marriageDate: '',
                childrenCount: remainingChildren,
                updatedAt: serverTimestamp(),
              });
              summaryText = `Cônjuge ${member.fullName} excluído individualmente de ${member.familyName}; demais integrantes preservados e vínculo conjugal encerrado.`;
            } else {
              const remainingChildren = remaining.filter(
                (m) => m.role === 'FILHO',
              ).length;
              tx.update(familyRef, {
                childrenCount: remainingChildren,
                updatedAt: serverTimestamp(),
              });
              summaryText = `Membro ${member.fullName} excluído individualmente de ${member.familyName}; ${remaining.length} ${remaining.length === 1 ? 'integrante preservado' : 'integrantes preservados'}.`;
            }
          }
        }
      }

      tx.set(
        auditRef,
        buildAuditDocPayload(
          {
            action: 'EXCLUSAO_MEMBRO',
            targetType: 'MEMBER',
            targetId: member.id,
            targetLabel: member.fullName,
            summary: summaryText,
          },
          admin,
        ),
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `members/${member.id}`);
  }
}

export async function deleteFamilyWithMembers(
  family: FamilyRecord,
  familyMembers: MemberRecord[],
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  if (admin.role !== 'ADMIN_GERAL') {
    throw new Error('Apenas o Administrador Geral pode excluir famílias.');
  }

  const batch = writeBatch(db);
  batch.delete(doc(db, 'families', family.id));

  for (const m of familyMembers) {
    batch.delete(doc(db, 'members', m.id));
  }

  const namesList = familyMembers.map((m) => m.fullName).join(', ');
  const summaryText =
    familyMembers.length > 0
      ? `Família ${family.familyName} excluída junto com ${familyMembers.length} ${familyMembers.length === 1 ? 'membro' : 'membros'}: ${namesList}.`
      : `Família ${family.familyName} excluída.`;

  addAuditLogToBatch(
    batch,
    {
      action: 'EXCLUSAO_FAMILIA',
      targetType: 'FAMILY',
      targetId: family.id,
      targetLabel: family.familyName,
      summary: summaryText,
    },
    admin,
  );

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `families/${family.id}`);
  }
}

export async function linkMemberToFamily(
  params: {
    targetFamily: FamilyRecord;
    targetFamilyMembers: MemberRecord[];
    candidateMember: MemberRecord;
    candidateFamilyMembers: MemberRecord[];
    linkRole: LinkableFamilyRole;
    resolvedMarriageDate?: string;
  },
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  const {
    targetFamily,
    targetFamilyMembers,
    candidateMember,
    candidateFamilyMembers,
    linkRole,
    resolvedMarriageDate,
  } = params;

  const eligibility = validateFamilyLinkEligibility({
    targetFamily,
    targetFamilyMembers,
    candidateMember,
    candidateFamilyMembers,
    linkRole,
  });
  if (!eligibility.allowed) {
    throw new Error(
      eligibility.reason || 'Não foi possível vincular este membro à família.',
    );
  }

  const targetFamilyRef = doc(db, 'families', targetFamily.id);
  const candidateRef = doc(db, 'members', candidateMember.id);
  const previousFamilyId = candidateMember.familyId;
  const shouldDeleteSoloFamily =
    Boolean(previousFamilyId) &&
    previousFamilyId !== targetFamily.id &&
    candidateFamilyMembers.length <= 1;
  const previousFamilyRef = shouldDeleteSoloFamily
    ? doc(db, 'families', previousFamilyId)
    : null;

  const titularMember =
    targetFamilyMembers.find((m) => m.id === targetFamily.primaryMemberId) ||
    targetFamilyMembers.find((m) => m.role === 'TITULAR') ||
    null;

  const existingFamilyMarriageDate = getEffectiveFamilyMarriageDate(
    targetFamily,
    targetFamilyMembers,
  );
  const effectiveResolvedMarriageDate =
    linkRole === 'CONJUGE'
      ? resolveSpouseMarriageDateForLink({
          targetFamily,
          targetFamilyMembers,
          candidateMember,
          resolvedMarriageDate,
        })
      : existingFamilyMarriageDate;

  const roleLabel = linkRole === 'CONJUGE' ? 'Cônjuge' : 'Filho(a)';
  const marriageAuditNote =
    linkRole === 'CONJUGE' && effectiveResolvedMarriageDate
      ? ` Data de casamento sincronizada: ${effectiveResolvedMarriageDate}.`
      : '';
  const linkSummary = `Membro ${candidateMember.fullName} vinculado à ${targetFamily.familyName} como ${roleLabel}.${marriageAuditNote} Dados pessoais individuais preservados.`;

  const candidateHistoryRef = doc(
    db,
    'members',
    candidateMember.id,
    'history',
    makeShortId('log'),
  );
  const titularHistoryRef =
    titularMember && titularMember.id !== candidateMember.id
      ? doc(db, 'members', titularMember.id, 'history', makeShortId('log'))
      : null;
  const auditRef = doc(db, 'auditLogs', makeShortId('aud'));

  try {
    await runTransaction(db, async (tx) => {
      const targetFamilySnap = await tx.get(targetFamilyRef);
      if (!targetFamilySnap.exists()) {
        throw new Error('A família de destino não foi encontrada no banco de dados.');
      }
      const targetFamilyData = targetFamilySnap.data();

      const candidateSnap = await tx.get(candidateRef);
      if (!candidateSnap.exists()) {
        throw new Error('O membro selecionado para vinculação não foi encontrado.');
      }
      const candidateData = candidateSnap.data();

      if (candidateData.familyId === targetFamily.id) {
        throw new Error('Este membro já pertence a esta mesma família.');
      }
      if (candidateData.familyId !== previousFamilyId) {
        throw new Error(
          'A família de origem deste membro foi alterada recentemente. Atualize a página e tente novamente.',
        );
      }

      const previousFamilySnap = previousFamilyRef
        ? await tx.get(previousFamilyRef)
        : null;
      const targetPrimaryId =
        typeof targetFamilyData.primaryMemberId === 'string'
          ? targetFamilyData.primaryMemberId
          : '';
      const resolvedTitularSnap =
        targetPrimaryId && targetPrimaryId !== candidateMember.id
          ? await tx.get(doc(db, 'members', targetPrimaryId))
          : null;

      if (linkRole === 'CONJUGE') {
        if (candidateData.maritalStatus !== 'Casado(a)') {
          throw new Error(
            'Para vincular como Cônjuge, o membro selecionado precisa estar com o estado civil "Casado(a)".',
          );
        }
        const existingSpouseOnDoc =
          typeof targetFamilyData.spouseName === 'string'
            ? targetFamilyData.spouseName.trim()
            : '';
        if (existingSpouseOnDoc !== '') {
          throw new Error(
            `Esta família já possui um cônjuge vinculado (${existingSpouseOnDoc}). Desfaça o vínculo atual antes de vincular outro cônjuge.`,
          );
        }
        if (targetFamilyData.primaryMemberId === candidateMember.id) {
          throw new Error(
            'O titular da família não pode ser vinculado como seu próprio cônjuge.',
          );
        }
        if (!resolvedTitularSnap || !resolvedTitularSnap.exists()) {
          throw new Error(
            'Não foi possível localizar o titular da família de destino para validar o vínculo conjugal.',
          );
        }
        if (resolvedTitularSnap.data().maritalStatus !== 'Casado(a)') {
          throw new Error(
            'Para vincular um cônjuge, o titular da família de destino também precisa estar com o estado civil "Casado(a)".',
          );
        }
      } else if (!resolvedTitularSnap || !resolvedTitularSnap.exists()) {
        throw new Error(
          'Não foi possível localizar o titular da família de destino para concluir a vinculação.',
        );
      }

      if (!previousFamilySnap || !previousFamilySnap.exists() || !previousFamilyRef) {
        throw new Error(
          'Não foi possível localizar a família individual de origem para absorção na transação.',
        );
      }

      const prevData = previousFamilySnap.data();
      const prevSpouse =
        typeof prevData.spouseName === 'string' ? prevData.spouseName.trim() : '';
      const prevChildrenCount = Number(prevData.childrenCount || 0);
      if (
        prevData.primaryMemberId !== candidateMember.id ||
        prevSpouse !== '' ||
        prevChildrenCount > 0
      ) {
        throw new Error(
          'Não foi possível absorver a família de origem porque ela possui outros vínculos ativos. Atualize a página e tente novamente.',
        );
      }

      const currentTargetChildrenCount = Math.max(
        0,
        Math.trunc(Number(targetFamilyData.childrenCount ?? 0)),
      );
      if (linkRole === 'FILHO' && currentTargetChildrenCount >= 10) {
        throw new Error(
          'Esta família já atingiu o limite máximo de 10 filhos vinculados.',
        );
      }

      const candidatePatch: Record<string, unknown> = {
        familyId: targetFamily.id,
        familyName: targetFamily.familyName,
        role: linkRole,
        updatedAt: serverTimestamp(),
      };
      if (linkRole === 'CONJUGE') {
        const currentCandidateMarriageDate =
          typeof candidateData.marriageDate === 'string'
            ? candidateData.marriageDate.trim().slice(0, 10)
            : '';
        if (currentCandidateMarriageDate !== effectiveResolvedMarriageDate) {
          candidatePatch.marriageDate = effectiveResolvedMarriageDate;
        }
      }
      tx.update(candidateRef, candidatePatch);

      const familyPatch: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (linkRole === 'FILHO') {
        familyPatch.childrenCount = currentTargetChildrenCount + 1;
      }
      if (linkRole === 'CONJUGE') {
        const freshCandidateName = (
          typeof candidateData.fullName === 'string'
            ? candidateData.fullName
            : candidateMember.fullName
        ).slice(0, 120);
        familyPatch.spouseName = freshCandidateName;
        familyPatch.marriageDate = effectiveResolvedMarriageDate;
      }
      tx.update(targetFamilyRef, familyPatch);

      if (resolvedTitularSnap && resolvedTitularSnap.exists()) {
        const titularData = resolvedTitularSnap.data();
        const titularPatch: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (linkRole === 'CONJUGE') {
          const currentTitularMarriageDate =
            typeof titularData.marriageDate === 'string'
              ? titularData.marriageDate.trim().slice(0, 10)
              : '';
          if (
            titularData.maritalStatus === 'Casado(a)' &&
            currentTitularMarriageDate !== effectiveResolvedMarriageDate
          ) {
            titularPatch.marriageDate = effectiveResolvedMarriageDate;
          }
        }
        tx.update(resolvedTitularSnap.ref, titularPatch);
      }

      if (previousFamilySnap && previousFamilySnap.exists() && previousFamilyRef) {
        tx.delete(previousFamilyRef);
      }

      tx.set(candidateHistoryRef, {
        action: 'EDICAO',
        summary: linkSummary.slice(0, 400),
        actorUid: admin.uid,
        actorEmail: admin.email,
        createdAt: serverTimestamp(),
      });

      if (titularHistoryRef) {
        tx.set(titularHistoryRef, {
          action: 'EDICAO',
          summary: linkSummary.slice(0, 400),
          actorUid: admin.uid,
          actorEmail: admin.email,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(
        auditRef,
        buildAuditDocPayload(
          {
            action: 'EDICAO',
            targetType: 'FAMILY',
            targetId: targetFamily.id,
            targetLabel: targetFamily.familyName,
            summary: linkSummary,
          },
          admin,
        ),
      );
    });
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      throw new Error(
        'Permissão negada no Firestore ao concluir a vinculação familiar. Verifique se as regras atualizadas de firestore.rules já foram publicadas.',
      );
    }
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `members/${candidateMember.id}`);
  }
}

export async function unlinkMemberFromFamily(
  params: {
    member: MemberRecord;
    sourceFamily: FamilyRecord;
    sourceFamilyMembers: MemberRecord[];
  },
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  const { member, sourceFamily, sourceFamilyMembers } = params;
  const remainingMembers = sourceFamilyMembers.filter((m) => m.id !== member.id);

  if (remainingMembers.length === 0) {
    throw new Error(
      'Este membro já está em um registro individual e não possui outro integrante vinculado para desfazer.',
    );
  }

  const newFamilyId = makeShortId('fam');
  const memberGender = resolveMemberGender(member, sourceFamily);
  const newFamilyName = buildOfficialFamilyName(member.fullName, memberGender);
  const soloMarriageDate =
    member.maritalStatus === 'Casado(a)'
      ? (member.marriageDate || sourceFamily.marriageDate || '').trim().slice(0, 10)
      : '';

  const sourceFamilyRef = doc(db, 'families', sourceFamily.id);
  const newFamilyRef = doc(db, 'families', newFamilyId);
  const memberRef = doc(db, 'members', member.id);

  const isRemovingPrimary = sourceFamily.primaryMemberId === member.id;
  const nextPrimary = isRemovingPrimary
    ? remainingMembers.find((m) => m.role === 'CONJUGE') || remainingMembers[0]
    : null;

  const unlinkSummary = isRemovingPrimary && nextPrimary
    ? `Vínculo desfeito: ${member.fullName} passou para cadastro familiar próprio (${newFamilyName}); ${nextPrimary.fullName} assumiu como titular na família anterior.`
    : `Vínculo desfeito: ${member.fullName} foi desvinculado de ${sourceFamily.familyName} para cadastro individual próprio (${newFamilyName}), preservando todos os dados pessoais.`;

  const memberHistoryRef = doc(
    db,
    'members',
    member.id,
    'history',
    makeShortId('log'),
  );
  const auditRef = doc(db, 'auditLogs', makeShortId('aud'));

  try {
    await runTransaction(db, async (tx) => {
      const sourceFamilySnap = await tx.get(sourceFamilyRef);
      if (!sourceFamilySnap.exists()) {
        throw new Error('A família de origem não foi encontrada no banco de dados.');
      }

      const memberSnap = await tx.get(memberRef);
      if (!memberSnap.exists()) {
        throw new Error('O membro selecionado não foi encontrado no banco de dados.');
      }
      if (memberSnap.data().familyId !== sourceFamily.id) {
        throw new Error(
          'O vínculo familiar deste membro foi alterado recentemente. Atualize a página e tente novamente.',
        );
      }

      const remainingSnaps = await Promise.all(
        remainingMembers.map((rem) => tx.get(doc(db, 'members', rem.id))),
      );
      for (const remSnap of remainingSnaps) {
        if (!remSnap.exists() || remSnap.data().familyId !== sourceFamily.id) {
          throw new Error(
            'A composição desta família foi alterada recentemente. Atualize a página e tente novamente.',
          );
        }
      }

      const sourceFamilyData = sourceFamilySnap.data();
      const sourcePrimaryId =
        typeof sourceFamilyData.primaryMemberId === 'string'
          ? sourceFamilyData.primaryMemberId
          : '';
      const extraSourcePrimarySnap =
        !isRemovingPrimary &&
        sourcePrimaryId &&
        sourcePrimaryId !== member.id &&
        !remainingSnaps.some((s) => s.id === sourcePrimaryId)
          ? await tx.get(doc(db, 'members', sourcePrimaryId))
          : null;

      tx.set(newFamilyRef, {
        familyName: newFamilyName.slice(0, 120),
        primaryMemberId: member.id,
        spouseName: '',
        marriageDate: soloMarriageDate,
        childrenCount: 0,
        sourceSubmissionId: (member.sourceSubmissionId || member.id).slice(0, 128),
        createdByUid: admin.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.update(memberRef, {
        familyId: newFamilyId,
        familyName: newFamilyName.slice(0, 120),
        role: 'TITULAR',
        updatedAt: serverTimestamp(),
      });

      const currentSourceChildrenCount = Math.max(
        0,
        Math.trunc(Number(sourceFamilyData.childrenCount ?? 0)),
      );

      if (isRemovingPrimary && nextPrimary) {
        const nextPrimaryGender = resolveMemberGender(nextPrimary, null);
        const promotedFamilyName = buildOfficialFamilyName(
          nextPrimary.fullName,
          nextPrimaryGender,
        );
        const nextPrimaryMarriageDate =
          nextPrimary.maritalStatus === 'Casado(a)'
            ? (nextPrimary.marriageDate || sourceFamily.marriageDate || '')
                .trim()
                .slice(0, 10)
            : '';
        const remainingChildrenCount =
          nextPrimary.role === 'FILHO' && currentSourceChildrenCount > 0
            ? currentSourceChildrenCount - 1
            : Math.min(10, currentSourceChildrenCount);

        for (const remSnap of remainingSnaps) {
          if (!remSnap.exists()) continue;
          if (remSnap.id === nextPrimary.id) {
            tx.update(remSnap.ref, {
              role: 'TITULAR',
              familyName: promotedFamilyName,
              updatedAt: serverTimestamp(),
            });
          } else if (remSnap.data().familyName !== promotedFamilyName) {
            tx.update(remSnap.ref, {
              familyName: promotedFamilyName,
              updatedAt: serverTimestamp(),
            });
          }
        }

        tx.update(sourceFamilyRef, {
          familyName: promotedFamilyName,
          primaryMemberId: nextPrimary.id,
          spouseName: '',
          marriageDate: nextPrimaryMarriageDate,
          childrenCount: remainingChildrenCount,
          updatedAt: serverTimestamp(),
        });
      } else {
        const sourcePrimarySnap =
          remainingSnaps.find((s) => s.id === sourcePrimaryId) || extraSourcePrimarySnap;
        if (!sourcePrimarySnap || !sourcePrimarySnap.exists()) {
          throw new Error(
            'Não foi possível localizar o titular da família de origem para atualizar o vínculo.',
          );
        }
        tx.update(sourcePrimarySnap.ref, {
          updatedAt: serverTimestamp(),
        });

        const sourcePatch: Record<string, unknown> = {
          updatedAt: serverTimestamp(),
        };
        if (member.role === 'FILHO') {
          sourcePatch.childrenCount =
            currentSourceChildrenCount > 0 ? currentSourceChildrenCount - 1 : 0;
        } else if (member.role === 'CONJUGE') {
          sourcePatch.spouseName = '';
        }
        tx.update(sourceFamilyRef, sourcePatch);
      }

      tx.set(memberHistoryRef, {
        action: 'EDICAO',
        summary: unlinkSummary.slice(0, 400),
        actorUid: admin.uid,
        actorEmail: admin.email,
        createdAt: serverTimestamp(),
      });

      tx.set(
        auditRef,
        buildAuditDocPayload(
          {
            action: 'EDICAO',
            targetType: 'FAMILY',
            targetId: sourceFamily.id,
            targetLabel: sourceFamily.familyName,
            summary: unlinkSummary,
          },
          admin,
        ),
      );
    });
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      throw new Error(
        'Permissão negada no Firestore ao desfazer o vínculo familiar. Verifique se as regras atualizadas de firestore.rules já foram publicadas.',
      );
    }
    if (error instanceof Error && !error.message.startsWith('{')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `members/${member.id}`);
  }
}

export async function addAuthorizedAdmin(
  payload: {
    uid: string;
    email: string;
    displayName: string;
    role: AdminRole;
  },
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  const uid = payload.uid.trim();
  const path = `admins/${uid}`;
  try {
    await setDoc(doc(db, 'admins', uid), {
      uid,
      email: payload.email.trim().slice(0, 160),
      displayName: payload.displayName.trim().slice(0, 120),
      role: payload.role,
      active: true,
      createdByUid: admin.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function toggleAdminActive(
  target: AdminUser,
  nextActive: boolean,
): Promise<void> {
  const path = `admins/${target.uid}`;
  try {
    await updateDoc(doc(db, 'admins', target.uid), {
      active: nextActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeAuthorizedAdmin(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export interface CongregationsCatalogLoadResult {
  items: CongregationOption[];
  firestoreAvailable: boolean;
  seededInFirestore: boolean;
}

function mapCongregationDoc(
  id: string,
  data: Record<string, unknown>,
  fallbackOrder: number,
): CongregationOption | null {
  const name = normalizeCongregationSpaces(
    typeof data.name === 'string' ? data.name : '',
  );
  if (!name) return null;
  return {
    id,
    name,
    active: data.active !== false,
    order: typeof data.order === 'number' ? data.order : fallbackOrder,
    createdAt: data.createdAt ? toIsoString(data.createdAt) : undefined,
    updatedAt: data.updatedAt ? toIsoString(data.updatedAt) : undefined,
  };
}

function isFirestorePermissionError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return msg.includes('permission') || msg.includes('insufficient');
}

export async function fetchCongregationsCatalog(): Promise<CongregationsCatalogLoadResult> {
  try {
    const q = query(collection(db, 'congregations'), orderBy('order', 'asc'));
    const snap = await getDocs(q);
    if (snap.empty) {
      return {
        items: INITIAL_CONGREGATIONS,
        firestoreAvailable: true,
        seededInFirestore: false,
      };
    }

    const mapped = snap.docs
      .map((docSnap, idx) =>
        mapCongregationDoc(
          docSnap.id,
          docSnap.data() as Record<string, unknown>,
          idx + 1,
        ),
      )
      .filter((item): item is CongregationOption => item !== null);

    if (mapped.length === 0) {
      return {
        items: INITIAL_CONGREGATIONS,
        firestoreAvailable: true,
        seededInFirestore: false,
      };
    }

    return {
      items: sortCongregationOptions(mapped),
      firestoreAvailable: true,
      seededInFirestore: true,
    };
  } catch {
    return {
      items: INITIAL_CONGREGATIONS,
      firestoreAvailable: false,
      seededInFirestore: false,
    };
  }
}

export function subscribeCongregationsCatalog(
  onData: (result: CongregationsCatalogLoadResult) => void,
): Unsubscribe {
  let active = true;
  let innerUnsub: Unsubscribe | null = null;

  void fetchCongregationsCatalog().then((initialResult) => {
    if (!active) return;
    onData(initialResult);

    if (!initialResult.firestoreAvailable) {
      return;
    }

    const q = query(collection(db, 'congregations'), orderBy('order', 'asc'));
    innerUnsub = onSnapshot(
      q,
      (snapshot) => {
        if (!active) return;
        if (snapshot.empty) {
          onData({
            items: INITIAL_CONGREGATIONS,
            firestoreAvailable: true,
            seededInFirestore: false,
          });
          return;
        }
        const mapped = snapshot.docs
          .map((docSnap, idx) =>
            mapCongregationDoc(
              docSnap.id,
              docSnap.data() as Record<string, unknown>,
              idx + 1,
            ),
          )
          .filter((item): item is CongregationOption => item !== null);

        onData({
          items: mapped.length > 0 ? sortCongregationOptions(mapped) : INITIAL_CONGREGATIONS,
          firestoreAvailable: true,
          seededInFirestore: mapped.length > 0,
        });
      },
      () => {
        if (!active) return;
        onData({
          items: INITIAL_CONGREGATIONS,
          firestoreAvailable: false,
          seededInFirestore: false,
        });
      },
    );
  });

  return () => {
    active = false;
    if (innerUnsub) innerUnsub();
  };
}

function seedInitialCongregationsIfNeeded(
  batch: WriteBatch,
  existingIds: Set<string>,
  admin: AuthenticatedAdminProfile,
): void {
  if (existingIds.size > 0) return;
  for (const item of INITIAL_CONGREGATIONS) {
    batch.set(doc(db, 'congregations', item.id), {
      name: item.name,
      active: item.active,
      order: item.order,
      createdByUid: admin.uid,
      createdAt: serverTimestamp(),
      updatedByUid: admin.uid,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function addCongregationOption(
  rawName: string,
  currentCatalog: CongregationOption[],
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  if (admin.role !== 'ADMIN_GERAL') {
    throw new Error(
      'Somente o Administrador Geral pode adicionar novas congregações.',
    );
  }
  const cleanName = normalizeCongregationSpaces(rawName);
  if (cleanName.length < 2) {
    throw new Error('Informe um nome válido para a congregação (mínimo 2 caracteres).');
  }

  const key = getCongregationKey(cleanName);
  const duplicate = currentCatalog.find((c) => getCongregationKey(c.name) === key);
  if (duplicate) {
    throw new Error(
      `A congregação "${duplicate.name}" já está cadastrada${duplicate.active ? '' : ' (atualmente desativada — você pode reativá-la)'}.`,
    );
  }

  try {
    const existingSnap = await getDocs(collection(db, 'congregations'));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    seedInitialCongregationsIfNeeded(batch, existingIds, admin);

    let docId = makeCongregationDocId(cleanName);
    if (existingIds.has(docId) || INITIAL_CONGREGATIONS.some((c) => c.id === docId)) {
      docId = `${docId}-${Date.now().toString(36)}`;
    }
    const maxOrder = currentCatalog.reduce((max, c) => Math.max(max, c.order), 0);

    batch.set(doc(db, 'congregations', docId), {
      name: cleanName,
      active: true,
      order: maxOrder + 1,
      createdByUid: admin.uid,
      createdAt: serverTimestamp(),
      updatedByUid: admin.uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      throw new Error(
        'As regras atuais do Firestore ainda não autorizam gravação na coleção "congregations". Apresente e aprove a alteração em firestore.rules antes de gerenciar congregações no banco.',
      );
    }
    handleFirestoreError(error, OperationType.WRITE, 'congregations');
  }
}

export async function updateCongregationOptionName(
  target: CongregationOption,
  rawNewName: string,
  currentCatalog: CongregationOption[],
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  if (admin.role !== 'ADMIN_GERAL') {
    throw new Error(
      'Somente o Administrador Geral pode editar nomes de congregações.',
    );
  }
  const cleanName = normalizeCongregationSpaces(rawNewName);
  if (cleanName.length < 2) {
    throw new Error('Informe um nome válido para a congregação (mínimo 2 caracteres).');
  }

  const key = getCongregationKey(cleanName);
  const duplicate = currentCatalog.find(
    (c) => c.id !== target.id && getCongregationKey(c.name) === key,
  );
  if (duplicate) {
    throw new Error(`Já existe outra congregação cadastrada como "${duplicate.name}".`);
  }

  try {
    const existingSnap = await getDocs(collection(db, 'congregations'));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    seedInitialCongregationsIfNeeded(batch, existingIds, admin);

    batch.set(
      doc(db, 'congregations', target.id),
      {
        name: cleanName,
        active: target.active,
        order: target.order,
        updatedByUid: admin.uid,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    await batch.commit();
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      throw new Error(
        'As regras atuais do Firestore ainda não autorizam alterações na coleção "congregations". Apresente e aprove a alteração em firestore.rules antes de editar congregações no banco.',
      );
    }
    handleFirestoreError(error, OperationType.UPDATE, `congregations/${target.id}`);
  }
}

export async function toggleCongregationActive(
  target: CongregationOption,
  nextActive: boolean,
  admin: AuthenticatedAdminProfile,
): Promise<void> {
  if (admin.role !== 'ADMIN_GERAL') {
    throw new Error(
      'Somente o Administrador Geral pode ativar ou desativar congregações.',
    );
  }

  try {
    const existingSnap = await getDocs(collection(db, 'congregations'));
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const batch = writeBatch(db);
    seedInitialCongregationsIfNeeded(batch, existingIds, admin);

    batch.set(
      doc(db, 'congregations', target.id),
      {
        name: target.name,
        active: nextActive,
        order: target.order,
        updatedByUid: admin.uid,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    await batch.commit();
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      throw new Error(
        'As regras atuais do Firestore ainda não autorizam alterações na coleção "congregations". Apresente e aprove a alteração em firestore.rules antes de ativar/desativar congregações no banco.',
      );
    }
    handleFirestoreError(error, OperationType.UPDATE, `congregations/${target.id}`);
  }
}
