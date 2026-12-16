#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Convierte el Excel antiguo (GESTANTES.xlsm) en una copia JSON para PorciControl.

Uso:
    pip install openpyxl
    python scripts/importar_excel.py <excel.xlsm> <salida.json>

Escribe <salida.json> (formato 'porcicontrol-copia' 2.0, el mismo que acepta
Ajustes -> Importar) y <salida>.reporte.md con las filas dudosas.

Los datos del cliente NUNCA van al repo: escribe la salida fuera de el.
Si openpyxl esta en otra carpeta, se puede indicar con la variable de entorno
PORCI_PYLIB (se anade a sys.path).
"""
import os
import sys

if os.environ.get('PORCI_PYLIB'):
    sys.path.insert(0, os.environ['PORCI_PYLIB'])

import json
import re
import uuid
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone

try:
    import openpyxl
except ImportError:
    sys.exit('Falta openpyxl: pip install openpyxl')

HOY = date.today()
HOY_ISO = HOY.isoformat()
_ahora = datetime.now(timezone.utc)
EXPORT_DATE = _ahora.strftime('%Y-%m-%dT%H:%M:%S.') + f'{_ahora.microsecond // 1000:03d}Z'

ANIO_MIN, ANIO_MAX = 1990, 2100


class ErrorImportar(Exception):
    pass


# ---------------------------------------------------------------- utilidades
def col_idx(letras):
    n = 0
    for ch in letras:
        n = n * 26 + (ord(ch) - 64)
    return n - 1  # base 0 desde la columna A


def nuevo_id():
    return str(uuid.uuid4())


def es_formula(valor):
    return isinstance(valor, str) and valor.startswith('=')


class Fila:
    """Una fila con el valor guardado y la marca de si es formula."""

    def __init__(self, hoja, nro, vals, forms):
        self.hoja, self.nro, self._v, self._f = hoja, nro, vals, forms

    def v(self, col):
        i = col_idx(col)
        return self._v[i] if i < len(self._v) else None

    def f(self, col):
        i = col_idx(col)
        return es_formula(self._f[i]) if i < len(self._f) else False


def filas(wb_vals, wb_forms, hoja, desde, max_col, tope=6000, vacias_max=300):
    wv, wf = wb_vals[hoja], wb_forms[hoja]
    ult = min(wv.max_row or desde, desde + tope)
    gv = wv.iter_rows(min_row=desde, max_row=ult, max_col=max_col, values_only=True)
    gf = wf.iter_rows(min_row=desde, max_row=ult, max_col=max_col, values_only=True)
    seguidas = 0
    for k, (rv, rf) in enumerate(zip(gv, gf)):
        if all(x is None or (isinstance(x, str) and not x.strip()) for x in rv):
            seguidas += 1
            if seguidas >= vacias_max:
                return
            continue
        seguidas = 0
        yield Fila(hoja, desde + k, rv, rf)


class Descartes:
    """Valores de texto/fecha descartados en columnas numericas o de fecha."""

    def __init__(self):
        self.c = Counter()

    def anotar(self, hoja, columna, valor):
        self.c[(hoja, columna, str(valor)[:60])] += 1


DESC = Descartes()


def txt(v):
    if v is None:
        return None
    if isinstance(v, bool):
        return None
    if isinstance(v, float) and v == int(v):
        v = int(v)
    if isinstance(v, (datetime, date)):
        return None
    s = re.sub(r'\s+', ' ', str(v)).strip()
    return s or None


def fecha_iso(v):
    """Devuelve 'AAAA-MM-DD' si v es una fecha plausible, si no None."""
    if isinstance(v, datetime):
        v = v.date()
    if isinstance(v, date) and ANIO_MIN <= v.year <= ANIO_MAX:
        return v.isoformat()
    return None


def leer_fecha(fila, col, nombre, aceptar_formula=False, esperados=()):
    """(fecha|None, texto_sobrante|None). Anota lo que no sea fecha."""
    v = fila.v(col)
    if v is None or (isinstance(v, str) and not v.strip()):
        return None, None
    if fila.f(col) and not aceptar_formula:
        return None, None
    d = fecha_iso(v)
    if d:
        return d, None
    t = txt(v) if not isinstance(v, (datetime, date)) else str(v)
    if (t or '').upper() not in esperados:
        DESC.anotar(fila.hoja, f'{col} {nombre}', t)
    return None, t


def leer_num(fila, col, nombre, entero=False):
    v = fila.v(col)
    if v is None:
        return None
    if isinstance(v, str):
        s = v.strip().replace(',', '.')
        if not s:
            return None
        try:
            v = float(s)
        except ValueError:
            DESC.anotar(fila.hoja, f'{col} {nombre}', v.strip())
            return None
    if isinstance(v, bool) or not isinstance(v, (int, float)):
        DESC.anotar(fila.hoja, f'{col} {nombre}', v)
        return None
    if v < 0:
        DESC.anotar(fila.hoja, f'{col} {nombre}', f'negativo {v}')
        return None
    if isinstance(v, float) and v == int(v):
        v = int(v)
    if entero and not isinstance(v, int):
        DESC.anotar(fila.hoja, f'{col} {nombre}', f'no entero {v}')
        return None
    return v


def titulo(s):
    s = txt(s)
    return s.lower().title() if s else None


def raza(s):
    s = txt(s)
    if not s:
        return None
    if s.upper() in ('HIBRIDA', 'HIBRIDO', 'HIRBIDA', 'HÍBRIDA', 'HÍBRIDO'):
        return 'Híbrida'
    return s.lower().title()


def color(s):
    s = txt(s)
    if not s:
        return None
    if s.upper() == 'BLNACA':
        return 'Blanca'
    return s.lower().title()


def norm_arete(s):
    return re.sub(r'\s+', '', str(s)).upper()


def sumar_dias(iso, n):
    return (date.fromisoformat(iso) + timedelta(days=n)).isoformat()


def limpiar(d):
    return {k: v for k, v in d.items() if v is not None}


# ---------------------------------------------------------------- lectura
def leer_madre(fila, hoja, descartada):
    arete = txt(fila.v('B'))
    if not arete:
        return None
    if es_formula(fila._f[col_idx('B')]) if len(fila._f) > 1 else False:
        return None
    tetas = leer_num(fila, 'G', 'N. TETAS', entero=True)
    nac, _ = leer_fecha(fila, 'F', 'F. NACIMIENTO')
    m = {
        'arete': arete,
        'aretePadre': txt(fila.v('D')),
        'areteMadre': txt(fila.v('E')),
        'fechaNacimiento': nac,
        'raza': raza(fila.v('C')),
        'color': color(fila.v('H')),
        'procedencia': titulo(fila.v('I')),
        'numeroTetas': tetas,
    }
    if descartada:
        peso = leer_num(fila, 'K', 'PESO')
        fd, _ = leer_fecha(fila, 'J', 'FECHA DESCARTE')
        m['fechaDescarte'] = fd
        m['motivoDescarte'] = txt(fila.v('L'))
        m['pesoDescarte'] = peso if peso and peso > 0 else None
        m['destinoDescarte'] = txt(fila.v('O'))
    return {'_fila': fila.nro, '_hoja': hoja, '_desc': descartada, **m}


def leer_ficha(fila, reporte):
    numero = txt(fila.v('B'))
    if not numero:
        return None
    if es_formula(fila._f[col_idx('B')]):
        return None
    cruce, texto_cruce = leer_fecha(fila, 'E', 'FECHA DE SERVICIO')
    return {'fila': fila, 'numero': numero, 'cruce': cruce, 'texto_cruce': texto_cruce}


# ---------------------------------------------------------------- construccion
def parse_parto(v):
    """'n' -> (n, 1); 'n(k)' -> (n, k); si no, None."""
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return (int(v), 1) if v == int(v) and v >= 1 else None
    s = txt(v)
    if not s:
        return None
    m = re.fullmatch(r'(\d+)\s*(?:\(\s*(\d+)\s*\))?', s)
    if not m:
        return None
    n = int(m.group(1))
    k = int(m.group(2)) if m.group(2) else 1
    return (n, max(k, 1)) if n >= 1 else None


def construir_ciclo(fila, madre, cruce, numero_ciclo, intento, rep):
    G = fila.v('G')
    fecha_parto, texto_g = leer_fecha(fila, 'G', 'FECHA DE PARICION', aceptar_formula=True,
                                         esperados=('VACIA', 'VACÍA', 'DESCARTADA'))
    marca = (texto_g or '').upper()
    fecha_destete, _ = leer_fecha(fila, 'M', 'FECHA DE DESTETE')  # solo si no es formula
    fecha_vacia, _ = leer_fecha(fila, 'S', 'FECHA VACIA')
    prev = calcular_fechas(cruce)

    obs_cruce = [txt(fila.v('AL'))]
    obs_parto = []
    if texto_g and marca not in ('VACIA', 'VACÍA', 'DESCARTADA', 'SIN DATOS'):
        obs_cruce.append(f'Fecha de parición (Excel): {texto_g}')

    c = {
        'id': nuevo_id(),
        'madreId': madre['id'],
        'numeroCiclo': numero_ciclo,
        'fechaCruce': cruce,
        'tipoCruce': 'inseminacion',
        'numeroVerraco': txt(fila.v('D')),
        'intento': intento,
        'observacionesCruce': None,
        **prev,
    }

    if fecha_parto:
        vivos = leer_num(fila, 'I', 'NACIDOS VIVOS', True)
        muertos = leer_num(fila, 'J', 'NACIDOS MUERTOS', True)
        momias = leer_num(fila, 'L', 'MOMIAS', True)
        total = leer_num(fila, 'H', 'TOTAL LECHONES', True)
        if total is None and any(x is not None for x in (vivos, muertos, momias)):
            total = (vivos or 0) + (muertos or 0) + (momias or 0)
        c.update({
            'fechaPartoReal': fecha_parto,
            'nacidosTotales': total,
            'nacidosVivos': vivos,
            'nacidosMuertos': muertos,
            'ballicos': leer_num(fila, 'K', 'BALLICOS', True),
            'momias': momias,
            'sala': txt(fila.v('U')),
            'jaula': txt(fila.v('V')),
            'pesoPromedioNacimiento': leer_num(fila, 'W', 'PESO PROM AL NACER'),
        })

    destetados = leer_num(fila, 'AC', 'DESTETADOS', True)
    bajas = leer_num(fila, 'AF', 'BAJAS', True)
    causa = txt(fila.v('AG'))
    if bajas is None and isinstance(fila.v('AF'), str) and txt(fila.v('AF')) and not causa:
        causa = txt(fila.v('AF'))  # texto en BAJAS: se conserva como causa
    peso_destete = leer_num(fila, 'X', 'PESO PROM AL DESTETE')
    c.update({
        'fechaDestete': fecha_destete,
        'destetados': destetados,
        'muertesLactancia': bajas,
        'causaBajas': causa,
        'pesoPromedioDestete': peso_destete,
    })
    datos_destete = any(x is not None for x in (destetados, bajas, causa, peso_destete))

    # Traspaso
    y = txt(fila.v('Y'))
    if y:
        yu = y.upper()
        tipo = 'recibe' if yu in ('RECIBE', 'ACPETA', 'ACEPTA') else 'traspasa' if yu == 'TRASPASA' else None
        if tipo is None:
            rep['traspaso_desconocido'].append(f'{madre["arete"]} (hoja Sheet2 fila {fila.nro}): "{y}"')
        else:
            fz, tz = leer_fecha(fila, 'Z', 'FECHA T.O.R')
            cant = leer_num(fila, 'AB', 'CANT. LECHONES')
            obs = []
            if tz:
                obs.append(f'Fecha (Excel): {tz}')
            if cant is None and isinstance(fila.v('AB'), str) and txt(fila.v('AB')):
                obs.append(f'Cantidad (Excel): {txt(fila.v("AB"))}')
            c['traspasos'] = [limpiar({
                'id': nuevo_id(),
                'tipo': tipo,
                'fecha': fz,
                'areteMadre': txt(fila.v('AA')),
                'cantidad': cant,
                'observaciones': ' | '.join(obs) or None,
            })]

    # Tratamientos
    trat = []
    for cd, cf, para, nombre in (('AH', 'AI', 'madre', 'FECHA tratamiento madres'),
                                 ('AJ', 'AK', 'lechones', 'FECHA2 tratamiento lechones')):
        vd, vf = fila.v(cd), fila.v(cf)
        desc = txt(vd)
        f_iso, f_txt = None, None
        if vd is not None and not desc and fecha_iso(vd):
            # La descripcion es una fecha: invertir con sentido si el otro campo es texto.
            if vf is not None and not fecha_iso(vf) and txt(vf):
                desc, f_iso = txt(vf), fecha_iso(vd)
                vf = None
            else:
                rep['tratamiento_sin_texto'].append(f'{madre["arete"]} (Sheet2 fila {fila.nro}): {cd}={fecha_iso(vd)}')
                continue
        if not desc:
            continue
        if f_iso is None and vf is not None:
            f_iso = fecha_iso(vf)
            if f_iso is None and txt(vf):
                f_txt = txt(vf)
                DESC.anotar(fila.hoja, f'{cf} {nombre}', f_txt)
        if f_txt:
            desc = f'{desc} ({f_txt})'
        trat.append(limpiar({'id': nuevo_id(), 'para': para, 'descripcion': desc, 'fecha': f_iso}))
    if trat:
        c['tratamientos'] = trat

    # Estado
    cruce_mas_125 = sumar_dias(cruce, 125)
    if marca in ('VACIA', 'VACÍA'):
        c.update({'estadoCiclo': 'fallido', 'fechaFallo': fecha_vacia or sumar_dias(cruce, 30),
                  'motivoFallo': 'otro', 'observacionesFallo': 'Vacía (Excel)'})
    elif marca == 'DESCARTADA':
        c.update({'estadoCiclo': 'fallido', 'motivoFallo': 'otro', 'observacionesFallo': 'Descartada (Excel)',
                  'fechaFallo': fecha_vacia or madre.get('fechaDescarte') or sumar_dias(cruce, 30)})
    elif fecha_parto and fecha_destete:
        c['estadoCiclo'] = 'finalizado'
    elif fecha_parto:
        dias = (HOY - date.fromisoformat(fecha_parto)).days
        if dias < 60:
            c['estadoCiclo'] = 'lactancia'
        else:
            c['estadoCiclo'] = 'finalizado'
            rep['finalizado_sin_destete'].append(
                f'{madre["arete"]} ciclo {numero_ciclo}: parto {fecha_parto} (Sheet2 fila {fila.nro})')
        if not fecha_destete and datos_destete:
            rep['destete_sin_fecha'].append(
                f'{madre["arete"]} ciclo {numero_ciclo} (Sheet2 fila {fila.nro}): hay datos de destete sin fecha real')
    elif cruce_mas_125 >= HOY_ISO:
        c['estadoCiclo'] = 'gestacion'
    elif fecha_vacia and 0 <= (date.fromisoformat(fecha_vacia) - date.fromisoformat(cruce)).days <= 160:
        # Sin parto pero con FECHA VACIA anotada: quedó vacía ese día.
        c.update({'estadoCiclo': 'fallido', 'fechaFallo': fecha_vacia,
                  'motivoFallo': 'otro', 'observacionesFallo': 'Vacía (Excel)'})
    else:
        # El Excel solo tiene el servicio: no se sabe si parió ni si quedó vacía.
        c.update({'estadoCiclo': 'sin_datos',
                  'observacionesFallo': 'Sin datos en el Excel: no se sabe si parió'})
        rep['fallido_sin_datos'].append(f'{madre["arete"]} ciclo {numero_ciclo}: servicio {cruce} (Sheet2 fila {fila.nro})')
        if datos_destete:
            rep['destete_sin_fecha'].append(
                f'{madre["arete"]} ciclo {numero_ciclo} (Sheet2 fila {fila.nro}): hay datos de destete sin parto ni fecha')

    c['observacionesCruce'] = ' | '.join(x for x in obs_cruce if x) or None
    c['fechaCreacion'] = EXPORT_DATE
    c['fechaActualizacion'] = EXPORT_DATE
    return limpiar(c)


def calcular_fechas(cruce):
    parto = sumar_dias(cruce, 115)
    destete = sumar_dias(parto, 30)
    return {
        'fechaPartoPrevista': parto,
        'fechaVacunaSuicen': sumar_dias(parto, -15),
        'fechaEnjaule': sumar_dias(parto, -5),
        'fechaDestetePrevista': destete,
        'fechaSiguienteMonta': sumar_dias(destete, 5),
    }


# ---------------------------------------------------------------- principal
def main(ruta_excel, ruta_salida):
    wb_v = openpyxl.load_workbook(ruta_excel, data_only=True)
    wb_f = openpyxl.load_workbook(ruta_excel, data_only=False)
    for h in ('Sheet3', 'DESCARTES', 'Sheet2'):
        if h not in wb_v.sheetnames:
            raise ErrorImportar(f'Falta la hoja "{h}" en el Excel.')

    rep = defaultdict(list)

    # --- madres
    crudas = []
    for fila in filas(wb_v, wb_f, 'Sheet3', 5, 15):
        m = leer_madre(fila, 'Sheet3', False)
        if m:
            crudas.append(m)
    n_activas = len(crudas)
    for fila in filas(wb_v, wb_f, 'DESCARTES', 4, 15):
        m = leer_madre(fila, 'DESCARTES', True)
        if m:
            crudas.append(m)
    n_descartadas = len(crudas) - n_activas

    # --- aretes duplicados
    grupos = defaultdict(list)
    for m in crudas:
        grupos[norm_arete(m['arete'])].append(m)
    for key, lista in grupos.items():
        if len(lista) < 2:
            continue
        activas = sorted([m for m in lista if not m['_desc']], key=lambda m: m['_fila'])
        desc = sorted([m for m in lista if m['_desc']],
                      key=lambda m: (m.get('fechaDescarte') or '9999-12-31', m['_fila']))
        orden = activas + desc
        for i, m in enumerate(orden):
            m['_clave_orden'] = i
            if i > 0:
                nuevo = f'{m["arete"]} ({i + 1})'
                rep['aretes_sufijo'].append(
                    f'{m["arete"]} -> "{nuevo}" ({m["_hoja"]} fila {m["_fila"]}, '
                    f'descarte {m.get("fechaDescarte") or "sin fecha"})')
                m['_arete_original'] = m['arete']
                m['arete'] = nuevo
    # Orden cronologico por clave para asignar fichas
    por_clave = {}
    for key, lista in grupos.items():
        activas = sorted([m for m in lista if not m['_desc']], key=lambda m: m['_fila'])
        desc = sorted([m for m in lista if m['_desc']],
                      key=lambda m: (m.get('fechaDescarte') or '9999-12-31', m['_fila']))
        por_clave[key] = desc + activas  # cronologico: descartadas primero, activa al final

    for m in crudas:
        m['id'] = nuevo_id()
        m['_fichas'] = []

    # --- fichas
    fichas = []
    for fila in filas(wb_v, wb_f, 'Sheet2', 5, 39, tope=8000):
        f = leer_ficha(fila, rep)
        if f:
            fichas.append(f)

    creadas = {}
    abuelas = set()
    for f in fichas:
        fila = f['fila']
        if not f['cruce']:
            rep['fichas_saltadas'].append(
                f'Sheet2 fila {fila.nro}, "{f["numero"]}": sin fecha de servicio válida'
                + (f' (texto: "{f["texto_cruce"]}")' if f['texto_cruce'] else ''))
            continue
        key = norm_arete(f['numero'])
        if key not in por_clave:
            palabras = f['numero'].split()
            parece_nota = len(palabras) > 3 or not re.search(r'\d|\bMP|\bF\b', f['numero'].upper())
            if parece_nota:
                rep['fichas_saltadas'].append(f'Sheet2 fila {fila.nro}: "{f["numero"]}" (parece una nota)')
                continue
            m = {'_fila': fila.nro, '_hoja': 'Sheet2', '_desc': True, '_fichas': [],
                 'id': nuevo_id(), 'arete': f['numero'], '_creada': True,
                 'motivoDescarte': 'Sin registro en el Excel',
                 'observaciones': 'Importada del Excel: solo aparecía en las fichas'}
            crudas.append(m)
            por_clave[key] = [m]
            creadas[key] = m
            rep['madres_creadas'].append(f'"{f["numero"]}" (primera aparición Sheet2 fila {fila.nro})')
        lista = por_clave[key]
        elegida = lista[-1]
        if len(lista) > 1:
            for cand in lista:
                if cand['_desc']:
                    fd = cand.get('fechaDescarte')
                    if fd is None or f['cruce'] <= fd:
                        elegida = cand
                        break
                else:
                    elegida = cand
                    break
        elegida['_fichas'].append(f)
        if txt(fila.v('AM')) and 'ABUELA' in txt(fila.v('AM')).upper():
            abuelas.add(elegida['id'])

    # --- ciclos
    ciclos = []
    traspasos_n = 0
    tratamientos_n = 0
    for m in crudas:
        usados = set()
        ultimo_num = 0
        for f in sorted(m['_fichas'], key=lambda f: (f['cruce'], f['fila'].nro)):
            fila = f['fila']
            p = parse_parto(fila.v('C'))
            if p is None:
                n, k = ultimo_num + 1, 1
                rep['numero_parto_invalido'].append(
                    f'{m["arete"]} Sheet2 fila {fila.nro}: N° PARTO "{fila.v("C")}" -> ciclo {n}')
            else:
                n, k = p
            k0 = k
            while (n, k) in usados:
                k += 1
            if k != k0:
                rep['intentos_reasignados'].append(
                    f'{m["arete"]} ciclo {n}: intento {k0} -> {k} (Sheet2 fila {fila.nro}, servicio {f["cruce"]})')
            usados.add((n, k))
            ultimo_num = max(ultimo_num, n)
            c = construir_ciclo(fila, m, f['cruce'], n, k, rep)
            ciclos.append(c)
            traspasos_n += len(c.get('traspasos', []))
            tratamientos_n += len(c.get('tratamientos', []))

    # --- madres finales
    ciclos_por_madre = defaultdict(list)
    for c in ciclos:
        ciclos_por_madre[c['madreId']].append(c)

    madres = []
    for m in crudas:
        cl = sorted(ciclos_por_madre.get(m['id'], []), key=lambda c: (c['numeroCiclo'], c['intento']))
        if m['_desc']:
            estado = 'descartada'
        elif not cl:
            estado = 'activa'
        else:
            # Último servicio reciente sin parto anotado: puede que el Excel no esté al día.
            # Queda en gestación para que la app avise del parto atrasado y alguien lo confirme.
            u = cl[-1]
            if u['estadoCiclo'] == 'sin_datos' and u['fechaCruce'] >= sumar_dias(HOY_ISO, -180):
                for k in ('motivoFallo', 'observacionesFallo', 'fechaFallo'):
                    u.pop(k, None)
                u['estadoCiclo'] = 'gestacion'
                linea = f"{m['arete']} ciclo {u['numeroCiclo']}: servicio {u['fechaCruce']}"
                rep['fallido_sin_datos'] = [x for x in rep['fallido_sin_datos'] if not x.startswith(linea)]
                rep['gestacion_sin_parto'].append(linea)
            ult = cl[-1]['estadoCiclo']
            estado = 'gestacion' if ult == 'gestacion' else 'lactancia' if ult == 'lactancia' else 'vacia'
        primer = min((c['fechaCruce'] for c in cl), default=None)
        registro = m.get('fechaNacimiento') or primer or m.get('fechaDescarte') or HOY_ISO
        out = {k: v for k, v in m.items() if not k.startswith('_') and k != 'id'}
        out = {'id': m['id'], **out}
        out['estado'] = estado
        out['fechaRegistro'] = registro
        out['registradoEn'] = EXPORT_DATE
        if m['id'] in abuelas:
            out['lineaAbuela'] = True
        madres.append(limpiar(out))

    validar(madres, ciclos)

    copia = {
        'formato': 'porcicontrol-copia',
        'version': '2.0',
        'fechaCopia': HOY_ISO,
        'exportDate': EXPORT_DATE,
        'madres': madres,
        'ciclos': ciclos,
    }
    with open(ruta_salida, 'w', encoding='utf-8') as fh:
        json.dump(copia, fh, ensure_ascii=False, indent=1)

    escribir_reporte(ruta_salida + '.reporte.md' if not ruta_salida.endswith('.json')
                     else ruta_salida[:-5] + '.reporte.md',
                     madres, ciclos, rep, n_activas, n_descartadas, len(creadas),
                     traspasos_n, tratamientos_n)
    print(f'Madres: {len(madres)}  Ciclos: {len(ciclos)}  -> {ruta_salida}')


def validar(madres, ciclos):
    errores = []
    vistos = {}
    for m in madres:
        k = norm_arete(m['arete'])
        if k in vistos:
            errores.append(f'Arete repetido: "{m["arete"]}"')
        vistos[k] = m['id']
    ids = {m['id'] for m in madres}
    unicos = set()
    ids_todos = set()
    for c in ciclos:
        if c['madreId'] not in ids:
            errores.append(f'Ciclo {c["id"]} con madreId inexistente')
        clave = (c['madreId'], c['numeroCiclo'], c['intento'])
        if clave in unicos:
            errores.append(f'Ciclo repetido {clave}')
        unicos.add(clave)
        ids_todos.add(c['id'])

    def revisa(obj, etiqueta):
        for k, v in obj.items():
            if isinstance(v, bool):
                continue
            if isinstance(v, (int, float)) and v < 0:
                errores.append(f'{etiqueta}: {k} negativo')
            if (k.startswith('fecha') and k not in ('fechaCreacion', 'fechaActualizacion', 'fechaCopia')
                    and isinstance(v, str)):
                try:
                    date.fromisoformat(v)
                except ValueError:
                    errores.append(f'{etiqueta}: {k} fecha inválida "{v}"')
            if v is None:
                errores.append(f'{etiqueta}: {k} es null')

    for m in madres:
        revisa(m, f'madre {m["arete"]}')
    for c in ciclos:
        revisa(c, f'ciclo {c["id"]}')
        for t in c.get('traspasos', []) + c.get('tratamientos', []):
            revisa(t, f'evento de ciclo {c["id"]}')
    if errores:
        raise ErrorImportar('Validación fallida:\n  ' + '\n  '.join(errores[:50]))


def escribir_reporte(ruta, madres, ciclos, rep, n_act, n_desc, n_creadas, n_tras, n_trat):
    est = Counter(c['estadoCiclo'] for c in ciclos)
    L = ['# Reporte de importación del Excel', '',
         f'Generado: {EXPORT_DATE}', '', '## Totales', '',
         f'- Madres activas (Sheet3): {n_act}',
         f'- Madres descartadas (DESCARTES): {n_desc}',
         f'- Madres creadas desde las fichas: {n_creadas}',
         f'- Madres en el JSON: {len(madres)}',
         f'- Ciclos: {len(ciclos)}']
    for k in ('gestacion', 'lactancia', 'finalizado', 'fallido', 'sin_datos'):
        L.append(f'  - {k}: {est.get(k, 0)}')
    L += [f'- Traspasos: {n_tras}', f'- Tratamientos: {n_trat}', '']

    def seccion(titulo_, lista):
        L.append(f'## {titulo_} ({len(lista)})')
        L.append('')
        L.extend(f'- {x}' for x in lista) if lista else L.append('(ninguno)')
        L.append('')

    seccion('Fichas saltadas', rep['fichas_saltadas'])
    seccion('Aretes con sufijo por estar repetidos', rep['aretes_sufijo'])
    seccion('Madres creadas desde las fichas', rep['madres_creadas'])
    seccion('Intentos reasignados (mismo ciclo e intento repetido)', rep['intentos_reasignados'])
    seccion('N° PARTO inválido (se numeró a continuación)', rep['numero_parto_invalido'])
    seccion('Traspasos con tipo desconocido (omitidos)', rep['traspaso_desconocido'])
    seccion('Tratamientos sin texto (omitidos)', rep['tratamiento_sin_texto'])
    seccion("Ciclos 'finalizado' sin destete real", rep['finalizado_sin_destete'])
    seccion('Ciclos con datos de destete sin fecha de destete real', rep['destete_sin_fecha'])
    seccion("Ciclos sin datos (solo el servicio)", rep['fallido_sin_datos'])
    seccion("Últimos servicios sin parto anotado, dejados en gestación (confirmar en la app)",
            rep['gestacion_sin_parto'])

    por_col = defaultdict(list)
    for (hoja, col, val), n in DESC.c.items():
        por_col[(hoja, col)].append((val, n))
    L.append(f'## Valores descartados en columnas numéricas o de fecha ({sum(DESC.c.values())})')
    L.append('')
    if not por_col:
        L.append('(ninguno)')
    for (hoja, col), items in sorted(por_col.items()):
        total = sum(n for _, n in items)
        items.sort(key=lambda x: -x[1])
        L.append(f'- {hoja} / {col}: {total} valores')
        for val, n in items[:15]:
            L.append(f'  - "{val}" x{n}')
        if len(items) > 15:
            L.append(f'  - ... y {len(items) - 15} valores distintos más')
    L.append('')
    with open(ruta, 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(L))


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    try:
        main(sys.argv[1], sys.argv[2])
    except ErrorImportar as e:
        sys.exit(f'ERROR: {e}')
