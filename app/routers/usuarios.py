"""Pantalla Usuarios: perfiles con acceso a la aplicación (solo administradores)."""

from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import HTMLResponse, RedirectResponse

from app.config import EN_LA_NUBE
from app.services import perfiles
from app.services.auth import ROLES

router = APIRouter(prefix="/usuarios")


def _negado(request: Request, mensaje: str, estado: int):
    return request.app.state.templates.TemplateResponse(
        request, "error.html", {"titulo": "Usuarios", "activo": "usuarios", "mensaje": mensaje}, status_code=estado
    )


def _es_admin(request: Request) -> bool:
    perfil = getattr(request.state, "perfil", None)
    return bool(perfil and perfil.es_admin)


def _pagina(request: Request, *, errores: list[str] | None = None, estado: int = 200):
    return request.app.state.templates.TemplateResponse(
        request,
        "usuarios/index.html",
        {
            "titulo": "Usuarios",
            "activo": "usuarios",
            "perfiles": perfiles.listar(),
            "roles": ROLES,
            "errores": errores or [],
            "yo": request.state.perfil.correo,
            "ok": request.query_params.get("ok", ""),
        },
        status_code=estado,
    )


@router.get("", response_class=HTMLResponse)
async def lista(request: Request):
    if not EN_LA_NUBE:
        return _negado(request, "Los perfiles solo existen en la versión publicada (Supabase).", 404)
    if not _es_admin(request):
        return _negado(request, "Solo un administrador puede ver y cambiar los perfiles.", 403)
    return _pagina(request)


@router.post("", response_class=HTMLResponse)
async def crear(request: Request):
    if not EN_LA_NUBE or not _es_admin(request):
        return _negado(request, "Solo un administrador puede cambiar los perfiles.", 403)
    form = await request.form()
    errores = perfiles.crear(str(form.get("correo") or ""), str(form.get("nombre") or ""), str(form.get("rol") or ""))
    if errores:
        return _pagina(request, errores=errores, estado=422)
    return RedirectResponse("/usuarios?ok=creado", status_code=303)


@router.post("/actualizar", response_class=HTMLResponse)
async def actualizar(request: Request):
    if not EN_LA_NUBE or not _es_admin(request):
        return _negado(request, "Solo un administrador puede cambiar los perfiles.", 403)
    form = await request.form()
    errores = perfiles.actualizar(
        str(form.get("correo") or ""),
        str(form.get("nombre") or ""),
        str(form.get("rol") or ""),
        form.get("activo") == "1",
        quien=request.state.perfil.correo,
    )
    if errores:
        return _pagina(request, errores=errores, estado=422)
    return RedirectResponse("/usuarios?ok=actualizado", status_code=303)
