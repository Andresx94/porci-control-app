import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PageLayout } from '@/components/PageLayout';
import { useGranja } from '@/contexts/GranjaContext';
import { puede } from '@/lib/permisos';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { ArrowLeft, Baby, Calendar, Users, Check, Syringe, Pencil, XCircle, Plus, Trash2, ArrowLeftRight, Stethoscope, HelpCircle } from 'lucide-react';
import { CorregirCicloDialog } from '@/components/CorregirCicloDialog';
import { toast } from 'sonner';
import { Ciclo, DestinoTratamiento, MOTIVOS_FALLO, MotivoFallo, TipoCruce, TipoTraspaso } from '@/types';
import { formatFecha as fmt, hoyISO, sumarDias } from '@/lib/fechas';

const estadoLabels: Record<Ciclo['estadoCiclo'], string> = {
  cruce: 'Cruce',
  gestacion: 'Gestación',
  parto: 'Parto',
  lactancia: 'Lactancia',
  finalizado: 'Finalizado',
  fallido: 'No preñó',
  sin_datos: 'Sin datos',
};

const Observaciones = ({ texto }: { texto?: string }) => texto ? (
  <div className="text-sm border-t border-border/60 pt-2">
    <span className="text-muted-foreground">Observaciones</span>
    <p className="whitespace-pre-wrap break-words">{texto}</p>
  </div>
) : null;

