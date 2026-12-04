import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Building2,
  Check,
  Clock,
  Copy,
  Database,
  Edit3,
  ExternalLink,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL, FIREBASE_PROJECT_INFO } from '../firebase';
import type {
  AdminRole,
  AdminUser,
  AuditAction,
  AuditLogEntry,
  AuthenticatedAdminProfile,
  ChurchSettings,
  CongregationOption,
  MemberRecord,
} from '../types/adns';
import { formatDateTimeBr } from '../utils/dateUtils';
import { formatAuditSummaryForDisplay } from '../utils/auditArchiveUtils';
import {
  getCongregationKey,
  sortCongregationOptions,
} from '../utils/congregationUtils';

interface SettingsPageProps {
  settings: ChurchSettings;
  currentAdmin: AuthenticatedAdminProfile;
  admins: AdminUser[];
  auditLogs: AuditLogEntry[];
  congregations: CongregationOption[];
  congregationsFirestoreAvailable: boolean;
  members: MemberRecord[];
  onSaveSettings: (next: ChurchSettings) => Promise<void>;
  onOpenPublicForm: () => void;
  onAddAdmin: (payload: {
    uid: string;
    email: string;
    displayName: string;
    role: AdminRole;
  }) => Promise<void>;
  onToggleAdminActive: (target: AdminUser, nextActive: boolean) => Promise<void>;
  onRemoveAdmin: (uid: string) => Promise<void>;
  onAddCongregation: (name: string) => Promise<void>;
  onUpdateCongregationName: (
    target: CongregationOption,
    nextName: string,
  ) => Promise<void>;
  onToggleCongregationActive: (
    target: CongregationOption,
    nextActive: boolean,
  ) => Promise<void>;
}

