import { Injectable, signal, computed, inject } from '@angular/core';
import { FirestoreService } from './firestore.service';
import { DEFAULT_STATE } from './storage';
import { migrateState } from '../domain/migration';
import { applyCardCycles } from '../domain/card-sync';
import { arDay } from '../../shared/utils/cards';
import { applyServices } from '../domain/service-sync';
import { applyBalances, carryBalance } from '../domain/balance-sync';
import { Debit, applyReconciliation } from '../domain/reconcile';
import {
  buildNewMonth, calcPaidSummary, calcSummary, lastExchangeRate, monthId, sortMonthsDesc,
  templateFromMonth,
} from '../domain/month-logic';
import {
  AppState, BankAccount, CardCycle, ExpenseItem, ScrapedBalance, ScrapedServices, ScraperBank, Medio, MedioBalance, MedioSummary, MonthData, MonthSource, PaidSummary,
} from '../models';

const today = () => arDay(new Date().toISOString());
const uuid = () => crypto.randomUUID();

@Injectable({ providedIn: 'root' })
export class MonthsService {
  private firestore = inject(FirestoreService);
  private state = signal<AppState>(structuredClone(DEFAULT_STATE));

  loading = signal(true);
  authState = this.firestore.authState;
  saveError = this.firestore.saveError;

  /** Newest first. */
  months = computed(() => sortMonthsDesc(this.state().months));
  template = computed(() => this.state().template);
  lastExchangeRate = computed(() => lastExchangeRate(this.state().months));

  async init(): Promise<void> {
    try {
      this.state.set(await this.firestore.init());
    } catch (err) {
      console.error('[MonthsService] init failed:', err);
    } finally {
      this.loading.set(false);
    }
  }

  async signInWithGoogle(): Promise<void> {
    // Popup returns state immediately; redirect (Android) navigates away and never gets here.
    this.state.set(await this.firestore.signInWithGoogle());
  }

  async signOut(): Promise<void> {
    await this.firestore.signOut();
    this.state.set(structuredClone(DEFAULT_STATE));
  }

  get userEmail(): string | null { return this.firestore.currentUser?.email ?? null; }
  get userPhoto(): string | null { return this.firestore.currentUser?.photoURL ?? null; }

  getState(): AppState { return this.state(); }

  /** Replaces all data (backup import). Accepts v1 or v2 backups. */
  loadState(raw: unknown): void {
    this.state.set(migrateState(raw));
    this.save();
  }

  getMonth(id: string): MonthData | undefined {
    return this.state().months.find(m => m.id === id);
  }

  monthExists(year: number, month: number): boolean {
    return !!this.getMonth(monthId(year, month));
  }

  // ── Months ────────────────────────────────────────────────────────────────

  createMonth(year: number, month: number, exchangeRate: number, source: MonthSource): MonthData {
    const s = this.state();
    const newMonth = buildNewMonth({ year, month, exchangeRate, source }, sortMonthsDesc(s.months)[0], s.template, uuid);
    this.state.update(st => carryBalance({ ...st, months: [...st.months, newMonth] }, today()));
    this.save();
    return newMonth;
  }

  deleteMonth(id: string): void {
    this.state.update(s => ({ ...s, months: s.months.filter(m => m.id !== id) }));
    this.save();
  }

  saveAsTemplate(id: string): void {
    const m = this.getMonth(id);
    if (!m) return;
    this.state.update(s => ({ ...s, template: templateFromMonth(m) }));
    this.save();
  }

  updateExchangeRate(id: string, exchangeRate: number): void {
    this.patchMonth(id, () => ({ exchangeRate }));
  }

  updateUsdVendidos(id: string, usdVendidos: number | undefined): void {
    this.patchMonth(id, () => ({ usdVendidos }));
  }

  updateBalance(id: string, medio: Medio, patch: Partial<MedioBalance>): void {
    this.patchMonth(id, m => ({ balances: { ...m.balances, [medio]: { ...m.balances[medio], ...patch } } }));
  }

  // ── Items ─────────────────────────────────────────────────────────────────

  addItem(id: string, medio: Medio, name: string, amount: number): void {
    const item: ExpenseItem = { id: uuid(), name, amount, medio };
    this.patchMonth(id, m => ({ items: [...m.items, item] }));
  }

  updateItem(id: string, item: ExpenseItem): void {
    this.patchMonth(id, m => ({ items: m.items.map(i => i.id === item.id ? item : i) }));
  }

  removeItem(id: string, itemId: string): void {
    this.patchMonth(id, m => ({ items: m.items.filter(i => i.id !== itemId) }));
  }

  // ── Bank statements ───────────────────────────────────────────────────────

  updateBankAccount(id: string, account: BankAccount): void {
    this.patchMonth(id, m => ({ bankAccounts: m.bankAccounts.map(b => b.id === account.id ? account : b) }));
  }

  removeBankAccount(id: string, accountId: string): void {
    this.patchMonth(id, m => ({ bankAccounts: m.bankAccounts.filter(b => b.id !== accountId) }));
  }

  // ── Card scraper ──────────────────────────────────────────────────────────

  /**
   * Applies what the scraper found: card cycles into bank accounts and pending bills
   * into expenses, each in its payment month (created if missing). Saves only on change.
   */
  applyScraped(
    cycles: CardCycle[], services: ScrapedServices[], saldos: Partial<Record<ScraperBank, ScrapedBalance>>,
    debits: Debit[], today: string,
  ): void {
    let state = this.state();
    let changed = false;
    const withCards = applyCardCycles(state, cycles, uuid);
    if (withCards) { state = withCards; changed = true; }
    for (const s of services) {
      const next = applyServices(state, s.items, s.updatedAt, uuid, today);
      if (next) { state = next; changed = true; }
    }
    // Once totals and bills are in place, match debits against them.
    const reconciled = applyReconciliation(state, debits);
    if (reconciled) { state = reconciled; changed = true; }
    // Last: what is carried to next month depends on what is still unpaid.
    const withBalances = applyBalances(state, saldos, today);
    if (withBalances) { state = withBalances; changed = true; }
    if (!changed) return;
    this.state.set(state);
    this.save();
  }

  // ── Derived ───────────────────────────────────────────────────────────────

  calcSummary(month: MonthData): MedioSummary[] { return calcSummary(month); }
  calcPaidSummary(month: MonthData): PaidSummary { return calcPaidSummary(month); }

  private patchMonth(id: string, patch: (m: MonthData) => Partial<MonthData>): void {
    this.state.update(s => carryBalance({
      ...s,
      months: s.months.map(m => m.id === id ? { ...m, ...patch(m) } : m),
    }, today()));
    this.save();
  }

  private save(): void {
    this.firestore.save(this.state());
  }
}
