from __future__ import annotations

import os
import asyncio
from datetime import date, timedelta
from urllib.parse import parse_qsl, quote, urlencode

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, RedirectResponse, Response

from app.config import EN_LA_NUBE, EXPORT_DIR, gemini_settings, load_config
from app.db import excel_repo
from app.db.excel_repo import ExcelBloqueadoError
from app.db.schema import HOJAS, fila_vacia
from app.services.exportar import nombre_export, viajes_csv, viajes_xlsx
from app.services.fechas import a_float, add_months, formato_crc, iso, mostrar_fecha, parse_fecha
from app.services.formularios import datos_form, validar
from app.services.ia import IaNoConfiguradaError, IaServicioError, redactar_mensaje_contadora_ia
from app.services.mensajes import es_verdadero, generar_mensaje_contadora
from app.services.rutas import normalizar, opciones_de_ruta
from app.services.viajes import datos_ruta as _datos_ruta, esta_enviado, preparar_datos, registrar_empresa_trabajo

router = APIRouter(prefix="/viajes")
HOJA = "Viajes"


def _fecha_viaje(fila: dict) -> str:
    return iso(fila.get("Fecha") or fila.get("Desde"))


def _precio_txt(precio, moneda: str) -> str:
    numero = a_float(precio)
    if precio in (None, ""):
        return "—"
    return formato_crc(numero) if moneda == "CRC" else f"${numero:,.2f}"


def _preparar_datos(datos: dict, original: dict | None = None) -> list[str]:
    errores = preparar_datos(datos, original)
    registrar_empresa_trabajo(datos.get("EmpresaTrabajo"))
    return errores


def _catalogos(incluir: dict | None = None):
    incluir = incluir or {}
    camiones = [c for c in excel_repo.leer("Camiones") if c.get("Estado") == "Activo"] or excel_repo.leer("Camiones")
    todos_choferes = excel_repo.leer("Choferes")
    choferes_disponibles = {str(c.get("ID_Chofer")) for c in todos_choferes if c.get("Estado") == "Activo"}
    choferes = [c for c in todos_choferes if c.get("Estado") == "Activo"] or todos_choferes
    empresas = [e for e in excel_repo.leer("Empresas") if e.get("Estado", "Activo") == "Activo"] or excel_repo.leer("Empresas")
    for lista, hoja, campo in (
        (camiones, "Camiones", "ID_Camion"),
        (choferes, "Choferes", "ID_Chofer"),
    ):
        actual = incluir.get(campo)
        if actual and not any(str(x.get(campo)) == str(actual) for x in lista):
            encontrado = excel_repo.leer_por_id(hoja, actual)
            if encontrado:
                lista.append(encontrado)
    for campo in ("ID_Salida", "ID_Llegada"):
        actual = incluir.get(campo)
        if actual and not any(str(x.get("ID_Empresa")) == str(actual) for x in empresas):
            encontrado = excel_repo.leer_por_id("Empresas", actual)
            if encontrado:
                empresas.append(encontrado)
    for camion in camiones:
        predeterminado = str(camion.get("ID_ChoferPredeterminado") or "")
        camion["ID_ChoferDisponible"] = predeterminado if predeterminado in choferes_disponibles else ""
    empresas.sort(key=lambda e: str(e.get("NombreEmpresa") or "").lower())
    return camiones, choferes, empresas


def _enriquecer(filas: list[dict]) -> list[dict]:
    empresas = excel_repo.mapa_display("Empresas")
    camiones = excel_repo.mapa_display("Camiones")
    choferes = excel_repo.mapa_display("Choferes")
    out = []
    for f in filas:
        out.append(
            {
                **f,
                "Fecha": _fecha_viaje(f),
                "fecha_txt": mostrar_fecha(f.get("Fecha") or f.get("Desde")),
                "salida": empresas.get(str(f.get("ID_Salida", "")), f.get("ID_Salida", "")),
                "llegada": empresas.get(str(f.get("ID_Llegada", "")), f.get("ID_Llegada", "")),
                "placa": camiones.get(str(f.get("ID_Camion", "")), f.get("ID_Camion", "")),
                "chofer": choferes.get(str(f.get("ID_Chofer", "")), f.get("ID_Chofer", "")),
                "precio_txt": _precio_txt(f.get("Precio"), str(f.get("Moneda") or "CRC")),
                "Enviada": es_verdadero(f.get("Enviada")) or f.get("Estado") == "Enviado a contadora",
            }
        )
    return out


