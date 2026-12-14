import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PageLayout } from '@/components/PageLayout';
import { useGranja } from '@/contexts/GranjaContext';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { BarChart3, CalendarSearch, FileSpreadsheet, FileText, TableProperties, TrendingUp, TrendingDown, Users } from 'lucide-react';
import { hoyISO } from '@/lib/fechas';
import { descargarExcel, imprimirPdf, Tabla } from '@/lib/exportar';
import { aniosConDatos, FilaMes, resumenMensual } from '@/lib/reportes';

const num = (v?: number, decimales = 1) => (v === undefined ? '' : Number.isInteger(v) ? String(v) : v.toFixed(decimales));

const COLUMNAS_MES: { titulo: string; valor: (f: FilaMes) => string | number; decimales?: number }[] = [
  { titulo: 'Servicios', valor: f => f.servicios },
  { titulo: 'Inseminación', valor: f => f.inseminacion },
  { titulo: 'Vacías', valor: f => f.vacias },
  { titulo: 'Descartes', valor: f => f.descartes },
  { titulo: 'Partos', valor: f => f.partos },
  { titulo: 'Nacidos', valor: f => f.nacidosTotales },
  { titulo: 'Vivos', valor: f => f.vivos },
  { titulo: 'Muertos', valor: f => f.muertos },
  { titulo: 'Ballicos', valor: f => f.ballicos },
  { titulo: 'Momias', valor: f => f.momias },
  { titulo: 'Peso nac. (kg)', valor: f => num(f.pesoNacimiento, 2) },
  { titulo: 'Destetes', valor: f => f.destetes },
  { titulo: 'Destetados', valor: f => f.destetados },
  { titulo: 'Peso dest. (kg)', valor: f => num(f.pesoDestete, 2) },
  { titulo: 'Bajas', valor: f => f.bajas },
  { titulo: 'Dest./madre', valor: f => num(f.promDestetadosPorMadre) },
];

