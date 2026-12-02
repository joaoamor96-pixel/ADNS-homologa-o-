import { useMemo, useState } from 'react';
import { Cake } from 'lucide-react';
import type { MemberRecord } from '../types/adns';
import {
  calculateYearsSince,
  formatDayMonthBr,
  isTodayMonthDay,
  MONTH_NAMES_PT,
  parseIsoDateParts,
} from '../utils/dateUtils';

interface BirthdaysPageProps {
  members: MemberRecord[];
}

export function BirthdaysPage({ members }: BirthdaysPageProps) {
  const [selectedMonth, setSelectedMonth] = useState<number | 'ALL'>('ALL');

  const todayBirthdays = useMemo(
    () =>
      members
        .filter((m) => isTodayMonthDay(m.birthDate))
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [members],
  );

  const groupedByMonth = useMemo(() => {
    const groups = new Map<
      number,
      Array<{
        member: MemberRecord;
        day: number;
        month: number;
        isToday: boolean;
        age: number;
      }>
    >();

    for (const member of members) {
      const parts = parseIsoDateParts(member.birthDate);
      if (!parts) continue;
      if (selectedMonth !== 'ALL' && parts.month !== selectedMonth) continue;

      const list = groups.get(parts.month) || [];
      list.push({
        member,
        day: parts.day,
        month: parts.month,
        isToday: isTodayMonthDay(member.birthDate),
        age: calculateYearsSince(member.birthDate),
      });
      groups.set(parts.month, list);
    }

    return Array.from(groups.entries())
      .sort(([mA], [mB]) => mA - mB)
      .map(([month, entries]) => ({
        month,
        monthName: MONTH_NAMES_PT[month - 1],
        entries: entries.sort((a, b) =>
          a.day !== b.day
            ? a.day - b.day
            : a.member.fullName.localeCompare(b.member.fullName),
        ),
      }));
  }, [members, selectedMonth]);

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#D4AF37]">
          Calendário da Igreja · Organizado por mês e dia
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Aniversários
        </h1>
        <p className="text-sm text-zinc-400">
          Acompanhe automaticamente os aniversariantes organizados por mês e dia, com destaque para
          quem celebra hoje.
        </p>
      </div>

      {/* Destaque: Aniversariantes de Hoje */}
      <section className="bg-[#141419] border border-[#D4AF37]/45 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Cake className="w-5 h-5 text-[#D4AF37] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              Aniversariantes de hoje
            </h2>
          </div>
          <span className="text-xs font-tabular font-semibold text-[#D4AF37]">
            {todayBirthdays.length}
          </span>
        </div>

        {todayBirthdays.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Nenhum membro aniversariando na data de hoje.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {todayBirthdays.map((m) => (
              <div
                key={m.id}
                className="p-4 rounded-lg bg-[#0A0A0D] border border-[#D4AF37]/40 space-y-1"
              >
                <p className="text-xs font-semibold text-[#D4AF37] font-tabular">
                  Hoje · {formatDayMonthBr(m.birthDate)}
                </p>
                <p className="text-sm font-bold text-white">{m.fullName}</p>
                <p className="text-xs text-zinc-400">{m.familyName}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Filtro de Mês */}
      <div className="flex flex-wrap items-center gap-1.5 p-1.5 bg-[#141419] border border-white/10 rounded-xl">
        <button
          type="button"
          onClick={() => setSelectedMonth('ALL')}
          className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
            selectedMonth === 'ALL'
              ? 'bg-[#D4AF37] text-[#0A0A0D]'
              : 'text-zinc-300 hover:text-white hover:bg-white/5'
          }`}
        >
          Todos os meses
        </button>
        {MONTH_NAMES_PT.map((name, idx) => {
          const monthNum = idx + 1;
          return (
            <button
              key={name}
              type="button"
              onClick={() => setSelectedMonth(monthNum)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                selectedMonth === monthNum
                  ? 'bg-[#D4AF37] text-[#0A0A0D]'
                  : 'text-zinc-300 hover:text-white hover:bg-white/5'
              }`}
            >
              {name.slice(0, 3)}
            </button>
          );
        })}
      </div>

      {/* Lista organizada por mês e dia */}
      {groupedByMonth.length === 0 ? (
        <div className="bg-[#141419] border border-white/10 rounded-xl p-10 text-center space-y-1.5">
          <p className="text-sm font-semibold text-zinc-200">
            Nenhum aniversário encontrado para este mês
          </p>
          <p className="text-xs text-zinc-400">
            Selecione outro mês acima ou visualize todos os meses.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByMonth.map((group) => (
            <section
              key={group.month}
              className="bg-[#141419] border border-white/10 rounded-xl overflow-hidden"
            >
              <div className="px-5 py-3.5 bg-[#0A0A0D] border-b border-white/10 flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{group.monthName}</h3>
                <span className="text-xs font-tabular text-zinc-400">
                  {group.entries.length}{' '}
                  {group.entries.length === 1 ? 'aniversariante' : 'aniversariantes'}
                </span>
              </div>

              <ul className="divide-y divide-white/10">
                {group.entries.map(({ member, isToday, age }) => (
                  <li
                    key={member.id}
                    className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                      isToday ? 'bg-[#D4AF37]/10' : ''
                    }`}
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      <span
                        className={`font-tabular text-sm font-bold shrink-0 ${
                          isToday ? 'text-[#D4AF37]' : 'text-zinc-300'
                        }`}
                      >
                        {formatDayMonthBr(member.birthDate)}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">
                          {member.fullName}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">
                          {member.familyName}
                          {member.phone ? ` · ${member.phone}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 text-xs shrink-0 pl-14 sm:pl-0">
                      {isToday && (
                        <span className="font-semibold text-[#D4AF37]">Hoje</span>
                      )}
                      <span className="font-tabular text-zinc-400">
                        {age} {age === 1 ? 'ano' : 'anos'}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