PARAMS_FILTRO = {
    "desde", "hasta", "semana", "anio", "salida", "llegada", "contenedor", "chasis", "guia", "buscar",
    "moneda", "empresa_trabajo", "codigo", "precio", "categoria", "enviada",
}


def _anio_iso(fila: dict) -> int | None:
    fecha = parse_fecha(fila.get("Fecha") or fila.get("Desde"))
    return fecha.isocalendar().year if fecha else None


def _esta_enviada(fila: dict) -> bool:
    return es_verdadero(fila.get("Enviada")) or fila.get("Estado") == "Enviado a contadora"


def _limpiar_filtros(q: dict) -> tuple[dict, list[str]]:
    """Quita filtros vacíos o inválidos y explica por qué, en lugar de devolver una lista vacía sin motivo."""
    limpio = {k: str(v).strip() for k, v in q.items() if k in PARAMS_FILTRO and str(v).strip()}
    avisos = []
    for clave, nombre in (("desde", "Desde"), ("hasta", "Hasta")):
        if clave in limpio and parse_fecha(limpio[clave]) is None:
            avisos.append(f"La fecha «{nombre}» no es válida: se ignoró ese filtro.")
            del limpio[clave]
    desde, hasta = parse_fecha(limpio.get("desde")), parse_fecha(limpio.get("hasta"))
    if desde and hasta and desde > hasta:
        avisos.append("La fecha «Desde» es posterior a «Hasta»: no puede haber resultados. Revise el rango.")
    if "precio" in limpio and a_float(limpio["precio"], -1) < 0:
        avisos.append(f"El precio «{limpio['precio']}» no es un número válido: se ignoró ese filtro.")
        del limpio["precio"]
    for clave in ("semana", "anio"):
        if clave in limpio and not limpio[clave].isdigit():
            avisos.append(f"El valor de {clave} no es válido: se ignoró ese filtro.")
            del limpio[clave]
    return limpio, avisos


def _filtrar(filas: list[dict], q: dict) -> list[dict]:
    q, _ = _limpiar_filtros(q)
    desde, hasta = parse_fecha(q.get("desde")), parse_fecha(q.get("hasta"))
    texto = {k: normalizar(q.get(k, "")) for k in ("contenedor", "chasis", "guia", "buscar")}
    codigo = q.get("codigo", "").casefold()
    precio_buscado = a_float(q["precio"]) if "precio" in q else None
    out = []
    for f in filas:
        fecha = parse_fecha(f.get("Fecha") or f.get("Desde"))
        if desde and fecha and fecha < desde:
            continue
        if hasta and fecha and fecha > hasta:
            continue
        if q.get("salida") and str(f.get("ID_Salida", "")) != q["salida"]:
            continue
        if q.get("llegada") and str(f.get("ID_Llegada", "")) != q["llegada"]:
            continue
        if texto["contenedor"] and texto["contenedor"] not in normalizar(f.get("Contenedor", "")):
            continue
        if texto["chasis"] and texto["chasis"] not in normalizar(f.get("Chasis", "")):
            continue
        if texto["guia"] and texto["guia"] not in normalizar(f.get("GuiaTirManifiesto", "")):
            continue
        if texto["buscar"]:
            # Un solo buscador: contenedor, chasis o guía contienen el texto; el código de ruta debe coincidir exacto.
            en_documentos = any(
                texto["buscar"] in normalizar(f.get(c, "")) for c in ("Contenedor", "Chasis", "GuiaTirManifiesto")
            )
            if not en_documentos and texto["buscar"] != normalizar(f.get("CodigoRuta", "")):
                continue
        if q.get("semana") and str(f.get("Semana", "")) != q["semana"]:
            continue
        if q.get("anio") and str(_anio_iso(f) or "") != q["anio"]:
            continue
        if q.get("categoria") and str(f.get("Categoria") or "Viaje completo") != q["categoria"]:
            continue
        if q.get("moneda") and str(f.get("Moneda") or "CRC") != q["moneda"]:
            continue
        if q.get("empresa_trabajo") and str(f.get("EmpresaTrabajo") or "") != q["empresa_trabajo"]:
            continue
        if codigo and str(f.get("CodigoRuta") or "").casefold() != codigo:
            continue
        if precio_buscado is not None and abs(a_float(f.get("Precio")) - precio_buscado) >= 0.005:
            continue
        enviada = q.get("enviada", "")
        if enviada == "si" and not _esta_enviada(f):
            continue
        if enviada == "no" and _esta_enviada(f):
            continue
        out.append(f)
    return out


