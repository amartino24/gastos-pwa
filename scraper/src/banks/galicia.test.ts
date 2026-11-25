import { describe, expect, it } from 'vitest';
import { forecastNextStatement } from '../forecast.js';
import { parseGaliciaBalances, toAccountMovement, toGaliciaService, toSnapshot } from './galicia.js';

const card = {
  last_digits: '1111',
  brand: 'VISA',
  account_number: 'A1',
  settlement_closing_dates: { previous: '2026-10-30', current: '2026-11-27', next: '2026-12-26' },
  settlement_due_dates: { previous: '2026-11-10', current: '2026-12-09', next: '2027-01-08' },
  settlement_total_payment: [{ currency: 'ARS', amount: '850000.5' }, { currency: 'USD', amount: '12' }],
  settlement_minimum_payment: [{ currency: 'ARS', total_amount: '90000' }],
};

const movements = {
  data: [
    {
      consumptions: [
        { last_four_digits: '1111', receipt_number: 'R1', transaction_date: '2026-11-02', merchant_name: 'SUPER ', installment_plan: 1, installment_number: 1, final_currency: 'ARS', final_amount: 1000, credit_account: 'A1' },
        { last_four_digits: '1111', receipt_number: 'R2', transaction_date: '2026-08-15', merchant_name: 'TV', installment_plan: 6, installment_number: 4, final_currency: 'ARS', final_amount: 500, credit_account: 'A1' },
        { last_four_digits: '2222', receipt_number: 'R3', transaction_date: '2026-11-03', merchant_name: 'OTRA CUENTA', installment_plan: 1, installment_number: 1, final_currency: 'ARS', final_amount: 999, credit_account: 'B2' },
      ],
      adjustments: [{ transaction_date: '2026-11-04', operation_description: 'DEVOLUCION', transaction_amount: '-200.50', transaction_currency: 'ARS', receipt_number: '9' }],
      authorizations: [
        { transaction_date: '2026-11-07', merchant_name: 'MC DONALD S   ', installment_plan: 1, transaction_currency: 'ARS', transaction_amount: '28500', currency: 'USD', amount: '19.46', last_four_digits: '1111' },
        { transaction_date: '2026-11-07', merchant_name: 'NETFLIX   ', installment_plan: 1, transaction_currency: 'USD', transaction_amount: '9.99', currency: 'USD', amount: '9.99', last_four_digits: '1111' },
      ],
      totals: { total_amount_pesos: '1500', total_amount_dollars: '0' },
    },
  ],
};

describe('galicia toSnapshot', () => {
  it('maps consumptions, adjustments and authorizations of the right account', () => {
    const s = toSnapshot(card, movements, '2026-11-08');
    expect(s.tarjeta).toBe('Visa ···1111');
    expect(s.cierre).toBe('2026-11-27');
    expect(s.vencimiento).toBe('2026-12-09');
    expect(s.totalBanco).toEqual({ ARS: 1500, USD: 0 });
    expect(s.pendientes.map(m => m.descripcion)).toEqual(['SUPER', 'TV', 'DEVOLUCION', 'MC DONALD S', 'NETFLIX']);
    expect(s.pendientes[1]!.cuota).toEqual({ actual: 4, total: 6 });
    // pending authorizations bill in the operation's currency, not their USD equivalent
    expect(s.pendientes[3]).toMatchObject({ moneda: 'ARS', monto: 28500, pendiente: true });
    expect(s.pendientes[4]).toMatchObject({ moneda: 'USD', monto: 9.99, pendiente: true });
    expect(forecastNextStatement(s)).toMatchObject({ ARS: 1299.5 + 28500, USD: 9.99 });
  });

  it('reads the last closed statement with its real total', () => {
    expect(toSnapshot(card, movements, '2026-11-08').cerrado).toEqual({
      cierre: '2026-10-30', vencimiento: '2026-11-10', ARS: 850000.5, USD: 12, minimo: 90000,
    });
    // after the current closing passes, that one becomes the closed statement
    expect(toSnapshot(card, movements, '2026-11-28').cerrado).toMatchObject({ cierre: '2026-11-27', vencimiento: '2026-12-09' });
  });

  it('uses the next closing once the current one has passed', () => {
    const s = toSnapshot(card, movements, '2026-11-28');
    expect(s.cierre).toBe('2026-12-26');
    expect(s.vencimiento).toBe('2027-01-08');
  });
});

describe('parseGaliciaBalances', () => {
  it('sums each currency from the accessible labels', () => {
    expect(parseGaliciaBalances(['Saldo en Pesos 12.345,67', 'Saldo en Dolares 1,50', 'Saldo en Pesos 100'])).toEqual({ ARS: 12445.67, USD: 1.5 });
    expect(parseGaliciaBalances(['Saldo en Pesos -500,00'])).toEqual({ ARS: -500, USD: 0 });
  });
});

describe('galicia bills and account movements', () => {
  it('maps a published debt, named by its alias', () => {
    expect(toGaliciaService({
      CompanyName: 'ARCA Mon físicas', AliasServicio: 'Monotributo', DigitalPaymentID: '20123456789',
      BillDueDate: '20/11/2026', Amount: 84612.93, CurrencyShortDescription: '$', TienePagoAutomatico: false,
      Empresa: { Code: 'AFIP', Description: 'ARCA Mon físicas' },
    })).toEqual([{
      key: 'galicia:AFIP:456789', empresa: 'Monotributo', rubro: 'ARCA Mon físicas',
      vencimiento: '2026-11-20', importe: 84612.93, moneda: 'ARS', automatico: false,
    }]);
  });

  it('maps account movements with debits negative', () => {
    expect(toAccountMovement({ ID: 'a', Fecha: '08/11/2026', DescripcionAMostrar: 'Pago tarjeta visa', ImporteDebito: '-1.518.923,09', ImporteCredito: '0,00', SaldoParcial: 23707.5 }))
      .toEqual([{ id: '2026-11-08_-151892309_2370750', fecha: '2026-11-08', descripcion: 'Pago tarjeta visa', monto: -1518923.09, moneda: 'ARS', saldo: 23707.5 }]);
    expect(toAccountMovement({ Fecha: '01/11/2026', DescripcionAMostrar: 'Ingreso', ImporteDebito: '0,00', ImporteCredito: '2.000.000,00', EsMovimientoPendiente: true }))
      .toEqual([{ fecha: '2026-11-01', descripcion: 'Ingreso', monto: 2000000, moneda: 'ARS', pendiente: true }]);
  });

  it('gives the same id to the same movement across responses (bank ID is a per-response UUID)', () => {
    const raw = { Fecha: '11/11/2026', DescripcionAMostrar: 'Reintegro', ImporteDebito: '0,00', ImporteCredito: '7.125,00', SaldoParcial: '23.707,16' };
    const [a] = toAccountMovement({ ...raw, ID: 'ec527c8b-6c0f-4eac-9525-c84146cc5985' });
    const [b] = toAccountMovement({ ...raw, ID: '9ca2a8d0-9d92-4eee-bce3-6c8d6558bdb7' });
    expect(a.id).toBe(b.id);
  });
});
