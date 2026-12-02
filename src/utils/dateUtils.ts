export const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
] as const;

export function parseIsoDateParts(dateStr?: string): {
  year: number;
  month: number;
  day: number;
} | null {
  if (!dateStr) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (!year || month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month, day };
}

export function formatDateBr(dateStr?: string): string {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) return '—';
  const dd = String(parts.day).padStart(2, '0');
  const mm = String(parts.month).padStart(2, '0');
  return `${dd}/${mm}/${parts.year}`;
}

export function formatDayMonthBr(dateStr?: string): string {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) return '—';
  const dd = String(parts.day).padStart(2, '0');
  const mm = String(parts.month).padStart(2, '0');
  return `${dd}/${mm}`;
}

export function formatDateTimeBr(isoStr?: string): string {
  if (!isoStr) return '—';
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function isTodayMonthDay(dateStr?: string, reference = new Date()): boolean {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) return false;
  return (
    parts.month === reference.getMonth() + 1 && parts.day === reference.getDate()
  );
}

export function isCurrentMonth(dateStr?: string, reference = new Date()): boolean {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) return false;
  return parts.month === reference.getMonth() + 1;
}

export function calculateYearsSince(dateStr?: string, reference = new Date()): number {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) return 0;
  let years = reference.getFullYear() - parts.year;
  const refMonth = reference.getMonth() + 1;
  const refDay = reference.getDate();
  if (refMonth < parts.month || (refMonth === parts.month && refDay < parts.day)) {
    years -= 1;
  }
  return Math.max(0, years);
}

export function formatPhoneBr(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 11);
  if (digits.length <= 2) return digits;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function normalizeDigits(value: string): string {
  return value.replace(/\D/g, '');
}
