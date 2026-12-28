import { Medio, MonthData, ScrapedBalance, ScraperBank } from '../models';
import { itemsOf, sortMonthsDesc } from './month-logic';
import { paidAmount } from './sessions';

type Saldos = Partial<Record<ScraperBank, ScrapedBalance>>;

export interface Projection {
  /** Pesos in the bank accounts right now. */
  tengo: number;
  usd: number;
  /** Oldest of the balances added up. */
  updatedAt: string;
  /** Banco expenses and statements still to pay, from the current month up to the one shown. */
  faltan: { id: string; month: number; amount: number }[];
  /** tengo − faltan. Negative = money missing. */
  queda: number;
}

/** What is still to pay of a month through one medio (statements go through Banco). */
export function pendingOf(month: MonthData, medio: Medio): number {
  const items = itemsOf(month, medio).reduce((n, i) => n + (i.amount || 0) - paidAmount(i), 0);
  const cards = medio === 'banco' ? month.bankAccounts.filter(b => !b.paid).reduce((n, b) => n + (b.total || 0), 0) : 0;
  return items + cards;
}

/**
 * How the bank accounts end up after paying what is left. A later month also takes what the
 * months before it still owe, since it all comes out of today's balance.
 * Null for past months and when no balance was read.
 */
export function projectBalance(months: MonthData[], id: string, saldos: Saldos, currentId: string): Projection | null {
  const read = Object.values(saldos).filter(s => !!s);
  if (id < currentId || read.length === 0) return null;
  const tengo = Math.round(read.reduce((n, s) => n + s.ARS, 0));
  const faltan = sortMonthsDesc(months).reverse()
    .filter(m => m.id >= currentId && m.id <= id)
    .map(m => ({ id: m.id, month: m.month, amount: pendingOf(m, 'banco') }))
    .filter(m => m.id === id || m.amount > 0);
  return {
    tengo,
    usd: read.reduce((n, s) => n + s.USD, 0),
    updatedAt: read.map(s => s.updatedAt).sort()[0],
    faltan,
    queda: tengo - faltan.reduce((n, m) => n + m.amount, 0),
  };
}