def _avisos_de_resultado(filas: list[dict], q: dict) -> list[str]:
    """Avisos que dependen de lo encontrado (por ejemplo, una semana que cruza dos años)."""
    if q.get("semana") and not q.get("anio"):
        anios = sorted({a for a in (_anio_iso(f) for f in filas) if a})
        if len(anios) > 1:
            return [
                f"La semana {q['semana']} incluye viajes de {' y '.join(str(a) for a in anios)}. "
                "Elija un año en «Más filtros» para ver solo uno."
            ]
    return []


def _resumen(filas: list[dict]) -> dict:
    """Totales del filtro actual para la cuenta con la contadora."""
    totales: dict[str, float] = {}
    for f in filas:
        moneda = str(f.get("Moneda") or "CRC")
        totales[moneda] = totales.get(moneda, 0.0) + a_float(f.get("Precio"))
    pendientes = sum(1 for f in filas if not _esta_enviada(f))
    return {
        "total": len(filas),
        "pendientes": pendientes,
        "enviados": len(filas) - pendientes,
        "totales": [{"moneda": m, "texto": _precio_txt(v, m)} for m, v in sorted(totales.items())],
    }


def _opciones_filtro(todas: list[dict]) -> dict:
    """Listas para los filtros: rutas que ya tienen viajes, todas las estaciones (también archivadas) y años."""
    estaciones = excel_repo.leer("Empresas")
    nombres = {str(e.get("ID_Empresa")): str(e.get("NombreEmpresa") or "") for e in estaciones}
    pares: dict[tuple[str, str], dict] = {}
    for f in sorted(todas, key=_fecha_viaje):
        par = (str(f.get("ID_Salida") or ""), str(f.get("ID_Llegada") or ""))
        if not par[0] or not par[1]:
            continue
        dato = pares.setdefault(par, {"codigo": "", "n": 0})
        dato["n"] += 1
        if f.get("CodigoRuta"):
            dato["codigo"] = str(f["CodigoRuta"])
    rutas = []
    for (s_id, l_id), dato in pares.items():
        s_n, l_n = nombres.get(s_id, s_id), nombres.get(l_id, l_id)
        trayecto = s_n if s_id == l_id else f"{s_n} → {l_n}"
        rutas.append(
            {
                "value": f"{s_id}|{l_id}",
                "label": f"{dato['codigo'] + ' · ' if dato['codigo'] else ''}{trayecto}",
                "detail": f"{dato['n']} viaje{'s' if dato['n'] != 1 else ''}",
                "busqueda": f"{dato['codigo']} {s_n} {l_n}",
            }
        )
    rutas.sort(key=lambda r: normalizar(r["label"]))
    return {
        "rutas_filtro": rutas,
        "estaciones_filtro": sorted(
            (
                {"id": str(e.get("ID_Empresa")), "nombre": str(e.get("NombreEmpresa") or ""), "archivada": e.get("Estado") != "Activo"}
                for e in estaciones
            ),
            key=lambda e: normalizar(e["nombre"]),
        ),
        "anios": sorted({a for a in (_anio_iso(f) for f in todas) if a}, reverse=True),
    }


