import { Ciclo, Madre } from '@/types';
import { aFechaPura } from '@/lib/fechas';

export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];

export interface FilaMes {
  mes: number;                 // 1..12
  etiqueta: string;
  servicios: number;
  inseminacion: number;
  vacias: number;
  descartes: number;
  partos: number;
  nacidosTotales: number;
  vivos: number;
  muertos: number;
  ballicos: number;
  momias: number;
  pesoNacimiento?: number;     // promedio de los partos con dato
  destetes: number;
  destetados: number;
  pesoDestete?: number;
  bajas: number;
  promDestetadosPorMadre?: number;
}

export interface ResumenMensual {
  anio: number;
  meses: FilaMes[];
  total: FilaMes;
}

// Año y mes (1..12) de una fecha de calendario; undefined si no se puede leer.
function anioMes(fecha?: string): { anio: number; mes: number } | undefined {
  const pura = aFechaPura(fecha);
  if (!pura) return undefined;
  const [anio, mes] = pura.split('-').map(Number);
  return { anio, mes };
}

const suma = (valores: (number | undefined)[]) => valores.reduce<number>((t, v) => t + (v ?? 0), 0);

function promedio(valores: (number | undefined)[]): number | undefined {
  const conDato = valores.filter((v): v is number => typeof v === 'number');
  return conDato.length ? conDato.reduce((t, v) => t + v, 0) / conDato.length : undefined;
}

// Años que aparecen en alguna fecha de los datos (de mayor a menor).
export function aniosConDatos(madres: Madre[], ciclos: Ciclo[]): number[] {
  const anios = new Set<number>();
  const agregar = (f?: string) => {
    const am = anioMes(f);
    if (am) anios.add(am.anio);
  };
  ciclos.forEach(c => {
    agregar(c.fechaCruce);
    agregar(c.fechaPartoReal);
    agregar(c.fechaDestete);
  });
  madres.forEach(m => agregar(m.fechaDescarte));
  return [...anios].sort((a, b) => b - a);
}

function calcular(etiqueta: string, mes: number, descartes: number, servicios: Ciclo[],
  partos: Ciclo[], destetes: Ciclo[]): FilaMes {
  const destetados = suma(destetes.map(c => c.destetados));
  return {
    mes,
    etiqueta,
    servicios: servicios.length,
    inseminacion: servicios.filter(c => c.tipoCruce === 'inseminacion').length,
    vacias: servicios.filter(c => c.estadoCiclo === 'fallido').length,
    descartes,
    partos: partos.length,
    nacidosTotales: suma(partos.map(c => c.nacidosTotales)),
    vivos: suma(partos.map(c => c.nacidosVivos)),
    muertos: suma(partos.map(c => c.nacidosMuertos)),
    ballicos: suma(partos.map(c => c.ballicos)),
    momias: suma(partos.map(c => c.momias)),
    pesoNacimiento: promedio(partos.map(c => c.pesoPromedioNacimiento)),
    destetes: destetes.length,
    destetados,
    pesoDestete: promedio(destetes.map(c => c.pesoPromedioDestete)),
    bajas: suma(destetes.map(c => c.muertesLactancia)),
    promDestetadosPorMadre: destetes.length ? destetados / destetes.length : undefined,
  };
}

export function resumenMensual(madres: Madre[], ciclos: Ciclo[], anio: number): ResumenMensual {
  const delAnio = (fecha?: string) => {
    const am = anioMes(fecha);
    return am && am.anio === anio ? am.mes : undefined;
  };

  const meses = MESES.map((etiqueta, i) => {
    const mes = i + 1;
    return calcular(
      etiqueta,
      mes,
      madres.filter(m => delAnio(m.fechaDescarte) === mes).length,
      ciclos.filter(c => delAnio(c.fechaCruce) === mes),
      ciclos.filter(c => delAnio(c.fechaPartoReal) === mes),
      ciclos.filter(c => delAnio(c.fechaDestete) === mes),
    );
  });

  const total = calcular(
    'Total',
    0,
    madres.filter(m => delAnio(m.fechaDescarte) !== undefined).length,
    ciclos.filter(c => delAnio(c.fechaCruce) !== undefined),
    ciclos.filter(c => delAnio(c.fechaPartoReal) !== undefined),
    ciclos.filter(c => delAnio(c.fechaDestete) !== undefined),
  );

  return { anio, meses, total };
}
