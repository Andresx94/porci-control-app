import { Ciclo, DatosDestete, DatosFallo, DatosParto, EstadoCiclo } from '@/types';
import { diasEntre } from '@/lib/fechas';

export function ordenarCiclos(ciclos: Ciclo[]): Ciclo[] {
  return [...ciclos].sort((a, b) => b.numeroCiclo - a.numeroCiclo || b.intento - a.intento);
}

// Si el último intento no preñó, se repite el mismo ciclo con el intento siguiente
// (en el cuaderno: 2(2) = ciclo 2, segundo intento). Si no, empieza un ciclo nuevo.
export function siguienteCiclo(ciclosMadre: Ciclo[]): { numeroCiclo: number; intento: number } {
  const ultimo = ordenarCiclos(ciclosMadre)[0];
  if (!ultimo) return { numeroCiclo: 1, intento: 1 };
  if (ultimo.estadoCiclo === 'fallido') return { numeroCiclo: ultimo.numeroCiclo, intento: ultimo.intento + 1 };
  return { numeroCiclo: ultimo.numeroCiclo + 1, intento: 1 };
}

export const textoCiclo = (ciclo: Pick<Ciclo, 'numeroCiclo' | 'intento'>) =>
  `Ciclo #${ciclo.numeroCiclo} · ${ciclo.intento}° intento`;

// Estados de un ciclo en curso. 'sin_datos', 'finalizado' y 'fallido' son ciclos cerrados.
export const ESTADOS_ACTIVOS: readonly EstadoCiclo[] = ['cruce', 'gestacion', 'parto', 'lactancia'];

export const esCicloActivo = (c: Pick<Ciclo, 'estadoCiclo'>): boolean => ESTADOS_ACTIVOS.includes(c.estadoCiclo);

// Un parto sin destete registrado se da por cerrado pasados estos días.
export const DIAS_CIERRE_PARTO = 60;

// ---------------------------------------------------------------- corregir resultado
export type ResultadoCiclo = 'no_prenio' | 'partio' | 'sin_datos' | 'gestacion';

export interface CorreccionCiclo {
  resultado: ResultadoCiclo;
  fallo?: DatosFallo;         // si resultado = 'no_prenio'
  parto?: DatosParto;         // si resultado = 'partio'
  destete?: DatosDestete;     // opcional si resultado = 'partio'
}

export type ResultadoCorreccion = { ok: true; ciclo: Ciclo } | { ok: false; error: string };

const CAMPOS_RESULTADO = [
  'fechaFallo', 'motivoFallo', 'observacionesFallo',
  'fechaPartoReal', 'nacidosTotales', 'nacidosVivos', 'nacidosMuertos', 'momias', 'observacionesParto',
  'ballicos', 'sala', 'jaula',
  'fechaDestete', 'destetados', 'muertesLactancia', 'pesoPromedioNacimiento', 'pesoPromedioDestete',
  'observacionesDestete', 'causaBajas',
] as const;

const esEntero = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0;
const esPesoValido = (n: number | undefined) => n === undefined || (Number.isFinite(n) && n >= 0);

// ¿El ciclo `otro` viene después de `c`? (mayor número de ciclo, o el mismo con mayor intento)
export const esPosterior = (otro: Pick<Ciclo, 'numeroCiclo' | 'intento'>, c: Pick<Ciclo, 'numeroCiclo' | 'intento'>) =>
  otro.numeroCiclo > c.numeroCiclo || (otro.numeroCiclo === c.numeroCiclo && otro.intento > c.intento);

// Estado que corresponde a un ciclo que parió. Función pura.
export function estadoTrasParto(tieneDestete: boolean, hayCicloPosterior: boolean, fechaParto: string, hoy: string): EstadoCiclo {
  if (tieneDestete) return 'finalizado';
  if (hayCicloPosterior || diasEntre(fechaParto, hoy) >= DIAS_CIERRE_PARTO) return 'finalizado';
  return 'lactancia';
}

