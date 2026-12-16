// Tipos para el sistema de control reproductivo porcino

export type EstadoMadre = 'activa' | 'gestacion' | 'lactancia' | 'vacia' | 'descartada';

export type EstadoCiclo = 'cruce' | 'gestacion' | 'parto' | 'lactancia' | 'finalizado' | 'fallido' | 'sin_datos';

export type TipoCruce = 'monta_natural' | 'inseminacion';

export type MotivoFallo = 'repitio_celo' | 'vacia_al_parto' | 'aborto' | 'otro';

export const MOTIVOS_FALLO: Record<MotivoFallo, string> = {
  repitio_celo: 'Repitió celo',
  vacia_al_parto: 'Vacía al parto',
  aborto: 'Aborto',
  otro: 'Otro',
};

export type TipoTraspaso = 'recibe' | 'traspasa';

export interface Traspaso {
  id: string;
  tipo: TipoTraspaso;
  fecha?: string;          // 'AAAA-MM-DD'
  areteMadre?: string;     // la otra madre
  cantidad?: number;
  observaciones?: string;
}

export type DestinoTratamiento = 'madre' | 'lechones';

export interface Tratamiento {
  id: string;
  para: DestinoTratamiento;
  fecha?: string;          // 'AAAA-MM-DD'
  descripcion: string;
}

export interface Madre {
  id: string;
  arete: string;
  fechaNacimiento?: string;
  estado: EstadoMadre;
  observaciones?: string;
  fechaRegistro: string;          // Día de calendario 'AAAA-MM-DD', como todas las fecha*
  registradoEn?: string;          // Instante real (ISO con hora)
  fechaDescarte?: string;
  descartadoEn?: string;          // Instante real (ISO con hora)
  motivoDescarte?: string;
  // Genealogía
  areteMadre?: string;
  aretePadre?: string;
  // Datos del Excel antiguo
  raza?: string;
  color?: string;
  procedencia?: string;
  numeroTetas?: number;
  lineaAbuela?: boolean;
  pesoDescarte?: number;          // kg al descarte
  destinoDescarte?: string;       // a quién se vendió / murió / perdida
}

export interface Ciclo {
  id: string;
  madreId: string;
  numeroCiclo: number;
  // Datos de cruce
  fechaCruce: string;
  tipoCruce: TipoCruce;
  numeroVerraco?: string;
  intento: number;
  observacionesCruce?: string;
  // Fechas calculadas automáticamente
  fechaPartoPrevista?: string;    // fechaCruce + 115 días
  fechaVacunaSuicen?: string;     // fechaPartoPrevista - 15 días
  fechaEnjaule?: string;          // fechaPartoPrevista - 5 días
  fechaDestetePrevista?: string;  // fechaPartoPrevista + 30 días
  fechaSiguienteMonta?: string;   // fechaDestetePrevista + 5 días
  // Datos de parto
  fechaPartoReal?: string;
  nacidosTotales?: number;
  nacidosVivos?: number;
  nacidosMuertos?: number;
  momias?: number;
  observacionesParto?: string;
  ballicos?: number;              // lechones débiles al nacer
  sala?: string;                  // sala de maternidad
  jaula?: string;
  // Datos de lactancia/destete
  fechaDestete?: string;
  destetados?: number;
  muertesLactancia?: number;
  pesoPromedioNacimiento?: number;
  pesoPromedioDestete?: number;
  observacionesDestete?: string;
  causaBajas?: string;            // texto libre de las muertes en lactancia
  traspasos?: Traspaso[];
  tratamientos?: Tratamiento[];
  // Intento fallido: no quedó preñada
  fechaFallo?: string;
  motivoFallo?: MotivoFallo;
  observacionesFallo?: string;
  // Estado
  estadoCiclo: EstadoCiclo;
  fechaCreacion: string;          // Instante real (ISO con hora)
  fechaActualizacion: string;     // Instante real (ISO con hora)
}

export interface Alerta {
  id: string;
  tipo: 'parto_proximo' | 'destete_pendiente' | 'lista_cruce' | 'revision';
  madreId: string;
  mensaje: string;
  fechaAlerta: string;
  prioridad: 'alta' | 'media' | 'baja';
  leida: boolean;
}

// Estadísticas del dashboard
export interface EstadisticasDashboard {
  totalMadresActivas: number;
  enGestacion: number;
  proximasParir: number;
  listasParaCruce: number;
  enLactancia: number;
}

// Datos de formulario para ciclo
export interface DatosCruce {
  fechaCruce: string;
  tipoCruce: TipoCruce;
  numeroVerraco?: string;
  intento: number;
  observaciones?: string;
}

export interface DatosParto {
  fechaPartoReal: string;
  nacidosTotales: number;
  nacidosVivos: number;
  nacidosMuertos: number;
  momias: number;
  ballicos?: number;
  sala?: string;
  jaula?: string;
  observaciones?: string;
}

export interface DatosFallo {
  fechaFallo: string;
  motivoFallo: MotivoFallo;
  observaciones?: string;
}

export interface DatosDestete {
  fechaDestete: string;
  destetados: number;
  muertesLactancia: number;
  pesoPromedioNacimiento?: number;
  pesoPromedioDestete?: number;
  causaBajas?: string;
  observaciones?: string;
}
