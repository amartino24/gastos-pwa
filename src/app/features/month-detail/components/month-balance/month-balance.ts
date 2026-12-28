import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { MONTH_NAMES, MonthData } from '../../../../core/models';
import { CardsService } from '../../../../core/services/cards';
import { MonthsService } from '../../../../core/services/months';
import { pendingOf, projectBalance } from '../../../../core/domain/projection';
import { UsdPipe } from '../../../../shared/pipes/usd.pipe';
import { arDay, updatedAgo } from '../../../../shared/utils/cards';
import { formatArs } from '../../../../shared/utils/currency';

/** What is left to pay and how the bank accounts end up after paying it. */
@Component({
  selector: 'app-month-balance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, UsdPipe],
  template: `
    @if (projection(); as p) {
      <section class="balance" aria-labelledby="month-balance-title">
        <h2 id="month-balance-title">Cómo quedo</h2>
        <div class="row"><span>Tengo en el banco</span><span class="val">\${{ fmt(p.tengo) }}</span></div>
        @for (m of p.faltan; track m.id) {
          <div class="row">
            <span>Falta pagar{{ p.faltan.length > 1 ? ' de ' + names[m.month - 1].toLowerCase() : '' }}</span>
            <span class="val">−\${{ fmt(m.amount) }}</span>
          </div>
        }
        <div class="row result" [class.neg]="p.queda < 0">
          <span>{{ p.queda < 0 ? 'Me faltan' : 'Me quedan' }}</span>
          <span class="val">
            \${{ fmt(abs(p.queda)) }}
            @if (abs(p.queda) | usd: month().exchangeRate; as usd) {
              <small>US$ {{ usd | number:'1.0-0':'es-AR' }}</small>
            }
          </span>
        </div>
        @if (cash()) {
          <p class="hint">Aparte, en efectivo falta pagar <strong>\${{ fmt(cash()) }}</strong>.</p>
        }
        <p class="hint">
          Saldo leído {{ ago(p.updatedAt) }}.
          @if (p.usd >= 1) { También tenés US$ {{ p.usd | number:'1.0-0':'es-AR' }} en cuentas. }
        </p>
      </section>
    }
  `,
  styles: [`
    .balance {
      background: var(--g-surface); border: 1px solid var(--g-line); border-radius: 20px;
      padding: 16px; margin-bottom: 12px; display: flex; flex-direction: column; gap: 8px;
    }
    h2 { margin: 0; font-size: 1.0625rem; font-weight: 700; }
    .row { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; font-size: 0.9375rem; color: var(--g-ink-2); }
    .val { font-weight: 600; color: var(--g-ink); font-variant-numeric: tabular-nums; text-align: right; }
    .result { border-top: 1px solid var(--g-line-soft); padding-top: 8px; font-weight: 700; color: var(--g-accent); }
    .result .val { font-size: 1.25rem; font-weight: 700; color: inherit; }
    .result.neg { color: var(--g-warn); }
    small { display: block; font-size: 0.75rem; font-weight: 500; color: var(--g-ink-2); }
    .hint { margin: 0; font-size: 0.75rem; color: var(--g-ink-2); }
  `],
})
export class MonthBalanceComponent {
  readonly month = input.required<MonthData>();

  private readonly cards = inject(CardsService);
  private readonly monthsService = inject(MonthsService);

  protected readonly fmt = formatArs;
  protected readonly abs = Math.abs;
  protected readonly names = MONTH_NAMES;

  protected readonly projection = computed(() => projectBalance(
    this.monthsService.months(), this.month().id, this.cards.saldos(), arDay(new Date().toISOString()).slice(0, 7),
  ));
  protected readonly cash = computed(() => pendingOf(this.month(), 'efectivo'));

  protected ago(iso: string): string {
    return updatedAgo(iso, new Date());
  }
}