def _par_de(fila: dict | None) -> tuple[str, str] | None:
    if not fila or not fila.get("ID_Salida") or not fila.get("ID_Llegada"):
        return None
    return str(fila["ID_Salida"]), str(fila["ID_Llegada"])


def _ctx(request: Request, **extra):
    camiones, choferes, empresas = _catalogos(extra.get("fila"))
    base = {
        "titulo": "Viajes",
        "activo": "viajes",
        "choices": HOJAS[HOJA]["choices"],
        "camiones": camiones,
        "choferes": choferes,
        "empresas": empresas,
        "semanas": [{"value": str(i), "label": f"Semana {i}"} for i in range(1, 54)],
        "monedas": HOJAS[HOJA]["choices"]["Moneda"],
        "categorias": HOJAS[HOJA]["choices"]["Categoria"],
        "empresas_trabajo": load_config().get("empresas_trabajo") or [],
        "rutas_viaje": opciones_de_ruta(incluir=_par_de(extra.get("fila"))),
        "viaje_enviado": bool(extra.get("fila") and extra["fila"].get("ID_Viaje") and esta_enviado(extra["fila"])),
        "ia_lista": bool(gemini_settings()["enabled"] and gemini_settings()["api_key"]),
    }
    base.update(extra)
    return base


@router.get("/exportar/{fmt}")
async def exportar(request: Request, fmt: str):
    q, _ = _limpiar_filtros(dict(request.query_params))
    filas = _enriquecer(_filtrar(excel_repo.leer(HOJA), q))
    filas.sort(key=_fecha_viaje)
    if fmt == "csv":
        data = viajes_csv(filas)
        filename = nombre_export("csv")
        tipo = "text/csv; charset=utf-8"
    else:
        data = viajes_xlsx(filas)
        filename = nombre_export("xlsx")
        tipo = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    if EN_LA_NUBE:
        # En la nube no hay carpeta local: el archivo se descarga directamente.
        return Response(data, media_type=tipo, headers={"Content-Disposition": f'attachment; filename="{filename}"'})
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    (EXPORT_DIR / filename).write_bytes(data)
    return RedirectResponse(f"/viajes?exportado={quote(filename)}", status_code=303)


@router.post("/abrir-exportaciones")
async def abrir_exportaciones(request: Request):
    if EN_LA_NUBE:
        return RedirectResponse("/viajes", status_code=303)
    EXPORT_DIR.mkdir(parents=True, exist_ok=True)
    try:
        os.startfile(EXPORT_DIR)  # type: ignore[attr-defined]
    except OSError:
        return RedirectResponse("/viajes?error=carpeta", status_code=303)
    return RedirectResponse("/viajes", status_code=303)


def _atajos(q: dict) -> list[dict]:
    """Enlaces de un clic para los rangos más usados; conservan los demás filtros."""
    hoy = date.today()
    lunes = hoy - timedelta(days=hoy.weekday())
    primer_dia = hoy.replace(day=1)
    fin_mes_pasado = primer_dia - timedelta(days=1)
    base = {k: v for k, v in q.items() if k not in {"desde", "hasta", "semana", "anio"}}

    def enlace(texto: str, extra: dict, activo: bool) -> dict:
        return {"texto": texto, "href": "/viajes?" + urlencode({**base, **extra}), "activo": activo}

    def rango(desde: date, hasta: date) -> dict:
        return {"desde": desde.isoformat(), "hasta": hasta.isoformat()}

    esta_semana = rango(lunes, lunes + timedelta(days=6))
    este_mes = rango(primer_dia, add_months(primer_dia, 1) - timedelta(days=1))
    mes_pasado = rango(fin_mes_pasado.replace(day=1), fin_mes_pasado)
    actual = {"desde": q.get("desde", ""), "hasta": q.get("hasta", "")}
    return [
        enlace("Esta semana", esta_semana, actual == esta_semana),
        enlace("Este mes", este_mes, actual == este_mes),
        enlace("Mes pasado", mes_pasado, actual == mes_pasado),
        {
            "texto": "Pendientes de enviar",
            "href": "/viajes?" + urlencode({**{k: v for k, v in q.items() if k != "enviada"}, "enviada": "no"}),
            "activo": q.get("enviada") == "no",
        },
    ]