// Valida una corrección y devuelve el ciclo ya corregido (campos del resultado anterior limpios,
// traspasos y tratamientos intactos) o el motivo por el que no se puede. Función pura: no guarda nada.
export function aplicarCorreccion(
  ciclo: Ciclo,
  otrosCiclosMadre: Ciclo[],
  correccion: CorreccionCiclo,
  hoy: string,
  ahora: string = new Date().toISOString(),
): ResultadoCorreccion {
  const otros = otrosCiclosMadre.filter(c => c.id !== ciclo.id);
  const hayPosterior = otros.some(o => esPosterior(o, ciclo));
  const error = (mensaje: string): ResultadoCorreccion => ({ ok: false, error: mensaje });

  const nuevo: Ciclo = { ...ciclo };
  for (const campo of CAMPOS_RESULTADO) delete nuevo[campo];

  switch (correccion.resultado) {
    case 'sin_datos':
      nuevo.estadoCiclo = 'sin_datos';
      break;

    case 'gestacion':
      if (hayPosterior) return error('No puede seguir en gestación: la madre ya tiene un ciclo posterior.');
      nuevo.estadoCiclo = 'gestacion';
      break;

    case 'no_prenio': {
      const f = correccion.fallo;
      if (!f || !f.fechaFallo) return error('Indica la fecha en que se notó que no preñó.');
      if (f.fechaFallo < ciclo.fechaCruce || f.fechaFallo > hoy) return error('La fecha del fallo debe estar entre el cruce y hoy.');
      nuevo.fechaFallo = f.fechaFallo;
      nuevo.motivoFallo = f.motivoFallo;
      if (f.observaciones) nuevo.observacionesFallo = f.observaciones;
      nuevo.estadoCiclo = 'fallido';
      break;
    }

    case 'partio': {
      const p = correccion.parto;
      if (!p || !p.fechaPartoReal) return error('Indica la fecha del parto.');
      if (p.fechaPartoReal > hoy) return error('La fecha del parto no puede ser futura.');
      if (p.fechaPartoReal <= ciclo.fechaCruce) return error('El parto debe ser después del cruce.');
      if (![p.nacidosVivos, p.nacidosMuertos, p.momias].every(esEntero) || (p.ballicos !== undefined && !esEntero(p.ballicos))) {
        return error('Los nacidos, momias y ballicos deben ser números de 0 o más.');
      }
      nuevo.fechaPartoReal = p.fechaPartoReal;
      nuevo.nacidosVivos = p.nacidosVivos;
      nuevo.nacidosMuertos = p.nacidosMuertos;
      nuevo.momias = p.momias;
      nuevo.nacidosTotales = p.nacidosVivos + p.nacidosMuertos + p.momias;
      if (p.ballicos !== undefined) nuevo.ballicos = p.ballicos;
      if (p.sala) nuevo.sala = p.sala;
      if (p.jaula) nuevo.jaula = p.jaula;
      if (p.observaciones) nuevo.observacionesParto = p.observaciones;

      const d = correccion.destete;
      if (d) {
        if (!d.fechaDestete) return error('Indica la fecha del destete.');
        if (d.fechaDestete > hoy) return error('La fecha del destete no puede ser futura.');
        if (d.fechaDestete <= p.fechaPartoReal) return error('El destete debe ser después del parto.');
        if (!esEntero(d.destetados) || !esEntero(d.muertesLactancia)) return error('Los destetados y las muertes deben ser números de 0 o más.');
        if (!esPesoValido(d.pesoPromedioNacimiento) || !esPesoValido(d.pesoPromedioDestete)) return error('Los pesos no pueden ser negativos.');
        nuevo.fechaDestete = d.fechaDestete;
        nuevo.destetados = d.destetados;
        nuevo.muertesLactancia = d.muertesLactancia;
        if (d.pesoPromedioNacimiento !== undefined) nuevo.pesoPromedioNacimiento = d.pesoPromedioNacimiento;
        if (d.pesoPromedioDestete !== undefined) nuevo.pesoPromedioDestete = d.pesoPromedioDestete;
        if (d.causaBajas) nuevo.causaBajas = d.causaBajas;
        if (d.observaciones) nuevo.observacionesDestete = d.observaciones;
      }
      nuevo.estadoCiclo = estadoTrasParto(!!d, hayPosterior, p.fechaPartoReal, hoy);
      break;
    }
  }

  // Nunca dos ciclos activos en la misma madre.
  if (esCicloActivo(nuevo) && otros.some(esCicloActivo)) {
    return error('La madre ya tiene otro ciclo activo. Cierra o corrige ese primero.');
  }

  nuevo.fechaActualizacion = ahora;
  return { ok: true, ciclo: nuevo };
}

// Estado de la madre que corresponde al ciclo corregido; undefined si no es su ciclo más reciente
// (entonces el estado de la madre no cambia).
export function estadoMadreTrasCorregir(
  ciclo: Ciclo,
  otrosCiclosMadre: Ciclo[],
): 'gestacion' | 'lactancia' | 'vacia' | undefined {
  if (otrosCiclosMadre.some(o => o.id !== ciclo.id && esPosterior(o, ciclo))) return undefined;
  if (ciclo.estadoCiclo === 'gestacion') return 'gestacion';
  if (ciclo.estadoCiclo === 'lactancia') return 'lactancia';
  return 'vacia';
}
