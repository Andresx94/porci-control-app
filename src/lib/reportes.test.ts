import { describe, expect, it } from 'vitest';
import { Ciclo, Madre } from '@/types';
import { aniosConDatos, resumenMensual } from '@/lib/reportes';

const ciclo = (extra: Partial<Ciclo>): Ciclo => ({
  id: Math.random().toString(36).slice(2),
  madreId: 'm1',
  numeroCiclo: 1,
  intento: 1,
  fechaCruce: '2026-01-10',
  tipoCruce: 'monta_natural',
  estadoCiclo: 'gestacion',
  ...extra,
} as Ciclo);

const madre = (extra: Partial<Madre>): Madre => ({ id: 'm1', arete: 'M1', estado: 'activa', ...extra } as Madre);

describe('resumenMensual', () => {
  const ciclos = [
    ciclo({ fechaCruce: '2026-01-10', tipoCruce: 'inseminacion', estadoCiclo: 'fallido' }),
    ciclo({ fechaCruce: '2026-01-20' }),
    ciclo({ fechaCruce: '2025-12-31' }),
    ciclo({
      fechaCruce: '2025-10-01', fechaPartoReal: '2026-01-25', nacidosTotales: 12, nacidosVivos: 10,
      nacidosMuertos: 1, momias: 1, ballicos: 2, pesoPromedioNacimiento: 1.4,
      fechaDestete: '2026-02-20', destetados: 9, muertesLactancia: 1, pesoPromedioDestete: 6,
    }),
    ciclo({
      fechaCruce: '2025-10-05', fechaPartoReal: '2026-01-30', nacidosTotales: 8, nacidosVivos: 8,
      nacidosMuertos: 0, momias: 0, pesoPromedioNacimiento: 1.2,
      fechaDestete: '2026-02-25', destetados: 6, muertesLactancia: 2,
    }),
  ];
  const madres = [madre({ fechaDescarte: '2026-03-02', estado: 'descartada' }), madre({ id: 'm2' })];
  const r = resumenMensual(madres, ciclos, 2026);

  it('tiene 12 meses', () => {
    expect(r.meses).toHaveLength(12);
    expect(r.meses[0].etiqueta).toBe('Ene');
  });

  it('cuenta servicios, inseminación y vacías del mes', () => {
    expect(r.meses[0].servicios).toBe(2);
    expect(r.meses[0].inseminacion).toBe(1);
    expect(r.meses[0].vacias).toBe(1);
    expect(r.total.servicios).toBe(2);
  });

  it('suma partos y promedia peso solo con dato', () => {
    const ene = r.meses[0];
    expect(ene.partos).toBe(2);
    expect(ene.nacidosTotales).toBe(20);
    expect(ene.vivos).toBe(18);
    expect(ene.muertos).toBe(1);
    expect(ene.momias).toBe(1);
    expect(ene.ballicos).toBe(2);
    expect(ene.pesoNacimiento).toBeCloseTo(1.3);
  });

  it('suma destetes y promedia', () => {
    const feb = r.meses[1];
    expect(feb.destetes).toBe(2);
    expect(feb.destetados).toBe(15);
    expect(feb.bajas).toBe(3);
    expect(feb.pesoDestete).toBe(6);
    expect(feb.promDestetadosPorMadre).toBe(7.5);
  });

  it('cuenta descartes y deja vacío lo que no tiene datos', () => {
    expect(r.meses[2].descartes).toBe(1);
    expect(r.total.descartes).toBe(1);
    expect(r.meses[5].pesoNacimiento).toBeUndefined();
    expect(r.meses[5].promDestetadosPorMadre).toBeUndefined();
  });

  it('totales del año', () => {
    expect(r.total.partos).toBe(2);
    expect(r.total.destetados).toBe(15);
  });

  it('lista los años presentes, del más reciente al más antiguo', () => {
    expect(aniosConDatos(madres, ciclos)).toEqual([2026, 2025]);
  });
});
