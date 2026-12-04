import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  LogIn,
  LogOut,
  Menu,
  ShieldAlert,
} from 'lucide-react';
import { AdnsEmblem } from './components/AdnsEmblem';
import { Sidebar } from './components/Sidebar';
import { auth, googleProvider } from './firebase';
import { BirthdaysPage } from './pages/BirthdaysPage';
import { DashboardPage } from './pages/DashboardPage';
import { MembersPage } from './pages/MembersPage';
import { PublicRegistrationPage } from './pages/PublicRegistrationPage';
import { SettingsPage } from './pages/SettingsPage';
import { SubmissionsPage } from './pages/SubmissionsPage';
import { WeddingAnniversariesPage } from './pages/WeddingAnniversariesPage';
import {
  addAuthorizedAdmin,
  addCongregationOption,
  approveSubmission,
  archiveDashboardApprovals,
  checkAdminAuthorization,
  deleteFamilyWithMembers,
  deleteIndividualMember,
  deletePendingSubmission,
  fetchCongregationsCatalog,
  fetchPublicChurchSettings,
  rejectSubmission,
  removeAuthorizedAdmin,
  saveChurchSettings,
  standardizeCongregationNames,
  submitPublicRegistration,
  subscribeAdmins,
  subscribeAuditLogs,
  subscribeChurchSettings,
  subscribeCongregationsCatalog,
  subscribeFamilies,
  subscribeMembers,
  subscribeSubmissions,
  syncExistingFamilyNames,
  toggleAdminActive,
  toggleCongregationActive,
  updateCongregationOptionName,
  updateFamilyGenderTitle,
  updateMemberRecord,
  updatePendingSubmission,
} from './services/adnsService';
import type {
  AdminUser,
  AppMode,
  AuditLogEntry,
  AuthenticatedAdminProfile,
  ChurchSettings,
  CongregationOption,
  CoupleAnniversary,
  FamilyRecord,
  MemberRecord,
  MenuSection,
  RegistrationSubmission,
} from './types/adns';
import { INITIAL_CONGREGATIONS } from './utils/congregationUtils';
import {
  calculateYearsSince,
  isTodayMonthDay,
  parseIsoDateParts,
} from './utils/dateUtils';

const SECTION_LABELS: Record<MenuSection, string> = {
  dashboard: 'Dashboard',
  submissions: 'Cadastros recebidos',
  members: 'Membros',
  birthdays: 'Aniversários',
  anniversaries: 'Aniversários de casamento',
  settings: 'Configurações',
};

function readModeFromHash(): AppMode {
  const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase();
  return hash === 'cadastro' ? 'public_form' : 'secretariat';
}

function normalizeSectorDisplay(raw: string | undefined, fallback: string): string {
  const trimmed = raw?.trim();
  if (!trimmed) return fallback;
  if (trimmed.toLowerCase() === 'setor adns') return 'Setor ADNTS';
  return trimmed;
}

