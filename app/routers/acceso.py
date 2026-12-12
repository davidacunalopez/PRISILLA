"""Pantalla de inicio y cierre de sesión (solo activa cuando la autenticación está encendida)."""

from __future__ import annotations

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
        request, "login.html", {"siguiente": _destino_seguro(siguiente), "error": ""}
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
            request, "login.html", {"siguiente": siguiente, "error": str(exc)}, status_code=401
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
