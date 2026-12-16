import { describe, expect, it } from 'vitest';
import { Ciclo } from '@/types';
import {
  aplicarCorreccion,
  CorreccionCiclo,
  esCicloActivo,
  estadoMadreTrasCorregir,
  estadoTrasParto,
  siguienteCiclo,
} from '@/lib/ciclos';

const HOY = '2026-12-15';

const ciclo = (id: string, numeroCiclo: number, intento: number, estadoCiclo: Ciclo['estadoCiclo'], extra: Partial<Ciclo> = {}): Ciclo => ({
  id,
  madreId: 'm1',
  numeroCiclo,
  intento,
  fechaCruce: '2026-01-10',
  tipoCruce: 'monta_natural',
  estadoCiclo,
  fechaCreacion: '2026-01-10T12:00:00.000Z',
  fechaActualizacion: '2026-01-10T12:00:00.000Z',
  ...extra,
});

const parto = (fechaPartoReal: string, extra = {}) => ({
  fechaPartoReal,
  nacidosTotales: 0,
  nacidosVivos: 10,
  nacidosMuertos: 1,
  momias: 0,
  ...extra,
});
const destete = (fechaDestete: string) => ({ fechaDestete, destetados: 9, muertesLactancia: 1 });
const fallo = { fechaFallo: '2026-02-05', motivoFallo: 'repitio_celo' as const };

const corregir = (c: Ciclo, otros: Ciclo[], correccion: CorreccionCiclo, hoy = HOY) =>
  aplicarCorreccion(c, otros, correccion, hoy, '2026-12-15T10:00:00.000Z');

describe('siguienteCiclo con sin_datos', () => {
  it('después de un sin_datos empieza el ciclo siguiente, intento 1', () => {
    expect(siguienteCiclo([ciclo('a', 1, 1, 'finalizado'), ciclo('b', 2, 1, 'sin_datos')])).toEqual({ numeroCiclo: 3, intento: 1 });
    expect(siguienteCiclo([ciclo('b', 2, 2, 'sin_datos')])).toEqual({ numeroCiclo: 3, intento: 1 });
  });

  it('sin_datos es un ciclo cerrado, no activo', () => {
    expect(esCicloActivo(ciclo('a', 1, 1, 'sin_datos'))).toBe(false);
    expect(esCicloActivo(ciclo('a', 1, 1, 'fallido'))).toBe(false);
    expect(esCicloActivo(ciclo('a', 1, 1, 'lactancia'))).toBe(true);
    expect(esCicloActivo(ciclo('a', 1, 1, 'gestacion'))).toBe(true);
  });
});

describe('estadoTrasParto', () => {
  it('con destete: finalizado', () => {
    expect(estadoTrasParto(true, false, '2026-12-10', HOY)).toBe('finalizado');
  });
  it('sin destete: lactancia si es reciente y no hay ciclo posterior', () => {
    expect(estadoTrasParto(false, false, '2026-12-10', HOY)).toBe('lactancia');
  });
  it('sin destete: finalizado si hay ciclo posterior', () => {
    expect(estadoTrasParto(false, true, '2026-12-10', HOY)).toBe('finalizado');
  });
  it('sin destete: finalizado si el parto fue hace 60 días o más', () => {
    expect(estadoTrasParto(false, false, '2026-10-16', HOY)).toBe('finalizado'); // 60 días
    expect(estadoTrasParto(false, false, '2026-10-17', HOY)).toBe('lactancia'); // 59 días
  });
});