const ReportesPage = () => {
  const navigate = useNavigate();
  const { madres, ciclos } = useGranja();
  const anioActual = Number(hoyISO().slice(0, 4));
  const anios = useMemo(() => {
    const lista = aniosConDatos(madres, ciclos);
    return lista.includes(anioActual) ? lista : [anioActual, ...lista];
  }, [madres, ciclos, anioActual]);
  const [anio, setAnio] = useState(anioActual);
  const resumen = useMemo(() => resumenMensual(madres, ciclos, anio), [madres, ciclos, anio]);
  const nombreResumen = `porcicontrol-resumen-mensual-${anio}`;
  const tablaResumen: Tabla = {
    columnas: ['Mes', ...COLUMNAS_MES.map(c => c.titulo)],
    filas: [...resumen.meses, resumen.total].map(f => [f.etiqueta, ...COLUMNAS_MES.map(c => c.valor(f))]),
  };

  const reportes = useMemo(() => {
    const madresActivas = madres.filter(m => m.estado !== 'descartada');
    const ciclosFinalizados = ciclos.filter(c => c.estadoCiclo === 'finalizado');
    
    // Promedio de crías vivas por parto
    const ciclosConParto = ciclosFinalizados.filter(c => c.nacidosVivos !== undefined);
    const promedioCriasVivas = ciclosConParto.length > 0
      ? (ciclosConParto.reduce((sum, c) => sum + (c.nacidosVivos || 0), 0) / ciclosConParto.length).toFixed(1)
      : '0';

    // Tasa de mortalidad al nacimiento
    const totalNacidos = ciclosConParto.reduce((sum, c) => sum + (c.nacidosTotales || 0), 0);
    const totalMuertosNacimiento = ciclosConParto.reduce((sum, c) => sum + (c.nacidosMuertos || 0), 0);
    const tasaMortalidadNacimiento = totalNacidos > 0
      ? ((totalMuertosNacimiento / totalNacidos) * 100).toFixed(1)
      : '0';

    // Tasa de mortalidad en lactancia
    const totalVivos = ciclosConParto.reduce((sum, c) => sum + (c.nacidosVivos || 0), 0);
    const totalMuertosLactancia = ciclosFinalizados.reduce((sum, c) => sum + (c.muertesLactancia || 0), 0);
    const tasaMortalidadLactancia = totalVivos > 0
      ? ((totalMuertosLactancia / totalVivos) * 100).toFixed(1)
      : '0';

    // Promedio de crías destetadas
    const ciclosConDestete = ciclosFinalizados.filter(c => c.destetados !== undefined);
    const promedioDestetados = ciclosConDestete.length > 0
      ? (ciclosConDestete.reduce((sum, c) => sum + (c.destetados || 0), 0) / ciclosConDestete.length).toFixed(1)
      : '0';

    // Ciclos por madre (promedio)
    const promedioCiclosPorMadre = madresActivas.length > 0
      ? (ciclos.filter(c => madresActivas.some(m => m.id === c.madreId)).length / madresActivas.length).toFixed(1)
      : '0';

    // Mejores madres por productividad
    const productividadPorMadre = madresActivas.map(madre => {
      const ciclosMadre = ciclosFinalizados.filter(c => c.madreId === madre.id);
      const totalDestetados = ciclosMadre.reduce((sum, c) => sum + (c.destetados || 0), 0);
      return {
        madre,
        ciclos: ciclosMadre.length,
        totalDestetados,
        promedioDestetados: ciclosMadre.length > 0 ? totalDestetados / ciclosMadre.length : 0,
      };
    }).sort((a, b) => b.promedioDestetados - a.promedioDestetados);

    return {
      totalMadresActivas: madresActivas.length,
      totalCiclosFinalizados: ciclosFinalizados.length,
      promedioCriasVivas,
      tasaMortalidadNacimiento,
      tasaMortalidadLactancia,
      promedioDestetados,
      promedioCiclosPorMadre,
      topMadres: productividadPorMadre.slice(0, 5),
    };
  }, [madres, ciclos]);

  return (
    <PageLayout title="Reportes">
      <div className="p-4 space-y-4 max-w-3xl mx-auto">
        {/* Resumen por mes */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <TableProperties className="h-5 w-5 text-primary" />
              Resumen por mes {anio}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-end gap-2 print:hidden">
              <div className="space-y-1 flex-1">
                <Label htmlFor="anioResumen">Año</Label>
                <select
                  id="anioResumen"
                  value={anio}
                  onChange={(e) => setAnio(Number(e.target.value))}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base md:text-sm"
                >
                  {anios.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
              </div>
              <Button variant="outline" className="h-10" onClick={() => descargarExcel(tablaResumen, nombreResumen)}>
                <FileSpreadsheet className="h-4 w-4 mr-2" />
                Excel
              </Button>
              <Button variant="outline" className="h-10" onClick={() => imprimirPdf(nombreResumen)}>
                <FileText className="h-4 w-4 mr-2" />
                PDF
              </Button>
            </div>
            <div className="overflow-x-auto -mx-2 px-2">
              <table className="w-full border-collapse text-xs whitespace-nowrap">
                <thead>
                  <tr>
                    {tablaResumen.columnas.map((c, i) => (
                      <th
                        key={c}
                        className={`border border-border px-2 py-1 bg-muted font-semibold ${i === 0 ? 'text-left sticky left-0' : 'text-right'}`}
                      >
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tablaResumen.filas.map((fila, i) => {
                    const esTotal = i === tablaResumen.filas.length - 1;
                    return (
                      <tr key={i} className={esTotal ? 'font-bold bg-muted' : ''}>
                        {fila.map((v, j) => (
                          <td
                            key={j}
                            className={`border border-border px-2 py-1 ${j === 0 ? `text-left sticky left-0 ${esTotal ? 'bg-muted' : 'bg-card'}` : 'text-right'}`}
                          >
                            {v}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-4 print:hidden">
        <Button size="lg" className="w-full h-14" onClick={() => navigate('/reportes/fechas')}>
          <CalendarSearch className="h-5 w-5 mr-2" />
          Buscar por fechas y exportar
        </Button>

        {/* Resumen general */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <BarChart3 className="h-5 w-5 text-primary" />
              Resumen General
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div className="text-center p-3 bg-muted rounded-lg">
                <p className="text-2xl font-bold text-foreground">{reportes.totalMadresActivas}</p>
                <p className="text-xs text-muted-foreground">Madres Activas</p>
              </div>
              <div className="text-center p-3 bg-muted rounded-lg">
                <p className="text-2xl font-bold text-foreground">{reportes.totalCiclosFinalizados}</p>
                <p className="text-xs text-muted-foreground">Ciclos Completados</p>
              </div>
              <div className="text-center p-3 bg-muted rounded-lg">
                <p className="text-2xl font-bold text-foreground">{reportes.promedioCiclosPorMadre}</p>
                <p className="text-xs text-muted-foreground">Ciclos/Madre</p>
              </div>
              <div className="text-center p-3 bg-muted rounded-lg">
                <p className="text-2xl font-bold text-foreground">{reportes.promedioDestetados}</p>
                <p className="text-xs text-muted-foreground">Prom. Destetados</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Productividad */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-success" />
              Productividad
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between items-center p-3 bg-secondary/30 rounded-lg">
              <span className="text-sm">Promedio crías vivas/parto</span>
              <span className="font-bold text-lg">{reportes.promedioCriasVivas}</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-secondary/30 rounded-lg">
              <span className="text-sm">Promedio destetados/ciclo</span>
              <span className="font-bold text-lg">{reportes.promedioDestetados}</span>
            </div>
          </CardContent>
        </Card>

        {/* Mortalidad */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-lg flex items-center gap-2">
              <TrendingDown className="h-5 w-5 text-destructive" />
              Mortalidad
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex justify-between items-center p-3 bg-destructive/10 rounded-lg">
              <span className="text-sm">Al nacimiento</span>
              <span className="font-bold text-lg">{reportes.tasaMortalidadNacimiento}%</span>
            </div>
            <div className="flex justify-between items-center p-3 bg-destructive/10 rounded-lg">
              <span className="text-sm">En lactancia</span>
              <span className="font-bold text-lg">{reportes.tasaMortalidadLactancia}%</span>
            </div>
          </CardContent>
        </Card>

        {/* Top Madres */}
        {reportes.topMadres.length > 0 && reportes.topMadres.some(m => m.ciclos > 0) && (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-lg flex items-center gap-2">
                <Users className="h-5 w-5 text-primary" />
                Top Madres Productivas
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-2">
                {reportes.topMadres
                  .filter(m => m.ciclos > 0)
                  .map((item, index) => (
                    <div
                      key={item.madre.id}
                      className="flex items-center justify-between p-3 bg-muted rounded-lg"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex items-center justify-center w-6 h-6 rounded-full bg-primary text-primary-foreground text-xs font-bold">
                          {index + 1}
                        </span>
                        <div>
                          <p className="font-medium">{item.madre.arete}</p>
                          <p className="text-xs text-muted-foreground">{item.ciclos} ciclos</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <p className="font-bold">{item.promedioDestetados.toFixed(1)}</p>
                        <p className="text-xs text-muted-foreground">destetados/ciclo</p>
                      </div>
                    </div>
                  ))}
              </div>
            </CardContent>
          </Card>
        )}

        {madres.length === 0 && (
          <div className="text-center py-8 text-muted-foreground">
            <p>Registra madres y ciclos para ver reportes</p>
          </div>
        )}
        </div>
      </div>
    </PageLayout>
  );
};

export default ReportesPage;
