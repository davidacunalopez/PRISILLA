"""Pantalla de inicio y cierre de sesión (solo activa cuando la autenticación está encendida)."""

from __future__ import annotations

import asyncio
import os

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from app.services import auth

router = APIRouter()


def poner_cookies(respuesta, sesion: auth.Sesion, seguro: bool) -> None:
    opciones = {"httponly": True, "samesite": "lax", "secure": seguro, "path": "/"}
    respuesta.set_cookie(auth.COOKIE_ACCESO, sesion.acceso, max_age=max(60, sesion.expira_en), **opciones)
    # El refresh token dura más: permite renovar sin pedir la contraseña cada hora.
    respuesta.set_cookie(auth.COOKIE_RENOVAR, sesion.renovar, max_age=60 * 60 * 24 * 14, **opciones)


def _destino_seguro(destino: str) -> str:
    """Solo rutas internas: evita que /login?siguiente=https://otro.sitio redirija fuera de la app."""
    return destino if destino.startswith("/") and not destino.startswith("//") else "/"


@router.get("/login", response_class=HTMLResponse)
async def pantalla(request: Request, siguiente: str = "/"):
    if not auth.auth_activa():
        return RedirectResponse("/", status_code=303)
    return request.app.state.templates.TemplateResponse(
        request,
        "login.html",
        {"siguiente": _destino_seguro(siguiente), "error": "", "aviso": "Contraseña cambiada. Ya puede entrar con la nueva." if request.query_params.get("ok") == "clave" else ""},
    )


@router.post("/login", response_class=HTMLResponse)
async def entrar(request: Request):
    if not auth.auth_activa():
        return RedirectResponse("/", status_code=303)
    form = await request.form()
    siguiente = _destino_seguro(str(form.get("siguiente") or "/"))
    try:
        sesion = auth.iniciar_sesion(str(form.get("correo") or ""), str(form.get("clave") or ""))
    except ValueError as exc:
        return request.app.state.templates.TemplateResponse(
            request, "login.html", {"siguiente": siguiente, "error": str(exc), "aviso": ""}, status_code=401
        )
    respuesta = RedirectResponse(siguiente, status_code=303)
    poner_cookies(respuesta, sesion, seguro=request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https")
    return respuesta


@router.post("/salir")
async def salir(request: Request):
    auth.cerrar_sesion(request.cookies.get(auth.COOKIE_ACCESO, ""))
    respuesta = RedirectResponse("/login", status_code=303)
    respuesta.delete_cookie(auth.COOKIE_ACCESO, path="/")
    respuesta.delete_cookie(auth.COOKIE_RENOVAR, path="/")
    return respuesta


# ------------------------------------------------------------------ contraseña

def _url_publica(request: Request) -> str:
    """Dirección con la que la persona abrió la app (dominio propio o *.vercel.app), o APP_URL si está definida.

    Supabase solo respeta `redirect_to` si está en su lista de URLs permitidas; cualquier otra se ignora, así que
    usar el host de la petición no permite desviar el enlace a un sitio ajeno.
    """
    configurada = os.getenv("APP_URL", "").strip()
    if configurada:
        return configurada.rstrip("/")
    esquema = request.headers.get("x-forwarded-proto") or request.url.scheme
    host = request.headers.get("x-forwarded-host") or request.headers.get("host") or request.url.netloc
    return f"{esquema}://{host}"


def _plantilla(request: Request, nombre: str, contexto: dict, estado: int = 200):
    return request.app.state.templates.TemplateResponse(request, nombre, contexto, status_code=estado)


@router.get("/cuenta", response_class=HTMLResponse)
async def cuenta(request: Request):
    if not auth.auth_activa():
        return RedirectResponse("/", status_code=303)
    return _plantilla(request, "cuenta.html", {"titulo": "Mi cuenta", "activo": "cuenta", "errores": [], "ok": request.query_params.get("ok") == "clave"})


@router.post("/cuenta/clave", response_class=HTMLResponse)
async def cambiar_clave(request: Request):
    perfil = getattr(request.state, "perfil", None)
    if perfil is None:
        return RedirectResponse("/login", status_code=303)
    form = await request.form()
    errores = await asyncio.to_thread(
        auth.cambiar_clave,
        perfil.correo,
        str(form.get("actual") or ""),
        str(form.get("nueva") or ""),
        str(form.get("confirmacion") or ""),
    )
    if errores:
        return _plantilla(request, "cuenta.html", {"titulo": "Mi cuenta", "activo": "cuenta", "errores": errores, "ok": False}, 422)
    return RedirectResponse("/cuenta?ok=clave", status_code=303)


@router.get("/olvide", response_class=HTMLResponse)
async def olvide(request: Request):
    return _plantilla(request, "olvide.html", {"enviado": False})


@router.post("/olvide", response_class=HTMLResponse)
async def olvide_enviar(request: Request):
    form = await request.form()
    if auth.auth_activa():
        await asyncio.to_thread(auth.solicitar_restablecimiento, str(form.get("correo") or ""), f"{_url_publica(request)}/restablecer")
    # Siempre la misma respuesta: no se revela qué correos tienen cuenta.
    return _plantilla(request, "olvide.html", {"enviado": True})


@router.get("/restablecer", response_class=HTMLResponse)
async def restablecer(request: Request):
    return _plantilla(request, "restablecer.html", {"errores": []})


@router.post("/restablecer", response_class=HTMLResponse)
async def restablecer_guardar(request: Request):
    form = await request.form()
    errores = await asyncio.to_thread(
        auth.restablecer_clave, str(form.get("token") or ""), str(form.get("nueva") or ""), str(form.get("confirmacion") or "")
    )
    if errores:
        return _plantilla(request, "restablecer.html", {"errores": errores}, 422)
    return RedirectResponse("/login?ok=clave", status_code=303)
