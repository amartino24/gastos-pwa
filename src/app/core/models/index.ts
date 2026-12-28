/** How an expense gets paid. Everything that isn't cash goes through the bank. */
export type Medio = 'banco' | 'efectivo';
export const MEDIOS: readonly Medio[] = ['banco', 'efectivo'];

export interface ExpenseItem {
  id: string;
  name: string;
  amount: number;
  medio: Medio;
  paid?: boolean;
  /** Links the expense to a bank bill (kept when copied to the next month). */
  serviceKey?: string;
  /** Last bill applied by the scraper (see core/domain/service-sync.ts). */
  auto?: ExpenseAuto;
  /** Account debit that paid it (see core/domain/reconcile.ts). Once set, never re-marked. */
  paidBy?: PaidBy;
  /** Paid once per session (therapist, haircut…); `amount` and `paid` follow it (see core/domain/sessions.ts). */
  sessions?: SessionPlan;
}

/** Either weekly on a `weekday`, or a fixed number of `times` per month. */
export interface SessionPlan {
  price: number;
  weekday?: number; // 0 = Sunday
  times?: number;
  /** Sessions of this month; can be adjusted by hand without changing the frequency. */
  count: number;
  /** Day each session was marked as done, oldest first (YYYY-MM-DD). */
  done: string[];
}

export interface PaidBy {
  bank: ScraperBank;
  fecha: string; // YYYY-MM-DD
  descripcion: string;
  monto: number;
}

export interface ExpenseAuto {
  empresa: string;
  vencimiento: string;
  importe: number;
  moneda: 'ARS' | 'USD';
  automatico: boolean;
  updatedAt: string;
  /** Last amount written automatically; a hand-edited amount stops being overwritten. */
  appliedAmount?: number;
  /** Auto-debit already marked as paid once (so unchecking it by hand sticks). */
  paidMarked?: boolean;
}

export interface BankAccountStatement {
  filename: string;
  extractedAmount: number;
  uploadedAt: string;
}

/** A credit-card / bank statement. Always paid from Banco. */
export interface BankAccount {
  id: string;
  name: string;
  total: number;
  paid?: boolean;
  fechaCierre?: string;      // ISO date YYYY-MM-DD
  fechaVencimiento?: string; // ISO date YYYY-MM-DD
  statement?: BankAccountStatement;
  /** Filled automatically from the card scraper (see core/domain/card-sync.ts). */
  auto?: BankAccountAuto;
  /** Account debit that paid the statement (see core/domain/reconcile.ts). */
  paidBy?: PaidBy;
}

export interface BankAccountAuto {
  bank: ScraperBank;
  tarjeta: string;
  updatedAt: string;
  ars: number;
  usd: number;
  /** True once the bank closed the statement: ars/usd are the real amount to pay. */
  final?: boolean;
  minimo?: number;
  /** Last total written automatically; if the user changed `total`, we stop overwriting it. */
  appliedTotal?: number;
  movimientos: ScrapedMovement[];
}

/** Money already available (sobrante) and the extra to keep (paraUsar), per medio. */
export interface MedioBalance {
  sobrante: number;
  paraUsar: number;
  /** Banco only: sobrante filled from the bank accounts' balances (see core/domain/balance-sync.ts). */
  sobranteAuto?: SobranteAuto;
}

export interface SobranteAuto {
  updatedAt: string;
  /** Balance per bank at that time. */
  bancos: Partial<Record<ScraperBank, { ARS: number; USD: number }>>;
  /** Balances minus what the month before still had to pay. A sobrante different from it was edited by hand. */
  applied: number;
}

export interface MonthData {
  id: string;            // YYYY-MM
  year: number;
  month: number;         // 1-12
  exchangeRate: number;  // real ARS/USD rate, entered by the user
  items: ExpenseItem[];
  bankAccounts: BankAccount[];
  balances: Record<Medio, MedioBalance>;
  /** USD actually sold this month. Statistic only. */
  usdVendidos?: number;
  notes?: string;
}

export interface Template {
  items: ExpenseItem[];
  bankAccounts: BankAccount[];
  paraUsar: Record<Medio, number>;
}

export interface AppState {
  version: 2;
  months: MonthData[];
  template: Template;
}

export interface MedioSummary {
  medio: Medio;
  totalGastos: number;
  sobrante: number;
  diferencia: number;
  paraUsar: number;
  arsNecesarios: number;
  usdNecesarios: number;
}