const DetalleCicloPage = () => {
  const { id: madreId, cicloId } = useParams<{ id: string; cicloId: string }>();
  const navigate = useNavigate();
  const { obtenerMadre, ciclos, editarCruce, marcarFallido, corregirCiclo, registrarParto, registrarDestete, agregarTraspaso, quitarTraspaso, agregarTratamiento, quitarTratamiento, rolNube } = useGranja();
  
  const madre = obtenerMadre(madreId!);
  const ciclo = ciclos.find(c => c.id === cicloId);
  
  const [showPartoForm, setShowPartoForm] = useState(false);
  const [showDesteteForm, setShowDesteteForm] = useState(false);
  const [showEditarCruce, setShowEditarCruce] = useState(false);
  const [showFallo, setShowFallo] = useState(false);
  const [showCorregir, setShowCorregir] = useState(false);
  const [falloData, setFalloData] = useState({
    fechaFallo: hoyISO(),
    motivoFallo: 'repitio_celo' as MotivoFallo,
    observaciones: '',
  });
  const [cruceData, setCruceData] = useState({
    fechaCruce: '',
    tipoCruce: 'monta_natural' as TipoCruce,
    numeroVerraco: '',
    intento: 1,
    observaciones: '',
  });

  const [partoData, setPartoData] = useState({
    fechaPartoReal: hoyISO(),
    nacidosVivos: 0,
    nacidosMuertos: 0,
    momias: 0,
    nacidosTotales: 0,
    ballicos: '',
    sala: '',
    jaula: '',
    observaciones: '',
  });
  const [showTraspaso, setShowTraspaso] = useState(false);
  const [traspasoData, setTraspasoData] = useState({
    tipo: 'recibe' as TipoTraspaso,
    fecha: hoyISO(),
    areteMadre: '',
    cantidad: '',
    observaciones: '',
  });
  const [showTratamiento, setShowTratamiento] = useState(false);
  const [tratamientoData, setTratamientoData] = useState({
    para: 'madre' as DestinoTratamiento,
    fecha: hoyISO(),
    descripcion: '',
  });
  const [quitar, setQuitar] = useState<{ tipo: 'traspaso' | 'tratamiento'; id: string } | null>(null);
  
  const [desteteData, setDesteteData] = useState({
    fechaDestete: hoyISO(),
    destetados: 0,
    muertesLactancia: 0,
    pesoPromedioNacimiento: '',
    pesoPromedioDestete: '',
    causaBajas: '',
    observaciones: '',
  });

  if (!madre || !ciclo) {
    return (
      <PageLayout>
        <div className="p-4 text-center">
          <p>Ciclo no encontrado</p>
          <Button onClick={() => navigate('/madres')}>Volver</Button>
        </div>
      </PageLayout>
    );
  }

  const abrirEditarCruce = () => {
    setCruceData({
      fechaCruce: ciclo.fechaCruce,
      tipoCruce: ciclo.tipoCruce,
      numeroVerraco: ciclo.numeroVerraco ?? '',
      intento: ciclo.intento,
      observaciones: ciclo.observacionesCruce ?? '',
    });
    setShowEditarCruce(true);
  };

  const handleGuardarCruce = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cruceData.fechaCruce) {
      toast.error('La fecha de cruce es obligatoria');
      return;
    }
    if (cruceData.fechaCruce > hoyISO()) {
      toast.error('La fecha de cruce no puede ser futura');
      return;
    }
    if (ciclo.fechaPartoReal && cruceData.fechaCruce >= ciclo.fechaPartoReal) {
      toast.error('La fecha de cruce debe ser anterior al parto registrado');
      return;
    }
    editarCruce(ciclo.id, {
      fechaCruce: cruceData.fechaCruce,
      tipoCruce: cruceData.tipoCruce,
      numeroVerraco: cruceData.numeroVerraco.trim() || undefined,
      intento: cruceData.intento,
      observaciones: cruceData.observaciones.trim() || undefined,
    });
    toast.success('Cruce actualizado');
    setShowEditarCruce(false);
  };

  const handleMarcarFallido = (e: React.FormEvent) => {
    e.preventDefault();
    if (!falloData.fechaFallo || falloData.fechaFallo < ciclo.fechaCruce || falloData.fechaFallo > hoyISO()) {
      toast.error('La fecha debe estar entre el cruce y hoy');
      return;
    }
    marcarFallido(ciclo.id, {
      fechaFallo: falloData.fechaFallo,
      motivoFallo: falloData.motivoFallo,
      observaciones: falloData.observaciones.trim() || undefined,
    });
    toast.success(`Registrado. El próximo será el ${ciclo.intento + 1}° intento del ciclo #${ciclo.numeroCiclo}.`);
    setShowFallo(false);
  };

  const handleRegistrarParto = (e: React.FormEvent) => {
    e.preventDefault();
    if (partoData.nacidosTotales <= 0) {
      toast.error('Indica al menos un nacido');
      return;
    }
    registrarParto(ciclo.id, {
      fechaPartoReal: partoData.fechaPartoReal,
      nacidosTotales: partoData.nacidosTotales,
      nacidosVivos: partoData.nacidosVivos,
      nacidosMuertos: partoData.nacidosMuertos,
      momias: partoData.momias,
      ballicos: partoData.ballicos ? parseInt(partoData.ballicos, 10) : undefined,
      sala: partoData.sala.trim() || undefined,
      jaula: partoData.jaula.trim() || undefined,
      observaciones: partoData.observaciones.trim() || undefined,
    });
    toast.success('Parto registrado correctamente');
    setShowPartoForm(false);
  };

  const handleRegistrarDestete = (e: React.FormEvent) => {
    e.preventDefault();
    registrarDestete(ciclo.id, {
      fechaDestete: desteteData.fechaDestete,
      destetados: desteteData.destetados,
      muertesLactancia: desteteData.muertesLactancia,
      pesoPromedioNacimiento: desteteData.pesoPromedioNacimiento ? parseFloat(desteteData.pesoPromedioNacimiento) : undefined,
      pesoPromedioDestete: desteteData.pesoPromedioDestete ? parseFloat(desteteData.pesoPromedioDestete) : undefined,
      causaBajas: desteteData.causaBajas.trim() || undefined,
      observaciones: desteteData.observaciones.trim() || undefined,
    });
    toast.success('Destete registrado. Ciclo finalizado.');
    navigate(`/madres/${madreId}`);
  };

  const abrirTraspaso = () => {
    setTraspasoData({ tipo: 'recibe', fecha: hoyISO(), areteMadre: '', cantidad: '', observaciones: '' });
    setShowTraspaso(true);
  };

  const handleGuardarTraspaso = (e: React.FormEvent) => {
    e.preventDefault();
    agregarTraspaso(ciclo.id, {
      tipo: traspasoData.tipo,
      fecha: traspasoData.fecha || undefined,
      areteMadre: traspasoData.areteMadre.trim().toUpperCase() || undefined,
      cantidad: traspasoData.cantidad ? parseInt(traspasoData.cantidad, 10) : undefined,
      observaciones: traspasoData.observaciones.trim() || undefined,
    });
    toast.success('Traspaso registrado');
    setShowTraspaso(false);
  };

  const abrirTratamiento = () => {
    setTratamientoData({ para: 'madre', fecha: hoyISO(), descripcion: '' });
    setShowTratamiento(true);
  };

  const handleGuardarTratamiento = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tratamientoData.descripcion.trim()) {
      toast.error('Describe el tratamiento');
      return;
    }
    agregarTratamiento(ciclo.id, {
      para: tratamientoData.para,
      fecha: tratamientoData.fecha || undefined,
      descripcion: tratamientoData.descripcion.trim(),
    });
    toast.success('Tratamiento registrado');
    setShowTratamiento(false);
  };

  const confirmarQuitar = () => {
    if (!quitar) return;
    if (quitar.tipo === 'traspaso') quitarTraspaso(ciclo.id, quitar.id);
    else quitarTratamiento(ciclo.id, quitar.id);
    setQuitar(null);
  };

  const traspasos = ciclo.traspasos ?? [];
  const tratamientos = ciclo.tratamientos ?? [];
  const puedeQuitar = puede(rolNube, 'quitarTraspasoTratamiento');
  const puedeCorregir = puede(rolNube, 'corregirCiclo');
  const botonCorregir = puedeCorregir ? (
    <Button variant="outline" size="sm" className="h-8" onClick={() => setShowCorregir(true)}>
      <Pencil className="h-3.5 w-3.5 mr-1.5" />
      Corregir
    </Button>
  ) : null;

  const updateNacidos = (field: 'nacidosVivos' | 'nacidosMuertos' | 'momias', value: number) => {
    setPartoData(prev => {
      const updated = { ...prev, [field]: value };
      updated.nacidosTotales = updated.nacidosVivos + updated.nacidosMuertos + updated.momias;
      return updated;
    });
  };

  return (
    <PageLayout>
      <div className="p-4 space-y-4 max-w-3xl mx-auto">
        <Button variant="ghost" size="sm" onClick={() => navigate(`/madres/${madreId}`)} className="mb-2">
          <ArrowLeft className="h-4 w-4 mr-2" />
          Volver a {madre.arete}
        </Button>

        {/* Info del ciclo */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Ciclo #{ciclo.numeroCiclo}</CardTitle>
              <Badge>{estadoLabels[ciclo.estadoCiclo]}</Badge>
            </div>
            <CardDescription>{madre.arete} · {ciclo.intento}° intento</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Datos de cruce */}
            <div className="p-3 bg-muted rounded-lg space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-medium">
                  <Calendar className="h-4 w-4" />
                  Cruce
                </div>
                {puede(rolNube, 'editarCruce') && <Button variant="outline" size="sm" className="h-8" onClick={abrirEditarCruce}>
                  <Pencil className="h-3.5 w-3.5 mr-1.5" />
                  Editar
                </Button>}
              </div>
              <div className="text-sm text-muted-foreground grid grid-cols-2 gap-2">
                <span>Fecha: {fmt(ciclo.fechaCruce)}</span>
                <span>Tipo: {ciclo.tipoCruce === 'monta_natural' ? 'Monta Natural' : 'Inseminación'}</span>
                {ciclo.numeroVerraco && <span>Verraco: {ciclo.numeroVerraco}</span>}
                <span>Intento: {ciclo.intento}°</span>
              </div>
              <Observaciones texto={ciclo.observacionesCruce} />
            </div>

            {/* Intento fallido */}
            {ciclo.estadoCiclo === 'fallido' && (
              <div className="p-3 bg-destructive/10 rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-medium text-destructive">
                    <XCircle className="h-4 w-4" />
                    No preñó
                  </div>
                  {botonCorregir}
                </div>
                <div className="text-sm text-muted-foreground grid grid-cols-2 gap-2">
                  <span>Fecha: {fmt(ciclo.fechaFallo)}</span>
                  <span>Motivo: {ciclo.motivoFallo ? MOTIVOS_FALLO[ciclo.motivoFallo] : '—'}</span>
                </div>
                <Observaciones texto={ciclo.observacionesFallo} />
              </div>
            )}

            {/* Resultado desconocido */}
            {ciclo.estadoCiclo === 'sin_datos' && (
              <div className="p-3 bg-muted rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-medium">
                    <HelpCircle className="h-4 w-4" />
                    Sin datos
                  </div>
                  {botonCorregir}
                </div>
                <p className="text-sm text-muted-foreground">No se sabe si parió. Corrígelo cuando tengas el dato.</p>
                <Observaciones texto={ciclo.observacionesFallo} />
              </div>
            )}

            {/* Fechas calculadas */}
            <div className="p-3 bg-blue-50 dark:bg-blue-950/30 rounded-lg space-y-2">
              <div className="flex items-center gap-2 font-medium text-blue-700 dark:text-blue-300">
                <Calendar className="h-4 w-4" />
                Fechas Importantes
              </div>
              <div className="text-sm grid grid-cols-2 gap-2">
                <div>
                  <span className="text-muted-foreground">Parto previsto</span>
                  <p className="font-medium">{fmt(ciclo.fechaPartoPrevista)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground flex items-center gap-1"><Syringe className="h-3 w-3" /> Vacuna Suicen</span>
                  <p className="font-medium">{fmt(ciclo.fechaVacunaSuicen)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Enjaule</span>
                  <p className="font-medium">{fmt(ciclo.fechaEnjaule)}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Destete previsto</span>
                  <p className="font-medium">{fmt(ciclo.fechaDestetePrevista)}</p>
                </div>
                <div className="col-span-2">
                  <span className="text-muted-foreground">Siguiente monta</span>
                  <p className="font-medium">{fmt(ciclo.fechaSiguienteMonta)}</p>
                </div>
              </div>
            </div>

            {/* Datos de parto si existen */}
            {ciclo.fechaPartoReal && (
              <div className="p-3 bg-secondary/30 rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-medium">
                    <Baby className="h-4 w-4" />
                    Parto
                  </div>
                  {botonCorregir}
                </div>
                <div className="text-sm text-muted-foreground grid grid-cols-2 gap-2">
                  <span>Fecha: {fmt(ciclo.fechaPartoReal)}</span>
                  <span>Total: {ciclo.nacidosTotales}</span>
                  <span>Vivos: {ciclo.nacidosVivos}</span>
                  <span>Muertos: {ciclo.nacidosMuertos}</span>
                  <span>Momias: {ciclo.momias ?? 0}</span>
                  {ciclo.ballicos !== undefined && <span>Ballicos: {ciclo.ballicos}</span>}
                  {ciclo.sala && <span>Sala: {ciclo.sala}</span>}
                  {ciclo.jaula && <span>Jaula: {ciclo.jaula}</span>}
                </div>
                <Observaciones texto={ciclo.observacionesParto} />
              </div>
            )}

            {/* Datos de destete si existen */}
            {ciclo.fechaDestete && (
              <div className="p-3 bg-primary/10 rounded-lg space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-medium">
                    <Users className="h-4 w-4" />
                    Destete
                  </div>
                  {botonCorregir}
                </div>
                <div className="text-sm text-muted-foreground grid grid-cols-2 gap-2">
                  <span>Fecha: {fmt(ciclo.fechaDestete)}</span>
                  <span>Destetados: {ciclo.destetados}</span>
                  <span>Muertes lactancia: {ciclo.muertesLactancia}</span>
                  {ciclo.pesoPromedioNacimiento && <span>Peso nac.: {ciclo.pesoPromedioNacimiento} kg</span>}
                  {ciclo.pesoPromedioDestete && <span>Peso dest.: {ciclo.pesoPromedioDestete} kg</span>}
                  {ciclo.fechaSiguienteMonta && (
                    <span className="col-span-2 font-medium text-foreground">
                      Siguiente celo: {fmt(ciclo.fechaSiguienteMonta)}
                    </span>
                  )}
                </div>
                {ciclo.causaBajas && (
                  <div className="text-sm border-t border-border/60 pt-2">
                    <span className="text-muted-foreground">Causa de las bajas</span>
                    <p className="whitespace-pre-wrap break-words">{ciclo.causaBajas}</p>
                  </div>
                )}
                <Observaciones texto={ciclo.observacionesDestete} />
              </div>
            )}
          </CardContent>
        </Card>

        {/* Traspasos de lechones */}
        {(ciclo.fechaPartoReal || traspasos.length > 0) && (
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="text-lg flex items-center gap-2">
                  <ArrowLeftRight className="h-4 w-4" />
                  Traspasos de lechones
                </CardTitle>
                {puede(rolNube, 'registrarTraspaso') && (
                  <Button variant="outline" size="sm" className="h-8" onClick={abrirTraspaso}>
                    <Plus className="h-3.5 w-3.5 mr-1.5" />
                    Agregar
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-2">
              {traspasos.length === 0 && <p className="text-sm text-muted-foreground">Sin traspasos</p>}
              {traspasos.map(t => (
                <div key={t.id} className="p-3 bg-muted rounded-lg flex items-start justify-between gap-2">
                  <div className="text-sm min-w-0">
                    <p className="font-medium">
                      {t.tipo === 'recibe' ? 'Recibe' : 'Traspasa'}
                      {t.cantidad !== undefined && ` ${t.cantidad}`}
                      {t.areteMadre && <span className="font-normal text-muted-foreground">{t.tipo === 'recibe' ? ' de ' : ' a '}{t.areteMadre}</span>}
                    </p>
                    <p className="text-muted-foreground">{fmt(t.fecha)}</p>
                    {t.observaciones && <p className="text-muted-foreground whitespace-pre-wrap break-words">{t.observaciones}</p>}
                  </div>
                  {puedeQuitar && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 flex-shrink-0 text-destructive"
                      aria-label="Quitar traspaso"
                      onClick={() => setQuitar({ tipo: 'traspaso', id: t.id })}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
        )}

        {/* Tratamientos */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <Stethoscope className="h-4 w-4" />
                Tratamientos
              </CardTitle>
              {puede(rolNube, 'registrarTratamiento') && (
                <Button variant="outline" size="sm" className="h-8" onClick={abrirTratamiento}>
                  <Plus className="h-3.5 w-3.5 mr-1.5" />
                  Agregar
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-2">
            {tratamientos.length === 0 && <p className="text-sm text-muted-foreground">Sin tratamientos</p>}
            {tratamientos.map(t => (
              <div key={t.id} className="p-3 bg-muted rounded-lg flex items-start justify-between gap-2">
                <div className="text-sm min-w-0">
                  <p className="font-medium">
                    {t.para === 'madre' ? 'Madre' : 'Lechones'}
                    <span className="font-normal text-muted-foreground"> · {fmt(t.fecha)}</span>
                  </p>
                  <p className="whitespace-pre-wrap break-words">{t.descripcion}</p>
                </div>
                {puedeQuitar && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 flex-shrink-0 text-destructive"
                    aria-label="Quitar tratamiento"
                    onClick={() => setQuitar({ tipo: 'tratamiento', id: t.id })}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Botones de acción */}
        {ciclo.estadoCiclo === 'gestacion' && !showPartoForm && (
          <div className="space-y-2">
            <Button size="lg" className="w-full h-14" onClick={() => setShowPartoForm(true)}>
              <Baby className="h-5 w-5 mr-2" />
              Registrar Parto
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="w-full h-12 text-destructive border-destructive/50"
              onClick={() => setShowFallo(true)}
            >
              <XCircle className="h-5 w-5 mr-2" />
              No preñó / repitió
            </Button>
          </div>
        )}

        {ciclo.estadoCiclo === 'lactancia' && !showDesteteForm && (
          <Button size="lg" className="w-full h-14" onClick={() => setShowDesteteForm(true)}>
            <Users className="h-5 w-5 mr-2" />
            Registrar Destete
          </Button>
        )}

        {/* Formulario de parto */}
        {showPartoForm && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Registrar Parto</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleRegistrarParto} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="fechaParto">Fecha de Parto</Label>
                  <Input
                    id="fechaParto"
                    type="date"
                    value={partoData.fechaPartoReal}
                    onChange={(e) => setPartoData(prev => ({ ...prev, fechaPartoReal: e.target.value }))}
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="nacidosVivos">Nacidos Vivos</Label>
                    <Input
                      id="nacidosVivos"
                      type="number"
                      min="0"
                      value={partoData.nacidosVivos}
                      onChange={(e) => updateNacidos('nacidosVivos', parseInt(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="nacidosMuertos">Nacidos Muertos</Label>
                    <Input
                      id="nacidosMuertos"
                      type="number"
                      min="0"
                      value={partoData.nacidosMuertos}
                      onChange={(e) => updateNacidos('nacidosMuertos', parseInt(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="momias">Momias</Label>
                    <Input
                      id="momias"
                      type="number"
                      min="0"
                      value={partoData.momias}
                      onChange={(e) => updateNacidos('momias', parseInt(e.target.value) || 0)}
                    />
                  </div>
                </div>

                <div className="p-3 bg-muted rounded-lg text-center">
                  <span className="text-sm text-muted-foreground">Total nacidos: </span>
                  <span className="font-bold text-lg">{partoData.nacidosTotales}</span>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="ballicos">Ballicos</Label>
                    <Input
                      id="ballicos"
                      inputMode="numeric"
                      placeholder="0"
                      value={partoData.ballicos}
                      onChange={(e) => setPartoData(prev => ({ ...prev, ballicos: e.target.value.replace(/\D/g, '') }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="sala">Sala</Label>
                    <Input
                      id="sala"
                      value={partoData.sala}
                      onChange={(e) => setPartoData(prev => ({ ...prev, sala: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="jaula">Jaula</Label>
                    <Input
                      id="jaula"
                      value={partoData.jaula}
                      onChange={(e) => setPartoData(prev => ({ ...prev, jaula: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="obsParto">Observaciones</Label>
                  <Textarea
                    id="obsParto"
                    placeholder="Notas del parto..."
                    value={partoData.observaciones}
                    onChange={(e) => setPartoData(prev => ({ ...prev, observaciones: e.target.value }))}
                    rows={2}
                  />
                </div>

                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="flex-1" onClick={() => setShowPartoForm(false)}>
                    Cancelar
                  </Button>
                  <Button type="submit" className="flex-1">
                    <Check className="h-4 w-4 mr-2" />
                    Guardar
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {/* Formulario de destete */}
        {showDesteteForm && (
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Registrar Destete</CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleRegistrarDestete} className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor="fechaDestete">Fecha de Destete</Label>
                  <Input
                    id="fechaDestete"
                    type="date"
                    value={desteteData.fechaDestete}
                    onChange={(e) => setDesteteData(prev => ({ ...prev, fechaDestete: e.target.value }))}
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="destetados">Crías Destetadas</Label>
                    <Input
                      id="destetados"
                      type="number"
                      min="0"
                      value={desteteData.destetados}
                      onChange={(e) => setDesteteData(prev => ({ ...prev, destetados: parseInt(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="muertesLactancia">Muertes en Lactancia</Label>
                    <Input
                      id="muertesLactancia"
                      type="number"
                      min="0"
                      value={desteteData.muertesLactancia}
                      onChange={(e) => setDesteteData(prev => ({ ...prev, muertesLactancia: parseInt(e.target.value) || 0 }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="pesoNacimiento">Peso prom. nacimiento (kg)</Label>
                    <Input
                      id="pesoNacimiento"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Ej: 1.35"
                      value={desteteData.pesoPromedioNacimiento}
                      onChange={(e) => setDesteteData(prev => ({ ...prev, pesoPromedioNacimiento: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="pesoDestete">Peso prom. destete (kg)</Label>
                    <Input
                      id="pesoDestete"
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Ej: 6.50"
                      value={desteteData.pesoPromedioDestete}
                      onChange={(e) => setDesteteData(prev => ({ ...prev, pesoPromedioDestete: e.target.value }))}
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="causaBajas">Causa de las bajas</Label>
                  <Textarea
                    id="causaBajas"
                    placeholder="Ej: aplastados, diarrea..."
                    value={desteteData.causaBajas}
                    onChange={(e) => setDesteteData(prev => ({ ...prev, causaBajas: e.target.value }))}
                    rows={2}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="obsDestete">Observaciones</Label>
                  <Textarea
                    id="obsDestete"
                    placeholder="Notas del destete..."
                    value={desteteData.observaciones}
                    onChange={(e) => setDesteteData(prev => ({ ...prev, observaciones: e.target.value }))}
                    rows={2}
                  />
                </div>

                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="flex-1" onClick={() => setShowDesteteForm(false)}>
                    Cancelar
                  </Button>
                  <Button type="submit" className="flex-1">
                    <Check className="h-4 w-4 mr-2" />
                    Finalizar Ciclo
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Corregir resultado (solo dueño, con doble confirmación) */}
      {showCorregir && puedeCorregir && (
        <CorregirCicloDialog
          ciclo={ciclo}
          arete={madre.arete}
          ciclosMadre={ciclos.filter(c => c.madreId === ciclo.madreId)}
          onCerrar={() => setShowCorregir(false)}
          onConfirmar={(correccion) => corregirCiclo(ciclo.id, correccion)}
        />
      )}

      {/* No preñó */}
      <Dialog open={showFallo} onOpenChange={setShowFallo}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>No preñó</DialogTitle>
            <DialogDescription>
              La madre queda vacía. El próximo cruce será el {ciclo.intento + 1}° intento del ciclo #{ciclo.numeroCiclo}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleMarcarFallido} className="space-y-4">
            <div className="space-y-2">
              <Label>Motivo</Label>
              <div className="grid grid-cols-2 gap-2">
                {(Object.keys(MOTIVOS_FALLO) as MotivoFallo[]).map(motivo => (
                  <Button
                    key={motivo}
                    type="button"
                    variant={falloData.motivoFallo === motivo ? 'default' : 'outline'}
                    onClick={() => setFalloData(prev => ({ ...prev, motivoFallo: motivo }))}
                  >
                    {MOTIVOS_FALLO[motivo]}
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="fechaFallo">Fecha en que se notó</Label>
              <Input
                id="fechaFallo"
                type="date"
                min={ciclo.fechaCruce}
                max={hoyISO()}
                value={falloData.fechaFallo}
                onChange={(e) => setFalloData(prev => ({ ...prev, fechaFallo: e.target.value }))}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="obsFallo">Observaciones</Label>
              <Textarea
                id="obsFallo"
                placeholder="Ej: repitió a los 21 días..."
                value={falloData.observaciones}
                onChange={(e) => setFalloData(prev => ({ ...prev, observaciones: e.target.value }))}
                rows={2}
              />
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setShowFallo(false)}>
                Cancelar
              </Button>
              <Button type="submit" variant="destructive">
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Editar cruce */}
      <Dialog open={showEditarCruce} onOpenChange={setShowEditarCruce}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Editar cruce</DialogTitle>
            <DialogDescription>
              Al cambiar la fecha se recalculan parto, vacuna, enjaule, destete y siguiente monta.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGuardarCruce} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="editFechaCruce">Fecha de Cruce / Monta *</Label>
              <Input
                id="editFechaCruce"
                type="date"
                max={hoyISO()}
                value={cruceData.fechaCruce}
                onChange={(e) => setCruceData(prev => ({ ...prev, fechaCruce: e.target.value }))}
              />
              {cruceData.fechaCruce && (
                <p className="text-sm text-muted-foreground">
                  Parto previsto: <span className="font-medium text-foreground">{fmt(sumarDias(cruceData.fechaCruce, 115))}</span>
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label>Tipo de Cruce</Label>
              <RadioGroup
                value={cruceData.tipoCruce}
                onValueChange={(value) => setCruceData(prev => ({ ...prev, tipoCruce: value as TipoCruce }))}
                className="grid grid-cols-2 gap-2"
              >
                <Label htmlFor="editMonta" className="flex items-center gap-2 p-3 border rounded-lg cursor-pointer">
                  <RadioGroupItem value="monta_natural" id="editMonta" />
                  <span>Monta Natural</span>
                </Label>
                <Label htmlFor="editInseminacion" className="flex items-center gap-2 p-3 border rounded-lg cursor-pointer">
                  <RadioGroupItem value="inseminacion" id="editInseminacion" />
                  <span>Inseminación</span>
                </Label>
              </RadioGroup>
            </div>

            <div className="space-y-2">
              <Label htmlFor="editVerraco">Verraco</Label>
              <Input
                id="editVerraco"
                placeholder="Nombre o referencia"
                value={cruceData.numeroVerraco}
                onChange={(e) => setCruceData(prev => ({ ...prev, numeroVerraco: e.target.value }))}
              />
            </div>

            <div className="space-y-2">
              <Label>Número de Intento</Label>
              <div className="flex gap-2">
                {[1, 2, 3].map(num => (
                  <Button
                    key={num}
                    type="button"
                    variant={cruceData.intento === num ? 'default' : 'outline'}
                    className="flex-1"
                    onClick={() => setCruceData(prev => ({ ...prev, intento: num }))}
                  >
                    {num}°
                  </Button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="editObsCruce">Observaciones</Label>
              <Textarea
                id="editObsCruce"
                placeholder="Notas sobre el cruce..."
                value={cruceData.observaciones}
                onChange={(e) => setCruceData(prev => ({ ...prev, observaciones: e.target.value }))}
                rows={3}
              />
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setShowEditarCruce(false)}>
                Cancelar
              </Button>
              <Button type="submit">
                <Check className="h-4 w-4 mr-2" />
                Guardar cambios
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Agregar traspaso */}
      <Dialog open={showTraspaso} onOpenChange={setShowTraspaso}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Traspaso de lechones</DialogTitle>
            <DialogDescription>Lechones que esta madre recibe de otra o le pasa a otra.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGuardarTraspaso} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(['recibe', 'traspasa'] as TipoTraspaso[]).map(tipo => (
                <Button
                  key={tipo}
                  type="button"
                  variant={traspasoData.tipo === tipo ? 'default' : 'outline'}
                  onClick={() => setTraspasoData(prev => ({ ...prev, tipo }))}
                >
                  {tipo === 'recibe' ? 'Recibe' : 'Traspasa'}
                </Button>
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="trFecha">Fecha</Label>
              <Input
                id="trFecha"
                type="date"
                value={traspasoData.fecha}
                onChange={(e) => setTraspasoData(prev => ({ ...prev, fecha: e.target.value }))}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="trMadre">Otra madre (arete)</Label>
                <Input
                  id="trMadre"
                  value={traspasoData.areteMadre}
                  onChange={(e) => setTraspasoData(prev => ({ ...prev, areteMadre: e.target.value }))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="trCantidad">Cantidad</Label>
                <Input
                  id="trCantidad"
                  inputMode="numeric"
                  value={traspasoData.cantidad}
                  onChange={(e) => setTraspasoData(prev => ({ ...prev, cantidad: e.target.value.replace(/\D/g, '') }))}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="trObs">Observaciones</Label>
              <Textarea
                id="trObs"
                value={traspasoData.observaciones}
                onChange={(e) => setTraspasoData(prev => ({ ...prev, observaciones: e.target.value }))}
                rows={2}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setShowTraspaso(false)}>
                Cancelar
              </Button>
              <Button type="submit">
                <Check className="h-4 w-4 mr-2" />
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Agregar tratamiento */}
      <Dialog open={showTratamiento} onOpenChange={setShowTratamiento}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Tratamiento</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleGuardarTratamiento} className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              {(['madre', 'lechones'] as DestinoTratamiento[]).map(para => (
                <Button
                  key={para}
                  type="button"
                  variant={tratamientoData.para === para ? 'default' : 'outline'}
                  onClick={() => setTratamientoData(prev => ({ ...prev, para }))}
                >
                  {para === 'madre' ? 'Madre' : 'Lechones'}
                </Button>
              ))}
            </div>
            <div className="space-y-2">
              <Label htmlFor="tmFecha">Fecha</Label>
              <Input
                id="tmFecha"
                type="date"
                value={tratamientoData.fecha}
                onChange={(e) => setTratamientoData(prev => ({ ...prev, fecha: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="tmDescripcion">Descripción *</Label>
              <Textarea
                id="tmDescripcion"
                placeholder="Ej: antibiótico, hierro, vitaminas..."
                value={tratamientoData.descripcion}
                onChange={(e) => setTratamientoData(prev => ({ ...prev, descripcion: e.target.value }))}
                rows={3}
              />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setShowTratamiento(false)}>
                Cancelar
              </Button>
              <Button type="submit">
                <Check className="h-4 w-4 mr-2" />
                Guardar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirmar quitar */}
      <AlertDialog open={!!quitar} onOpenChange={(abierto) => !abierto && setQuitar(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {quitar?.tipo === 'traspaso' ? '¿Quitar este traspaso?' : '¿Quitar este tratamiento?'}
            </AlertDialogTitle>
            <AlertDialogDescription>Esta acción no se puede deshacer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={confirmarQuitar}>Quitar</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </PageLayout>
  );
};

// Con key, cambiar de ruta (p. ej. con Atrás) reinicia diálogos y formularios:
// así nunca se guardan datos de una ficha en otra.
const DetalleCicloPageConClave = () => {
  const { cicloId } = useParams<{ cicloId: string }>();
  return <DetalleCicloPage key={cicloId} />;
};

export default DetalleCicloPageConClave;
