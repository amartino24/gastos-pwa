import { ExpenseItem, SessionPlan } from '../models';

export type SessionFrequency = Pick<SessionPlan, 'price' | 'weekday' | 'times'>;

/** How many times a weekday (0 = Sunday) falls in a month (1-12). */
export function weekdaysInMonth(year: number, month: number, weekday: number): number {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Math.floor((days - 1 - ((weekday - first + 7) % 7)) / 7) + 1;
}

function sessionCount(f: SessionFrequency, year: number, month: number): number {
  return f.weekday !== undefined ? weekdaysInMonth(year, month, f.weekday) : Math.max(1, f.times ?? 1);
}

/** `amount` and `paid` always follow the sessions, so every total keeps working. */
function withPlan(item: ExpenseItem, sessions: SessionPlan): ExpenseItem {
  return {
    ...item,
    sessions,
    amount: sessions.price * sessions.count,
    paid: sessions.done.length >= sessions.count,
  };
}

/** The same plan for another month: count from the frequency, nothing done. */
export function freshSessions(plan: SessionPlan, year: number, month: number): SessionPlan {
  return { ...plan, count: sessionCount(plan, year, month), done: [] };
}

/** Turns an expense into sessions, or edits its plan keeping what is already done. */
export function setFrequency(item: ExpenseItem, f: SessionFrequency, year: number, month: number, today: string): ExpenseItem {
  const old = item.sessions;
  const sameFrequency = !!old && old.weekday === f.weekday && old.times === f.times;
  const count = sameFrequency ? old.count : sessionCount(f, year, month);
  const done = old?.done ?? (item.paid ? Array<string>(count).fill(item.paidBy?.fecha ?? today) : []);
  return withPlan(item, { ...f, count: Math.max(count, done.length), done });
}

/** Back to a single payment with the same total. */
export function removeSessions({ sessions: _s, ...item }: ExpenseItem): ExpenseItem {
  return item;
}

/** Tapping a done session undoes it; tapping an empty one marks the next as done. */
export function toggleSession(item: ExpenseItem, index: number, today: string): ExpenseItem {
  const plan = item.sessions;
  if (!plan) return item;
  const done = index < plan.done.length
    ? plan.done.filter((_, i) => i !== index)
    : [...plan.done, today].sort();
  return withPlan(item, { ...plan, done });
}

/** One session more or less, this month only. Never below what is already done. */
export function changeCount(item: ExpenseItem, delta: number): ExpenseItem {
  const plan = item.sessions;
  if (!plan) return item;
  return withPlan(item, { ...plan, count: Math.max(1, plan.done.length, plan.count + delta) });
}

/** What was paid so far of an expense, counting single sessions. */
export function paidAmount(item: { amount: number; paid?: boolean; sessions?: SessionPlan }): number {
  if (item.sessions) return item.sessions.price * item.sessions.done.length;
  return item.paid ? item.amount : 0;
}
