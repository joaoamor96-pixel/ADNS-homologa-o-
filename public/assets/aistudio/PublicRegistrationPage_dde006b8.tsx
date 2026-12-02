import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  FileCheck2,
  Loader2,
  Plus,
  Send,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import {
  CHURCH_OFFICIAL_NAME,
  FIELD_LIMITS,
  LGPD_CONSENT_TEXT,
  MARITAL_STATUS_OPTIONS,
  MAX_CHILDREN_PER_SUBMISSION,
  PUBLIC_CONFIRMATION_MESSAGE,
} from '../constants/churchData';
import { submitFamilyOrIndividualRegistration } from '../services/memberService';
import type { ChurchBranding, MaritalStatus, PublicPersonPayload } from '../types/church';
import {
  buildNormalizedNameDob,
  formatPhoneBrazil,
  normalizePhoneDigits,
} from '../utils/formatters';

interface PublicRegistrationPageProps {
  branding: ChurchBranding;
}

const EMPTY_PERSON: PublicPersonPayload = {
  fullName: '',
  birthDate: '',
  phone: '',
};

export function PublicRegistrationPage({ branding }: PublicRegistrationPageProps) {
  const [responsible, setResponsible] = useState<PublicPersonPayload>({ ...EMPTY_PERSON });
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus | ''>('');
  const [marriageDate, setMarriageDate] = useState<string>('');
  const [includeFamily, setIncludeFamily] = useState<boolean>(false);
  const [spouse, setSpouse] = useState<PublicPersonPayload>({ ...EMPTY_PERSON });
  const [children, setChildren] = useState<PublicPersonPayload[]>([]);
  const [lgpdConsent, setLgpdConsent] = useState<boolean>(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<{
    familyId: string;
    memberCount: number;
  } | null>(null);

  const handleSelectMaritalStatus = (status: MaritalStatus) => {
    setMaritalStatus(status);
    if (status === 'Solteiro(a)') {
      setMarriageDate('');
    }
    setErrorMsg(null);
  };

  const handleToggleFamily = (choice: boolean) => {
    setIncludeFamily(choice);
    setErrorMsg(null);
  };

  const handleAddChild = () => {
    if (children.length >= MAX_CHILDREN_PER_SUBMISSION) return;
    setChildren((prev) => [...prev, { ...EMPTY_PERSON }]);
    setErrorMsg(null);
  };

  const handleRemoveChild = (index: number) => {
    setChildren((prev) => prev.filter((_, idx) => idx !== index));
    setErrorMsg(null);
  };

  const handleChildChange = (
    index: number,
    field: keyof PublicPersonPayload,
    value: string,
  ) => {
    setChildren((prev) =>
      prev.map((child, idx) => (idx === index ? { ...child, [field]: value } : child)),
    );
    if (errorMsg) setErrorMsg(null);
  };

  const validateForm = (): string | null => {
    if (responsible.fullName.trim().length < FIELD_LIMITS.fullName.min) {
      return 'Informe seu nome completo (mínimo de 3 caracteres).';
    }
    if (!responsible.birthDate) {
      return 'Informe sua data de nascimento.';
    }
    if (normalizePhoneDigits(responsible.phone).length < 10) {
      return 'Informe seu telefone ou WhatsApp válido com DDD.';
    }
    if (maritalStatus !== 'Solteiro(a)' && maritalStatus !== 'Casado(a)') {
      return 'Selecione seu estado civil (Solteiro(a) ou Casado(a)).';
    }

    if (includeFamily) {
      const isMarried = maritalStatus === 'Casado(a)';
      const hasAnySpouseData =
        isMarried &&
        (spouse.fullName.trim().length > 0 ||
          spouse.birthDate.length > 0 ||
          normalizePhoneDigits(spouse.phone).length > 0);

      if (!isMarried && children.length === 0) {
        return 'Ao optar por cadastrar sua família, adicione ao menos um filho(a).';
      }

      if (isMarried && !hasAnySpouseData && children.length === 0) {
        return 'Ao optar por cadastrar a família, informe os dados do cônjuge ou adicione ao menos um filho.';
      }

      if (hasAnySpouseData) {
        if (spouse.fullName.trim().length < FIELD_LIMITS.fullName.min) {
          return 'Informe o nome completo do cônjuge (mínimo de 3 caracteres).';
        }
        if (!spouse.birthDate) {
          return 'Informe a data de nascimento do cônjuge.';
        }
        if (normalizePhoneDigits(spouse.phone).length < 10) {
          return 'Informe o telefone/WhatsApp válido com DDD do cônjuge.';
        }
        if (
          buildNormalizedNameDob(spouse.fullName, spouse.birthDate) ===
          buildNormalizedNameDob(responsible.fullName, responsible.birthDate)
        ) {
          return 'Os dados do cônjuge não podem ser idênticos aos seus próprios dados.';
        }
      }

      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (child.fullName.trim().length < FIELD_LIMITS.fullName.min) {
          return `Informe o nome completo do ${i + 1}º filho(a) (mínimo de 3 caracteres).`;
        }
        if (!child.birthDate) {
          return `Informe a data de nascimento do ${i + 1}º filho(a).`;
        }
        const childPhoneDigits = normalizePhoneDigits(child.phone);
        if (childPhoneDigits.length > 0 && childPhoneDigits.length < 10) {
          return `Se informar WhatsApp para o ${i + 1}º filho(a), digite com DDD válido.`;
        }
      }
    }

    if (!lgpdConsent) {
      return 'É necessário concordar com o termo da LGPD para enviar o cadastro.';
    }

    return null;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateForm();
    if (validationError || (maritalStatus !== 'Solteiro(a)' && maritalStatus !== 'Casado(a)')) {
      setErrorMsg(validationError || 'Selecione seu estado civil.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);

    const isMarried = maritalStatus === 'Casado(a)';
    const hasSpouse =
      includeFamily && isMarried && spouse.fullName.trim().length >= FIELD_LIMITS.fullName.min;

    try {
      const result = await submitFamilyOrIndividualRegistration({
        responsible: {
          ...responsible,
          maritalStatus,
          marriageDate: isMarried ? marriageDate : '',
        },
        includeFamily,
        spouse: hasSpouse ? spouse : undefined,
        children: includeFamily ? children : [],
        lgpdConsent,
      });

      setSubmittedInfo(result);
      setResponsible({ ...EMPTY_PERSON });
      setMaritalStatus('');
      setMarriageDate('');
      setIncludeFamily(false);
      setSpouse({ ...EMPTY_PERSON });
      setChildren([]);
      setLgpdConsent(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setErrorMsg(
        'Não foi possível enviar o cadastro neste momento. Verifique sua conexão e tente novamente.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10">
      {/* Cabeçalho institucional oficial */}
      <section className="bg-[#16161B] border border-white/10 rounded-xl p-6 sm:p-8 mb-6 sm:mb-8">
        <div className="flex flex-col sm:flex-row sm:items-center gap-5">
          <BrandLogo logoDataUrl={branding.logoDataUrl} size="lg" />
          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-wide text-[#C8A24A]">
              {branding.churchName || CHURCH_OFFICIAL_NAME}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight text-balance">
              Cadastro de Membros e Famílias
            </h1>
            <p className="text-sm sm:text-base text-zinc-300 max-w-2xl leading-relaxed">
              Preencha seus dados individuais e, se desejar, cadastre seu cônjuge e filhos no
              mesmo envio. Acesso direto pelo navegador, sem precisar instalar aplicativo.
            </p>
          </div>
        </div>
      </section>

      {submittedInfo ? (
        <section
          aria-live="polite"
          className="bg-white text-zinc-900 rounded-xl border border-zinc-200 p-6 sm:p-10 text-center"
        >
          <div className="mx-auto mb-5 w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-zinc-950 mb-3 text-balance">
            {PUBLIC_CONFIRMATION_MESSAGE}
          </h2>
          <p className="text-sm sm:text-base text-zinc-600 max-w-xl mx-auto leading-relaxed mb-6">
            Foram registrados{' '}
            <strong className="font-mono-tabular text-zinc-950">
              {submittedInfo.memberCount}
            </strong>{' '}
            {submittedInfo.memberCount === 1 ? 'integrante' : 'integrantes'} com situação{' '}
            <strong className="text-zinc-950">Pendente</strong> para conferência da secretaria.
          </p>

          <div className="inline-flex flex-col sm:flex-row items-center gap-2 px-4 py-3 rounded-lg bg-zinc-50 border border-zinc-200 text-xs text-zinc-700 mb-8">
            <span>Protocolo da solicitação:</span>
            <code className="font-mono-tabular font-semibold text-zinc-950">
              {submittedInfo.familyId}
            </code>
          </div>

          <div>
            <button
              type="button"
              onClick={() => setSubmittedInfo(null)}
              className="inline-flex items-center justify-center gap-2 min-h-[46px] px-6 py-3 rounded-lg bg-[#0B0B0E] hover:bg-zinc-800 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#C8A24A]" />
              Realizar outro cadastro
            </button>
          </div>
        </section>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="bg-white text-zinc-900 rounded-xl border border-zinc-200 p-5 sm:p-8 space-y-8"
        >
          {errorMsg && (
            <div
              role="alert"
              className="flex items-start gap-3 p-4 rounded-lg bg-red-50 border border-red-200 text-red-900 text-sm"
            >
              <AlertCircle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Seção 1: Cadastro Individual */}
          <fieldset className="space-y-5">
            <div className="border-b border-zinc-200 pb-3">
              <legend className="text-base sm:text-lg font-bold text-zinc-950">
                01. Seus Dados Individuais
              </legend>
              <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
                Informe seus dados principais para identificação pela secretaria.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
              <div className="md:col-span-2">
                <label
                  htmlFor="resp-name"
                  className="block text-sm font-semibold text-zinc-800 mb-1.5"
                >
                  Nome completo *
                </label>
                <input
                  id="resp-name"
                  type="text"
                  required
                  maxLength={FIELD_LIMITS.fullName.max}
                  value={responsible.fullName}
                  onChange={(e) => {
                    setResponsible((p) => ({ ...p, fullName: e.target.value }));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="Digite seu nome completo"
                  className="w-full min-h-[48px] px-3.5 py-2.5 text-base text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C] focus:ring-2 focus:ring-[#B91C1C]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="resp-dob"
                  className="block text-sm font-semibold text-zinc-800 mb-1.5"
                >
                  Data de nascimento *
                </label>
                <input
                  id="resp-dob"
                  type="date"
                  required
                  value={responsible.birthDate}
                  onChange={(e) => {
                    setResponsible((p) => ({ ...p, birthDate: e.target.value }));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  className="w-full min-h-[48px] px-3.5 py-2.5 text-base font-mono-tabular text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C] focus:ring-2 focus:ring-[#B91C1C]/15"
                />
              </div>

              <div>
                <label
                  htmlFor="resp-phone"
                  className="block text-sm font-semibold text-zinc-800 mb-1.5"
                >
                  Telefone / WhatsApp *
                </label>
                <input
                  id="resp-phone"
                  type="tel"
                  inputMode="tel"
                  required
                  maxLength={FIELD_LIMITS.phone.max}
                  value={responsible.phone}
                  onChange={(e) => {
                    setResponsible((p) => ({
                      ...p,
                      phone: formatPhoneBrazil(e.target.value),
                    }));
                    if (errorMsg) setErrorMsg(null);
                  }}
                  placeholder="(12) 99999-9999"
                  className="w-full min-h-[48px] px-3.5 py-2.5 text-base font-mono-tabular text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C] focus:ring-2 focus:ring-[#B91C1C]/15"
                />
              </div>

              <div>
                <span className="block text-sm font-semibold text-zinc-800 mb-1.5">
                  Estado civil *
                </span>
                <div
                  role="radiogroup"
                  aria-label="Estado civil"
                  className="grid grid-cols-2 gap-3"
                >
                  {MARITAL_STATUS_OPTIONS.map((option) => {
                    const selected = maritalStatus === option;
                    return (
                      <button
                        key={option}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        onClick={() => handleSelectMaritalStatus(option)}
                        className={`min-h-[48px] px-4 py-2.5 rounded-lg border text-sm font-semibold transition-colors cursor-pointer ${
                          selected
                            ? 'bg-[#0B0B0E] text-white border-[#0B0B0E] ring-2 ring-[#C8A24A]/50'
                            : 'bg-zinc-50 text-zinc-800 border-zinc-300 hover:bg-zinc-100'
                        }`}
                      >
                        {option}
                      </button>
                    );
                  })}
                </div>
              </div>

              {maritalStatus === 'Casado(a)' && (
                <div>
                  <label
                    htmlFor="resp-marriage-date"
                    className="block text-sm font-semibold text-zinc-800 mb-1.5"
                  >
                    Data do casamento <span className="font-normal text-zinc-500">(opcional)</span>
                  </label>
                  <input
                    id="resp-marriage-date"
                    type="date"
                    value={marriageDate}
                    onChange={(e) => {
                      setMarriageDate(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    className="w-full min-h-[48px] px-3.5 py-2.5 text-base font-mono-tabular text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C] focus:ring-2 focus:ring-[#B91C1C]/15"
                  />
                  <p className="text-xs text-zinc-500 mt-1">
                    Caso não saiba informar no momento, pode deixar em branco.
                  </p>
                </div>
              )}
            </div>
          </fieldset>

          {/* Pergunta de Cadastro Familiar */}
          <section className="pt-2 space-y-3">
            <div className="flex items-center gap-2 text-sm sm:text-base font-bold text-zinc-950">
              <Users className="w-4 h-4 text-[#B91C1C]" />
              <span>Deseja cadastrar sua família também?</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleToggleFamily(false)}
                aria-pressed={!includeFamily}
                className={`min-h-[50px] px-4 py-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  !includeFamily
                    ? 'bg-[#0B0B0E] text-white border-[#0B0B0E]'
                    : 'bg-zinc-50 text-zinc-800 border-zinc-300 hover:bg-zinc-100'
                }`}
              >
                <span className="block text-sm font-bold">NÃO — Apenas meu cadastro</span>
                <span
                  className={`block text-xs mt-0.5 ${
                    !includeFamily ? 'text-zinc-300' : 'text-zinc-500'
                  }`}
                >
                  Enviar somente o cadastro individual
                </span>
              </button>

              <button
                type="button"
                onClick={() => handleToggleFamily(true)}
                aria-pressed={includeFamily}
                className={`min-h-[50px] px-4 py-3 rounded-lg border text-left transition-colors cursor-pointer ${
                  includeFamily
                    ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                    : 'bg-zinc-50 text-zinc-800 border-zinc-300 hover:bg-zinc-100'
                }`}
              >
                <span className="block text-sm font-bold">
                  {maritalStatus === 'Solteiro(a)'
                    ? 'SIM — Cadastrar filhos'
                    : 'SIM — Cadastrar cônjuge e/ou filhos'}
                </span>
                <span
                  className={`block text-xs mt-0.5 ${
                    includeFamily ? 'text-red-100' : 'text-zinc-500'
                  }`}
                >
                  Cadastrar toda a família de uma só vez
                </span>
              </button>
            </div>
          </section>

          {/* Seção 2: Cadastro Familiar (exibido quando SIM) */}
          {includeFamily && (
            <div className="space-y-8 pt-2">
              {/* Cônjuge (apenas quando Casado(a), aproveitado sem duplicidade) */}
              {maritalStatus === 'Casado(a)' && (
                <fieldset className="space-y-4">
                  <div className="border-b border-zinc-200 pb-3">
                    <legend className="text-base sm:text-lg font-bold text-zinc-950">
                      02. Dados do Cônjuge
                    </legend>
                    <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
                      O estado civil &ldquo;Casado(a)&rdquo;
                      {marriageDate ? ' e a data do casamento informados acima' : ''} serão
                      aproveitados automaticamente no registro do seu cônjuge, sem duplicidade. Se
                      for cadastrar apenas filhos, deixe estes campos em branco.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5">
                    <div className="md:col-span-2">
                      <label
                        htmlFor="spouse-name"
                        className="block text-sm font-semibold text-zinc-800 mb-1.5"
                      >
                        Nome completo do cônjuge
                      </label>
                      <input
                        id="spouse-name"
                        type="text"
                        maxLength={FIELD_LIMITS.fullName.max}
                        value={spouse.fullName}
                        onChange={(e) => {
                          setSpouse((p) => ({ ...p, fullName: e.target.value }));
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder="Nome completo do esposo(a)"
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C] focus:ring-2 focus:ring-[#B91C1C]/15"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="spouse-dob"
                        className="block text-sm font-semibold text-zinc-800 mb-1.5"
                      >
                        Data de nascimento do cônjuge
                      </label>
                      <input
                        id="spouse-dob"
                        type="date"
                        value={spouse.birthDate}
                        onChange={(e) => {
                          setSpouse((p) => ({ ...p, birthDate: e.target.value }));
                          if (errorMsg) setErrorMsg(null);
                        }}
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base font-mono-tabular text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C] focus:ring-2 focus:ring-[#B91C1C]/15"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="spouse-phone"
                        className="block text-sm font-semibold text-zinc-800 mb-1.5"
                      >
                        Telefone / WhatsApp do cônjuge
                      </label>
                      <input
                        id="spouse-phone"
                        type="tel"
                        inputMode="tel"
                        maxLength={FIELD_LIMITS.phone.max}
                        value={spouse.phone}
                        onChange={(e) => {
                          setSpouse((p) => ({
                            ...p,
                            phone: formatPhoneBrazil(e.target.value),
                          }));
                          if (errorMsg) setErrorMsg(null);
                        }}
                        placeholder="(12) 99999-9999"
                        className="w-full min-h-[48px] px-3.5 py-2.5 text-base font-mono-tabular text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C] focus:ring-2 focus:ring-[#B91C1C]/15"
                      />
                    </div>
                  </div>
                </fieldset>
              )}

              {/* Filhos */}
              <fieldset className="space-y-4">
                <div className="border-b border-zinc-200 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div>
                    <legend className="text-base sm:text-lg font-bold text-zinc-950">
                      {maritalStatus === 'Casado(a)' ? '03.' : '02.'} Filhos ({children.length}/
                      {MAX_CHILDREN_PER_SUBMISSION})
                    </legend>
                    <p className="text-xs sm:text-sm text-zinc-500 mt-0.5">
                      Adicione quantos filhos forem necessários (WhatsApp opcional).
                    </p>
                  </div>
                </div>

                {children.length > 0 && (
                  <div className="divide-y divide-zinc-200 border border-zinc-200 rounded-xl overflow-hidden">
                    {children.map((child, idx) => (
                      <div key={idx} className="p-4 sm:p-5 bg-zinc-50/60 space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-bold text-zinc-900">
                            {idx + 1}º Filho(a)
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveChild(idx)}
                            className="inline-flex items-center gap-1 min-h-[38px] px-2.5 py-1 rounded-md text-xs font-semibold text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remover
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="md:col-span-2">
                            <label
                              htmlFor={`child-name-${idx}`}
                              className="block text-xs font-semibold text-zinc-700 mb-1"
                            >
                              Nome completo *
                            </label>
                            <input
                              id={`child-name-${idx}`}
                              type="text"
                              required
                              maxLength={FIELD_LIMITS.fullName.max}
                              value={child.fullName}
                              onChange={(e) =>
                                handleChildChange(idx, 'fullName', e.target.value)
                              }
                              placeholder="Nome completo do filho(a)"
                              className="w-full min-h-[46px] px-3.5 py-2 text-base text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`child-dob-${idx}`}
                              className="block text-xs font-semibold text-zinc-700 mb-1"
                            >
                              Data de nascimento *
                            </label>
                            <input
                              id={`child-dob-${idx}`}
                              type="date"
                              required
                              value={child.birthDate}
                              onChange={(e) =>
                                handleChildChange(idx, 'birthDate', e.target.value)
                              }
                              className="w-full min-h-[46px] px-3.5 py-2 text-base font-mono-tabular text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C]"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor={`child-phone-${idx}`}
                              className="block text-xs font-semibold text-zinc-700 mb-1"
                            >
                              WhatsApp (se possuir)
                            </label>
                            <input
                              id={`child-phone-${idx}`}
                              type="tel"
                              inputMode="tel"
                              maxLength={FIELD_LIMITS.phone.max}
                              value={child.phone}
                              onChange={(e) =>
                                handleChildChange(
                                  idx,
                                  'phone',
                                  formatPhoneBrazil(e.target.value),
                                )
                              }
                              placeholder="(12) 99999-9999 (opcional)"
                              className="w-full min-h-[46px] px-3.5 py-2 text-base font-mono-tabular text-zinc-950 bg-white border border-zinc-300 rounded-lg focus:outline-none focus:border-[#B91C1C]"
                            />
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {children.length < MAX_CHILDREN_PER_SUBMISSION && (
                  <button
                    type="button"
                    onClick={handleAddChild}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[46px] px-5 py-2.5 rounded-lg border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-900 text-sm font-semibold transition-colors cursor-pointer"
                  >
                    <Plus className="w-4 h-4 text-[#B91C1C]" />
                    {children.length === 0 ? 'Adicionar filho' : 'Adicionar outro filho'}
                  </button>
                )}
              </fieldset>
            </div>
          )}

          {/* Consentimento LGPD */}
          <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-zinc-950">
              <FileCheck2 className="w-4 h-4 text-[#B91C1C] shrink-0" />
              <span>Consentimento de Dados Pessoais (LGPD) *</span>
            </div>
            <label
              htmlFor="lgpdConsent"
              className="flex items-start gap-3 cursor-pointer select-none min-h-[44px]"
            >
              <input
                id="lgpdConsent"
                type="checkbox"
                checked={lgpdConsent}
                onChange={(e) => {
                  setLgpdConsent(e.target.checked);
                  if (errorMsg) setErrorMsg(null);
                }}
                className="mt-1 h-5 w-5 rounded border-zinc-400 text-[#B91C1C] focus:ring-[#B91C1C] shrink-0 cursor-pointer"
              />
              <span className="text-xs sm:text-sm text-zinc-700 leading-relaxed">
                {LGPD_CONSENT_TEXT}
              </span>
            </label>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <p className="text-xs text-zinc-500">
              Todos os integrantes enviados ficam com status pendente até análise da secretaria.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[48px] px-7 py-3 rounded-lg bg-[#B91C1C] hover:bg-[#991B1B] disabled:opacity-60 text-white text-sm sm:text-base font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Enviando cadastro...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Enviar Cadastro
                </>
              )}
            </button>
          </div>
        </form>
      )}
    </main>
  );
}
