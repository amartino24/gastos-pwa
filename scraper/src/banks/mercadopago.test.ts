import { describe, expect, it } from 'vitest';
import { parseUiXml, type UiNode } from '../android.js';
import { isHome, isLoginScreen, parseHomeBalance, parseStatement, patternGrid, promoExit, statementLink, unlockPrompt } from './mercadopago.js';
import { patternPoints } from '../android.js';

const node = (text: string, desc = '', id = ''): UiNode => ({ text, desc, id, clickable: false, bounds: [0, 0, 0, 0] });

describe('mercadopago app parsing', () => {
  it('reads the home balance', () => {
    expect(parseHomeBalance([node('', 'Saldo, 1.664 pesos con 33 centavos Rinde 19.8%  Los últimos 12 meses …')]))
      .toEqual({ ARS: 1664.33, USD: 0 });
    expect(parseHomeBalance([node('Hola')])).toBeNull();
  });

  it('recognizes the home once the card block loaded', () => {
    const saldo = node('', 'Saldo, 494917 pesos con 17 centavos Rinde 18.9%');
    expect(isHome([saldo, node('', 'Total $ 493.853,05 Se debita el 24/nov'), node('Gestionar')])).toBe(true);
    expect(isHome([saldo])).toBe(false);
    expect(isHome([node('Gestionar')])).toBe(false);
  });

  it('reads the statement: dates, totals and movements with cuotas', () => {
    const s = parseStatement([
      node('Resúmenes'),
      node('Noviembre'),
      node('', '1000 pesos argentinos con 5 centavos'),
      node('', '2 dólares'),
      node('Cierra el 18/nov · Vence el 24/nov Detalle de tu resumen'),
      node('', 'Diciembre, deuda 308.570 pesos argentinos'),
      node('Movimientos'),
      node('7 de noviembre'),
      node('NEGOCIO M'), node('', '-28900 pesos argentinos'), node('cargo'), node('Consumo'),
      node('20 de octubre'),
      node('The ToyCompany S R L'), node('', '-24983 pesos argentinos con 35 centavos'), node('cargo'), node('Consumo'), node('Cuota 1 de 6'),
      node('2 de octubre'),
      node('Devolución tienda'), node('', '500 pesos argentinos'), node('abono'),
    ], new Date('2026-11-13T12:00:00'));

    expect(s).toMatchObject({ cierre: '2026-11-18', vencimiento: '2026-11-24', totalBanco: { ARS: 1000.05, USD: 2 } });
    expect(s.pendientes).toEqual([
      { fecha: '2026-11-07', descripcion: 'NEGOCIO M', moneda: 'ARS', monto: 28900 },
      { fecha: '2026-10-20', descripcion: 'The ToyCompany S R L', moneda: 'ARS', monto: 24983.35, cuota: { actual: 1, total: 6 } },
      { fecha: '2026-10-02', descripcion: 'Devolución tienda', moneda: 'ARS', monto: -500 },
    ]);
  });

  it('reads the vencimiento of a closed statement (no "Cierra el" anymore)', () => {
    const s = parseStatement([
      node('Total de noviembre'),
      node('', '493853 pesos argentinos con 05 centavos'),
      node('Vence el 24/nov Detalle de tu resumen'),
      node('Movimientos'),
      node('14 de noviembre'), node('YPF'), node('', '-1000 pesos argentinos'), node('cargo'), node('Consumo'),
    ], new Date('2026-11-20T12:00:00'));
    expect(s).toMatchObject({ cierre: undefined, vencimiento: '2026-11-24', totalBanco: { ARS: 493853.05, USD: 0 } });
    expect(s.pendientes).toEqual([{ fecha: '2026-11-14', descripcion: 'YPF', moneda: 'ARS', monto: 1000 }]);
  });

  it('puts December/January dates in the right year around new year', () => {
    const s = parseStatement([
      node('Cierra el 18/ene · Vence el 24/ene'),
      node('Movimientos'),
      node('28 de diciembre'), node('X'), node('', '-10 pesos argentinos'),
    ], new Date('2027-01-10T12:00:00'));
    expect(s.cierre).toBe('2027-01-18');
    expect(s.pendientes[0]!.fecha).toBe('2026-12-28');
  });

  it('keeps an old cuota in the past when the closing is early in the year', () => {
    const s = parseStatement([
      node('Cierra el 18/ene · Vence el 24/ene'),
      node('Movimientos'),
      node('9 de mayo'), node('X'), node('', '-10 pesos argentinos'), node('Cuota 8 de 9'),
    ], new Date('2026-12-28T12:00:00'));
    expect(s.pendientes[0]!.fecha).toBe('2026-05-09');
  });

  it('reads rows that also carry a summary of the whole movement', () => {
    const s = parseStatement([
      node('Cierra el 18/ene · Vence el 24/ene'),
      node('Movimientos'),
      node('9 de diciembre'),
      node('Tienda, Consumo, 1500 pesos, Cuota 2 de 3'), node('Tienda'), node('', '-1500 pesos argentinos'), node('Consumo'), node('Cuota 2 de 3'),
    ], new Date('2026-12-28T12:00:00'));
    expect(s.pendientes).toEqual([{ fecha: '2026-12-09', descripcion: 'Tienda', moneda: 'ARS', monto: 1500, cuota: { actual: 2, total: 3 } }]);
  });

  it('finds the link to the statement in every known card layout', () => {
    for (const label of ['Ver resumen', 'Ver movimientos', 'Consultar todos']) {
      expect(statementLink([node('Últimos movimientos'), node(label)])!.text).toBe(label);
    }
    expect(statementLink([node('Últimos movimientos')])).toBeUndefined();
  });

  it('finds the way out of a full-screen promo', () => {
    expect(promoExit([node('Elegimos este seguro para vos'), node('Conocer más'), node('Volver al inicio')])!.text).toBe('Volver al inicio');
    expect(promoExit([node('Promo'), node('', 'Cerrar')])!.desc).toBe('Cerrar');
    expect(promoExit([node('', 'Update available'), node('', 'Dismiss update dialog'), node('Update')])!.desc).toBe('Dismiss update dialog');
    expect(promoExit([node('Gestionar'), node('', 'Saldo, 1 pesos')])).toBeUndefined();
  });

  it('finds the button that opens the app-lock grid', () => {
    expect(unlockPrompt([node('Ingresá a la app con tu PIN o patrón'), node('Usar PIN o patrón'), node('Cerrar sesión')])!.text).toBe('Usar PIN o patrón');
    expect(unlockPrompt([node('Cerrar sesión')])).toBeUndefined();
    expect(promoExit([node('Ingresá a la app con tu PIN o patrón'), node('Usar PIN o patrón'), node('Cerrar sesión')])).toBeUndefined();
  });

  it('detects the login screen', () => {
    expect(isLoginScreen([node('Iniciar sesión')])).toBe(true);
    expect(isLoginScreen([node('Ingresar'), node('', 'Saldo, 1 pesos')])).toBe(false);
  });

  it('parses a uiautomator dump', () => {
    const xml = '<hierarchy><node index="0" text="A &amp; B" resource-id="" class="x" content-desc="d" clickable="true" bounds="[1,2][3,4]" /></hierarchy>';
    expect(parseUiXml(xml)).toEqual([{ text: 'A & B', desc: 'd', id: '', clickable: true, bounds: [1, 2, 3, 4] }]);
  });

  it('finds the pattern grid and maps dots to its 3×3 centers', () => {
    expect(patternGrid([node('', '', 'lockPattern')])).toBeDefined();
    expect(patternGrid([node('Desbloqueá con PIN o patrón')])).toBeUndefined();
    expect(patternPoints('1-5-9-6', [150, 1344, 1194, 2388])).toEqual([[324, 1518], [672, 1866], [1020, 2214], [1020, 1866]]);
    expect(patternPoints('1596', [150, 1344, 1194, 2388])).toEqual(patternPoints('1-5-9-6', [150, 1344, 1194, 2388]));
    expect(() => patternPoints('1-2', [0, 0, 300, 300])).toThrow();
    expect(() => patternPoints('1-2-3-0', [0, 0, 300, 300])).toThrow();
  });
});
