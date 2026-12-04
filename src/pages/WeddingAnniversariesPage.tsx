import { useMemo, useState } from 'react';
import { Heart } from 'lucide-react';
import type { CoupleAnniversary } from '../types/adns';
import { formatCoupleDisplayName } from '../utils/anniversaryUtils';
import { formatDateBr, MONTH_NAMES_PT } from '../utils/dateUtils';

interface WeddingAnniversariesPageProps {
  couples: CoupleAnniversary[];
}

export function WeddingAnniversariesPage({
  couples,
}: WeddingAnniversariesPageProps) {
  const [selectedMonth, setSelectedMonth] = useState<number | 'ALL'>('ALL');

  const todayCouples = useMemo(
    () => couples.filter((c) => c.isToday),
    [couples],
  );

  const groupedByMonth = useMemo(() => {
    const groups = new Map<number, CoupleAnniversary[]>();
    for (const couple of couples) {
      if (selectedMonth !== 'ALL' && couple.month !== selectedMonth) continue;
      const list = groups.get(couple.month) || [];
      list.push(couple);
      groups.set(couple.month, list);
    }

    return Array.from(groups.entries())
      .sort(([mA], [mB]) => mA - mB)
      .map(([month, entries]) => ({
        month,
        monthName: MONTH_NAMES_PT[month - 1],
        entries: entries.sort((a, b) => a.day - b.day),
      }));
  }, [couples, selectedMonth]);

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-[#D4AF37]">
          Famílias · Datas Comemorativas Matrimoniais
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
          Aniversários de casamento
        </h1>
        <p className="text-sm text-zinc-400">
          Visualize os casais e membros casados com data de casamento informada, os anos de união
          e o destaque para as datas comemorativas de hoje.
        </p>
      </div>

      {/* Destaque do dia */}
      <section className="bg-[#141419] border border-[#B91C1C]/50 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Heart className="w-5 h-5 text-[#EF4444] shrink-0" />
            <h2 className="text-base sm:text-lg font-bold text-white">
              Datas comemorativas de hoje
            </h2>
          </div>
          <span className="text-xs font-tabular font-semibold text-[#D4AF37]">
            {todayCouples.length}
          </span>
        </div>

        {todayCouples.length === 0 ? (
          <p className="text-sm text-zinc-400">
            Nenhum casal ou membro casado celebra aniversário de casamento na data de hoje.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {todayCouples.map((c) => (
              <div
                key={c.familyId}
                className="p-4 rounded-lg bg-[#0A0A0D] border border-[#D4AF37]/45 space-y-1"
              >
                <p className="text-xs font-semibold text-[#D4AF37] font-tabular">
                  Hoje · {c.yearsMarried}{' '}
                  {c.yearsMarried === 1 ? 'ano de união' : 'anos de união'}
                </p>
                <p className="text-sm font-bold text-white">
                  {formatCoupleDisplayName(c)}
                </p>
                {!c.partnerTwo && (
                  <p className="text-[11px] text-zinc-400">
                    Cônjuge ainda não vinculado no cadastro
                  </p>
                )}
                <p className="text-xs font-tabular text-zinc-400">
                  Casamento em {formatDateBr(c.marriageDate)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Filtro por Mês */}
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

      {/* Lista de casais por mês */}
      {groupedByMonth.length === 0 ? (
        <div className="bg-[#141419] border border-white/10 rounded-xl p-10 text-center space-y-1.5">
          <p className="text-sm font-semibold text-zinc-200">
            Nenhum aniversário de casamento neste período
          </p>
          <p className="text-xs text-zinc-400">
            Cadastros com estado civil &ldquo;Casado(a)&rdquo; e data do casamento aparecerão
            automaticamente aqui.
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
                  {group.entries.length === 1 ? 'registro' : 'registros'}
                </span>
              </div>

              <ul className="divide-y divide-white/10">
                {group.entries.map((couple) => (
                  <li
                    key={couple.familyId}
                    className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
                      couple.isToday ? 'bg-[#D4AF37]/10' : ''
                    }`}
                  >
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-sm font-semibold text-white">
                        {formatCoupleDisplayName(couple)}
                        {!couple.partnerTwo && (
                          <span className="ml-2 text-xs font-normal text-zinc-400">
                            (cônjuge ainda não vinculado)
                          </span>
                        )}
                      </p>
                      <p className="text-xs font-tabular text-zinc-400">
                        Data do casamento: {formatDateBr(couple.marriageDate)}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 text-xs shrink-0">
                      {couple.isToday && (
                        <span className="font-semibold text-[#F87171]">Hoje</span>
                      )}
                      <span className="font-tabular font-semibold text-[#D4AF37]">
                        {couple.yearsMarried}{' '}
                        {couple.yearsMarried === 1 ? 'ano de união' : 'anos de união'}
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
