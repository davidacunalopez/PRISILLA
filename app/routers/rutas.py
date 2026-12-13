"""Menú Rutas: alta, edición, vista previa del impacto y alta rápida desde el viaje."""

from __future__ import annotations

from urllib.parse import urlencode

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse

from app.db import excel_repo
from app.services.fechas import a_float
from app.services.rutas import (
    analizar_rutas,
    eliminar_ruta as quitar_ruta,
    guardar_ruta as aplicar_ruta,
    texto_precio,
    validar_ruta,
    vista_previa_ruta,
)

router = APIRouter(prefix="/rutas")
# Rutas antiguas (/configuracion/rutas…): se conservan para enlaces y marcadores ya guardados.
router_compat = APIRouter(prefix="/configuracion/rutas")


def _rutas_visibles() -> list[dict]:
    return [
        {**ruta, "precio_txt": texto_precio(ruta["precio"], ruta["moneda"])}
        for ruta in analizar_rutas(con_conteos=True)
    ]


def _contexto(request: Request, *, errores: list[str] | None = None, **extra) -> dict:
    excel_repo.precargar(["Empresas", "Viajes"])
    estaciones = sorted(
        excel_repo.leer("Empresas"),
        key=lambda e: str(e.get("NombreEmpresa") or "").casefold(),
    )
    activas = {str(e.get("ID_Empresa")) for e in estaciones if e.get("Estado") == "Activo"}
    rutas = _rutas_visibles()
    codigo_repetido = str(request.query_params.get("codigo_repetido") or "").strip().casefold()
    # Enlaces de la IA: /rutas?ruta_salida=..&ruta_llegada=.. dejan el formulario preseleccionado.
    prefill_salida = str(request.query_params.get("ruta_salida") or "")
    prefill_llegada = str(request.query_params.get("ruta_llegada") or "")
    if prefill_salida not in activas or prefill_llegada not in activas:
        prefill_salida = prefill_llegada = ""
    try:
        actualizados = max(0, int(request.query_params.get("actualizados") or 0))
    except ValueError:
        actualizados = 0
    contexto = {
        "titulo": "Rutas",
        "activo": "rutas",
        "errores": errores or [],
        "estaciones_activas": [e for e in estaciones if e.get("Estado") == "Activo"],
        "rutas_configuradas": rutas,
        "rutas_mismo_codigo": [r for r in rutas if codigo_repetido and r["codigo"].casefold() == codigo_repetido],
        "ruta_prefill_salida": prefill_salida,
        "ruta_prefill_llegada": prefill_llegada,
        "ruta_guardada": request.query_params.get("ruta_guardada") == "1",
        "ruta_eliminada": request.query_params.get("ruta_eliminada") == "1",
        "viajes_actualizados": actualizados,
        "resumen": {
            "total": len(rutas),
            "listas": sum(1 for r in rutas if r["estado"] == "ok"),
            "con_problemas": sum(1 for r in rutas if r["estado"] != "ok"),
            "compartidas": sum(1 for r in rutas if r["comparte_con"]),
        },
    }
    contexto.update(extra)
    return contexto


def _datos_formulario(form) -> tuple[str, str, str, str, str]:
    return (
        str(form.get("ID_Salida") or "").strip(),
        str(form.get("ID_Llegada") or "").strip(),
        str(form.get("Codigo") or "").strip(),
        str(form.get("Precio") or "").strip(),
        str(form.get("Moneda") or "CRC").strip().upper(),
    )


async def pagina(request: Request):
    return request.app.state.templates.TemplateResponse(request, "rutas/index.html", _contexto(request))


async def guardar(request: Request):
    form = await request.form()
    salida, llegada, codigo, precio_raw, moneda = _datos_formulario(form)
    errores = validar_ruta(salida, llegada, codigo, precio_raw, moneda)
    if errores:
        return request.app.state.templates.TemplateResponse(
            request, "rutas/index.html", _contexto(request, errores=errores), status_code=422
        )
    resultado = aplicar_ruta(salida, llegada, codigo, a_float(precio_raw), moneda)
    query = {"ruta_guardada": "1", "actualizados": resultado["viajes_actualizados"]}
    if resultado["codigo_compartido"]:
        query["codigo_repetido"] = codigo
    return RedirectResponse(f"/rutas?{urlencode(query)}", status_code=303)


async def eliminar(salida: str, llegada: str):
    quitar_ruta(salida, llegada)
    return RedirectResponse("/rutas?ruta_eliminada=1", status_code=303)


async def vista_previa(request: Request):
    q = request.query_params
    datos = vista_previa_ruta(
        str(q.get("salida") or ""),
        str(q.get("llegada") or ""),
        str(q.get("codigo") or ""),
        str(q.get("precio") or ""),
        str(q.get("moneda") or "CRC").upper(),
    )
    return JSONResponse(datos)


async def rapida(request: Request):
    """Alta de una ruta nueva desde el formulario de viaje. Responde JSON; nunca pisa una ruta existente."""
    form = await request.form()
    salida, llegada, codigo, precio_raw, moneda = _datos_formulario(form)
    errores = validar_ruta(salida, llegada, codigo, precio_raw, moneda)
    if not errores and any(
        r["salida_id"] == salida and r["llegada_id"] == llegada for r in analizar_rutas()
    ):
        errores.append("Esa ruta ya existe: elíjala en la lista. Para cambiar su precio use el menú Rutas.")
    if errores:
        return JSONResponse({"ok": False, "errores": errores}, status_code=422)
    resultado = aplicar_ruta(salida, llegada, codigo, a_float(precio_raw), moneda)
    ruta = next(r for r in analizar_rutas() if r["salida_id"] == salida and r["llegada_id"] == llegada)
    comparte = ruta["comparte_con"]
    return JSONResponse(
        {
            "ok": True,
            "codigo_compartido": resultado["codigo_compartido"],
            "comparte_con": comparte,
            "ruta": {
                "salida_id": ruta["salida_id"],
                "llegada_id": ruta["llegada_id"],
                "salida": ruta["salida"],
                "llegada": ruta["llegada"],
                "codigo": ruta["codigo"],
                "precio": ruta["precio"],
                "moneda": ruta["moneda"],
                "precio_txt": texto_precio(ruta["precio"], ruta["moneda"]),
                "historica": False,
            },
        }
    )


for _r in (router, router_compat):
    _r.add_api_route("", pagina, methods=["GET"], response_class=HTMLResponse)
    _r.add_api_route("", guardar, methods=["POST"], response_class=HTMLResponse)
    _r.add_api_route("/vista-previa", vista_previa, methods=["GET"])
    _r.add_api_route("/rapida", rapida, methods=["POST"])
    _r.add_api_route("/{salida}/{llegada}/eliminar", eliminar, methods=["POST"])
