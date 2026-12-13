"""Arranque FastAPI + ventana nativa (pywebview). Plan B: navegador por defecto."""

from __future__ import annotations

import sys
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path
from urllib.parse import urlencode, urlparse

import asyncio

from fastapi import FastAPI, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.config import EN_LA_NUBE, ROOT, load_config
from app.db.excel_repo import ExcelBloqueadoError
from app.db.plantilla_base import asegurar_libro
from app.db import supabase_client as sb
from app.db import supabase_repo
from app.db.supabase_client import SupabaseError
from app.routers import acceso, camiones, choferes, configuracion, cron, dashboard, empresas, gasolina, ia, rutas, seguros, usuarios, viajes
from app.services import auth
from app.services.fechas import formato_crc, mostrar_fecha
from app.services.formato import markdown_a_html

HOST = "127.0.0.1"
PORT = 8765
URL = f"http://{HOST}:{PORT}"

APP_DIR = Path(__file__).resolve().parent


class EstaticosConCache(StaticFiles):
    """Archivos estáticos con caché larga: sus URLs llevan ?v=<fecha>, así que cambian cuando el archivo cambia."""

    async def get_response(self, path, scope):
        respuesta = await super().get_response(path, scope)
        if respuesta.status_code in (200, 304):
            versionado = b"v=" in scope.get("query_string", b"")
            respuesta.headers["Cache-Control"] = (
                "public, max-age=31536000, s-maxage=31536000, immutable" if versionado else "public, max-age=3600"
            )
        return respuesta


