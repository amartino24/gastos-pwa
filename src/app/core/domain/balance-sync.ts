import { AppState, MonthData, ScrapedBalance, ScraperBank, SobranteAuto } from '../models';
import { same } from './card-sync';
import { monthId } from './month-logic';
import { pendingOf } from './projection';

/** "2026-11-10" → "2026-12" */
export function nextMonthId(today: string): string {
  const [y, m] = today.split('-').map(Number);
  return m === 12 ? monthId(y + 1, 1) : monthId(y, m + 1);
}

/**
 * Stores today's bank balances in the following month (only if it exists) and carries
 * them into its Banco sobrante. The USD balance is kept as detail.
 */
export function applyBalances(
  state: AppState, saldos: Partial<Record<ScraperBank, ScrapedBalance>>, today: string,
): AppState | null {
  const entries = (Object.entries(saldos) as [ScraperBank, ScrapedBalance | undefined][])
    .filter((e): e is [ScraperBank, ScrapedBalance] => !!e[1]);
  if (entries.length === 0) return null;
  return carryInto(state, today, {
    updatedAt: entries.map(([, s]) => s.updatedAt).sort().at(-1)!,
    bancos: Object.fromEntries(entries.map(([bank, s]) => [bank, { ARS: s.ARS, USD: s.USD }])),
  });
}

/** Recalculates next month's sobrante after a change in this month's expenses. */
export function carryBalance(state: AppState, today: string): AppState {
  const auto = state.months.find(m => m.id === nextMonthId(today))?.balances.banco.sobranteAuto;
  return (auto && carryInto(state, today, auto)) ?? state;
}

/**
 * What's left for next month: the balances minus what this month still has to pay through
 * Banco (negative when it isn't enough). A hand-edited sobrante is never overwritten.
 */
function carryInto(state: AppState, today: string, read: Pick<SobranteAuto, 'updatedAt' | 'bancos'>): AppState | null {
  const id = nextMonthId(today);
  const month = state.months.find(m => m.id === id);
  if (!month) return null;

  const current = state.months.find(m => m.id === today.slice(0, 7));
  const balance = Object.values(read.bancos).reduce((n, b) => n + b.ARS, 0);
  const applied = Math.round(balance) - Math.round(current ? pendingOf(current, 'banco') : 0);
  const banco = month.balances.banco;
  const ours = banco.sobrante === (banco.sobranteAuto?.applied ?? 0);
  const nextBanco = {
    ...banco,
    sobrante: ours ? applied : banco.sobrante,
    sobranteAuto: { updatedAt: read.updatedAt, bancos: read.bancos, applied },
  };
  if (same(banco, nextBanco)) return null;

  const updated: MonthData = { ...month, balances: { ...month.balances, banco: nextBanco } };
  return { ...state, months: state.months.map(m => (m.id === id ? updated : m)) };
}
