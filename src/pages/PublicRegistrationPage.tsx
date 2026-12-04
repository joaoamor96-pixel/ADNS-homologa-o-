import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Plus,
  Send,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { AdnsEmblem } from '../components/AdnsEmblem';
import type {
  ChurchSettings,
  CongregationOption,
  MaritalStatus,
  RegistrationSubmission,
  SubmissionPersonInput,
  TitularGender,
} from '../types/adns';
import { getActiveCongregations } from '../utils/congregationUtils';
import { formatPhoneBr, normalizeDigits } from '../utils/dateUtils';

interface PublicRegistrationPageProps {
  settings: ChurchSettings;
  congregations: CongregationOption[];
  onSubmitRegistration: (
    payload: Omit<
      RegistrationSubmission,
      'id' | 'protocolId' | 'submittedAt' | 'status'
    >,
  ) => Promise<string>;
  onReturnToSecretariat: () => void;
}

const EMPTY_PERSON: SubmissionPersonInput = {
  fullName: '',
  birthDate: '',
  phone: '',
  congregation: '',
};

const MARITAL_OPTIONS: MaritalStatus[] = [
  'Solteiro(a)',
  'Casado(a)',
  'Viúvo(a)',
  'Divorciado(a)',
];

export function PublicRegistrationPage({
  settings,
  congregations,
  onSubmitRegistration,
  onReturnToSecretariat,
}: PublicRegistrationPageProps) {
  const activeCongregations = useMemo(
    () => getActiveCongregations(congregations),
    [congregations],
  );
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<TitularGender | ''>('');
  const [birthDate, setBirthDate] = useState('');
  const [phone, setPhone] = useState('');
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus>('Solteiro(a)');
  const [marriageDate, setMarriageDate] = useState('');
  const [congregation, setCongregation] = useState('');

  const [includeSpouse, setIncludeSpouse] = useState(false);
  const [spouse, setSpouse] = useState<SubmissionPersonInput>({ ...EMPTY_PERSON });

  const [children, setChildren] = useState<SubmissionPersonInput[]>([]);
  const [lgpdConsent, setLgpdConsent] = useState(false);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submittedProtocol, setSubmittedProtocol] = useState<string | null>(null);

  const handleAddChild = () => {
    if (children.length >= 10) return;
    setChildren((prev) => [...prev, { ...EMPTY_PERSON }]);
  };

  const handleRemoveChild = (index: number) => {
    setChildren((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleChildChange = (
    index: number,
    field: keyof SubmissionPersonInput,
    value: string,
  ) => {
    setChildren((prev) =>
      prev.map((child, idx) => (idx === index ? { ...child, [field]: value } : child)),
    );
  };

  const resetForm = () => {
    setFullName('');
    setGender('');
    setBirthDate('');
    setPhone('');
    setMaritalStatus('Solteiro(a)');
    setMarriageDate('');
    setCongregation('');
    setIncludeSpouse(false);
    setSpouse({ ...EMPTY_PERSON });
    setChildren([]);
    setLgpdConsent(false);
    setErrorMsg(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg(null);

    if (fullName.trim().length < 3) {
      setErrorMsg('Informe o nome completo do titular (mínimo 3 caracteres).');
      return;
    }
    if (!gender) {
      setErrorMsg('Selecione o sexo (Masculino ou Feminino) do titular.');
      return;
    }
    if (!birthDate) {
      setErrorMsg('Informe a data de nascimento do titular.');
      return;
    }
    if (normalizeDigits(phone).length < 10) {
      setErrorMsg('Informe um telefone ou WhatsApp válido com DDD.');
      return;
    }
    if (!congregation.trim()) {
      setErrorMsg('Selecione a congregação do responsável pelo cadastro.');
      return;
    }

    if (includeSpouse) {
      if (spouse.fullName.trim().length < 3) {
        setErrorMsg('Informe o nome completo do cônjuge (mínimo 3 caracteres).');
        return;
      }
      if (!spouse.birthDate) {
        setErrorMsg('Informe a data de nascimento do cônjuge.');
        return;
      }
    }

    for (let i = 0; i < children.length; i += 1) {
      if (children[i].fullName.trim().length < 3) {
        setErrorMsg(`Informe o nome completo do ${i + 1}º filho(a).`);
        return;
      }
      if (!children[i].birthDate) {
        setErrorMsg(`Informe a data de nascimento do ${i + 1}º filho(a).`);
        return;
      }
    }

    if (!lgpdConsent) {
      setErrorMsg('Confirme o consentimento LGPD antes de enviar o cadastro.');
      return;
    }

    setIsSubmitting(true);
    try {
      const protocolId = await onSubmitRegistration({
        congregation: congregation.trim() || undefined,
        primary: {
          fullName: fullName.trim(),
          gender,
          birthDate,
          phone: phone.trim(),
          maritalStatus,
          marriageDate:
            maritalStatus === 'Casado(a)' && marriageDate
              ? marriageDate
              : undefined,
        },
        spouse: includeSpouse
          ? {
              fullName: spouse.fullName.trim(),
              birthDate: spouse.birthDate,
              phone: spouse.phone.trim(),
              congregation: spouse.congregation?.trim() || undefined,
            }
          : undefined,
        children: children.map((c) => ({
          fullName: c.fullName.trim(),
          birthDate: c.birthDate,
          phone: c.phone.trim(),
          congregation: c.congregation?.trim() || undefined,
        })),
        lgpdConsent,
      });

      resetForm();
      setSubmittedProtocol(protocolId);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (err) {
      let msg =
        'Não foi possível enviar seu cadastro neste momento. Verifique sua conexão e tente novamente.';
      if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
        msg =
          'O envio foi bloqueado pelas regras do Firestore. Caso as regras de segurança ainda não tenham sido publicadas no projeto adns-homologacao, conclua a publicação antes de testar.';
      }
      setErrorMsg(msg);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0A0A0D] text-[#F5F5F7] flex flex-col">
      {/* Barra superior limpa */}
      <header className="border-b border-white/10 bg-[#111116]">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <AdnsEmblem size="sm" />
            <span className="font-display text-sm sm:text-base font-bold text-white whitespace-nowrap truncate">
              ADNTS – Cadastro de Membros
            </span>
          </div>

          <button
            type="button"
            onClick={onReturnToSecretariat}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-lg border border-white/15 hover:border-[#D4AF37]/60 text-xs font-semibold text-zinc-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#D4AF37]" />
            Painel da Secretaria
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-6">
        {/* Cabeçalho institucional */}
        <section className="bg-[#141419] border border-white/10 rounded-xl p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center gap-5">
          <AdnsEmblem size="lg" />
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-[#D4AF37]">
              {settings.churchName} · {settings.sectorName}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
              Formulário Oficial de Cadastro
            </h1>
            <p className="text-sm text-zinc-300 leading-relaxed">
              Preencha seus dados pessoais e inclua seu cônjuge e filhos no mesmo envio para
              conferência da Secretaria.
            </p>
          </div>
        </section>

        {submittedProtocol ? (
          <section className="bg-[#141419] border border-[#D4AF37]/40 rounded-xl p-6 sm:p-10 text-center space-y-5">
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-500/15 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl sm:text-2xl font-bold text-white">
                Cadastro enviado com sucesso
              </h2>
              <p className="text-sm text-zinc-300 max-w-lg mx-auto leading-relaxed">
                Sua solicitação foi encaminhada para a Secretaria com status{' '}
                <strong className="text-white">Pendente</strong> para conferência e aprovação.
              </p>
            </div>
            <p className="text-xs font-tabular text-[#D4AF37]">
              Protocolo: {submittedProtocol}
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => setSubmittedProtocol(null)}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#E0BE4C] text-[#0A0A0D] text-sm font-bold transition-colors cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                Fazer novo cadastro
              </button>
              <button
                type="button"
                onClick={onReturnToSecretariat}
                className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 rounded-lg border border-white/15 hover:border-white/35 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Conferir na Secretaria
              </button>
            </div>
          </section>
        ) : (
          <form
            onSubmit={handleSubmit}
            noValidate
            className="bg-[#141419] border border-white/10 rounded-xl p-5 sm:p-8 space-y-8"
          >
            {errorMsg && (
              <div
                role="alert"
                className="p-4 rounded-lg bg-[#B91C1C]/15 border border-[#B91C1C]/50 text-red-200 text-sm flex items-start gap-3"
              >
                <AlertCircle className="w-5 h-5 text-[#EF4444] shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* 01. Dados do Titular */}
            <fieldset className="space-y-5">
              <div className="border-b border-white/10 pb-3">
                <legend className="text-base sm:text-lg font-bold text-white">
                  01. Dados da Pessoa Principal
                </legend>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Campos marcados com * são obrigatórios.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                <div className="md:col-span-2">
                  <label
                    htmlFor="pub-name"
                    className="block text-sm font-medium text-zinc-200 mb-1.5"
                  >
                    Nome completo *
                  </label>
                  <input
                    id="pub-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Digite seu nome completo"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pub-gender"
                    className="block text-sm font-medium text-zinc-200 mb-1.5"
                  >
                    Sexo / Tratamento *
                  </label>
                  <select
                    id="pub-gender"
                    required
                    value={gender}
                    onChange={(e) => setGender(e.target.value as TitularGender | '')}
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                  >
                    <option value="">Selecione...</option>
                    <option value="MASCULINO">Masculino (Irmão)</option>
                    <option value="FEMININO">Feminino (Irmã)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pub-dob"
                    className="block text-sm font-medium text-zinc-200 mb-1.5"
                  >
                    Data de nascimento *
                  </label>
                  <input
                    id="pub-dob"
                    type="date"
                    required
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pub-phone"
                    className="block text-sm font-medium text-zinc-200 mb-1.5"
                  >
                    Telefone / WhatsApp *
                  </label>
                  <input
                    id="pub-phone"
                    type="tel"
                    inputMode="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(formatPhoneBr(e.target.value))}
                    placeholder="(12) 99999-9999"
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base font-tabular text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="pub-marital"
                    className="block text-sm font-medium text-zinc-200 mb-1.5"
                  >
                    Estado civil *
                  </label>
                  <select
                    id="pub-marital"
                    value={maritalStatus}
                    onChange={(e) => {
                      const next = e.target.value as MaritalStatus;
                      setMaritalStatus(next);
                      if (next !== 'Casado(a)') {
                        setMarriageDate('');
                        setIncludeSpouse(false);
                      }
                    }}
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                  >
                    {MARITAL_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="pub-congregation"
                    className="block text-sm font-medium text-zinc-200 mb-1.5"
                  >
                    Congregação *
                  </label>
                  <select
                    id="pub-congregation"
                    required
                    value={congregation}
                    onChange={(e) => setCongregation(e.target.value)}
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                  >
                    <option value="">Selecione a congregação...</option>
                    {activeCongregations.map((opt) => (
                      <option key={opt.id} value={opt.name}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                  <p className="text-[11px] text-zinc-400 mt-1">
                    Selecione sua congregação na lista. Cada familiar poderá escolher a própria congregação separadamente.
                  </p>
                </div>

                {maritalStatus === 'Casado(a)' && (
                  <div className="md:col-span-2">
                    <label
                      htmlFor="pub-marriage-date"
                      className="block text-sm font-medium text-zinc-200 mb-1.5"
                    >
                      Data do casamento (opcional)
                    </label>
                    <input
                      id="pub-marriage-date"
                      type="date"
                      value={marriageDate}
                      onChange={(e) => setMarriageDate(e.target.value)}
                      className="w-full sm:w-1/2 min-h-[48px] px-3.5 py-2.5 text-base font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                )}
              </div>
            </fieldset>

            {/* 02. Cônjuge */}
            {maritalStatus === 'Casado(a)' && (
              <fieldset className="space-y-4">
                <div className="border-b border-white/10 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <legend className="text-base sm:text-lg font-bold text-white">
                      02. Cônjuge
                    </legend>
                    <p className="text-xs text-zinc-400 mt-0.5">
                      Opcional: marque abaixo para cadastrar seu cônjuge junto.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIncludeSpouse((p) => !p)}
                    className={`min-h-[40px] px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                      includeSpouse
                        ? 'bg-[#B91C1C] text-white'
                        : 'border border-white/15 text-zinc-200 hover:border-[#D4AF37]/60'
                    }`}
                  >
                    {includeSpouse ? 'Remover cônjuge' : 'Cadastrar cônjuge'}
                  </button>
                </div>

                {includeSpouse && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="md:col-span-2">
                      <label
                        htmlFor="spouse-name"
                        className="block text-sm font-medium text-zinc-200 mb-1.5"
                      >
                        Nome completo do cônjuge *
                      </label>
                      <input
                        id="spouse-name"
                        type="text"
                        value={spouse.fullName}
                        onChange={(e) =>
                          setSpouse((p) => ({ ...p, fullName: e.target.value }))
                        }
                        placeholder="Nome completo do esposo(a)"
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="spouse-dob"
                        className="block text-sm font-medium text-zinc-200 mb-1.5"
                      >
                        Data de nascimento *
                      </label>
                      <input
                        id="spouse-dob"
                        type="date"
                        value={spouse.birthDate}
                        onChange={(e) =>
                          setSpouse((p) => ({ ...p, birthDate: e.target.value }))
                        }
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base font-tabular text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="spouse-phone"
                        className="block text-sm font-medium text-zinc-200 mb-1.5"
                      >
                        Telefone / WhatsApp
                      </label>
                      <input
                        id="spouse-phone"
                        type="tel"
                        inputMode="tel"
                        value={spouse.phone}
                        onChange={(e) =>
                          setSpouse((p) => ({
                            ...p,
                            phone: formatPhoneBr(e.target.value),
                          }))
                        }
                        placeholder="(12) 99999-9999"
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base font-tabular text-white placeholder:text-zinc-500 bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label
                        htmlFor="spouse-congregation"
                        className="block text-sm font-medium text-zinc-200 mb-1.5"
                      >
                        Congregação do cônjuge (opcional)
                      </label>
                      <select
                        id="spouse-congregation"
                        value={spouse.congregation ?? ''}
                        onChange={(e) =>
                          setSpouse((p) => ({
                            ...p,
                            congregation: e.target.value,
                          }))
                        }
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base text-white bg-[#0A0A0D] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                      >
                        <option value="">Não informada / Selecione a congregação...</option>
                        {activeCongregations.map((opt) => (
                          <option key={opt.id} value={opt.name}>
                            {opt.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </fieldset>
            )}

            {/* 03. Filhos */}
            <fieldset className="space-y-4">
              <div className="border-b border-white/10 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <legend className="text-base sm:text-lg font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#D4AF37]" />
                    <span>
                      {maritalStatus === 'Casado(a)' ? '03.' : '02.'} Filhos ({children.length})
                    </span>
                  </legend>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Adicione quantos filhos desejar cadastrar junto com a família.
                  </p>
                </div>

                {children.length < 10 && (
                  <button
                    type="button"
                    onClick={handleAddChild}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 py-2 rounded-lg border border-[#D4AF37]/50 text-[#D4AF37] hover:bg-[#D4AF37]/10 text-xs font-semibold transition-colors whitespace-nowrap self-start cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Adicionar filho
                  </button>
                )}
              </div>

              {children.length > 0 && (
                <div className="divide-y divide-white/10 border border-white/10 rounded-xl overflow-hidden">
                  {children.map((child, idx) => (
                    <div key={idx} className="p-4 sm:p-5 bg-[#0A0A0D] space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[#D4AF37]">
                          {idx + 1}º Filho(a)
                        </span>
                        <button
                          type="button"
                          onClick={() => handleRemoveChild(idx)}
                          className="inline-flex items-center gap-1 min-h-[38px] px-2.5 text-xs font-semibold text-[#F87171] hover:bg-[#B91C1C]/15 rounded-md cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Remover
                        </button>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="md:col-span-2">
                          <label
                            htmlFor={`child-name-${idx}`}
                            className="block text-xs font-medium text-zinc-300 mb-1"
                          >
                            Nome completo *
                          </label>
                          <input
                            id={`child-name-${idx}`}
                            type="text"
                            value={child.fullName}
                            onChange={(e) =>
                              handleChildChange(idx, 'fullName', e.target.value)
                            }
                            placeholder="Nome completo do filho(a)"
                            className="w-full min-h-[46px] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 bg-[#141419] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`child-dob-${idx}`}
                            className="block text-xs font-medium text-zinc-300 mb-1"
                          >
                            Data de nascimento *
                          </label>
                          <input
                            id={`child-dob-${idx}`}
                            type="date"
                            value={child.birthDate}
                            onChange={(e) =>
                              handleChildChange(idx, 'birthDate', e.target.value)
                            }
                            className="w-full min-h-[46px] px-3.5 py-2 text-sm font-tabular text-white bg-[#141419] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                        <div>
                          <label
                            htmlFor={`child-phone-${idx}`}
                            className="block text-xs font-medium text-zinc-300 mb-1"
                          >
                            WhatsApp (opcional)
                          </label>
                          <input
                            id={`child-phone-${idx}`}
                            type="tel"
                            inputMode="tel"
                            value={child.phone}
                            onChange={(e) =>
                              handleChildChange(
                                idx,
                                'phone',
                                formatPhoneBr(e.target.value),
                              )
                            }
                            placeholder="(12) 99999-9999"
                            className="w-full min-h-[46px] px-3.5 py-2 text-sm font-tabular text-white placeholder:text-zinc-500 bg-[#141419] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <label
                            htmlFor={`child-congregation-${idx}`}
                            className="block text-xs font-medium text-zinc-300 mb-1"
                          >
                            Congregação do filho(a) (opcional)
                          </label>
                          <select
                            id={`child-congregation-${idx}`}
                            value={child.congregation ?? ''}
                            onChange={(e) =>
                              handleChildChange(idx, 'congregation', e.target.value)
                            }
                            className="w-full min-h-[46px] px-3.5 py-2 text-sm text-white bg-[#141419] border border-white/15 rounded-lg focus:outline-none focus:border-[#D4AF37]"
                          >
                            <option value="">Não informada / Selecione a congregação...</option>
                            {activeCongregations.map((opt) => (
                              <option key={opt.id} value={opt.name}>
                                {opt.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </fieldset>

            {/* Consentimento LGPD */}
            <div className="p-4 sm:p-5 rounded-xl bg-[#0A0A0D] border border-white/10">
              <label
                htmlFor="pub-lgpd"
                className="flex items-start gap-3 cursor-pointer select-none min-h-[44px]"
              >
                <input
                  id="pub-lgpd"
                  type="checkbox"
                  checked={lgpdConsent}
                  onChange={(e) => setLgpdConsent(e.target.checked)}
                  className="mt-1 h-5 w-5 rounded border-white/30 bg-[#141419] text-[#B91C1C] focus:ring-[#D4AF37] shrink-0 cursor-pointer"
                />
                <span className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
                  Autorizo o uso dos dados informados exclusivamente pela secretaria da{' '}
                  {settings.churchName} ({settings.sectorName}) para fins de cadastro e
                  acompanhamento pastoral, em conformidade com a LGPD (Lei nº 13.709/2018).
                </span>
              </label>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-1">
              <p className="text-xs text-zinc-400">
                Após o envio, os dados passam por validação da Secretaria.
              </p>
              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-7 py-3 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white text-sm font-bold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
                {isSubmitting ? 'Enviando...' : 'Enviar Cadastro'}
              </button>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
