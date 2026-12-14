import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { PageLayout } from '@/components/PageLayout';
import { CicloCard } from '@/components/CicloCard';
import { EmptyState } from '@/components/EmptyState';
import { useGranja } from '@/contexts/GranjaContext';
import { puede } from '@/lib/permisos';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { ArrowLeft, Calendar, Plus, Trash2, RefreshCw, Pencil, Check } from 'lucide-react';
import { toast } from 'sonner';
import { Madre } from '@/types';
import { formatFecha } from '@/lib/fechas';

const estadoLabels: Record<Madre['estado'], string> = {
  activa: 'Activa',
  gestacion: 'En Gestación',
  lactancia: 'En Lactancia',
  vacia: 'Vacía',
  descartada: 'Descartada',
};

const DetalleMadrePage = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { obtenerMadre, obtenerCiclosMadre, obtenerCicloActual, descartarMadre, actualizarMadre, rolNube } = useGranja();
  
  const [showDescarteDialog, setShowDescarteDialog] = useState(false);
  const [motivoDescarte, setMotivoDescarte] = useState('');
  const [pesoDescarte, setPesoDescarte] = useState('');
  const [destinoDescarte, setDestinoDescarte] = useState('');
  const [showEditar, setShowEditar] = useState(false);
  const [editData, setEditData] = useState({
    fechaNacimiento: '',
    areteMadre: '',
    aretePadre: '',
    raza: '',
    color: '',
    procedencia: '',
    numeroTetas: '',
    lineaAbuela: false,
    observaciones: '',
  });

  const madre = obtenerMadre(id!);
  const ciclos = obtenerCiclosMadre(id!);
  const cicloActual = obtenerCicloActual(id!);

  if (!madre) {
    return (
      <PageLayout>
        <div className="p-4">
          <EmptyState
            icon={<Calendar className="h-8 w-8 text-muted-foreground" />}
            title="Madre no encontrada"
            description="La madre que buscas no existe"
            action={
              <Button onClick={() => navigate('/madres')}>
                Volver a Madres
              </Button>
            }
          />
        </div>
      </PageLayout>
    );
  }

  const handleDescartar = () => {
    if (!motivoDescarte.trim()) {
      toast.error('Indica el motivo del descarte');
      return;
    }
    const peso = parseFloat(pesoDescarte.replace(',', '.'));
    descartarMadre(madre.id, motivoDescarte.trim(), {
      pesoDescarte: Number.isFinite(peso) && peso > 0 ? peso : undefined,
      destinoDescarte: destinoDescarte.trim() || undefined,
    });
    toast.success('Madre marcada como descartada');
    setShowDescarteDialog(false);
    navigate('/madres');
  };

  const abrirEditar = () => {
    setEditData({
      fechaNacimiento: madre.fechaNacimiento ?? '',
      areteMadre: madre.areteMadre ?? '',
      aretePadre: madre.aretePadre ?? '',
      raza: madre.raza ?? '',
      color: madre.color ?? '',
      procedencia: madre.procedencia ?? '',
      numeroTetas: madre.numeroTetas !== undefined ? String(madre.numeroTetas) : '',
      lineaAbuela: !!madre.lineaAbuela,
      observaciones: madre.observaciones ?? '',
    });
    setShowEditar(true);
  };

  const handleGuardarEdicion = (e: React.FormEvent) => {
    e.preventDefault();
    actualizarMadre(madre.id, {
      fechaNacimiento: editData.fechaNacimiento || undefined,
      areteMadre: editData.areteMadre.trim().toUpperCase() || undefined,
      aretePadre: editData.aretePadre.trim() || undefined,
      raza: editData.raza.trim() || undefined,
      color: editData.color.trim() || undefined,
      procedencia: editData.procedencia.trim() || undefined,
      numeroTetas: editData.numeroTetas ? parseInt(editData.numeroTetas, 10) : undefined,
      lineaAbuela: editData.lineaAbuela || undefined,
      observaciones: editData.observaciones.trim() || undefined,
    });
    toast.success('Datos actualizados');
    setShowEditar(false);
  };

  const setEdit = (campo: keyof typeof editData) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setEditData(prev => ({ ...prev, [campo]: e.target.value }));

  const puedeIniciarCiclo = madre.estado === 'vacia' || madre.estado === 'activa';

  return (
    <PageLayout>
      <div className="p-4 space-y-4 max-w-3xl mx-auto">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => navigate('/madres')}
          className="mb-2"
        >
          <ArrowLeft className="h-4 w-4 mr-2" />
          Volver
        </Button>

        {/* Información básica */}
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-2xl">{madre.arete}</CardTitle>
              <div className="flex items-center gap-2">
                {madre.lineaAbuela && <Badge variant="secondary">Línea abuela</Badge>}
                <Badge variant={madre.estado === 'descartada' ? 'destructive' : 'default'}>
                  {estadoLabels[madre.estado]}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {madre.fechaNacimiento && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Calendar className="h-4 w-4" />
                <span>Nacimiento: {formatFecha(madre.fechaNacimiento)}</span>
              </div>
            )}
            <div className="text-sm text-muted-foreground">
              <span>Registro: {formatFecha(madre.fechaRegistro)}</span>
            </div>
            {(madre.areteMadre || madre.aretePadre) && (
              <div className="text-sm text-muted-foreground grid grid-cols-2 gap-2">
                {madre.areteMadre && <span>Arete de la madre: {madre.areteMadre}</span>}
                {madre.aretePadre && <span>Padre: {madre.aretePadre}</span>}
              </div>
            )}
            {(madre.raza || madre.color || madre.procedencia || madre.numeroTetas !== undefined) && (
              <div className="text-sm text-muted-foreground grid grid-cols-2 gap-2">
                {madre.raza && <span>Raza: {madre.raza}</span>}
                {madre.color && <span>Color: {madre.color}</span>}
                {madre.procedencia && <span>Procedencia: {madre.procedencia}</span>}
                {madre.numeroTetas !== undefined && <span>Tetas: {madre.numeroTetas}</span>}
              </div>
            )}
            {madre.estado === 'descartada' && (madre.pesoDescarte !== undefined || madre.destinoDescarte) && (
              <div className="text-sm text-muted-foreground grid grid-cols-2 gap-2">
                {madre.pesoDescarte !== undefined && <span>Peso al descarte: {madre.pesoDescarte} kg</span>}
                {madre.destinoDescarte && <span>Destino: {madre.destinoDescarte}</span>}
              </div>
            )}
            {madre.observaciones && (
              <p className="text-sm text-muted-foreground bg-muted p-3 rounded-lg whitespace-pre-wrap break-words">
                {madre.observaciones}
              </p>
            )}
            <div className="text-sm font-medium">
              Total ciclos: {new Set(ciclos.map(c => c.numeroCiclo)).size}
              {ciclos.length > new Set(ciclos.map(c => c.numeroCiclo)).size && (
                <span className="font-normal text-muted-foreground"> ({ciclos.length} intentos)</span>
              )}
            </div>
          </CardContent>
        </Card>

        {puede(rolNube, 'editarMadre') && (
          <Button variant="outline" size="sm" className="h-9" onClick={abrirEditar}>
            <Pencil className="h-4 w-4 mr-2" />
            Editar datos
          </Button>
        )}

        {/* Acciones principales */}
        {madre.estado !== 'descartada' && (
          <div className="grid grid-cols-2 gap-3">
            {puedeIniciarCiclo && (
              <Button
                size="lg"
                className="h-14"
                onClick={() => navigate(`/madres/${madre.id}/nuevo-ciclo`)}
              >
                <Plus className="h-5 w-5 mr-2" />
                Nuevo Ciclo
              </Button>
            )}
            {cicloActual && (
              <Button
                size="lg"
                variant="secondary"
                className="h-14"
                onClick={() => navigate(`/madres/${madre.id}/ciclo/${cicloActual.id}`)}
              >
                <RefreshCw className="h-5 w-5 mr-2" />
                Continuar Ciclo
              </Button>
            )}
            {puede(rolNube, 'descartarMadre') && <Button
              size="lg"
              variant="outline"
              className="h-14 text-destructive border-destructive/50"
              onClick={() => setShowDescarteDialog(true)}
            >
              <Trash2 className="h-5 w-5 mr-2" />
              Descartar
            </Button>}
          </div>
        )}

        {/* Historial de ciclos */}
        <section>
          <h2 className="text-lg font-semibold text-foreground mb-3">
            Historial de Ciclos
          </h2>
          {ciclos.length > 0 ? (
            <div className="space-y-2">
              {ciclos.map(ciclo => (
                <CicloCard
                  key={ciclo.id}
                  ciclo={ciclo}
                  onClick={() => navigate(`/madres/${madre.id}/ciclo/${ciclo.id}`)}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={<RefreshCw className="h-8 w-8 text-muted-foreground" />}
              title="Sin ciclos"
              description="Esta madre aún no tiene ciclos reproductivos registrados"
              action={
                puedeIniciarCiclo && (
                  <Button onClick={() => navigate(`/madres/${madre.id}/nuevo-ciclo`)}>
                    <Plus className="h-4 w-4 mr-2" />
                    Iniciar Primer Ciclo
                  </Button>
                )
              }
            />
          )}
        </section>
      </div>

      {/* Dialog de descarte */}
      <Dialog open={showDescarteDialog} onOpenChange={setShowDescarteDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Descartar Madre</DialogTitle>
            <DialogDescription>
              Esta acción marcará a {madre.arete} como descartada. Esta acción no se puede deshacer.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="motivo">Motivo del descarte</Label>
            <Input
              id="motivo"
              placeholder="Ej: Edad avanzada, problemas reproductivos..."
              value={motivoDescarte}
              onChange={(e) => setMotivoDescarte(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="pesoDescarte">Peso (kg)</Label>
              <Input
                id="pesoDescarte"
                inputMode="decimal"
                placeholder="Ej: 220"
                value={pesoDescarte}
                onChange={(e) => setPesoDescarte(e.target.value.replace(/[^\d.,]/g, ''))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="destinoDescarte">Destino</Label>
              <Input
                id="destinoDescarte"
                placeholder="Vendido a / murió…"
                value={destinoDescarte}
                onChange={(e) => setDestinoDescarte(e.target.value)}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowDescarteDialog(false)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDescartar}>
              Confirmar Descarte
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Editar datos */}
      <Dialog open={showEditar} onOpenChange={setShowEditar}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Editar datos de {madre.arete}</DialogTitle>
            <DialogDescription>El arete no se puede cambiar.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleGuardarEdicion} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="editFechaNac">Fecha de Nacimiento</Label>
              <Input id="editFechaNac" type="date" value={editData.fechaNacimiento} onChange={setEdit('fechaNacimiento')} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="editAreteMadre">Arete de la Madre</Label>
                <Input id="editAreteMadre" value={editData.areteMadre} onChange={setEdit('areteMadre')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="editPadre">Padre</Label>
                <Input id="editPadre" value={editData.aretePadre} onChange={setEdit('aretePadre')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="editRaza">Raza</Label>
                <Input id="editRaza" value={editData.raza} onChange={setEdit('raza')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="editColor">Color</Label>
                <Input id="editColor" value={editData.color} onChange={setEdit('color')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="editProcedencia">Procedencia</Label>
                <Input id="editProcedencia" value={editData.procedencia} onChange={setEdit('procedencia')} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="editTetas">Número de tetas</Label>
                <Input
                  id="editTetas"
                  inputMode="numeric"
                  value={editData.numeroTetas}
                  onChange={(e) => setEditData(prev => ({ ...prev, numeroTetas: e.target.value.replace(/\D/g, '') }))}
                />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="editLineaAbuela"
                checked={editData.lineaAbuela}
                onCheckedChange={(v) => setEditData(prev => ({ ...prev, lineaAbuela: v === true }))}
              />
              <Label htmlFor="editLineaAbuela">Línea abuela</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="editObsMadre">Observaciones</Label>
              <Textarea id="editObsMadre" value={editData.observaciones} onChange={setEdit('observaciones')} rows={3} />
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setShowEditar(false)}>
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
    </PageLayout>
  );
};

// Con key, cambiar de ruta (p. ej. con Atrás) reinicia diálogos y formularios:
// así nunca se guardan datos de una ficha en otra.
const DetalleMadrePageConClave = () => {
  const { id } = useParams<{ id: string }>();
  return <DetalleMadrePage key={id} />;
};

export default DetalleMadrePageConClave;
