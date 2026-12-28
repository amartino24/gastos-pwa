import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MonthsService } from '../../../../core/services/months';
import { ExpenseItem, MEDIO_LABELS, Medio, MonthData } from '../../../../core/models';
import { itemsOf, medioTotal, sortForDisplay } from '../../../../core/domain/month-logic';
import { changeCount, paidAmount, removeSessions, setFrequency, toggleSession } from '../../../../core/domain/sessions';
import { AddItemDialog } from '../../../../shared/components/add-item-dialog/add-item-dialog';
import { ConfirmDialog } from '../../../../shared/components/confirm-dialog/confirm-dialog';
import { SessionsDialog, SessionsDialogResult } from '../../../../shared/components/sessions-dialog/sessions-dialog';
import { UsdPipe } from '../../../../shared/pipes/usd.pipe';
import { formatArs, parseArs } from '../../../../shared/utils/currency';
import { arDay } from '../../../../shared/utils/cards';
import { shortDate } from '../../../../shared/utils/dates';

/** One payment-method section (Banco or Efectivo): its items, totals and, for Banco, the projected cards. */
@Component({
  selector: 'app-medio-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, MatIconModule, MatMenuModule, UsdPipe],
  templateUrl: './medio-section.html',
  styleUrl: './medio-section.scss',
})
export class MedioSectionComponent {
  month = input.required<MonthData>();
  medio = input.required<Medio>();

  private monthsService = inject(MonthsService);
  private dialog = inject(MatDialog);

  protected readonly fmtArs = formatArs;
  protected readonly shortDate = shortDate;
  protected readonly paidAmount = paidAmount;
  label = computed(() => MEDIO_LABELS[this.medio()]);
  otherLabel = computed(() => MEDIO_LABELS[this.medio() === 'banco' ? 'efectivo' : 'banco']);
  items = computed(() => sortForDisplay(itemsOf(this.month(), this.medio())));
  total = computed(() => medioTotal(this.month(), this.medio()));
  paidCount = computed(() => this.items().filter(i => i.paid).length);

  private update(item: ExpenseItem): void {
    this.monthsService.updateItem(this.month().id, item);
  }

  togglePaid(item: ExpenseItem): void {
    this.update({ ...item, paid: !item.paid });
  }

  /** One entry per session of the month: the day it was done, or null. */
  slots(item: ExpenseItem): (string | null)[] {
    const plan = item.sessions;
    return plan ? Array.from({ length: plan.count }, (_, i) => plan.done[i] ?? null) : [];
  }

  tapSession(item: ExpenseItem, index: number): void {
    this.update(toggleSession(item, index, arDay(new Date().toISOString())));
  }

  changeSessions(item: ExpenseItem, delta: number): void {
    this.update(changeCount(item, delta));
  }

  editSessions(item: ExpenseItem): void {
    const { year, month } = this.month();
    this.dialog.open<SessionsDialog, unknown, SessionsDialogResult>(SessionsDialog, {
      data: { item, year, month }, width: '340px',
    }).afterClosed().subscribe(r => {
      if (!r) return;
      this.update(r === 'single' ? removeSessions(item) : setFrequency(item, r, year, month, arDay(new Date().toISOString())));
    });
  }

  rename(item: ExpenseItem, value: string): void {
    const name = value.trim();
    if (name && name !== item.name) this.update({ ...item, name });
  }

  setAmount(item: ExpenseItem, el: HTMLInputElement): void {
    const amount = parseArs(el.value);
    el.value = formatArs(amount);
    if (amount !== item.amount) this.update({ ...item, amount });
  }

  moveToOther(item: ExpenseItem): void {
    this.update({ ...item, medio: item.medio === 'banco' ? 'efectivo' : 'banco' });
  }

  add(): void {
    this.dialog.open(AddItemDialog, { data: { title: `Agregar a ${this.label()}` }, width: '320px' })
      .afterClosed().subscribe(r => {
        if (r?.name) this.monthsService.addItem(this.month().id, this.medio(), r.name, Number(r.amount) || 0);
      });
  }

  remove(item: ExpenseItem): void {
    this.dialog.open(ConfirmDialog, {
      data: { title: 'Eliminar gasto', message: `¿Eliminás "${item.name}"?`, confirmLabel: 'Eliminar' },
    }).afterClosed().subscribe(ok => {
      if (ok) this.monthsService.removeItem(this.month().id, item.id);
    });
  }
}
