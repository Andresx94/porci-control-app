import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ArrowRight, Check } from 'lucide-react';
import { toast } from 'sonner';
import { Ciclo, MOTIVOS_FALLO, MotivoFallo } from '@/types';
import { aplicarCorreccion, CorreccionCiclo, esPosterior, ResultadoCiclo } from '@/lib/ciclos';
import { formatFecha, hoyISO } from '@/lib/fechas';

const ETIQUETA_ESTADO: Record<Ciclo['estadoCiclo'], string> = {
  cruce: 'Cruce',
  gestacion: 'Gestación',
  parto: 'Parto',
  lactancia: 'Lactancia',
  finalizado: 'Finalizado',
  fallido: 'No preñó',
  sin_datos: 'Sin datos',
};

const RESULTADOS: { valor: ResultadoCiclo; etiqueta: string }[] = [
  { valor: 'partio', etiqueta: 'Parió' },
  { valor: 'no_prenio', etiqueta: 'No preñó' },
  { valor: 'sin_datos', etiqueta: 'Sin datos' },
  { valor: 'gestacion', etiqueta: 'Sigue en gestación' },
];

type Formato = 'texto' | 'fecha' | 'estado' | 'motivo' | 'kg';

// Campos del ciclo que se muestran en el resumen "antes → después".
const CAMPOS_RESUMEN: { campo: keyof Ciclo; etiqueta: string; formato: Formato }[] = [
  { campo: 'estadoCiclo', etiqueta: 'Estado del ciclo', formato: 'estado' },
  { campo: 'fechaFallo', etiqueta: 'Fecha del fallo', formato: 'fecha' },
  { campo: 'motivoFallo', etiqueta: 'Motivo del fallo', formato: 'motivo' },
  { campo: 'observacionesFallo', etiqueta: 'Observaciones del fallo', formato: 'texto' },
  { campo: 'fechaPartoReal', etiqueta: 'Fecha de parto', formato: 'fecha' },
  { campo: 'nacidosVivos', etiqueta: 'Nacidos vivos', formato: 'texto' },
  { campo: 'nacidosMuertos', etiqueta: 'Nacidos muertos', formato: 'texto' },
  { campo: 'momias', etiqueta: 'Momias', formato: 'texto' },
  { campo: 'nacidosTotales', etiqueta: 'Total nacidos', formato: 'texto' },
  { campo: 'ballicos', etiqueta: 'Ballicos', formato: 'texto' },
  { campo: 'sala', etiqueta: 'Sala', formato: 'texto' },
  { campo: 'jaula', etiqueta: 'Jaula', formato: 'texto' },
  { campo: 'observacionesParto', etiqueta: 'Observaciones del parto', formato: 'texto' },
  { campo: 'fechaDestete', etiqueta: 'Fecha de destete', formato: 'fecha' },
  { campo: 'destetados', etiqueta: 'Destetados', formato: 'texto' },
  { campo: 'muertesLactancia', etiqueta: 'Muertes en lactancia', formato: 'texto' },
  { campo: 'pesoPromedioNacimiento', etiqueta: 'Peso prom. nacimiento', formato: 'kg' },
  { campo: 'pesoPromedioDestete', etiqueta: 'Peso prom. destete', formato: 'kg' },
  { campo: 'causaBajas', etiqueta: 'Causa de las bajas', formato: 'texto' },
  { campo: 'observacionesDestete', etiqueta: 'Observaciones del destete', formato: 'texto' },
];

function mostrar(valor: unknown, formato: Formato): string {
  if (valor === undefined || valor === null || valor === '') return '—';
  switch (formato) {
    case 'fecha': return formatFecha(valor as string);
    case 'estado': return ETIQUETA_ESTADO[valor as Ciclo['estadoCiclo']] ?? String(valor);
    case 'motivo': return MOTIVOS_FALLO[valor as MotivoFallo] ?? String(valor);
    case 'kg': return `${valor} kg`;
    default: return String(valor);
  }
}

