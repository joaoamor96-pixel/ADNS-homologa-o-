import { useEffect, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Copy,
  Database,
  ExternalLink,
  ShieldCheck,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { BOOTSTRAPPED_ADMIN_EMAIL, FIREBASE_PROJECT_INFO } from '../firebase';
import type {
  AdminRole,
  AdminUser,
  AuditAction,
  AuditLogEntry,
  AuthenticatedAdminProfile,
  ChurchSettings,
} from '../types/adns';
import { formatDateTimeBr } from '../utils/dateUtils';
import { formatAuditSummaryForDisplay } from '../utils/auditArchiveUtils';

interface SettingsPageProps {
  settings: ChurchSettings;
  currentAdmin: AuthenticatedAdminProfile;
  admins: AdminUser[];
  auditLogs: AuditLogEntry[];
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
}

export function SettingsPage({
  settings,
  currentAdmin,
  admins,
  auditLogs,
  onSaveSettings,
  onOpenPublicForm,
  onAddAdmin,
  onToggleAdminActive,
  onRemoveAdmin,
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