def _pagina_lista(request: Request, q_crudo: dict, **extra):
    excel_repo.precargar(["Viajes", "Empresas", "Camiones", "Choferes"])
    q, avisos = _limpiar_filtros(q_crudo)
    todas = excel_repo.leer(HOJA)
    encontradas = _filtrar(todas, q)
    filas = _enriquecer(encontradas)
    filas.sort(key=_fecha_viaje, reverse=True)
    base = dict(
        filas=filas,
        filtros=q,
        query_export=urlencode(q),
        exportado=request.query_params.get("exportado", ""),
        avisos_filtro=avisos + _avisos_de_resultado(encontradas, q),
        resumen=_resumen(encontradas),
        filtros_avanzados_activos=any(
            k in q for k in ("semana", "anio", "categoria", "salida", "llegada", "empresa_trabajo", "moneda", "precio", "codigo")
        ),
        en_la_nube=EN_LA_NUBE,
        atajos=_atajos(q),
        mensaje_generado="",
        errores_mensaje=[],
        envio=None,
        **_opciones_filtro(todas),
    )
    base.update(extra)
    return base


@router.get("", response_class=HTMLResponse)
async def lista(request: Request):
    return request.app.state.templates.TemplateResponse(
        request,
        "viajes/index.html",
        _ctx(request, **_pagina_lista(request, dict(request.query_params))),
    )


@router.post("/generar-mensaje", response_class=HTMLResponse)
async def generar_mensaje(request: Request):
    """Vista previa: arma el mensaje con los viajes pendientes del filtro. No marca nada como enviado."""
    form = await request.form()
    q, _ = _limpiar_filtros(dict(parse_qsl(str(form.get("query") or ""))))
    pendientes = [f for f in _filtrar(excel_repo.leer(HOJA), q) if not _esta_enviada(f)]
    errores = []
    if not pendientes:
        errores.append("No hay viajes pendientes de envío en el filtro actual.")
    if any(not str(fila.get("EmpresaTrabajo") or "").strip() for fila in pendientes):
        errores.append("Todos los viajes deben tener una empresa de trabajo antes de generar el mensaje.")
    if any(not fila.get("CodigoRuta") or fila.get("Precio") in (None, "") for fila in pendientes):
        errores.append("Todos los viajes deben tener código y precio antes de generar el mensaje.")

    mensaje = generar_mensaje_contadora(_enriquecer(pendientes)) if not errores else ""
    if mensaje and form.get("usar_ia") == "1":
        try:
            mensaje = await asyncio.to_thread(redactar_mensaje_contadora_ia, mensaje)
        except (IaNoConfiguradaError, IaServicioError) as exc:
            errores.append(str(exc))
            mensaje = ""
    envio = None
    if mensaje:
        resumen = _resumen(pendientes)
        envio = {"ids": [str(f.get("ID_Viaje")) for f in pendientes], "n": len(pendientes), "totales": resumen["totales"]}
    return request.app.state.templates.TemplateResponse(
        request,
        "viajes/index.html",
        _ctx(
            request,
            **_pagina_lista(request, q, mensaje_generado=mensaje, errores_mensaje=errores, envio=envio),
        ),
        status_code=422 if errores else 200,
    )