const soloDigitos = (v: string) => v.replace(/\D/g, '');
const aEntero = (v: string) => (v === '' ? 0 : parseInt(v, 10));
const aNumero = (v: string) => (v === '' ? undefined : parseFloat(v));
const numTexto = (n?: number) => (n === undefined ? '' : String(n));

interface Props {
  ciclo: Ciclo;
  arete: string;
  ciclosMadre: Ciclo[];
  onCerrar: () => void;
  // Devuelve el motivo si no se pudo guardar, o null si quedó guardado.
  onConfirmar: (correccion: CorreccionCiclo) => string | null;
}

// Corrección del resultado de un ciclo (solo dueño): formulario, luego resumen
// "antes → después" y, para guardar, hay que escribir el arete de la madre.
export function CorregirCicloDialog({ ciclo, arete, ciclosMadre, onCerrar, onConfirmar }: Props) {
  const hoy = hoyISO();
  const hayPosterior = ciclosMadre.some(o => o.id !== ciclo.id && esPosterior(o, ciclo));

  const [paso, setPaso] = useState<'formulario' | 'revisar'>('formulario');
  const [confirmacion, setConfirmacion] = useState('');

  const [resultado, setResultado] = useState<ResultadoCiclo>(
    ciclo.estadoCiclo === 'fallido' ? 'no_prenio'
      : ciclo.estadoCiclo === 'sin_datos' ? 'sin_datos'
        : ciclo.estadoCiclo === 'gestacion' ? 'gestacion'
          : 'partio'
  );

  const [fallo, setFallo] = useState({
    fechaFallo: ciclo.fechaFallo ?? (ciclo.fechaCruce <= hoy ? hoy : ciclo.fechaCruce),
    motivoFallo: (ciclo.motivoFallo ?? 'repitio_celo') as MotivoFallo,
    // La nota de un ciclo 'sin_datos' habla de que falta el dato: no se arrastra al fallo.
    observaciones: ciclo.estadoCiclo === 'fallido' ? ciclo.observacionesFallo ?? '' : '',
  });

  const [parto, setParto] = useState({
    fechaPartoReal: ciclo.fechaPartoReal ?? (ciclo.fechaPartoPrevista && ciclo.fechaPartoPrevista <= hoy ? ciclo.fechaPartoPrevista : hoy),
    nacidosVivos: numTexto(ciclo.nacidosVivos ?? 0),
    nacidosMuertos: numTexto(ciclo.nacidosMuertos ?? 0),
    momias: numTexto(ciclo.momias ?? 0),
    ballicos: numTexto(ciclo.ballicos),
    sala: ciclo.sala ?? '',
    jaula: ciclo.jaula ?? '',
    observaciones: ciclo.observacionesParto ?? '',
  });

  const [conDestete, setConDestete] = useState(!!ciclo.fechaDestete);
  const [destete, setDestete] = useState({
    fechaDestete: ciclo.fechaDestete ?? '',
    destetados: numTexto(ciclo.destetados ?? 0),
    muertesLactancia: numTexto(ciclo.muertesLactancia ?? 0),
    pesoPromedioNacimiento: numTexto(ciclo.pesoPromedioNacimiento),
    pesoPromedioDestete: numTexto(ciclo.pesoPromedioDestete),
    causaBajas: ciclo.causaBajas ?? '',
    observaciones: ciclo.observacionesDestete ?? '',
  });

  const totalNacidos = aEntero(parto.nacidosVivos) + aEntero(parto.nacidosMuertos) + aEntero(parto.momias);

  const correccion: CorreccionCiclo = useMemo(() => ({
    resultado,
    fallo: {
      fechaFallo: fallo.fechaFallo,
      motivoFallo: fallo.motivoFallo,
      observaciones: fallo.observaciones.trim() || undefined,
    },
    parto: {
      fechaPartoReal: parto.fechaPartoReal,
      nacidosTotales: totalNacidos,
      nacidosVivos: aEntero(parto.nacidosVivos),
      nacidosMuertos: aEntero(parto.nacidosMuertos),
      momias: aEntero(parto.momias),
      ballicos: parto.ballicos === '' ? undefined : aEntero(parto.ballicos),
      sala: parto.sala.trim() || undefined,
      jaula: parto.jaula.trim() || undefined,
      observaciones: parto.observaciones.trim() || undefined,
    },
    destete: conDestete ? {
      fechaDestete: destete.fechaDestete,
      destetados: aEntero(destete.destetados),
      muertesLactancia: aEntero(destete.muertesLactancia),
      pesoPromedioNacimiento: aNumero(destete.pesoPromedioNacimiento),
      pesoPromedioDestete: aNumero(destete.pesoPromedioDestete),
      causaBajas: destete.causaBajas.trim() || undefined,
      observaciones: destete.observaciones.trim() || undefined,
    } : undefined,
  }), [resultado, fallo, parto, destete, conDestete, totalNacidos]);

  // Resultado de aplicar la corrección (valida y limpia los campos del resultado anterior).
  const aplicada = useMemo(
    () => aplicarCorreccion(ciclo, ciclosMadre, correccion, hoy, ciclo.fechaActualizacion),
    [ciclo, ciclosMadre, correccion, hoy]
  );

  const cambios = useMemo(() => {
    if (aplicada.ok === false) return [];
    const nuevo = aplicada.ciclo;
    return CAMPOS_RESUMEN
      .filter(c => (ciclo[c.campo] ?? undefined) !== (nuevo[c.campo] ?? undefined))
      .map(c => ({ etiqueta: c.etiqueta, antes: mostrar(ciclo[c.campo], c.formato), despues: mostrar(nuevo[c.campo], c.formato) }));
  }, [aplicada, ciclo]);

  const revisar = (e: React.FormEvent) => {
    e.preventDefault();
    if (aplicada.ok === false) {
      toast.error(aplicada.error);
      return;
    }
    if (cambios.length === 0) {
      toast.info('No cambiaste nada.');
      return;
    }
    setConfirmacion('');
    setPaso('revisar');
  };

  const aretesIguales = confirmacion.trim().toLowerCase() === arete.trim().toLowerCase();

  const confirmar = () => {
    if (!aretesIguales) return;
    const error = onConfirmar(correccion);
    if (error) {
      toast.error(error);
      setPaso('formulario');
      return;
    }
    toast.success('Corrección guardada');
    onCerrar();
  };

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && onCerrar()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        {paso === 'formulario' ? (
          <>
            <DialogHeader>
              <DialogTitle>Corregir resultado</DialogTitle>
              <DialogDescription>
                Ciclo #{ciclo.numeroCiclo} · {ciclo.intento}° intento de {arete}. Antes de guardar vas a revisar los cambios.
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={revisar} className="space-y-4">
              <div className="space-y-2">
                <Label>¿Qué pasó con este ciclo?</Label>
                <div className="grid grid-cols-2 gap-2">
                  {RESULTADOS.filter(r => r.valor !== 'gestacion' || !hayPosterior).map(r => (
                    <Button
                      key={r.valor}
                      type="button"
                      variant={resultado === r.valor ? 'default' : 'outline'}
                      onClick={() => setResultado(r.valor)}
                    >
                      {r.etiqueta}
                    </Button>
                  ))}
                </div>
              </div>

              {resultado === 'sin_datos' && (
                <p className="text-sm text-muted-foreground">
                  No se sabe si parió o no preñó. Se borran los datos de parto, destete y fallo de este ciclo
                  (los traspasos y tratamientos se conservan).
                </p>
              )}

              {resultado === 'gestacion' && (
                <p className="text-sm text-muted-foreground">
                  El ciclo vuelve a gestación y se borran los datos de parto, destete y fallo.
                </p>
              )}

              {resultado === 'no_prenio' && (
                <>
                  <div className="space-y-2">
                    <Label>Motivo</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {(Object.keys(MOTIVOS_FALLO) as MotivoFallo[]).map(motivo => (
                        <Button
                          key={motivo}
                          type="button"
                          variant={fallo.motivoFallo === motivo ? 'default' : 'outline'}
                          onClick={() => setFallo(prev => ({ ...prev, motivoFallo: motivo }))}
                        >
                          {MOTIVOS_FALLO[motivo]}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="corFechaFallo">Fecha en que se notó</Label>
                    <Input
                      id="corFechaFallo"
                      type="date"
                      min={ciclo.fechaCruce}
                      max={hoy}
                      value={fallo.fechaFallo}
                      onChange={(e) => setFallo(prev => ({ ...prev, fechaFallo: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="corObsFallo">Observaciones</Label>
                    <Textarea
                      id="corObsFallo"
                      value={fallo.observaciones}
                      onChange={(e) => setFallo(prev => ({ ...prev, observaciones: e.target.value }))}
                      rows={2}
                    />
                  </div>
                </>
              )}

              {resultado === 'partio' && (
                <>
                  <div className="space-y-2">
                    <Label htmlFor="corFechaParto">Fecha de parto</Label>
                    <Input
                      id="corFechaParto"
                      type="date"
                      min={ciclo.fechaCruce}
                      max={hoy}
                      value={parto.fechaPartoReal}
                      onChange={(e) => setParto(prev => ({ ...prev, fechaPartoReal: e.target.value }))}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="corVivos">Vivos</Label>
                      <Input
                        id="corVivos"
                        inputMode="numeric"
                        value={parto.nacidosVivos}
                        onChange={(e) => setParto(prev => ({ ...prev, nacidosVivos: soloDigitos(e.target.value) }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="corMuertos">Muertos</Label>
                      <Input
                        id="corMuertos"
                        inputMode="numeric"
                        value={parto.nacidosMuertos}
                        onChange={(e) => setParto(prev => ({ ...prev, nacidosMuertos: soloDigitos(e.target.value) }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="corMomias">Momias</Label>
                      <Input
                        id="corMomias"
                        inputMode="numeric"
                        value={parto.momias}
                        onChange={(e) => setParto(prev => ({ ...prev, momias: soloDigitos(e.target.value) }))}
                      />
                    </div>
                  </div>
                  <div className="p-2 bg-muted rounded-lg text-center text-sm">
                    <span className="text-muted-foreground">Total nacidos: </span>
                    <span className="font-bold">{totalNacidos}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="corBallicos">Ballicos</Label>
                      <Input
                        id="corBallicos"
                        inputMode="numeric"
                        placeholder="0"
                        value={parto.ballicos}
                        onChange={(e) => setParto(prev => ({ ...prev, ballicos: soloDigitos(e.target.value) }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="corSala">Sala</Label>
                      <Input
                        id="corSala"
                        value={parto.sala}
                        onChange={(e) => setParto(prev => ({ ...prev, sala: e.target.value }))}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="corJaula">Jaula</Label>
                      <Input
                        id="corJaula"
                        value={parto.jaula}
                        onChange={(e) => setParto(prev => ({ ...prev, jaula: e.target.value }))}
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="corObsParto">Observaciones del parto</Label>
                    <Textarea
                      id="corObsParto"
                      value={parto.observaciones}
                      onChange={(e) => setParto(prev => ({ ...prev, observaciones: e.target.value }))}
                      rows={2}
                    />
                  </div>

                  <div className="border-t pt-4 space-y-3">
                    <Label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={conDestete}
                        onChange={(e) => setConDestete(e.target.checked)}
                      />
                      Ya se destetó
                    </Label>
                    {conDestete && (
                      <div className="space-y-3">
                        <div className="space-y-2">
                          <Label htmlFor="corFechaDestete">Fecha de destete</Label>
                          <Input
                            id="corFechaDestete"
                            type="date"
                            min={parto.fechaPartoReal}
                            max={hoy}
                            value={destete.fechaDestete}
                            onChange={(e) => setDestete(prev => ({ ...prev, fechaDestete: e.target.value }))}
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-3">
                          <div className="space-y-2">
                            <Label htmlFor="corDestetados">Destetados</Label>
                            <Input
                              id="corDestetados"
                              inputMode="numeric"
                              value={destete.destetados}
                              onChange={(e) => setDestete(prev => ({ ...prev, destetados: soloDigitos(e.target.value) }))}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="corMuertesLact">Muertes en lactancia</Label>
                            <Input
                              id="corMuertesLact"
                              inputMode="numeric"
                              value={destete.muertesLactancia}
                              onChange={(e) => setDestete(prev => ({ ...prev, muertesLactancia: soloDigitos(e.target.value) }))}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="corPesoNac">Peso nac. (kg)</Label>
                            <Input
                              id="corPesoNac"
                              type="number"
                              min="0"
                              step="0.01"
                              value={destete.pesoPromedioNacimiento}
                              onChange={(e) => setDestete(prev => ({ ...prev, pesoPromedioNacimiento: e.target.value }))}
                            />
                          </div>
                          <div className="space-y-2">
                            <Label htmlFor="corPesoDest">Peso destete (kg)</Label>
                            <Input
                              id="corPesoDest"
                              type="number"
                              min="0"
                              step="0.01"
                              value={destete.pesoPromedioDestete}
                              onChange={(e) => setDestete(prev => ({ ...prev, pesoPromedioDestete: e.target.value }))}
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="corCausaBajas">Causa de las bajas</Label>
                          <Textarea
                            id="corCausaBajas"
                            value={destete.causaBajas}
                            onChange={(e) => setDestete(prev => ({ ...prev, causaBajas: e.target.value }))}
                            rows={2}
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="corObsDestete">Observaciones del destete</Label>
                          <Textarea
                            id="corObsDestete"
                            value={destete.observaciones}
                            onChange={(e) => setDestete(prev => ({ ...prev, observaciones: e.target.value }))}
                            rows={2}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              )}

              <DialogFooter className="gap-2">
                <Button type="button" variant="outline" onClick={onCerrar}>
                  Cancelar
                </Button>
                <Button type="submit">Revisar cambios</Button>
              </DialogFooter>
            </form>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>Revisa los cambios</DialogTitle>
              <DialogDescription>
                Esto cambia datos ya guardados de {arete}. Mira cada cambio antes de confirmar.
              </DialogDescription>
            </DialogHeader>
            <ul className="space-y-2 text-sm">
              {cambios.map(c => (
                <li key={c.etiqueta} className="p-2 bg-muted rounded-lg">
                  <p className="text-muted-foreground">{c.etiqueta}</p>
                  <p className="flex flex-wrap items-center gap-x-2 font-medium break-words">
                    <span className="line-through decoration-destructive/60">{c.antes}</span>
                    <ArrowRight className="h-3.5 w-3.5 flex-shrink-0" />
                    <span>{c.despues}</span>
                  </p>
                </li>
              ))}
            </ul>
            <div className="space-y-2">
              <Label htmlFor="corConfirmar">Para confirmar, escribe el arete de la madre: <span className="font-bold">{arete}</span></Label>
              <Input
                id="corConfirmar"
                autoComplete="off"
                value={confirmacion}
                onChange={(e) => setConfirmacion(e.target.value)}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setPaso('formulario')}>
                Volver
              </Button>
              <Button type="button" disabled={!aretesIguales} onClick={confirmar}>
                <Check className="h-4 w-4 mr-2" />
                Confirmar corrección
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