def crear_app() -> FastAPI:
    if not EN_LA_NUBE:
        asegurar_libro()
    app = FastAPI(title="BITACORA", docs_url=None, redoc_url=None)
    templates = Jinja2Templates(directory=str(APP_DIR / "templates"))
    templates.env.filters["fecha"] = mostrar_fecha
    templates.env.filters["crc"] = formato_crc
    templates.env.filters["markdown"] = markdown_a_html
    templates.env.globals["configuracion_general"] = load_config
    templates.env.globals["auth_activa"] = lambda: auth.auth_activa()
    templates.env.globals["static_version"] = str(int(max(
        p.stat().st_mtime for p in (APP_DIR / "static").rglob("*") if p.is_file()
    )))
    app.state.templates = templates

    @app.middleware("http")
    async def _proteger_origen(request: Request, call_next):
        # Protección CSRF: un formulario enviado desde otro sitio trae un Origin distinto al host de esta app.
        if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            origen = request.headers.get("origin")
            if origen:
                propios = {
                    h.strip().lower()
                    for h in (request.headers.get("host"), request.headers.get("x-forwarded-host"))
                    if h
                }
                if urlparse(origen).netloc.lower() not in propios:
                    return JSONResponse({"error": "Origen de solicitud no permitido."}, status_code=403)
        return await call_next(request)

    @app.middleware("http")
    async def _exigir_sesion(request: Request, call_next):
        if not auth.auth_activa():
            return await call_next(request)
        ruta = request.url.path
        if ruta in {"/login", "/salir", "/salud", "/olvide", "/restablecer"} or ruta.startswith(("/static/", "/cron/")):  # /cron/ se protege con CRON_SECRET
            return await call_next(request)
        sesion, cookies_nuevas = await asyncio.to_thread(
            auth.resolver_sesion,
            request.cookies.get(auth.COOKIE_ACCESO, ""),
            request.cookies.get(auth.COOKIE_RENOVAR, ""),
        )
        if sesion is None:
            destino = "/login"
            if request.method == "GET":
                destino += "?" + urlencode({"siguiente": request.url.path + (f"?{request.url.query}" if request.url.query else "")})
            if request.headers.get("hx-request"):
                return Response(status_code=200, headers={"HX-Redirect": destino})
            return RedirectResponse(destino, status_code=303)
        request.state.usuario = sesion.correo
        request.state.perfil = sesion.perfil
        marca_memo = supabase_repo.iniciar_memo() if EN_LA_NUBE else None
        # Desde aquí, cada consulta a la base viaja con el token de esta persona y RLS decide el acceso.
        sb_token = sb.token_actual.set(sesion.acceso)
        try:
            respuesta = await call_next(request)
        finally:
            sb.token_actual.reset(sb_token)
            if marca_memo is not None:
                supabase_repo.terminar_memo(marca_memo)
        if cookies_nuevas:
            acceso.poner_cookies(respuesta, sesion, seguro=request.headers.get("x-forwarded-proto") == "https" or request.url.scheme == "https")
        return respuesta

    app.mount("/static", EstaticosConCache(directory=str(APP_DIR / "static")), name="static")
    app.include_router(acceso.router)
    app.include_router(cron.router)
    app.include_router(dashboard.router)
    app.include_router(camiones.router)
    app.include_router(seguros.router)
    app.include_router(empresas.router)
    app.include_router(choferes.router)
    app.include_router(viajes.router)
    app.include_router(rutas.router)
    app.include_router(usuarios.router)
    app.include_router(rutas.router_compat)
    app.include_router(gasolina.router)
    app.include_router(ia.router)
    app.include_router(configuracion.router)

    @app.get("/salud", include_in_schema=False)
    async def _salud():
        return {"ok": True}

    @app.exception_handler(SupabaseError)
    async def _supabase_caido(request: Request, exc: SupabaseError):
        if "text/html" in (request.headers.get("accept") or ""):
            return templates.TemplateResponse(
                request,
                "error.html",
                {"titulo": "Base de datos no disponible", "activo": "", "mensaje": f"No se pudo usar la base de datos. {exc}"},
                status_code=503,
            )
        return JSONResponse({"error": str(exc)}, status_code=503)

    @app.exception_handler(ExcelBloqueadoError)
    async def _excel_bloqueado(request: Request, exc: ExcelBloqueadoError):
        if "text/html" in (request.headers.get("accept") or ""):
            return templates.TemplateResponse(
                request,
                "error.html",
                {"titulo": "Archivo en uso", "activo": "", "mensaje": str(exc)},
                status_code=409,
            )
        return JSONResponse({"error": str(exc)}, status_code=409)

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException):
        if exc.status_code == 404 and "text/html" in (request.headers.get("accept") or ""):
            return templates.TemplateResponse(
                request,
                "error.html",
                {"titulo": "No encontrado", "activo": "", "mensaje": "Esa página no existe."},
                status_code=404,
            )
        return HTMLResponse(exc.detail or "Error", status_code=exc.status_code)

    return app


app = crear_app()


def _esperar_servidor(timeout: float = 12.0) -> bool:
    fin = time.time() + timeout
    while time.time() < fin:
        try:
            urllib.request.urlopen(URL, timeout=0.4)
            return True
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError):
            time.sleep(0.15)
    return False


def _correr_uvicorn() -> None:
    import uvicorn  # solo hace falta en el equipo local; en Vercel no se instala

    uvicorn.run(app, host=HOST, port=PORT, log_level="warning")


def iniciar() -> None:
    hilo = threading.Thread(target=_correr_uvicorn, daemon=True)
    hilo.start()
    if not _esperar_servidor():
        print("No se pudo iniciar el servidor local.", file=sys.stderr)
        sys.exit(1)

    try:
        import webview

        icono = APP_DIR / "static" / "logo.png"
        webview.create_window(
            f"{load_config().get('nombre_app', 'BITACORA')} — {load_config().get('nombre_empresa', 'Transportes')}",
            URL,
            width=1320,
            height=860,
            min_size=(1024, 700),
            icon=str(icono) if icono.exists() else None,
        )
        webview.start()
    except Exception as exc:
        print(f"pywebview no disponible ({exc}). Abriendo el navegador…")
        webbrowser.open(URL)
        try:
            hilo.join()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    # Permite `python -m app.main` desde la raíz del proyecto.
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    iniciar()