@router.post("/confirmar-envio")
async def confirmar_envio(request: Request):
    """Marca como enviados los viajes del mensaje que la persona ya copió y envió."""
    form = await request.form()
    ids = {str(i) for i in form.getlist("ids") if str(i).strip()}
    q, _ = _limpiar_filtros(dict(parse_qsl(str(form.get("query") or ""))))
    pendientes = {
        str(f.get("ID_Viaje")) for f in excel_repo.leer(HOJA) if str(f.get("ID_Viaje")) in ids and not _esta_enviada(f)
    }
    cambios = {i: {"Enviada": True, "Estado": "Enviado a contadora"} for i in pendientes}
    try:
        excel_repo.actualizar_varios(HOJA, cambios)
    except ExcelBloqueadoError:
        return RedirectResponse("/viajes?error=bloqueado", status_code=303)
    destino = urlencode({**q, "ok": "lote_enviado", "n": len(cambios)})
    return RedirectResponse(f"/viajes?{destino}", status_code=303)


REPETIBLES = (
    "Fecha", "Semana", "ID_Salida", "ID_Llegada",
    "ID_Camion", "ID_Chofer", "EmpresaTrabajo", "Categoria",
)


@router.get("/nuevo", response_class=HTMLResponse)
async def nuevo(request: Request, repetir: str = ""):
    excel_repo.precargar(["Camiones", "Choferes", "Empresas"])
    templates = request.app.state.templates
    fila = fila_vacia(HOJA)
    fila["Fecha"] = date.today().isoformat()
    fila["Semana"] = str(date.today().isocalendar().week)
    fila["Moneda"] = "CRC"
    fila["Categoria"] = "Viaje completo"
    fila["Estado"] = "Pendiente"
    fila["Enviada"] = False
    anterior = excel_repo.leer_por_id(HOJA, repetir) if repetir else None
    if anterior:
        for campo in REPETIBLES:
            if anterior.get(campo):
                fila[campo] = anterior[campo]
        fila["Fecha"] = _fecha_viaje(anterior) or fila["Fecha"]
    return templates.TemplateResponse(
        request,
        "viajes/_form.html",
        _ctx(request, fila=fila, accion="/viajes", errores=[], repitiendo=bool(anterior)),
    )


@router.get("/{id_viaje}/editar", response_class=HTMLResponse)
async def editar(request: Request, id_viaje: str):
    templates = request.app.state.templates
    fila = excel_repo.leer_por_id(HOJA, id_viaje)
    if not fila:
        return HTMLResponse("Viaje no encontrado", status_code=404)
    fila["Fecha"] = _fecha_viaje(fila)
    fila["Semana"] = str(fila.get("Semana") or "")
    fila["Categoria"] = fila.get("Categoria") or "Viaje completo"
    return templates.TemplateResponse(
        request,
        "viajes/_form.html",
        _ctx(request, fila=fila, accion=f"/viajes/{id_viaje}", errores=[]),
    )


@router.post("", response_class=HTMLResponse)
async def crear(request: Request):
    templates = request.app.state.templates
    datos = await datos_form(request, HOJA)
    errores_reglas = _preparar_datos(datos)
    if not datos.get("FechaRegistro"):
        datos["FechaRegistro"] = date.today().isoformat()
    if not datos.get("Estado"):
        datos["Estado"] = "Pendiente"
    datos["Enviada"] = False
    errores = validar(HOJA, datos) + errores_reglas
    if errores:
        return templates.TemplateResponse(
            request,
            "viajes/_form.html",
            _ctx(request, fila={**fila_vacia(HOJA), **datos}, accion="/viajes", errores=errores),
            status_code=422,
        )
    try:
        creado = excel_repo.insertar(HOJA, datos)
    except ExcelBloqueadoError as exc:
        return templates.TemplateResponse(
            request,
            "viajes/_form.html",
            _ctx(request, fila={**fila_vacia(HOJA), **datos}, accion="/viajes", errores=[str(exc)]),
            status_code=409,
        )
    form = await request.form()
    if str(form.get("accion_guardar") or "") == "otro":
        destino = urlencode({"repetir": creado.get("ID_Viaje", ""), "ok": "creado_otro"})
        return RedirectResponse(f"/viajes/nuevo?{destino}", status_code=303)
    return RedirectResponse("/viajes?ok=creado", status_code=303)


