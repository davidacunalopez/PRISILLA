"""Perfiles de la aplicación (tabla `perfiles`): quién puede entrar y con qué rol.

Crear la cuenta (correo + contraseña) se hace en Supabase Auth; aquí se decide si esa cuenta tiene acceso.
Las escrituras las permite la base de datos solo a administradores (RLS); estas reglas solo dan mensajes claros.
"""

from __future__ import annotations

import re

from app.db import supabase_client as sb
from app.services.auth import ROLES, invalidar_cache

_CORREO = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def listar() -> list[dict]:
    filas = sb.rest("GET", "perfiles", params={"select": "correo,nombre,rol,activo", "order": "rol.asc,correo.asc"}) or []
    return [
        {"correo": f["correo"], "nombre": f.get("nombre") or "", "rol": f.get("rol") or "operadora", "activo": bool(f.get("activo"))}
        for f in filas
    ]


def _validar(correo: str, nombre: str, rol: str) -> list[str]:
    errores = []
    if not _CORREO.match(correo) or len(correo) > 200:
        errores.append("Escriba un correo válido.")
    if not nombre.strip() or len(nombre) > 80:
        errores.append("El nombre es obligatorio (hasta 80 caracteres).")
    if rol not in ROLES:
        errores.append("El rol debe ser Administrador u Operadora.")
    return errores


def crear(correo: str, nombre: str, rol: str) -> list[str]:
    correo = correo.strip().lower()
    errores = _validar(correo, nombre, rol)
    if errores:
        return errores
    try:
        sb.rest("POST", "perfiles", json={"correo": correo, "nombre": nombre.strip(), "rol": rol, "activo": True}, prefer="return=minimal")
    except sb.SupabaseConflicto:
        return ["Ya existe un perfil con ese correo."]
    invalidar_cache()
    return []


def actualizar(correo: str, nombre: str, rol: str, activo: bool, *, quien: str) -> list[str]:
    """Cambia nombre, rol o estado. Nadie puede quitarse su propio acceso ni dejar la app sin administradores."""
    correo = correo.strip().lower()
    errores = _validar(correo, nombre, rol)
    perfiles = listar()
    actual = next((p for p in perfiles if p["correo"] == correo), None)
    if actual is None:
        return ["Ese perfil no existe."]
    if errores:
        return errores
    if correo == quien.strip().lower() and (rol != "admin" or not activo):
        return ["No puede quitarse a sí mismo el rol de administrador ni desactivar su propio perfil."]
    quedan = [p for p in perfiles if p["rol"] == "admin" and p["activo"] and p["correo"] != correo]
    if actual["rol"] == "admin" and actual["activo"] and (rol != "admin" or not activo) and not quedan:
        return ["Debe quedar al menos un administrador activo."]
    sb.rest(
        "PATCH", "perfiles", params={"correo": f"eq.{correo}"},
        json={"nombre": nombre.strip(), "rol": rol, "activo": activo}, prefer="return=minimal",
    )
    invalidar_cache()
    return []