export default function App() {
  const [appMode, setAppMode] = useState<AppMode>(() => readModeFromHash());
  const [activeSection, setActiveSection] = useState<MenuSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminProfile, setAdminProfile] =
    useState<AuthenticatedAdminProfile | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [uidCopied, setUidCopied] = useState(false);

  const [families, setFamilies] = useState<FamilyRecord[]>([]);
  const [members, setMembers] = useState<MemberRecord[]>([]);
  const [familiesLoaded, setFamiliesLoaded] = useState(false);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [submissions, setSubmissions] = useState<RegistrationSubmission[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [congregations, setCongregations] = useState<CongregationOption[]>(
    INITIAL_CONGREGATIONS,
  );
  const [congregationsFirestoreAvailable, setCongregationsFirestoreAvailable] =
    useState(false);
  const syncedLegacyFamiliesRef = useRef(false);

  const [settings, setSettings] = useState<ChurchSettings>({
    churchName: 'Assembleia de Deus – Ministério de Taubaté',
    sectorName: 'Setor ADNTS',
    publicFormHash: 'cadastro',
  });

  useEffect(() => {
    const onHashChange = () => {
      setAppMode(readModeFromHash());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    void fetchPublicChurchSettings().then((partial) => {
      if (!partial) return;
      setSettings((prev) => ({
        ...prev,
        churchName: partial.churchName || prev.churchName,
        sectorName: normalizeSectorDisplay(partial.sectorName, prev.sectorName),
      }));
    });
    void fetchCongregationsCatalog().then((res) => {
      setCongregations(res.items);
      setCongregationsFirestoreAvailable(res.firestoreAvailable);
    });
  }, []);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);

      if (!user) {
        setAdminProfile(null);
        setAuthChecking(false);
        return;
      }

      setAuthChecking(true);
      try {
        const profile = await checkAdminAuthorization(user);
        setAdminProfile(profile);
      } catch (err) {
        console.error('Erro ao verificar autorização administrativa:', err);
        setAdminProfile(null);
      } finally {
        setAuthChecking(false);
      }
    });

    return () => unsubAuth();
  }, []);

  useEffect(() => {
    if (!authReady || !adminProfile) {
      setFamilies([]);
      setMembers([]);
      setFamiliesLoaded(false);
      setMembersLoaded(false);
      syncedLegacyFamiliesRef.current = false;
      setSubmissions([]);
      setAdmins([]);
      setAuditLogs([]);
      return;
    }

    const unsubSubmissions = subscribeSubmissions(setSubmissions);
    const unsubFamilies = subscribeFamilies((items) => {
      setFamilies(items);
      setFamiliesLoaded(true);
    });
    const unsubMembers = subscribeMembers((items) => {
      setMembers(items);
      setMembersLoaded(true);
    });
    const unsubAdmins = subscribeAdmins(setAdmins);
    const unsubAuditLogs = subscribeAuditLogs(setAuditLogs);
    const unsubSettings = subscribeChurchSettings((partial) => {
      setSettings((prev) => ({
        ...prev,
        churchName: partial.churchName || prev.churchName,
        sectorName: normalizeSectorDisplay(partial.sectorName, prev.sectorName),
      }));
    });
    const unsubCongregations = subscribeCongregationsCatalog((res) => {
      setCongregations(res.items);
      setCongregationsFirestoreAvailable(res.firestoreAvailable);
    });

    return () => {
      unsubSubmissions();
      unsubFamilies();
      unsubMembers();
      unsubAdmins();
      unsubAuditLogs();
      unsubSettings();
      unsubCongregations();
    };
  }, [authReady, adminProfile]);

  useEffect(() => {
    if (
      !authReady ||
      !adminProfile ||
      !familiesLoaded ||
      !membersLoaded ||
      syncedLegacyFamiliesRef.current
    ) {
      return;
    }

    syncedLegacyFamiliesRef.current = true;
    void syncExistingFamilyNames(families, members, adminProfile)
      .then((count) => {
        if (count > 0) {
          showToast(
            `${count} ${count === 1 ? 'família padronizada' : 'famílias padronizadas'} com o nome completo do titular.`,
          );
        }
      })
      .catch((err) => {
        console.error('Erro ao padronizar nomes de famílias existentes:', err);
      });
  }, [authReady, adminProfile, familiesLoaded, membersLoaded, families, members]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((current) => (current === msg ? null : current));
    }, 4000);
  };

  const openPublicForm = () => {
    setAppMode('public_form');
    window.location.hash = settings.publicFormHash;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const returnToSecretariat = () => {
    setAppMode('secretariat');
    window.location.hash = '';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectSection = (section: MenuSection) => {
    setActiveSection(section);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoogleLogin = async () => {
    if (loginBusy) return;
    setLoginBusy(true);
    setLoginError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err: unknown) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      if (code === 'auth/popup-closed-by-user') {
        setLoginError('Janela de login fechada antes da conclusão.');
      } else if (code === 'auth/popup-blocked') {
        setLoginError(
          'O navegador bloqueou a janela de login Google. Permita pop-ups para este endereço e tente novamente.',
        );
      } else if (code === 'auth/unauthorized-domain') {
        setLoginError(
          'Este domínio ainda não está listado em Domínios Autorizados no Firebase Authentication do projeto adns-homologacao.',
        );
      } else {
        setLoginError('Não foi possível autenticar com o Google neste momento.');
      }
    } finally {
      setLoginBusy(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setAdminProfile(null);
  };

  const handleCopyUid = async () => {
    if (!firebaseUser) return;
    try {
      await navigator.clipboard.writeText(firebaseUser.uid);
      setUidCopied(true);
      setTimeout(() => setUidCopied(false), 2500);
    } catch {
      // Clipboard indisponível
    }
  };

  const activeFamilyIds = useMemo(
    () => new Set(families.map((f) => f.id)),
    [families],
  );

  const activeMembers = useMemo(() => {
    if (!familiesLoaded || !membersLoaded) return members;
    return members.filter((m) => activeFamilyIds.has(m.familyId));
  }, [familiesLoaded, membersLoaded, members, activeFamilyIds]);

  const activeSourceSubmissionIds = useMemo(() => {
    const ids = new Set<string>();
    for (const fam of families) {
      if (fam.sourceSubmissionId) ids.add(fam.sourceSubmissionId);
    }
    for (const mem of activeMembers) {
      if (mem.sourceSubmissionId) ids.add(mem.sourceSubmissionId);
    }
    return ids;
  }, [families, activeMembers]);

  const pendingCount = useMemo(
    () => submissions.filter((s) => s.status === 'PENDENTE').length,
    [submissions],
  );

  const coupleAnniversaries = useMemo<CoupleAnniversary[]>(() => {
    const list: CoupleAnniversary[] = [];

    for (const fam of families) {
      if (!fam.marriageDate) continue;
      const parts = parseIsoDateParts(fam.marriageDate);
      if (!parts) continue;
      const primary = activeMembers.find((m) => m.id === fam.primaryMemberId);
      const spouseMember = activeMembers.find(
        (m) => m.familyId === fam.id && m.role === 'CONJUGE',
      );
      const partnerOne = primary?.fullName || fam.familyName;
      const partnerTwo = spouseMember?.fullName || fam.spouseName;
      if (!partnerTwo) continue;

      list.push({
        familyId: fam.id,
        partnerOne,
        partnerTwo,
        marriageDate: fam.marriageDate,
        yearsMarried: calculateYearsSince(fam.marriageDate),
        month: parts.month,
        day: parts.day,
        isToday: isTodayMonthDay(fam.marriageDate),
      });
    }

    return list;
  }, [families, activeMembers]);

  // 1. Formulário Público: sempre acessível sem login
  if (appMode === 'public_form') {
    return (
      <PublicRegistrationPage
        settings={settings}
        congregations={congregations}
        onSubmitRegistration={submitPublicRegistration}
        onReturnToSecretariat={returnToSecretariat}
      />
    );
  }

  // 2. Carregamento inicial de autenticação
  if (!authReady || authChecking) {
    return (
      <div className="min-h-screen bg-[#0A0A0D] text-[#F5F5F7] flex items-center justify-center p-4">
        <div className="text-center space-y-4">
          <div className="flex justify-center">
            <AdnsEmblem size="lg" />
          </div>
          <p className="text-sm text-zinc-300">
            Verificando sessão administrativa da Secretaria...
          </p>
        </div>
      </div>
    );
  }

  // 3. Tela de Login Google para Área Administrativa
  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#0A0A0D] text-[#F5F5F7] flex flex-col justify-center items-center p-4">
        <div className="w-full max-w-md bg-[#141419] border border-white/10 rounded-xl p-6 sm:p-8 space-y-6">
          <div className="flex items-center gap-3.5">
            <AdnsEmblem size="lg" />
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-medium text-[#D4AF37]">
                Setor ADNTS · Área Administrativa
              </p>
              <h1 className="text-xl font-bold text-white tracking-tight">
                ADNTS – Gestão da Igreja
              </h1>
            </div>
          </div>

          <p className="text-sm text-zinc-300 leading-relaxed">
            Acesse o painel da Secretaria com uma conta Google autorizada para consultar membros,
            conferir cadastros recebidos e registrar aprovações.
          </p>

          {loginError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-xs text-red-200 leading-relaxed"
            >
              {loginError}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              disabled={loginBusy}
              onClick={() => void handleGoogleLogin()}
              className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-60 text-[#0A0A0D] text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              {loginBusy ? 'Autenticando...' : 'Entrar com Google'}
            </button>

            <button
              type="button"
              onClick={openPublicForm}
              className="w-full min-h-[44px] px-4 py-2.5 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-zinc-200 hover:text-white text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
              Ir para o Cadastro Público (sem login)
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 4. Usuário Google logado porém sem permissão administrativa
  if (!adminProfile) {
    return (
      <div className="min-h-screen bg-[#0A0A0D] text-[#F5F5F7] flex items-center justify-center p-4">
        <div className="w-full max-w-lg bg-[#141419] border border-[#B91C1C]/50 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <ShieldAlert className="w-7 h-7 text-[#F87171] shrink-0" />
            <div>
              <p className="text-xs font-medium text-[#D4AF37]">
                Secretaria · Acesso Restrito
              </p>
              <h1 className="text-lg font-bold text-white">
                Conta sem autorização administrativa
              </h1>
            </div>
          </div>

          <p className="text-sm text-zinc-300 leading-relaxed">
            A conta <strong className="text-white">{firebaseUser.email}</strong> foi autenticada,
            mas ainda não consta na lista de administradores autorizados da Secretaria.
          </p>

          <div className="p-3.5 rounded-lg bg-[#0A0A0D] border border-white/10 space-y-2 text-xs">
            <p className="text-zinc-400">
              Envie o UID abaixo ao Administrador Geral para liberar seu acesso em Configurações:
            </p>
            <div className="flex items-center justify-between gap-2">
              <span className="font-tabular text-[#D4AF37] break-all">
                {firebaseUser.uid}
              </span>
              <button
                type="button"
                onClick={() => void handleCopyUid()}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-white/15 text-zinc-200 hover:text-white shrink-0 cursor-pointer"
              >
                {uidCopied ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {uidCopied ? 'Copiado' : 'Copiar'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs font-semibold cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Sair da conta
            </button>
            <button
              type="button"
              onClick={openPublicForm}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg border border-white/15 text-zinc-200 hover:text-white text-xs font-semibold cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#D4AF37]" />
              Abrir Cadastro Público
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 5. Painel Administrativo da Secretaria conectado ao Firestore
  return (
    <div className="min-h-screen bg-[#0A0A0D] text-[#F5F5F7] flex">
      <Sidebar
        activeSection={activeSection}
        pendingCount={pendingCount}
        mobileOpen={mobileMenuOpen}
        adminProfile={adminProfile}
        onSelectSection={handleSelectSection}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onOpenPublicForm={openPublicForm}
        onSignOut={() => void handleSignOut()}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Barra superior de 1 linha */}
        <header className="sticky top-0 z-30 h-16 bg-[#0E0E13]/95 backdrop-blur-md border-b border-white/10 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu principal"
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-white/15 bg-[#141419] text-white hover:border-[#D4AF37]/60 cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-zinc-400 hidden sm:inline whitespace-nowrap">
                ADNTS – Gestão da Igreja
              </span>
              <span aria-hidden="true" className="text-zinc-600 hidden sm:inline">
                /
              </span>
              <span className="font-semibold text-white truncate">
                {SECTION_LABELS[activeSection]}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={openPublicForm}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-[#D4AF37]/50 hover:bg-[#D4AF37]/10 text-[#D4AF37] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            <span>Cadastro Público</span>
          </button>
        </header>

        {/* Conteúdo Principal */}
        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
          {activeSection === 'dashboard' && (
            <DashboardPage
              members={activeMembers}
              families={families}
              submissions={submissions}
              auditLogs={auditLogs}
              coupleAnniversaries={coupleAnniversaries}
              canManageCleanup={adminProfile.role === 'ADMIN_GERAL'}
              onNavigate={handleSelectSection}
              onArchiveApprovals={async (targets, mode) => {
                await archiveDashboardApprovals(targets, mode, adminProfile);
                showToast(
                  `${targets.length} ${targets.length === 1 ? 'registro histórico arquivado' : 'registros históricos arquivados'} da exibição do Dashboard.`,
                );
              }}
            />
          )}

          {activeSection === 'submissions' && (
            <SubmissionsPage
              submissions={submissions}
              congregations={congregations}
              activeSourceSubmissionIds={activeSourceSubmissionIds}
              canDelete={adminProfile.role === 'ADMIN_GERAL'}
              onApprove={async (sub, gender) => {
                await approveSubmission(sub, adminProfile, gender);
                showToast(`Cadastro de ${sub.primary.fullName} aprovado no Firestore.`);
              }}
              onReject={async (sub, reason) => {
                await rejectSubmission(sub, reason, adminProfile);
                showToast(`Solicitação ${sub.protocolId} marcada como rejeitada.`);
              }}
              onUpdatePending={async (sub, updates) => {
                await updatePendingSubmission(sub, updates, adminProfile);
                showToast(`Dados de ${updates.primary.fullName} atualizados.`);
              }}
              onDeletePending={async (sub) => {
                await deletePendingSubmission(sub, adminProfile);
                showToast(`Solicitação pendente ${sub.protocolId} excluída.`);
              }}
            />
          )}

          {activeSection === 'members' && (
            <MembersPage
              members={activeMembers}
              families={families}
              congregations={congregations}
              canDelete={adminProfile.role === 'ADMIN_GERAL'}
              onUpdateMember={async (member, updates, famMembers) => {
                await updateMemberRecord(member, updates, adminProfile, famMembers);
                showToast(`Ficha de ${updates.fullName} atualizada no Firestore.`);
              }}
              onToggleFamilyGender={async (family, famMembers, nextGender) => {
                await updateFamilyGenderTitle(
                  family,
                  famMembers,
                  nextGender,
                  adminProfile,
                );
                showToast('Nome da família atualizado preservando todos os vínculos.');
              }}
              onStandardizeCongregations={async (targetMembers, targetName) => {
                const updated = await standardizeCongregationNames(
                  targetMembers,
                  targetName,
                  adminProfile,
                );
                if (updated > 0) {
                  showToast(
                    `Congregação padronizada em ${updated} ${updated === 1 ? 'membro' : 'membros'}.`,
                  );
                }
                return updated;
              }}
              onDeleteMember={async (member, famMembers) => {
                await deleteIndividualMember(member, famMembers, adminProfile);
                showToast(`Membro ${member.fullName} excluído com registro em auditoria.`);
              }}
              onDeleteFamily={async (family, famMembers) => {
                await deleteFamilyWithMembers(family, famMembers, adminProfile);
                showToast(`Família ${family.familyName} excluída com registro em auditoria.`);
              }}
            />
          )}

          {activeSection === 'birthdays' && <BirthdaysPage members={activeMembers} />}

          {activeSection === 'anniversaries' && (
            <WeddingAnniversariesPage couples={coupleAnniversaries} />
          )}

          {activeSection === 'settings' && (
            <SettingsPage
              settings={settings}
              currentAdmin={adminProfile}
              admins={admins}
              auditLogs={auditLogs}
              congregations={congregations}
              congregationsFirestoreAvailable={congregationsFirestoreAvailable}
              members={activeMembers}
              onSaveSettings={async (next) => {
                await saveChurchSettings(next, adminProfile);
                setSettings(next);
                showToast('Identificação institucional salva no Firestore.');
              }}
              onOpenPublicForm={openPublicForm}
              onAddAdmin={async (payload) => {
                await addAuthorizedAdmin(payload, adminProfile);
                showToast(`Acesso liberado para ${payload.displayName}.`);
              }}
              onToggleAdminActive={async (target, nextActive) => {
                await toggleAdminActive(target, nextActive);
                showToast(
                  `Administrador ${target.displayName} ${nextActive ? 'reativado' : 'desativado'}.`,
                );
              }}
              onRemoveAdmin={async (uid) => {
                await removeAuthorizedAdmin(uid);
                showToast('Administrador removido da lista de permissões.');
              }}
              onAddCongregation={async (name) => {
                await addCongregationOption(name, congregations, adminProfile);
                showToast(`Congregação "${name.trim()}" adicionada.`);
              }}
              onUpdateCongregationName={async (target, nextName) => {
                await updateCongregationOptionName(
                  target,
                  nextName,
                  congregations,
                  adminProfile,
                );
                showToast(`Congregação atualizada para "${nextName.trim()}".`);
              }}
              onToggleCongregationActive={async (target, nextActive) => {
                await toggleCongregationActive(target, nextActive, adminProfile);
                showToast(
                  `Congregação ${target.name} ${nextActive ? 'reativada' : 'desativada'}.`,
                );
              }}
            />
          )}
        </main>
      </div>

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 max-w-sm bg-[#141419] border border-[#D4AF37]/60 text-white px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2.5 text-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}
    </div>
  );
}