@router.post("/{id_viaje}", response_class=HTMLResponse)
async def guardar(request: Request, id_viaje: str):
    templates = request.app.state.templates
    original = excel_repo.leer_por_id(HOJA, id_viaje) or fila_vacia(HOJA)
    datos = await datos_form(request, HOJA)
    esta_enviada = es_verdadero(original.get("Enviada")) or original.get("Estado") == "Enviado a contadora"
    datos["Enviada"] = esta_enviada
    datos["Estado"] = "Enviado a contadora" if esta_enviada else "Pendiente"
    errores_reglas = _preparar_datos(datos, original)
    errores = validar(HOJA, datos, id_viaje) + errores_reglas
    fila = {**original, **datos, "ID_Viaje": id_viaje}
    if errores:
        return templates.TemplateResponse(
            request,
            "viajes/_form.html",
            _ctx(request, fila=fila, accion=f"/viajes/{id_viaje}", errores=errores),
            status_code=422,
        )
    try:
        excel_repo.actualizar(HOJA, id_viaje, datos)
    except ExcelBloqueadoError as exc:
        return templates.TemplateResponse(
            request,
            "viajes/_form.html",
            _ctx(request, fila=fila, accion=f"/viajes/{id_viaje}", errores=[str(exc)]),
            status_code=409,
        )
    return RedirectResponse("/viajes?ok=actualizado", status_code=303)


@router.post("/{id_viaje}/enviar")
async def marcar_enviado(request: Request, id_viaje: str):
    try:
        excel_repo.actualizar(HOJA, id_viaje, {"Enviada": True, "Estado": "Enviado a contadora"})
    except ExcelBloqueadoError:
        return RedirectResponse("/viajes?error=bloqueado", status_code=303)
    return RedirectResponse("/viajes?ok=enviado", status_code=303)


@router.post("/{id_viaje}/enviada")
async def cambiar_enviada(request: Request, id_viaje: str):
    form = await request.form()
    enviada = str(form.get("Enviada") or "").lower() == "true"
    cambios = {"Enviada": enviada, "Estado": "Enviado a contadora" if enviada else "Pendiente"}
    if not enviada:
        viaje = excel_repo.leer_por_id(HOJA, id_viaje)
        if viaje:
            ruta = _datos_ruta(str(viaje.get("ID_Salida") or ""), str(viaje.get("ID_Llegada") or ""))
            if ruta.get("codigo") and ruta.get("precio") not in (None, ""):
                cambios.update(
                    CodigoRuta=ruta["codigo"],
                    Precio=round(a_float(ruta["precio"]), 2),
                    Moneda=ruta.get("moneda") or "CRC",
                )
    try:
        excel_repo.actualizar(HOJA, id_viaje, cambios)
    except (ExcelBloqueadoError, KeyError):
        return RedirectResponse("/viajes?error=bloqueado", status_code=303)
    filtros = [(k, v) for k, v in parse_qsl(str(form.get("query") or "")) if k != "ok"]
    filtros.append(("ok", "enviado" if enviada else "pendiente"))
    return RedirectResponse(f"/viajes?{urlencode(filtros)}", status_code=303)


@router.post("/{id_viaje}/eliminar")
async def borrar(request: Request, id_viaje: str):
    try:
        excel_repo.eliminar(HOJA, id_viaje)
    except (ExcelBloqueadoError, KeyError):
        return RedirectResponse("/viajes?error=bloqueado", status_code=303)
    return RedirectResponse("/viajes?ok=eliminado", status_code=303)