describe('aplicarCorreccion', () => {
  it('fallido -> parió con destete: finalizado y limpia el fallo', () => {
    const c = ciclo('c1', 1, 1, 'fallido', { ...fallo, observacionesFallo: 'x', traspasos: [{ id: 't', tipo: 'recibe' }] });
    const r = corregir(c, [c], { resultado: 'partio', parto: parto('2026-05-05'), destete: destete('2026-06-05') });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ciclo.estadoCiclo).toBe('finalizado');
    expect(r.ciclo.fechaFallo).toBeUndefined();
    expect(r.ciclo.motivoFallo).toBeUndefined();
    expect(r.ciclo.observacionesFallo).toBeUndefined();
    expect('fechaFallo' in r.ciclo).toBe(false);
    expect(r.ciclo.nacidosTotales).toBe(11);
    expect(r.ciclo.traspasos).toHaveLength(1);
    expect(r.ciclo.fechaActualizacion).toBe('2026-12-15T10:00:00.000Z');
  });

  it('parió sin destete: lactancia si es reciente y es el último ciclo', () => {
    const c = ciclo('c1', 1, 1, 'sin_datos', { fechaCruce: '2026-08-20' });
    const r = corregir(c, [c], { resultado: 'partio', parto: parto('2026-12-10') });
    expect(r.ok && r.ciclo.estadoCiclo).toBe('lactancia');
  });

  it('parió sin destete: finalizado si hay un ciclo posterior', () => {
    const c = ciclo('c1', 1, 1, 'sin_datos', { fechaCruce: '2026-08-20' });
    const sig = ciclo('c2', 2, 1, 'finalizado');
    const r = corregir(c, [c, sig], { resultado: 'partio', parto: parto('2026-12-10') });
    expect(r.ok && r.ciclo.estadoCiclo).toBe('finalizado');
  });

  it('parió sin destete: finalizado si el parto es de hace 60 días o más', () => {
    const c = ciclo('c1', 1, 1, 'sin_datos');
    const r = corregir(c, [c], { resultado: 'partio', parto: parto('2026-05-05') });
    expect(r.ok && r.ciclo.estadoCiclo).toBe('finalizado');
  });

  it('parió -> no preñó: quita todos los datos de parto y destete pero conserva traspasos y tratamientos', () => {
    const c = ciclo('c1', 1, 1, 'finalizado', {
      ...parto('2026-05-05', { nacidosTotales: 11, ballicos: 1, sala: '2', jaula: '3', observacionesParto: 'o' }),
      ...destete('2026-06-05'),
      causaBajas: 'aplastados',
      tratamientos: [{ id: 'r', para: 'madre', descripcion: 'hierro' }],
      traspasos: [{ id: 't', tipo: 'traspasa' }],
    });
    const r = corregir(c, [c], { resultado: 'no_prenio', fallo });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.ciclo.estadoCiclo).toBe('fallido');
    for (const k of ['fechaPartoReal', 'nacidosTotales', 'nacidosVivos', 'nacidosMuertos', 'momias', 'ballicos', 'sala',
      'jaula', 'observacionesParto', 'fechaDestete', 'destetados', 'muertesLactancia', 'causaBajas']) {
      expect(k in r.ciclo).toBe(false);
    }
    expect(r.ciclo.fechaFallo).toBe('2026-02-05');
    expect(r.ciclo.tratamientos).toHaveLength(1);
    expect(r.ciclo.traspasos).toHaveLength(1);
  });

  it('sin datos limpia el resultado', () => {
    const c = ciclo('c1', 1, 1, 'fallido', fallo);
    const r = corregir(c, [c], { resultado: 'sin_datos' });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.ciclo.estadoCiclo).toBe('sin_datos');
      expect('fechaFallo' in r.ciclo).toBe(false);
    }
  });

  it('sigue en gestación solo si no hay ciclo posterior', () => {
    const c = ciclo('c1', 1, 1, 'fallido', fallo);
    expect(corregir(c, [c], { resultado: 'gestacion' }).ok).toBe(true);
    const sig = ciclo('c2', 1, 2, 'fallido', fallo);
    const r = corregir(c, [c, sig], { resultado: 'gestacion' });
    expect(r.ok).toBe(false);
  });

  it('nunca deja dos ciclos activos', () => {
    const c = ciclo('c1', 1, 1, 'sin_datos');
    const activo = ciclo('c2', 2, 1, 'gestacion');
    const r = corregir(c, [c, activo], { resultado: 'partio', parto: parto('2026-12-10') });
    // hay ciclo posterior => finalizado, no activo: permitido
    expect(r.ok && r.ciclo.estadoCiclo).toBe('finalizado');
    const previo = ciclo('c0', 1, 1, 'lactancia');
    const c2 = ciclo('c3', 2, 1, 'sin_datos');
    const r2 = corregir(c2, [previo, c2], { resultado: 'gestacion' });
    expect(r2.ok).toBe(false);
    if (r2.ok === false) expect(r2.error).toMatch(/otro ciclo activo/);
  });

  it('valida las fechas y los números', () => {
    const c = ciclo('c1', 1, 1, 'sin_datos');
    expect(corregir(c, [c], { resultado: 'partio', parto: parto('2026-12-20') }).ok).toBe(false); // futuro
    expect(corregir(c, [c], { resultado: 'partio', parto: parto('2026-01-10') }).ok).toBe(false); // mismo día del cruce
    expect(corregir(c, [c], { resultado: 'partio', parto: parto('2026-05-05', { nacidosVivos: -1 }) }).ok).toBe(false);
    expect(corregir(c, [c], { resultado: 'partio', parto: parto('2026-05-05'), destete: destete('2026-05-05') }).ok).toBe(false);
    expect(corregir(c, [c], { resultado: 'partio', parto: parto('2026-05-05'), destete: destete('2027-01-01') }).ok).toBe(false);
    expect(corregir(c, [c], { resultado: 'no_prenio', fallo: { ...fallo, fechaFallo: '2026-01-09' } }).ok).toBe(false);
    expect(corregir(c, [c], { resultado: 'no_prenio', fallo: { ...fallo, fechaFallo: '2027-01-01' } }).ok).toBe(false);
    expect(corregir(c, [c], { resultado: 'no_prenio', fallo }).ok).toBe(true);
  });
});

describe('estadoMadreTrasCorregir', () => {
  it('sigue al ciclo más reciente', () => {
    const a = ciclo('a', 1, 1, 'finalizado');
    expect(estadoMadreTrasCorregir(ciclo('b', 2, 1, 'gestacion'), [a])).toBe('gestacion');
    expect(estadoMadreTrasCorregir(ciclo('b', 2, 1, 'lactancia'), [a])).toBe('lactancia');
    expect(estadoMadreTrasCorregir(ciclo('b', 2, 1, 'fallido'), [a])).toBe('vacia');
    expect(estadoMadreTrasCorregir(ciclo('b', 2, 1, 'sin_datos'), [a])).toBe('vacia');
  });
  it('no cambia a la madre si no es su ciclo más reciente', () => {
    const a = ciclo('a', 1, 1, 'fallido');
    const b = ciclo('b', 2, 1, 'gestacion');
    expect(estadoMadreTrasCorregir(a, [a, b])).toBeUndefined();
  });
});
