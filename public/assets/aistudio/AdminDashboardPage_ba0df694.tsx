import { useEffect, useMemo, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  ImagePlus,
  Loader2,
  LogIn,
  LogOut,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { FamilyReviewModal } from '../components/admin/FamilyReviewModal';
import { MemberEditModal } from '../components/admin/MemberEditModal';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  CHURCH_OFFICIAL_NAME,
  FAMILY_ROLE_LABELS,
} from '../constants/churchData';
import { auth } from '../firebase';
import {
  addAuthorizedAdmin,
  approveWholeFamily,
  checkIsUserAuthorizedAdmin,
  findDuplicatesForMember,
  importLegacyRegistrationToFamily,
  removeAuthorizedAdmin,
  saveBranding,
  subscribeAdmins,
  subscribeFamilies,
  subscribeLegacyRegistrations,
  subscribeMembers,
  toggleAdminActive,
} from '../services/memberService';
import type {
  AdminRole,
  AdminUser,
  ChurchBranding,
  Family,
  LegacyMemberRegistration,
  MemberPerson,
  MemberStatus,
} from '../types/church';
import {
  exportPeopleToCsv,
  formatDatePtBr,
  formatTimestampPtBr,
  normalizePhoneDigits,
  readLogoFilePreservingAspect,
} from '../utils/formatters';

interface AdminDashboardPageProps {
  user: User | null;
  authReady: boolean;
  branding: ChurchBranding;
}

type AdminTab = 'pending' | 'families' | 'people' | 'legacy' | 'settings';
type StatusFilter = 'TODOS' | MemberStatus;