export interface PaidSummary {
  totalItems: number;
  paidItems: number;
  totalARS: number;
  paidARS: number;
  pendingARS: number;
}

export type MonthSource = 'previous' | 'template';

export const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export const SCRAPER_BANK_LABELS: Record<'santander' | 'galicia' | 'mercadopago', string> = {
  santander: 'Santander',
  galicia: 'Galicia',
  mercadopago: 'Mercado Pago',
};

export const MEDIO_LABELS: Record<Medio, string> = {
  banco: 'Banco',
  efectivo: 'Efectivo',
};

// ── Card consumption scraper (written by /scraper into users/{uid}/data/cards) ──

export type ScraperBank = 'santander' | 'galicia' | 'mercadopago';

export interface ScrapedMovement {
  fecha: string; // YYYY-MM-DD
  descripcion: string;
  moneda: 'ARS' | 'USD';
  monto: number;
  cuota?: { actual: number; total: number };
  id?: string;
  pendiente?: boolean;
  /** First day the scraper saw it. */
  vistoDesde?: string;
}

export interface ScrapedCard {
  tarjeta: string;
  cierre?: string;
  vencimiento?: string;
  totalBanco?: { ARS: number; USD: number };
  pendientes: ScrapedMovement[];
  forecast: { ARS: number; USD: number; movimientos: number };
  /** Movements first seen in the last run. */
  nuevos: number;
}

export interface ScrapedBank {
  updatedAt: string;
  ok: boolean;
  error?: string;
  tarjetas?: ScrapedCard[];
}

/** One per card and payment month (month of `vencimiento`); frozen once the bank moves on. */
export interface CardCycle {
  bank: ScraperBank;
  tarjeta: string;
  mesPago: string; // YYYY-MM
  cierre?: string;
  vencimiento: string;
  updatedAt: string;
  /** Estimate while the cycle is open. */
  forecast?: { ARS: number; USD: number };
  totalBanco?: { ARS: number; USD: number };
  pendientes?: ScrapedMovement[];
  /** Real amount to pay, once the bank closed the statement. */
  final?: { ARS: number; USD: number; minimo?: number };
}

/** A pending bill from the bank's "Pagos y servicios" (debit cards excluded). */
export interface ServicePayment {
  key: string;
  empresa: string;
  rubro?: string;
  vencimiento: string; // YYYY-MM-DD
  importe: number;
  moneda: 'ARS' | 'USD';
  automatico: boolean;
}

export interface ScrapedServices {
  updatedAt: string;
  items: ServicePayment[];
}

/** A line of a bank account's movements (debits negative). */
export interface AccountMovement {
  id?: string;
  fecha: string; // YYYY-MM-DD
  descripcion: string;
  monto: number;
  moneda: 'ARS' | 'USD';
  pendiente?: boolean;
  /** Account balance right after this movement. */
  saldo?: number;
}

export interface ScrapedAccountMovements {
  updatedAt: string;
  items: AccountMovement[];
}

export interface ScrapedBalance {
  updatedAt: string;
  ARS: number;
  USD: number;
}

export type CardsDoc = {
  updatedAt?: string;
  saldos?: Partial<Record<ScraperBank, ScrapedBalance>>;
  movimientosCuenta?: Partial<Record<ScraperBank, ScrapedAccountMovements>>;
  /** Every settled account movement seen, per bank → month (YYYY-MM) → stable key. */
  movHist?: Partial<Record<ScraperBank, Record<string, Record<string, AccountMovement>>>>;
  ciclos?: Record<string, CardCycle>;
  servicios?: Partial<Record<ScraperBank, ScrapedServices>>;
} & Partial<Record<ScraperBank, ScrapedBank>>;

/** Manual refresh requests (app → Mac watcher), in users/{uid}/data/scrapeRequests. */
export interface ScrapeRequest {
  requestedAt?: string;
  handledRequest?: string;
  state?: 'waiting' | 'running' | 'idle';
  /** While `waiting`: when the run will start. */
  waitingUntil?: string;
  startedAt?: string;
  finishedAt?: string;
}

export type ScrapeRequestsDoc = { watcher?: { heartbeatAt?: string } } & Partial<Record<ScraperBank, ScrapeRequest>>;

export type RefreshStatus = 'idle' | 'pending' | 'waiting' | 'running';
