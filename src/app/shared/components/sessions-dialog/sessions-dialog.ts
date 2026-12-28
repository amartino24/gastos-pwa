import { Component, computed, inject, signal } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { ExpenseItem } from '../../../core/models';
import { SessionFrequency, setFrequency } from '../../../core/domain/sessions';
import { formatArs, parseArs } from '../../utils/currency';

export interface SessionsDialogData {
  item: ExpenseItem;
  year: number;
  month: number;
}

/** What the user chose: a frequency, or going back to a single payment. */
export type SessionsDialogResult = SessionFrequency | 'single';

const DEFAULT_TIMES = 4;

@Component({
  selector: 'app-sessions-dialog',
  imports: [DecimalPipe, MatDialogModule, MatButtonModule, MatFormFieldModule, MatInputModule, MatSelectModule],
  template: `
    <h2 mat-dialog-title>{{ data.item.name }} por sesiones</h2>
    <mat-dialog-content>
      <div style="display:flex;flex-direction:column;gap:12px;padding-top:8px">
        <mat-form-field appearance="outline">
          <mat-label>Precio por sesión</mat-label>
          <span matTextPrefix>$&nbsp;</span>
          <input matInput type="text" inputmode="numeric" autocomplete="off" [value]="fmtArs(price())"
            (input)="price.set(parse($any($event.target).value))" />
        </mat-form-field>
        <mat-form-field appearance="outline">
          <mat-label>Frecuencia</mat-label>
          <mat-select [value]="weekday()" (selectionChange)="weekday.set($event.value)">
            <mat-option [value]="-1">Veces por mes</mat-option>
            @for (d of days; track d.value) {
              <mat-option [value]="d.value">Todos los {{ d.label }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        @if (weekday() === -1) {
          <mat-form-field appearance="outline">
            <mat-label>Veces por mes</mat-label>
            <input matInput type="number" min="1" max="31" [value]="times()"
              (input)="times.set($any($event.target).valueAsNumber)" />
          </mat-form-field>
        }
        @if (preview(); as p) {
          <p style="margin:0" aria-live="polite">
            Este mes: {{ p.sessions!.count }} × \${{ p.sessions!.price | number:'1.0-0':'es-AR' }}
            = <strong>\${{ p.amount | number:'1.0-0':'es-AR' }}</strong>
          </p>
        }
      </div>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      @if (data.item.sessions) {
        <button mat-button type="button" style="margin-right:auto" (click)="ref.close('single')">Un solo pago</button>
      }
      <button mat-button type="button" mat-dialog-close>Cancelar</button>
      <button mat-button type="button" color="primary" [disabled]="!preview()" (click)="ref.close(frequency()!)">Guardar</button>
    </mat-dialog-actions>
  `,
})
export class SessionsDialog {
  protected ref = inject<MatDialogRef<SessionsDialog, SessionsDialogResult>>(MatDialogRef);
  protected data = inject<SessionsDialogData>(MAT_DIALOG_DATA);
  protected readonly fmtArs = formatArs;
  protected readonly parse = parseArs;
  protected readonly days = [
    { value: 1, label: 'lunes' }, { value: 2, label: 'martes' }, { value: 3, label: 'miércoles' },
    { value: 4, label: 'jueves' }, { value: 5, label: 'viernes' }, { value: 6, label: 'sábados' },
    { value: 0, label: 'domingos' },
  ];

  private plan = this.data.item.sessions;
  protected price = signal(this.plan?.price ?? Math.round(this.data.item.amount / DEFAULT_TIMES));
  /** -1 = a number of times per month. */
  protected weekday = signal(this.plan?.weekday ?? -1);
  protected times = signal(this.plan?.times ?? DEFAULT_TIMES);

  protected frequency = computed<SessionFrequency | null>(() => {
    const price = this.price();
    const times = this.times();
    if (!(price > 0)) return null;
    if (this.weekday() !== -1) return { price, weekday: this.weekday() };
    return Number.isInteger(times) && times >= 1 && times <= 31 ? { price, times } : null;
  });

  protected preview = computed(() => {
    const f = this.frequency();
    return f && setFrequency(this.data.item, f, this.data.year, this.data.month, '');
  });
}