export function AdminDashboardPage({
  user,
  authReady,
  branding,
}: AdminDashboardPageProps) {
  const [authChecking, setAuthChecking] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(false);
  const [currentAdminRole, setCurrentAdminRole] = useState<AdminRole | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [families, setFamilies] = useState<Family[]>([]);
  const [members, setMembers] = useState<MemberPerson[]>([]);
  const [legacyRegistrations, setLegacyRegistrations] = useState<LegacyMemberRegistration[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const [activeTab, setActiveTab] = useState<AdminTab>('pending');
  const [familyStatusFilter, setFamilyStatusFilter] = useState<StatusFilter>('TODOS');
  const [peopleStatusFilter, setPeopleStatusFilter] = useState<StatusFilter>('APROVADO');
  const [familySearchTerm, setFamilySearchTerm] = useState('');
  const [peopleSearchTerm, setPeopleSearchTerm] = useState('');

  const [selectedFamilyId, setSelectedFamilyId] = useState<string | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState<string | null>(null);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);
  const [busyFamilyId, setBusyFamilyId] = useState<string | null>(null);
  const [importingLegacyId, setImportingLegacyId] = useState<string | null>(null);

  // Novo administrador
  const [newAdminUid, setNewAdminUid] = useState('');
  const [newAdminEmail, setNewAdminEmail] = useState('');
  const [newAdminName, setNewAdminName] = useState('');
  const [newAdminRole, setNewAdminRole] = useState<AdminRole>('SECRETARIO');
  const [savingAdmin, setSavingAdmin] = useState(false);
  const [adminFormError, setAdminFormError] = useState<string | null>(null);

  // Identidade visual
  const [logoPreview, setLogoPreview] = useState(branding.logoDataUrl || '');
  const [churchNameInput, setChurchNameInput] = useState(
    branding.churchName || CHURCH_OFFICIAL_NAME,
  );
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingFeedback, setBrandingFeedback] = useState<string | null>(null);

  useEffect(() => {
    setLogoPreview(branding.logoDataUrl || '');
    setChurchNameInput(branding.churchName || CHURCH_OFFICIAL_NAME);
  }, [branding]);

  useEffect(() => {
    let active = true;
    if (!authReady) return;
    if (!user) {
      setIsAuthorized(false);
      setCurrentAdminRole(null);
      setAuthChecking(false);
      return;
    }

    setAuthChecking(true);
    setAuthError(null);

    checkIsUserAuthorizedAdmin(user)
      .then((res) => {
        if (!active) return;
        setIsAuthorized(res.authorized);
        setCurrentAdminRole(res.role);
      })
      .catch(() => {
        if (!active) return;
        setIsAuthorized(false);
        setCurrentAdminRole(null);
      })
      .finally(() => {
        if (!active) return;
        setAuthChecking(false);
      });

    return () => {
      active = false;
    };
  }, [user, authReady]);

  useEffect(() => {
    if (!authReady || !user || !isAuthorized) {
      setFamilies([]);
      setMembers([]);
      setLegacyRegistrations([]);
      setAdmins([]);
      return;
    }

    setLoadingData(true);
    let familiesLoaded = false;
    let membersLoaded = false;
    const doneIfBoth = () => {
      if (familiesLoaded && membersLoaded) setLoadingData(false);
    };

    const unsubFamilies = subscribeFamilies(
      (list) => {
        setFamilies(list);
        familiesLoaded = true;
        doneIfBoth();
      },
      () => {
        familiesLoaded = true;
        doneIfBoth();
      },
    );

    const unsubMembers = subscribeMembers(
      (list) => {
        setMembers(list);
        membersLoaded = true;
        doneIfBoth();
      },
      () => {
        membersLoaded = true;
        doneIfBoth();
      },
    );

    const unsubLegacy = subscribeLegacyRegistrations(
      (list) => setLegacyRegistrations(list),
      () => {},
    );

    const unsubAdmins = subscribeAdmins(
      (list) => setAdmins(list),
      () => {},
    );

    return () => {
      unsubFamilies();
      unsubMembers();
      unsubLegacy();
      unsubAdmins();
    };
  }, [authReady, user, isAuthorized]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      await signInWithPopup(auth, provider);
    } catch {
      setAuthError('Não foi possível concluir o login com Google. Verifique pop-ups no navegador.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
  };

  const handleCopyPublicLink = async () => {
    const publicUrl = `${window.location.origin}/#cadastro`;
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showToast(`Link público: ${publicUrl}`);
    }
  };

  const membersByFamily = useMemo(() => {
    const map = new Map<string, MemberPerson[]>();
    for (const m of members) {
      const list = map.get(m.familyId) || [];
      list.push(m);
      map.set(m.familyId, list);
    }
    return map;
  }, [members]);

  const familiesById = useMemo(
    () => new Map(families.map((f) => [f.id, f])),
    [families],
  );

  // 5 KPIs exclusivos solicitados
  const approvedPeopleCount = useMemo(
    () => members.filter((m) => m.status === 'APROVADO').length,
    [members],
  );
  const totalFamiliesCount = useMemo(
    () => families.filter((f) => f.status !== 'REJEITADO').length,
    [families],
  );
  const pendingCount = useMemo(
    () => members.filter((m) => m.status === 'PENDENTE').length,
    [members],
  );
  const approvedCount = approvedPeopleCount;
  const rejectedCount = useMemo(
    () => members.filter((m) => m.status === 'REJEITADO').length,
    [members],
  );

  // Famílias pendentes para análise (qualquer família com status PENDENTE ou integrante PENDENTE)
  const pendingFamilies = useMemo(() => {
    return families.filter((fam) => {
      if (fam.status === 'PENDENTE') return true;
      const fMembers = membersByFamily.get(fam.id) || [];
      return fMembers.some((m) => m.status === 'PENDENTE');
    });
  }, [families, membersByFamily]);

  // Filtro da Lista de Famílias (por nome ou telefone de qualquer integrante)
  const filteredFamilies = useMemo(() => {
    const term = familySearchTerm.trim().toLowerCase();
    const termDigits = normalizePhoneDigits(familySearchTerm);

    return families.filter((fam) => {
      if (familyStatusFilter !== 'TODOS' && fam.status !== familyStatusFilter) return false;
      if (!term) return true;

      if (fam.primaryName.toLowerCase().includes(term)) return true;
      const fMembers = membersByFamily.get(fam.id) || [];
      return fMembers.some((m) => {
        if (m.fullName.toLowerCase().includes(term)) return true;
        if (m.phone.toLowerCase().includes(term)) return true;
        if (termDigits.length >= 2 && m.normalizedPhone.includes(termDigits)) return true;
        return false;
      });
    });
  }, [families, familySearchTerm, familyStatusFilter, membersByFamily]);

  // Filtro da Lista de Pessoas (por nome e telefone)
  const filteredPeople = useMemo(() => {
    const term = peopleSearchTerm.trim().toLowerCase();
    const termDigits = normalizePhoneDigits(peopleSearchTerm);

    return members.filter((m) => {
      if (peopleStatusFilter !== 'TODOS' && m.status !== peopleStatusFilter) return false;
      if (!term) return true;

      const matchesName = m.fullName.toLowerCase().includes(term);
      const matchesPhone =
        m.phone.toLowerCase().includes(term) ||
        (termDigits.length >= 2 && m.normalizedPhone.includes(termDigits));
      return matchesName || matchesPhone;
    });
  }, [members, peopleSearchTerm, peopleStatusFilter]);

  const selectedFamily = selectedFamilyId ? familiesById.get(selectedFamilyId) || null : null;
  const selectedMember = selectedMemberId
    ? members.find((m) => m.id === selectedMemberId) || null
    : null;

  const handleQuickApproveFamily = async (fam: Family) => {
    if (!user) return;
    setBusyFamilyId(fam.id);
    try {
      await approveWholeFamily(fam, membersByFamily.get(fam.id) || [], user);
      showToast(`Família de ${fam.primaryName} aprovada.`);
    } finally {
      setBusyFamilyId(null);
    }
  };

  const handleImportLegacy = async (legacy: LegacyMemberRegistration) => {
    if (!user) return;
    setImportingLegacyId(legacy.id);
    try {
      const famId = await importLegacyRegistrationToFamily(legacy, user);
      showToast(`Cadastro de ${legacy.fullName} incorporado na família ${famId}.`);
    } finally {
      setImportingLegacyId(null);
    }
  };

  const handleAddAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setAdminFormError(null);

    if (!/^[a-zA-Z0-9_\-]+$/.test(newAdminUid.trim())) {
      setAdminFormError('O UID deve conter apenas letras, números, hífen ou sublinhado.');
      return;
    }
    if (!newAdminEmail.includes('@')) {
      setAdminFormError('Informe um e-mail válido.');
      return;
    }
    if (newAdminName.trim().length < 2) {
      setAdminFormError('Informe o nome do administrador.');
      return;
    }

    setSavingAdmin(true);
    try {
      await addAuthorizedAdmin(
        {
          uid: newAdminUid.trim(),
          email: newAdminEmail.trim(),
          displayName: newAdminName.trim(),
          role: newAdminRole,
        },
        user,
      );
      setNewAdminUid('');
      setNewAdminEmail('');
      setNewAdminName('');
      showToast('Administrador autorizado adicionado com sucesso.');
    } catch {
      setAdminFormError('Erro ao autorizar administrador. Verifique suas permissões de Admin Geral.');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleLogoFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBrandingFeedback(null);
    try {
      const processedUrl = await readLogoFilePreservingAspect(file);
      setLogoPreview(processedUrl);
      setBrandingFeedback('Pré-visualização carregada. Clique em "Salvar Identidade Visual".');
    } catch (err) {
      setBrandingFeedback(err instanceof Error ? err.message : 'Erro ao processar arquivo.');
    }
  };

  const handleSaveBranding = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSavingBranding(true);
    setBrandingFeedback(null);
    try {
      await saveBranding(
        {
          churchName: churchNameInput,
          sectorName: branding.sectorName,
          logoDataUrl: logoPreview,
        },
        user,
      );
      showToast('Identidade visual atualizada.');
      setBrandingFeedback('Configuração salva.');
    } catch {
      setBrandingFeedback('Somente Administrador Geral pode alterar a identidade visual.');
    } finally {
      setSavingBranding(false);
    }
  };

  if (!authReady || authChecking) {
    return (
      <main className="max-w-3xl mx-auto px-4 py-16">
        <div className="bg-[#16161B] border border-white/10 rounded-xl p-10 text-center space-y-3">
          <Loader2 className="w-8 h-8 animate-spin text-[#C8A24A] mx-auto" />
          <p className="text-sm text-zinc-300">Verificando credenciais da secretaria...</p>
        </div>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <section className="bg-[#16161B] border border-white/10 rounded-xl p-6 sm:p-10 text-center space-y-6">
          <div className="flex justify-center">
            <BrandLogo logoDataUrl={branding.logoDataUrl} size="lg" />
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wide text-[#C8A24A]">
              {branding.churchName || CHURCH_OFFICIAL_NAME}
            </p>
            <h1 className="text-2xl font-bold text-white tracking-tight">
              Área Administrativa – Secretaria
            </h1>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Acesso exclusivo para administradores autorizados gerenciarem famílias, aprovações
              individuais e lista oficial de membros.
            </p>
          </div>

          {authError && (
            <div className="p-3.5 rounded-lg bg-red-950/60 border border-red-500/40 text-red-200 text-xs text-left flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
              <span>{authError}</span>
            </div>
          )}

          <button
            type="button"
            disabled={signingIn}
            onClick={handleGoogleSignIn}
            className="w-full inline-flex items-center justify-center gap-2.5 min-h-[48px] px-6 py-3 rounded-lg bg-white hover:bg-zinc-100 text-zinc-950 text-sm font-bold transition-colors cursor-pointer"
          >
            {signingIn ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Conectando...
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4 text-[#B91C1C]" />
                Entrar com conta Google autorizada
              </>
            )}
          </button>

          <p className="text-xs text-zinc-500">
            Autenticação protegida via Firebase Authentication.
          </p>
        </section>
      </main>
    );
  }

  if (!isAuthorized) {
    return (
      <main className="max-w-xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
        <section className="bg-[#16161B] border border-white/10 rounded-xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/40 flex items-center justify-center text-[#EF4444]">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-white">Acesso Restrito à Secretaria</h1>
              <p className="text-xs text-zinc-400">
                Esta conta não possui autorização administrativa.
              </p>
            </div>
          </div>

          <div className="p-4 rounded-lg bg-[#0B0B0E] border border-white/10 space-y-2 text-xs">
            <p className="text-zinc-400">
              E-mail conectado: <span className="text-white font-medium">{user.email}</span>
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-zinc-400">
                UID de acesso:{' '}
                <code className="font-mono-tabular text-[#C8A24A]">{user.uid}</code>
              </span>
              <button
                type="button"
                onClick={async () => {
                  await navigator.clipboard.writeText(user.uid);
                  setCopiedUid(true);
                  setTimeout(() => setCopiedUid(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded bg-white/10 hover:bg-white/15 text-white font-medium cursor-pointer"
              >
                {copiedUid ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedUid ? 'UID copiado' : 'Copiar UID'}
              </button>
            </div>
          </div>

          <p className="text-xs text-zinc-300 leading-relaxed">
            Usuários comuns não podem conceder privilégios a si mesmos. Solicite ao Administrador
            Geral ({BOOTSTRAPPED_ADMIN_EMAIL}) que autorize seu UID.
          </p>

          <button
            type="button"
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-lg border border-white/15 hover:bg-white/5 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sair desta conta
          </button>
        </section>
      </main>
    );
  }

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 space-y-6 sm:space-y-8">
      {toastMessage && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-40 max-w-sm bg-[#16161B] border border-[#C8A24A]/60 text-white px-4 py-3 rounded-xl shadow-xl flex items-center gap-2.5 text-sm"
        >
          <CheckCircle2 className="w-4 h-4 text-[#C8A24A] shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Cabeçalho do Painel */}
      <section className="bg-[#16161B] border border-white/10 rounded-xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
        <div className="flex items-center gap-4">
          <BrandLogo logoDataUrl={branding.logoDataUrl} size="md" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#C8A24A] truncate">
              {branding.churchName || CHURCH_OFFICIAL_NAME}
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Secretaria – Membros e Famílias
            </h1>
            <p className="text-xs text-zinc-400 mt-0.5 truncate">
              {user.email} · {currentAdminRole === 'ADMIN_GERAL' ? 'Administrador Geral' : 'Secretário(a)'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleCopyPublicLink}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#0B0B0E] border border-white/15 hover:border-[#C8A24A]/60 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            {copiedLink ? <Check className="w-4 h-4 text-[#C8A24A]" /> : <Share2 className="w-4 h-4 text-[#C8A24A]" />}
            {copiedLink ? 'Link copiado!' : 'Copiar link do formulário'}
          </button>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-white/15 hover:bg-white/5 text-zinc-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            Sair
          </button>
        </div>
      </section>

      {/* 5 Indicadores exclusivos solicitados */}
      <section aria-label="Resumo de membros e famílias" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white text-zinc-900 rounded-xl border border-zinc-200 p-5">
          <p className="text-xs font-semibold text-zinc-500">
            Total de pessoas cadastradas e aprovadas
          </p>
          <p className="text-3xl font-extrabold font-mono-tabular text-zinc-950 mt-2">
            {approvedPeopleCount}
          </p>
        </div>

        <div className="bg-white text-zinc-900 rounded-xl border border-zinc-200 p-5">
          <p className="text-xs font-semibold text-zinc-500">Total de famílias</p>
          <p className="text-3xl font-extrabold font-mono-tabular text-zinc-950 mt-2">
            {totalFamiliesCount}
          </p>
        </div>

        <div className="bg-white text-zinc-900 rounded-xl border border-zinc-200 p-5">
          <p className="text-xs font-semibold text-[#B91C1C]">Cadastros pendentes</p>
          <p className="text-3xl font-extrabold font-mono-tabular text-[#B91C1C] mt-2">
            {pendingCount}
          </p>
        </div>

        <div className="bg-white text-zinc-900 rounded-xl border border-zinc-200 p-5">
          <p className="text-xs font-semibold text-emerald-700">Cadastros aprovados</p>
          <p className="text-3xl font-extrabold font-mono-tabular text-emerald-700 mt-2">
            {approvedCount}
          </p>
        </div>

        <div className="bg-white text-zinc-900 rounded-xl border border-zinc-200 p-5">
          <p className="text-xs font-semibold text-zinc-600">Cadastros rejeitados</p>
          <p className="text-3xl font-extrabold font-mono-tabular text-zinc-800 mt-2">
            {rejectedCount}
          </p>
        </div>
      </section>

      {/* Abas da Secretaria */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#16161B] border border-white/10 rounded-xl w-full lg:w-fit">
        <button
          type="button"
          onClick={() => setActiveTab('pending')}
          className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'pending'
              ? 'bg-[#C8A24A] text-[#0B0B0E]'
              : 'text-zinc-300 hover:text-white hover:bg-white/5'
          }`}
        >
          <UserCheck className="w-4 h-4 shrink-0" />
          Pendentes ({pendingFamilies.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('families')}
          className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'families'
              ? 'bg-[#C8A24A] text-[#0B0B0E]'
              : 'text-zinc-300 hover:text-white hover:bg-white/5'
          }`}
        >
          <Users className="w-4 h-4 shrink-0" />
          Lista de Famílias ({families.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('people')}
          className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'people'
              ? 'bg-[#C8A24A] text-[#0B0B0E]'
              : 'text-zinc-300 hover:text-white hover:bg-white/5'
          }`}
        >
          <UserPlus className="w-4 h-4 shrink-0" />
          Lista de Pessoas ({members.length})
        </button>

        {legacyRegistrations.length > 0 && (
          <button
            type="button"
            onClick={() => setActiveTab('legacy')}
            className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'legacy'
                ? 'bg-[#C8A24A] text-[#0B0B0E]'
                : 'text-zinc-300 hover:text-white hover:bg-white/5'
            }`}
          >
            <Archive className="w-4 h-4 shrink-0" />
            Registros Anteriores ({legacyRegistrations.length})
          </button>
        )}

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            activeTab === 'settings'
              ? 'bg-[#C8A24A] text-[#0B0B0E]'
              : 'text-zinc-300 hover:text-white hover:bg-white/5'
          }`}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Identidade & Acessos
        </button>
      </div>

      {/* Aba 1: Análise de Pendentes e Detecção de Duplicidades */}
      {activeTab === 'pending' && (
        <section className="bg-white text-zinc-900 rounded-xl border border-zinc-200 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-zinc-200">
            <h2 className="text-lg font-bold text-zinc-950">
              Análise de Novos Cadastros e Duplicidades
            </h2>
            <p className="text-xs sm:text-sm text-zinc-500">
              O sistema verifica automaticamente correspondências por telefone ou nome + data de
              nascimento antes de aprovar. Você pode aprovar cada integrante individualmente ou a
              família inteira.
            </p>
          </div>

          {loadingData ? (
            <div className="p-10 text-center text-sm text-zinc-500 flex items-center justify-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              Carregando cadastros pendentes...
            </div>
          ) : pendingFamilies.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <p className="text-sm font-semibold text-zinc-800">
                Nenhum cadastro pendente aguardando análise.
              </p>
              <p className="text-xs text-zinc-500">
                Novos envios pelo formulário público aparecerão aqui.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {pendingFamilies.map((fam) => {
                const famMembers = [...(membersByFamily.get(fam.id) || [])].sort(
                  (a, b) => a.slotIndex - b.slotIndex,
                );
                const duplicateHits = famMembers.reduce((acc, m) => {
                  const found = findDuplicatesForMember(m, members, legacyRegistrations);
                  return acc + (found.length > 0 ? 1 : 0);
                }, 0);

                return (
                  <div
                    key={fam.id}
                    className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 hover:bg-zinc-50/70 transition-colors"
                  >
                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                        <span className="font-bold text-[#B91C1C]">PENDENTE</span>
                        <span aria-hidden="true">·</span>
                        <span>{fam.registrationType}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {famMembers.length}{' '}
                          {famMembers.length === 1 ? 'integrante' : 'integrantes'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {formatTimestampPtBr(fam.createdAt)}
                        </span>
                      </div>

                      <h3 className="text-base font-bold text-zinc-950 truncate">
                        {fam.primaryName}
                      </h3>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-600">
                        {famMembers.map((m) => (
                          <span key={m.id}>
                            {m.fullName} ({FAMILY_ROLE_LABELS[m.familyRole]} · {m.status})
                          </span>
                        ))}
                      </div>

                      {duplicateHits > 0 && (
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>
                            {duplicateHits}{' '}
                            {duplicateHits === 1
                              ? 'integrante com possível cadastro prévio encontrado'
                              : 'integrantes com possíveis cadastros prévios encontrados'}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setSelectedFamilyId(fam.id)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold cursor-pointer"
                      >
                        <Eye className="w-4 h-4" />
                        Analisar família / integrantes
                      </button>

                      {duplicateHits === 0 && (
                        <button
                          type="button"
                          disabled={busyFamilyId === fam.id}
                          onClick={() => handleQuickApproveFamily(fam)}
                          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                        >
                          {busyFamilyId === fam.id ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                          Aprovar família
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Aba 2: Lista de Famílias */}
      {activeTab === 'families' && (
        <section className="bg-white text-zinc-900 rounded-xl border border-zinc-200 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-zinc-200 space-y-4">
            <div>
              <h2 className="text-lg font-bold text-zinc-950">Lista de Famílias</h2>
              <p className="text-xs sm:text-sm text-zinc-500">
                Pesquise por nome ou telefone de qualquer integrante e visualize toda a família.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2 relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={familySearchTerm}
                  onChange={(e) => setFamilySearchTerm(e.target.value)}
                  placeholder="Pesquisar família por nome ou telefone..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm text-zinc-950 bg-zinc-50 border border-zinc-300 rounded-lg focus:outline-none focus:bg-white focus:border-[#B91C1C]"
                />
              </div>

              <select
                value={familyStatusFilter}
                onChange={(e) => setFamilyStatusFilter(e.target.value as StatusFilter)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm text-zinc-950 bg-zinc-50 border border-zinc-300 rounded-lg focus:outline-none focus:bg-white focus:border-[#B91C1C]"
              >
                <option value="TODOS">Todas as situações</option>
                <option value="APROVADO">Aprovadas</option>
                <option value="PENDENTE">Pendentes</option>
                <option value="REJEITADO">Rejeitadas</option>
              </select>
            </div>
          </div>

          {filteredFamilies.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-500">
              Nenhuma família encontrada para os filtros aplicados.
            </div>
          ) : (
            <div className="divide-y divide-zinc-200">
              {filteredFamilies.map((fam) => {
                const famMembers = [...(membersByFamily.get(fam.id) || [])].sort(
                  (a, b) => a.slotIndex - b.slotIndex,
                );
                return (
                  <div
                    key={fam.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 hover:bg-zinc-50/70"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                        <span
                          className={`font-bold ${
                            fam.status === 'APROVADO'
                              ? 'text-emerald-700'
                              : fam.status === 'PENDENTE'
                                ? 'text-[#B91C1C]'
                                : 'text-zinc-500'
                          }`}
                        >
                          {fam.status}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">{fam.id}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          {famMembers.length} integrante(s)
                        </span>
                      </div>
                      <h3 className="text-base font-bold text-zinc-950 truncate">
                        {fam.primaryName}
                      </h3>
                      <p className="text-xs text-zinc-600 truncate">
                        {famMembers.map((m) => m.fullName).join(' · ') || 'Sem integrantes ativos'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedFamilyId(fam.id)}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-zinc-800 text-xs font-semibold shrink-0 cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                      Abrir família
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Aba 3: Lista Individual de Pessoas */}
      {activeTab === 'people' && (
        <section className="bg-white text-zinc-900 rounded-xl border border-zinc-200 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-zinc-200 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-zinc-950">Lista de Pessoas</h2>
                <p className="text-xs sm:text-sm text-zinc-500">
                  Consulte cada integrante individualmente por nome ou telefone.
                </p>
              </div>
              <button
                type="button"
                disabled={filteredPeople.length === 0}
                onClick={() => exportPeopleToCsv(filteredPeople, familiesById)}
                className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#0B0B0E] hover:bg-zinc-800 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer self-start"
              >
                <Download className="w-4 h-4 text-[#C8A24A]" />
                Exportar CSV ({filteredPeople.length})
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="md:col-span-2 relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={peopleSearchTerm}
                  onChange={(e) => setPeopleSearchTerm(e.target.value)}
                  placeholder="Pesquisar pessoa por nome ou telefone..."
                  className="w-full min-h-[44px] pl-10 pr-4 py-2 text-sm text-zinc-950 bg-zinc-50 border border-zinc-300 rounded-lg focus:outline-none focus:bg-white focus:border-[#B91C1C]"
                />
              </div>

              <select
                value={peopleStatusFilter}
                onChange={(e) => setPeopleStatusFilter(e.target.value as StatusFilter)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm text-zinc-950 bg-zinc-50 border border-zinc-300 rounded-lg focus:outline-none focus:bg-white focus:border-[#B91C1C]"
              >
                <option value="APROVADO">Aprovadas</option>
                <option value="PENDENTE">Pendentes</option>
                <option value="REJEITADO">Rejeitadas</option>
                <option value="TODOS">Todas as situações</option>
              </select>
            </div>
          </div>

          {filteredPeople.length === 0 ? (
            <div className="p-10 text-center text-sm text-zinc-500">
              Nenhuma pessoa encontrada para os filtros aplicados.
            </div>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-600">
                      <th className="py-3 px-5">Nome completo</th>
                      <th className="py-3 px-4">Vínculo</th>
                      <th className="py-3 px-4">Nascimento</th>
                      <th className="py-3 px-4">Estado civil</th>
                      <th className="py-3 px-4">Telefone / WhatsApp</th>
                      <th className="py-3 px-4">Família</th>
                      <th className="py-3 px-4">Situação</th>
                      <th className="py-3 px-5 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 text-sm">
                    {filteredPeople.map((person) => {
                      const fam = familiesById.get(person.familyId);
                      return (
                        <tr key={person.id} className="hover:bg-zinc-50">
                          <td className="py-3.5 px-5 font-semibold text-zinc-950">
                            {person.fullName}
                          </td>
                          <td className="py-3.5 px-4 text-zinc-700">
                            {FAMILY_ROLE_LABELS[person.familyRole]}
                          </td>
                          <td className="py-3.5 px-4 font-mono-tabular text-zinc-700">
                            {formatDatePtBr(person.birthDate)}
                          </td>
                          <td className="py-3.5 px-4 text-zinc-700">
                            <span>{person.maritalStatus || 'Não informado'}</span>
                            {person.maritalStatus === 'Casado(a)' && person.marriageDate && (
                              <span className="block text-xs font-mono-tabular text-zinc-500">
                                Cas.: {formatDatePtBr(person.marriageDate)}
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-4 font-mono-tabular text-zinc-700">
                            {person.phone || '—'}
                          </td>
                          <td className="py-3.5 px-4 text-zinc-700">
                            <button
                              type="button"
                              onClick={() => setSelectedFamilyId(person.familyId)}
                              className="text-left hover:underline text-[#B91C1C] font-medium cursor-pointer"
                            >
                              {fam?.primaryName || person.familyId}
                            </button>
                          </td>
                          <td className="py-3.5 px-4 text-xs font-bold">
                            <span
                              className={
                                person.status === 'APROVADO'
                                  ? 'text-emerald-700'
                                  : person.status === 'PENDENTE'
                                    ? 'text-[#B91C1C]'
                                    : 'text-zinc-500'
                              }
                            >
                              {person.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <button
                              type="button"
                              onClick={() => setSelectedMemberId(person.id)}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg border border-zinc-300 hover:bg-zinc-100 text-zinc-800 text-xs font-semibold cursor-pointer"
                            >
                              Ficha / Editar
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden divide-y divide-zinc-200">
                {filteredPeople.map((person) => (
                  <div key={person.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-zinc-500">
                          {FAMILY_ROLE_LABELS[person.familyRole]} · {person.status}
                        </p>
                        <h3 className="text-sm font-bold text-zinc-950 truncate">
                          {person.fullName}
                        </h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedMemberId(person.id)}
                        className="min-h-[38px] px-3 rounded-lg border border-zinc-300 text-xs font-semibold shrink-0 cursor-pointer"
                      >
                        Abrir
                      </button>
                    </div>
                    <p className="text-xs font-mono-tabular text-zinc-600">
                      Nasc.: {formatDatePtBr(person.birthDate)} · Tel.: {person.phone || '—'}
                    </p>
                    <p className="text-xs text-zinc-600">
                      Estado civil: {person.maritalStatus || 'Não informado'}
                      {person.maritalStatus === 'Casado(a)' && person.marriageDate
                        ? ` · Casamento: ${formatDatePtBr(person.marriageDate)}`
                        : ''}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* Aba 4: Registros Anteriores Preservados (/registrations) */}
      {activeTab === 'legacy' && legacyRegistrations.length > 0 && (
        <section className="bg-white text-zinc-900 rounded-xl border border-zinc-200 overflow-hidden">
          <div className="p-5 sm:p-6 border-b border-zinc-200 space-y-1">
            <h2 className="text-lg font-bold text-zinc-950">
              Registros Anteriores Preservados (Coleção Legada)
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600">
              Estes cadastros foram preservados integralmente sem exclusão nem migração automática.
              Caso deseje, você pode incorporar manualmente um registro para a estrutura atual de
              Famílias e Pessoas.
            </p>
          </div>
          <div className="divide-y divide-zinc-200">
            {legacyRegistrations.map((leg) => (
              <div
                key={leg.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-xs font-bold text-zinc-500">
                    {leg.status} · ID {leg.id}
                  </p>
                  <p className="text-sm font-bold text-zinc-950">{leg.fullName}</p>
                  <p className="text-xs font-mono-tabular text-zinc-600">
                    Nasc.: {formatDatePtBr(leg.birthDate)} · Tel.: {leg.phone}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={importingLegacyId === leg.id}
                  onClick={() => handleImportLegacy(leg)}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-lg bg-[#0B0B0E] hover:bg-zinc-800 text-white text-xs font-semibold cursor-pointer self-start sm:self-auto"
                >
                  {importingLegacyId === leg.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : null}
                  Incorporar manualmente em Famílias/Pessoas
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Aba 5: Identidade Visual & Administradores */}
      {activeTab === 'settings' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white text-zinc-900 rounded-xl border border-zinc-200 p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-zinc-950">
                Logomarca e Identidade Oficial
              </h2>
              <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
                A logomarca oficial enviada está aplicada sem alterações ou distorções.
              </p>
            </div>

            <form onSubmit={handleSaveBranding} className="space-y-4">
              <div className="p-5 rounded-xl bg-[#0B0B0E] flex items-center justify-center min-h-[120px] border border-zinc-800">
                <BrandLogo logoDataUrl={logoPreview} size="lg" />
              </div>

              {currentAdminRole === 'ADMIN_GERAL' && (
                <>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <label className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2 rounded-lg border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 text-xs font-semibold cursor-pointer">
                      <ImagePlus className="w-4 h-4 text-[#B91C1C]" />
                      <span>Substituir arquivo</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        onChange={handleLogoFileChange}
                        className="sr-only"
                      />
                    </label>
                    {logoPreview && (
                      <button
                        type="button"
                        onClick={() => setLogoPreview('')}
                        className="min-h-[44px] px-3 py-2 text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                      >
                        Restaurar logomarca oficial padrão
                      </button>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor="churchNameInput"
                      className="block text-xs font-semibold text-zinc-700 mb-1.5"
                    >
                      Nome oficial da igreja
                    </label>
                    <input
                      id="churchNameInput"
                      type="text"
                      required
                      maxLength={160}
                      value={churchNameInput}
                      onChange={(e) => setChurchNameInput(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2 text-sm text-zinc-950 border border-zinc-300 rounded-lg"
                    />
                  </div>

                  {brandingFeedback && (
                    <p className="text-xs text-zinc-700 bg-zinc-100 p-3 rounded-lg">
                      {brandingFeedback}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={savingBranding}
                    className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#0B0B0E] hover:bg-zinc-800 text-white text-xs sm:text-sm font-semibold cursor-pointer"
                  >
                    {savingBranding ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                    Salvar Identidade Visual
                  </button>
                </>
              )}
            </form>
          </section>

          <section className="bg-white text-zinc-900 rounded-xl border border-zinc-200 p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-lg font-bold text-zinc-950">
                Administradores da Secretaria
              </h2>
              <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
                Somente o Administrador Geral pode adicionar ou alterar permissões. Nenhum usuário
                comum ou secretário pode elevar o próprio acesso.
              </p>
            </div>

            {currentAdminRole === 'ADMIN_GERAL' && (
              <form onSubmit={handleAddAdmin} className="space-y-3 pb-5 border-b border-zinc-200">
                {adminFormError && (
                  <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-900 text-xs">
                    {adminFormError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Nome *
                    </label>
                    <input
                      type="text"
                      required
                      value={newAdminName}
                      onChange={(e) => setNewAdminName(e.target.value)}
                      placeholder="Ex.: Sec. Marcos Paulo"
                      className="w-full min-h-[42px] px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      E-mail Google *
                    </label>
                    <input
                      type="email"
                      required
                      value={newAdminEmail}
                      onChange={(e) => setNewAdminEmail(e.target.value)}
                      placeholder="email@gmail.com"
                      className="w-full min-h-[42px] px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      UID no Firebase Auth *
                    </label>
                    <input
                      type="text"
                      required
                      value={newAdminUid}
                      onChange={(e) => setNewAdminUid(e.target.value)}
                      placeholder="Copiado na tela de acesso restrito"
                      className="w-full min-h-[42px] px-3 py-2 text-sm font-mono-tabular border border-zinc-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1">
                      Perfil *
                    </label>
                    <select
                      value={newAdminRole}
                      onChange={(e) => setNewAdminRole(e.target.value as AdminRole)}
                      className="w-full min-h-[42px] px-3 py-2 text-sm border border-zinc-300 rounded-lg"
                    >
                      <option value="SECRETARIO">Secretário(a)</option>
                      <option value="ADMIN_GERAL">Administrador Geral</option>
                    </select>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingAdmin}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] text-white text-xs sm:text-sm font-semibold cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Autorizar administrador
                </button>
              </form>
            )}

            <div className="space-y-2.5">
              <div className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 flex items-center justify-between gap-2 text-xs">
                <div>
                  <p className="font-bold text-zinc-950">Administrador Principal (Sistema)</p>
                  <p className="text-zinc-600">{BOOTSTRAPPED_ADMIN_EMAIL}</p>
                </div>
                <span className="font-semibold text-emerald-700">Ativo</span>
              </div>

              {admins.map((adm) => (
                <div
                  key={adm.id}
                  className="p-3.5 rounded-lg border border-zinc-200 flex flex-wrap items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-zinc-950 truncate">{adm.displayName}</p>
                    <p className="text-zinc-600 truncate">
                      {adm.email} · {adm.role === 'ADMIN_GERAL' ? 'Admin Geral' : 'Secretário'}
                    </p>
                  </div>
                  {currentAdminRole === 'ADMIN_GERAL' && adm.uid !== user.uid && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleAdminActive(adm)}
                        className={`min-h-[36px] px-3 py-1 rounded font-semibold cursor-pointer ${
                          adm.active
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : 'bg-zinc-100 text-zinc-600 border border-zinc-200'
                        }`}
                      >
                        {adm.active ? 'Ativo' : 'Suspenso'}
                      </button>
                      <button
                        type="button"
                        aria-label={`Remover ${adm.displayName}`}
                        onClick={() => removeAuthorizedAdmin(adm.id)}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* Modais da Secretaria */}
      {selectedFamily && user && (
        <FamilyReviewModal
          family={selectedFamily}
          familyMembers={membersByFamily.get(selectedFamily.id) || []}
          allFamilies={families}
          allMembers={members}
          legacyRegistrations={legacyRegistrations}
          adminUser={user}
          onClose={() => setSelectedFamilyId(null)}
          onActionSuccess={(msg) => showToast(msg)}
        />
      )}

      {selectedMember && user && (
        <MemberEditModal
          member={selectedMember}
          family={familiesById.get(selectedMember.familyId)}
          familyMembers={membersByFamily.get(selectedMember.familyId) || []}
          adminUser={user}
          onClose={() => setSelectedMemberId(null)}
          onOpenFamily={(famId) => {
            setSelectedMemberId(null);
            setSelectedFamilyId(famId);
          }}
          onActionSuccess={(msg) => showToast(msg)}
        />
      )}
    </main>
  );
}
