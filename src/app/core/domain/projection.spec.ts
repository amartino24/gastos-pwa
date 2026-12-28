import { describe, expect, it } from 'vitest';
import { MonthData } from '../models';
import { pendingOf, projectBalance } from './projection';

const month = (id: string, patch: Partial<MonthData>): MonthData => ({
  id, year: +id.slice(0, 4), month: +id.slice(5), exchangeRate: 1000, items: [], bankAccounts: [],
  balances: { banco: { sobrante: 0, paraUsar: 0 }, efectivo: { sobrante: 0, paraUsar: 0 } }, ...patch,
});
const nov = month('2026-11', { items: [{ id: 'o', name: 'Old', amount: 999, medio: 'banco' }] });
const dec = month('2026-12', {
  items: [
    { id: 'a', name: 'Luz', amount: 100, medio: 'banco', paid: true },
    { id: 'b', name: 'Psico', amount: 400, medio: 'banco', sessions: { price: 100, times: 4, count: 4, done: ['2026-12-01', '2026-12-08', '2026-12-15'] } },
    { id: 'c', name: 'Cochera', amount: 50, medio: 'efectivo' },
  ],
  bankAccounts: [{ id: 'x', name: 'Visa', total: 300 }, { id: 'y', name: 'Master', total: 700, paid: true }],
});
const jan = month('2027-01', { items: [{ id: 'd', name: 'Luz', amount: 200, medio: 'banco' }] });
const saldos = {
  santander: { updatedAt: '2026-12-28T10:00:00Z', ARS: 900.4, USD: 5 },
  galicia: { updatedAt: '2026-12-27T10:00:00Z', ARS: 100, USD: 1 },
};
const project = (id: string, s = saldos) => projectBalance([jan, nov, dec], id, s, '2026-12');

describe('projectBalance', () => {
  it('counts only what is still unpaid, session by session', () => {
    expect(pendingOf(dec, 'banco')).toBe(400);
    expect(pendingOf(dec, 'efectivo')).toBe(50);
  });

  it('this month: balance minus what is left, ignoring past months', () => {
    expect(project('2026-12')).toEqual({
      tengo: 1000, usd: 6, updatedAt: '2026-12-27T10:00:00Z',
      faltan: [{ id: '2026-12', month: 12, amount: 400 }], queda: 600,
    });
  });

  it('next month also takes what this month still owes', () => {
    const p = project('2027-01')!;
    expect(p.faltan.map(m => m.amount)).toEqual([400, 200]);
    expect(p.queda).toBe(400);
  });

  it('nothing for past months or without balances', () => {
    expect(project('2026-11')).toBeNull();
    expect(projectBalance([dec], '2026-12', {}, '2026-12')).toBeNull();
  });
});
