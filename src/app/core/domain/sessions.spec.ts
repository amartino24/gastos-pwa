import { describe, expect, it } from 'vitest';
import { ExpenseItem, MonthData, Template } from '../models';
import { buildNewMonth, calcPaidSummary, templateFromMonth } from './month-logic';
import { applyReconciliation } from './reconcile';
import { changeCount, removeSessions, setFrequency, toggleSession, weekdaysInMonth } from './sessions';

const TODAY = '2026-12-28';
const psico: ExpenseItem = { id: 'p', name: 'Psico', amount: 180000, medio: 'banco' };
const plan = (f = {}) => setFrequency(psico, { price: 45000, times: 4, ...f }, 2026, 12, TODAY);
const month = (items: ExpenseItem[]): MonthData => ({
  id: '2026-12', year: 2026, month: 12, exchangeRate: 1000, items, bankAccounts: [],
  balances: { banco: { sobrante: 0, paraUsar: 0 }, efectivo: { sobrante: 0, paraUsar: 0 } },
});

describe('sessions', () => {
  it('counts the real weekdays of a month', () => {
    expect(weekdaysInMonth(2027, 1, 5)).toBe(5); // Fridays: 1, 8, 15, 22, 29
    expect(weekdaysInMonth(2027, 1, 1)).toBe(4);
    expect([0, 1, 2, 3, 4, 5, 6].map(d => weekdaysInMonth(2027, 2, d))).toEqual([4, 4, 4, 4, 4, 4, 4]);
  });

  it('marks and undoes sessions, and is paid only when all are done', () => {
    let item = toggleSession(plan(), 0, '2026-12-07');
    expect(item).toMatchObject({ amount: 180000, paid: false, sessions: { done: ['2026-12-07'] } });
    for (const d of ['2026-12-14', '2026-12-21', TODAY]) item = toggleSession(item, 3, d);
    expect(item.paid).toBe(true);
    item = toggleSession(item, 1, TODAY);
    expect(item.paid).toBe(false);
    expect(item.sessions!.done).toEqual(['2026-12-07', '2026-12-21', TODAY]);
  });

  it('only what is missing stays pending', () => {
    const item = toggleSession(plan(), 0, TODAY);
    expect(calcPaidSummary(month([item]))).toMatchObject({ paidItems: 0, paidARS: 45000, pendingARS: 135000 });
  });

  it('adds or skips a session, never below the ones done', () => {
    expect(changeCount(plan(), 1)).toMatchObject({ amount: 225000, sessions: { count: 5 } });
    const oneLeft = toggleSession(plan({ times: 2 }), 0, TODAY);
    const skipped = changeCount(oneLeft, -1);
    expect(skipped).toMatchObject({ amount: 45000, paid: true });
    expect(changeCount(skipped, -1).sessions!.count).toBe(1);
  });

  it('editing the price keeps what was done and the count adjusted this month', () => {
    const item = changeCount(toggleSession(plan(), 0, TODAY), 1);
    const edited = setFrequency(item, { price: 50000, times: 4 }, 2026, 12, TODAY);
    expect(edited).toMatchObject({ amount: 250000, sessions: { count: 5, done: [TODAY] } });
  });

  it('an expense already paid starts with every session done, and can go back to one payment', () => {
    const item = setFrequency({ ...psico, paid: true }, { price: 45000, times: 4 }, 2026, 12, TODAY);
    expect(item.paid).toBe(true);
    expect(item.sessions!.done).toHaveLength(4);
    expect(removeSessions(item)).toEqual({ ...psico, paid: true });
  });

  it('a new month starts empty with its own number of sessions', () => {
    const prev = month([toggleSession(changeCount(plan({ times: undefined, weekday: 5 }), 2), 0, TODAY)]);
    const args = { year: 2027, month: 1, exchangeRate: 1000 };
    const template: Template = templateFromMonth(prev);
    for (const source of ['previous', 'template'] as const) {
      const [item] = buildNewMonth({ ...args, source }, prev, template, () => 'n').items;
      expect(item).toMatchObject({ amount: 225000, sessions: { price: 45000, weekday: 5, count: 5, done: [] } });
      expect(item.paid).toBeFalsy();
    }
    expect(template.items[0].sessions!.done).toEqual([]);
  });

  it('a debit of the whole amount does not tick an expense paid by session', () => {
    const state = { version: 2 as const, months: [month([plan()])], template: { items: [], bankAccounts: [], paraUsar: { banco: 0, efectivo: 0 } } };
    const debit = { bank: 'santander' as const, fecha: '2026-12-10', descripcion: 'Transferencia', moneda: 'ARS' as const, monto: -180000 };
    expect(applyReconciliation(state, [debit])).toBeNull();
  });
});