export function SettingsPage({
  settings,
  currentAdmin,
  admins,
  auditLogs,
  congregations,
  congregationsFirestoreAvailable,
  members,
  onSaveSettings,
  onOpenPublicForm,
  onAddAdmin,
  onToggleAdminActive,
  onRemoveAdmin,
  onAddCongregation,
  onUpdateCongregationName,
  onToggleCongregationActive,
}: SettingsPageProps) {
  const [churchName, setChurchName] = useState(settings.churchName);
  const [sectorName, setSectorName] = useState(settings.sectorName);
  const [savingSettings, setSavingSettings] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [newUid, setNewUid] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<AdminRole>('SECRETARIO');
  const [adminBusy, setAdminBusy] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  const [newCongregationName, setNewCongregationName] = useState('');
  const [editingCongregationId, setEditingCongregationId] = useState<string | null>(null);
  const [editingCongregationName, setEditingCongregationName] = useState('');
  const [congregationBusy, setCongregationBusy] = useState(false);
  const [congregationError, setCongregationError] = useState<string | null>(null);

  const sortedCongregations = useMemo(
    () => sortCongregationOptions(congregations),
    [congregations],
  );

  const memberCountByCongregation = useMemo(() => {
    const map = new Map<string, number>();
    for (const member of members) {
      const key = getCongregationKey(member.congregation);
      if (!key) continue;
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return map;
  }, [members]);

  useEffect(() => {
    setChurchName(settings.churchName);
    setSectorName(settings.sectorName);
  }, [settings.churchName, settings.sectorName]);

  const publicLink = `${window.location.origin}/#${settings.publicFormHash}`;
  const isAdminGeral = currentAdmin.role === 'ADMIN_GERAL';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(publicLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard indisponível no contexto
    }
  };

  const handleSaveIdentity = async (e: FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    setSettingsError(null);
    setSavingSettings(true);
    try {
      await onSaveSettings({
        ...settings,
        churchName: churchName.trim() || settings.churchName,
        sectorName: sectorName.trim() || settings.sectorName,
      });
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 2500);
    } catch {
      setSettingsError('Não foi possível salvar a identificação no Firestore.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleCreateAdmin = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdminGeral || adminBusy) return;
    setAdminError(null);

    if (newUid.trim().length < 3) {
      setAdminError('Informe o UID válido do usuário no Firebase Auth.');
      return;
    }
    if (!newEmail.includes('@')) {
      setAdminError('Informe o e-mail Google do administrador.');
      return;
    }
    if (newName.trim().length < 2) {
      setAdminError('Informe o nome de identificação.');
      return;
    }

    setAdminBusy(true);
    try {
      await onAddAdmin({
        uid: newUid.trim(),
        email: newEmail.trim(),
        displayName: newName.trim(),
        role: newRole,
      });
      setNewUid('');
      setNewEmail('');
      setNewName('');
      setNewRole('SECRETARIO');
    } catch {
      setAdminError('Não foi possível cadastrar o administrador.');
    } finally {
      setAdminBusy(false);
    }
  };

  const handleCreateCongregation = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdminGeral || congregationBusy) return;
    setCongregationError(null);
    setCongregationBusy(true);
    try {
      await onAddCongregation(newCongregationName);
      setNewCongregationName('');
    } catch (err) {
      setCongregationError(
        err instanceof Error
          ? err.message
          : 'Não foi possível adicionar a congregação.',
      );
    } finally {
      setCongregationBusy(false);
    }
  };

  const handleSaveCongregationEdit = async (target: CongregationOption) => {
    if (!isAdminGeral || congregationBusy) return;
    setCongregationError(null);
    setCongregationBusy(true);
    try {
      await onUpdateCongregationName(target, editingCongregationName);
      setEditingCongregationId(null);
      setEditingCongregationName('');
    } catch (err) {
      setCongregationError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar o nome da congregação.',
      );
    } finally {
      setCongregationBusy(false);
    }
  };

  const handleToggleCongregation = async (
    target: CongregationOption,
    nextActive: boolean,
  ) => {
    if (!isAdminGeral || congregationBusy) return;
    setCongregationError(null);
    setCongregationBusy(true);
    try {
      await onToggleCongregationActive(target, nextActive);
    } catch (err) {
      setCongregationError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar o status da congregação.',
      );
    } finally {
      setCongregationBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#D4AF37]">
          Secretaria · Preferências, Firebase e Permissões
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Configurações
        </h1>
        <p className="text-sm text-zinc-400">
          Gerencie o link permanente do formulário público, a identificação institucional e os
          administradores autorizados no ambiente de homologação.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Link Permanente do Formulário Público */}
        <section className="bg-[#141419] border border-white/10 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white">
              Link permanente de Cadastro Público
            </h2>
            <p className="text-xs text-zinc-400 leading-relaxed">
              Compartilhe este endereço com os membros da igreja. Ele permanece acessível sem login e
              envia novos cadastros diretamente ao Firestore como pendentes.
            </p>
          </div>

          <div className="p-3.5 rounded-lg bg-[#0A0A0D] border border-white/10 font-tabular text-xs text-[#D4AF37] break-all">
            {publicLink}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] text-[#0A0A0D] text-xs font-bold transition-colors whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              {copied ? 'Link copiado!' : 'Copiar link'}
            </button>

            <button
              type="button"
              onClick={onOpenPublicForm}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 py-2 rounded-lg border border-white/15 hover:border-white/35 text-white text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <ExternalLink className="w-4 h-4 text-[#D4AF37]" />
              Visualizar formulário
            </button>
          </div>
        </section>

        {/* Integração Firebase de Homologação */}
        <section className="bg-[#141419] border border-white/10 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <Database className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                Integração Firebase (Homologação)
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Conectado exclusivamente ao projeto Firebase de homologação no plano gratuito Spark.
              </p>
            </div>
          </div>

          <dl className="divide-y divide-white/10 border border-white/10 rounded-lg text-xs">
            <div className="px-4 py-3 flex items-center justify-between gap-2 bg-[#0A0A0D]">
              <dt className="text-zinc-400">Project ID</dt>
              <dd className="font-tabular font-semibold text-[#D4AF37]">
                {FIREBASE_PROJECT_INFO.projectId}
              </dd>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-2 bg-[#0A0A0D]">
              <dt className="text-zinc-400">Firestore Database ID</dt>
              <dd className="font-tabular text-zinc-200 truncate max-w-[220px]">
                {FIREBASE_PROJECT_INFO.firestoreDatabaseId}
              </dd>
            </div>
            <div className="px-4 py-3 flex items-center justify-between gap-2 bg-[#0A0A0D]">
              <dt className="text-zinc-400">Sessão Administrativa</dt>
              <dd className="font-medium text-emerald-400 truncate max-w-[220px]">
                {currentAdmin.email}
              </dd>
            </div>
          </dl>
        </section>

        {/* Dados Institucionais */}
        <section className="bg-[#141419] border border-white/10 rounded-xl p-5 sm:p-6 space-y-4">
          <h2 className="text-base font-bold text-white">
            Identificação Institucional
          </h2>

          <form onSubmit={(e) => void handleSaveIdentity(e)} className="space-y-4">
            <div>
              <label
                htmlFor="settings-church"
                className="block text-xs font-semibold text-zinc-300 mb-1.5"
              >
                Nome da Igreja
              </label>
              <input
                id="settings-church"
                type="text"
                value={churchName}
                onChange={(e) => setChurchName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            <div>
              <label
                htmlFor="settings-sector"
                className="block text-xs font-semibold text-zinc-300 mb-1.5"
              >
                Setor
              </label>
              <input
                id="settings-sector"
                type="text"
                value={sectorName}
                onChange={(e) => setSectorName(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 text-sm text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
              />
            </div>

            {settingsError && (
              <p className="text-xs text-[#F87171]">{settingsError}</p>
            )}

            <div className="flex items-center gap-3">
              <button
                type="submit"
                disabled={savingSettings}
                className="min-h-[42px] px-5 py-2 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-50 text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {savingSettings ? 'Salvando...' : 'Salvar identificação'}
              </button>
              {savedNotice && (
                <span className="text-xs text-emerald-400">
                  Alterações gravadas no Firestore.
                </span>
              )}
            </div>
          </form>
        </section>

        {/* Administradores Autorizados */}
        <section className="bg-[#141419] border border-white/10 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="flex items-start gap-3">
            <ShieldCheck className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                Administradores Autorizados
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Somente contas listadas aqui ou o administrador principal (
                <span className="text-zinc-200">{BOOTSTRAPPED_ADMIN_EMAIL}</span>) acessam os
                dados da Secretaria.
              </p>
            </div>
          </div>

          <ul className="divide-y divide-white/10 border border-white/10 rounded-lg overflow-hidden text-xs">
            <li className="px-4 py-3 bg-[#0A0A0D] flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-white truncate">
                  Administrador Principal (Bootstrap)
                </p>
                <p className="text-zinc-400 truncate">{BOOTSTRAPPED_ADMIN_EMAIL}</p>
              </div>
              <span className="text-[#D4AF37] font-semibold shrink-0">ADMIN_GERAL</span>
            </li>

            {admins.map((adm) => (
              <li
                key={adm.uid}
                className="px-4 py-3 bg-[#0A0A0D] flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-white truncate">
                    {adm.displayName}
                  </p>
                  <p className="text-zinc-400 truncate">
                    {adm.email} · {adm.role}
                  </p>
                </div>

                {isAdminGeral && adm.uid !== currentAdmin.uid && (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void onToggleAdminActive(adm, !adm.active)}
                      className={`min-h-[34px] px-2.5 rounded border text-xs font-semibold cursor-pointer ${
                        adm.active
                          ? 'border-emerald-500/40 text-emerald-400'
                          : 'border-white/15 text-zinc-400'
                      }`}
                    >
                      {adm.active ? 'Ativo' : 'Inativo'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onRemoveAdmin(adm.uid)}
                      aria-label={`Remover ${adm.displayName}`}
                      className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded border border-[#B91C1C]/40 text-[#F87171] hover:bg-[#B91C1C]/15 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>

          {isAdminGeral && (
            <form
              onSubmit={(e) => void handleCreateAdmin(e)}
              className="pt-3 border-t border-white/10 space-y-3"
            >
              <p className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <UserPlus className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Autorizar novo membro da Secretaria</span>
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newUid}
                  onChange={(e) => setNewUid(e.target.value)}
                  placeholder="UID do Firebase Auth"
                  className="w-full min-h-[40px] px-3 text-xs text-white font-tabular bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                />
                <input
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="E-mail Google"
                  className="w-full min-h-[40px] px-3 text-xs text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                />
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="Nome completo"
                  className="w-full min-h-[40px] px-3 text-xs text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as AdminRole)}
                  className="w-full min-h-[40px] px-3 text-xs text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                >
                  <option value="SECRETARIO">Secretário(a)</option>
                  <option value="ADMIN_GERAL">Administrador Geral</option>
                </select>
              </div>

              {adminError && (
                <p className="text-xs text-[#F87171]">{adminError}</p>
              )}

              <button
                type="submit"
                disabled={adminBusy}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs font-bold transition-colors cursor-pointer"
              >
                {adminBusy ? 'Salvando...' : 'Autorizar usuário'}
              </button>
            </form>
          )}
        </section>
      </div>

      {/* Congregações do Setor */}
      <section className="bg-[#141419] border border-white/10 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <Building2 className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                Congregações do Setor (Lista de Seleção)
              </h2>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Define as opções exibidas no cadastro público e na edição de membros. Congregações
                desativadas deixam de aparecer para novos envios, mas continuam preservadas nos
                cadastros antigos, filtros e relatórios.
              </p>
            </div>
          </div>
          <span className="text-xs font-tabular text-zinc-400 shrink-0">
            {sortedCongregations.filter((c) => c.active).length} ativas ·{' '}
            {sortedCongregations.length} total
          </span>
        </div>

        {!congregationsFirestoreAvailable && (
          <div className="p-3.5 rounded-lg bg-[#D4AF37]/10 border border-[#D4AF37]/35 text-xs text-zinc-200 leading-relaxed">
            Operando com o catálogo padrão inicial (SEDE ADNTS, LARANJAL, BAIRRO ALTO). Para que
            alterações feitas aqui sejam gravadas diretamente no Firestore sem alterar código, será
            necessário autorizar e publicar a regra da coleção{' '}
            <span className="font-semibold text-[#D4AF37]">congregations</span> em{' '}
            <span className="font-tabular">firestore.rules</span>.
          </div>
        )}

        <ul className="divide-y divide-white/10 border border-white/10 rounded-lg overflow-hidden text-xs">
          {sortedCongregations.map((cong) => {
            const count =
              memberCountByCongregation.get(getCongregationKey(cong.name)) ?? 0;
            const isEditingThis = editingCongregationId === cong.id;

            return (
              <li
                key={cong.id}
                className="px-4 py-3 bg-[#0A0A0D] flex flex-wrap items-center justify-between gap-3"
              >
                {isEditingThis ? (
                  <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
                    <input
                      type="text"
                      maxLength={120}
                      value={editingCongregationName}
                      onChange={(e) => setEditingCongregationName(e.target.value)}
                      className="flex-1 min-w-[180px] min-h-[38px] px-3 text-xs sm:text-sm text-white bg-[#141419] border border-[#D4AF37]/60 rounded-lg focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={congregationBusy}
                      onClick={() => void handleSaveCongregationEdit(cong)}
                      className="min-h-[36px] px-3 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs font-bold cursor-pointer"
                    >
                      Salvar
                    </button>
                    <button
                      type="button"
                      disabled={congregationBusy}
                      onClick={() => {
                        setEditingCongregationId(null);
                        setEditingCongregationName('');
                      }}
                      aria-label="Cancelar edição de congregação"
                      className="min-h-[36px] px-2.5 rounded-lg border border-white/15 text-zinc-300 hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                          {cong.name}
                        </span>
                        <span
                          className={`text-[11px] font-semibold ${
                            cong.active ? 'text-emerald-400' : 'text-zinc-500'
                          }`}
                        >
                          {cong.active ? 'Ativa' : 'Desativada'}
                        </span>
                      </div>
                      <p className="text-zinc-400 font-tabular">
                        {count} {count === 1 ? 'membro ativo vinculado' : 'membros ativos vinculados'}
                      </p>
                    </div>

                    {isAdminGeral && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={congregationBusy}
                          onClick={() => {
                            setCongregationError(null);
                            setEditingCongregationId(cong.id);
                            setEditingCongregationName(cong.name);
                          }}
                          className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-zinc-200 hover:text-white cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5 text-[#D4AF37]" />
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={congregationBusy}
                          onClick={() =>
                            void handleToggleCongregation(cong, !cong.active)
                          }
                          className={`min-h-[34px] px-2.5 rounded border text-xs font-semibold cursor-pointer ${
                            cong.active
                              ? 'border-[#B91C1C]/45 text-[#F87171] hover:bg-[#B91C1C]/15'
                              : 'border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10'
                          }`}
                        >
                          {cong.active ? 'Desativar' : 'Reativar'}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>

        {congregationError && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-xs text-red-200 leading-relaxed"
          >
            {congregationError}
          </div>
        )}

        {isAdminGeral ? (
          <form
            onSubmit={(e) => void handleCreateCongregation(e)}
            className="pt-2 flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              maxLength={120}
              value={newCongregationName}
              onChange={(e) => setNewCongregationName(e.target.value)}
              placeholder="Nome da nova congregação (ex.: POUSO ALTO)"
              className="flex-1 min-h-[42px] px-3.5 text-xs sm:text-sm text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="submit"
              disabled={congregationBusy || newCongregationName.trim().length < 2}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] disabled:opacity-50 text-[#0A0A0D] text-xs font-bold whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              {congregationBusy ? 'Salvando...' : 'Adicionar congregação'}
            </button>
          </form>
        ) : (
          <p className="text-xs text-zinc-500">
            Somente o Administrador Geral pode adicionar, editar ou desativar congregações.
          </p>
        )}
      </section>

      {/* Histórico de Auditoria */}
      <section className="bg-[#141419] border border-white/10 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <Clock className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-white">
                Histórico de Auditoria
              </h2>
              <p className="text-xs text-zinc-400">
                Registro imutável de aprovações, rejeições, edições e exclusões realizadas na
                Secretaria.
              </p>
            </div>
          </div>
          <span className="text-xs font-tabular text-zinc-400 shrink-0">
            {auditLogs.length} registros
          </span>
        </div>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-zinc-400">
            Nenhuma operação auditada registrada até o momento.
          </p>
        ) : (
          <ul className="divide-y divide-white/10 border border-white/10 rounded-lg overflow-hidden">
            {auditLogs.slice(0, 30).map((entry) => {
              const actionLabels: Record<AuditAction, { label: string; tone: string }> = {
                APROVACAO: { label: 'Aprovação', tone: 'text-emerald-400' },
                REJEICAO: { label: 'Rejeição', tone: 'text-[#F87171]' },
                EDICAO: { label: 'Edição', tone: 'text-[#D4AF37]' },
                EXCLUSAO_CADASTRO: {
                  label: 'Exclusão de cadastro',
                  tone: 'text-[#F87171]',
                },
                EXCLUSAO_MEMBRO: {
                  label: 'Exclusão de membro',
                  tone: 'text-[#F87171]',
                },
                EXCLUSAO_FAMILIA: {
                  label: 'Exclusão de família',
                  tone: 'text-[#F87171]',
                },
              };
              const meta = actionLabels[entry.action];
              return (
                <li
                  key={entry.id}
                  className="px-4 py-3 bg-[#0A0A0D] space-y-1 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className={`font-semibold ${meta.tone}`}>
                      {meta.label} · {entry.targetLabel}
                    </span>
                    <span className="font-tabular text-zinc-500">
                      {formatDateTimeBr(entry.createdAt)}
                    </span>
                  </div>
                  <p className="text-zinc-300 leading-relaxed">
                    {formatAuditSummaryForDisplay(entry.summary)}
                  </p>
                  <p className="text-zinc-500">
                    Responsável: {entry.actorEmail} ({entry.actorRole})
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
