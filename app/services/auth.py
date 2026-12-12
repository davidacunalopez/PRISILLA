"""Inicio de sesión con Supabase Auth (correo y contraseña).

La app publicada en internet no debe abrirse sin cuenta. Funciona así:
  * /login envía correo y contraseña a Supabase Auth y guarda los tokens en cookies HttpOnly.
  * Un middleware valida el token de cada petición contra Supabase Auth (con caché de 60 s) y, si venció,
    lo renueva con el refresh token.
  * Tener cuenta en Supabase Auth no basta: hace falta un PERFIL activo en la tabla `perfiles` (correo, nombre, rol
    «admin» u «operadora»). Sin perfil no se entra, y la base de datos lo exige también con RLS.
  * Lo recomendable es además desactivar «Allow new users to sign up» en Supabase.

En el equipo local la autenticación está apagada, salvo que se defina BITACORA_AUTH=1.
"""

from __future__ import annotations

import hashlib
import logging
import os
import threading
import time
from dataclasses import dataclass

from app.config import EN_LA_NUBE
from app.db import supabase_client as sb

COOKIE_ACCESO = "bitacora_acceso"
COOKIE_RENOVAR = "bitacora_renovar"
TTL_CACHE = 60.0


def auth_activa() -> bool:
    forzada = os.getenv("BITACORA_AUTH", "").strip().lower()
    if forzada in {"1", "true", "si", "sí"}:
        return True
    if forzada in {"0", "false", "no"}:
        return False
    return EN_LA_NUBE


ROLES = {"admin": "Administrador", "operadora": "Operadora"}
MENSAJE_SIN_PERFIL = (
    "Su cuenta existe, pero todavía no tiene un perfil activo en la aplicación. "
    "Pídale a un administrador que lo active."
)


@dataclass
class Perfil:
    correo: str
    nombre: str
    rol: str

    @property
    def es_admin(self) -> bool:
        return self.rol == "admin"

    @property
    def rol_texto(self) -> str:
        return ROLES.get(self.rol, self.rol)


@dataclass
class Sesion:
    correo: str
    perfil: Perfil
    acceso: str = ""
    renovar: str = ""
    expira_en: int = 0  # segundos de vida del token de acceso


_cache: dict[str, tuple[float, Perfil]] = {}
_candado = threading.Lock()


def _huella(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def cargar_perfil(token: str, correo: str) -> Perfil | None:
    """Perfil activo de ese correo, consultado con el token de la propia persona (RLS le deja ver solo el suyo)."""
    marca = sb.token_actual.set(token)
    try:
        filas = sb.rest(
            "GET", "perfiles", params={"select": "correo,nombre,rol,activo", "correo": f"eq.{correo.strip().lower()}", "limit": 1}
        )
    except sb.SupabaseError:
        return None
    finally:
        sb.token_actual.reset(marca)
    if not filas or not filas[0].get("activo"):
        return None
    f = filas[0]
    return Perfil(correo=str(f["correo"]), nombre=str(f.get("nombre") or f["correo"]), rol=str(f.get("rol") or "operadora"))


def iniciar_sesion(correo: str, clave: str) -> Sesion:
    """Devuelve la sesión o lanza ValueError con un mensaje seguro para mostrar."""
    correo = correo.strip()
    if not correo or not clave:
        raise ValueError("Escriba su correo y su contraseña.")
    try:
        r = sb.auth("POST", "token", params={"grant_type": "password"}, json={"email": correo, "password": clave})
    except sb.SupabaseNoConfigurado as exc:
        logging.getLogger("bitacora.auth").error("Supabase sin configurar: %s", exc)
        raise ValueError(
            "La aplicación no está configurada: faltan SUPABASE_URL y SUPABASE_ANON_KEY en las variables de entorno "
            "de Vercel (Settings → Environment Variables). Después hay que volver a desplegar."
        ) from exc
    except sb.SupabaseError as exc:
        logging.getLogger("bitacora.auth").error("No se pudo contactar Supabase Auth: %s", exc)
        raise ValueError("No se pudo conectar con el servicio de acceso. Intente de nuevo.") from exc
    if r.status_code != 200:
        try:
            codigo = str(r.json().get("error_code") or "")
        except ValueError:
            codigo = ""
        if r.status_code in (401, 403) and codigo in {"invalid_api_key", "no_api_key"}:
            logging.getLogger("bitacora.auth").error("Supabase rechazó la llave pública (%s)", r.text[:200])
            raise ValueError("La llave pública de Supabase configurada en Vercel no es válida (SUPABASE_ANON_KEY).")
        raise ValueError("Correo o contraseña incorrectos.")
    d = r.json()
    correo_real = str((d.get("user") or {}).get("email") or correo)
    perfil = cargar_perfil(d["access_token"], correo_real)
    if perfil is None:
        raise ValueError(MENSAJE_SIN_PERFIL)
    return Sesion(
        correo=correo_real, perfil=perfil, acceso=d["access_token"],
        renovar=d.get("refresh_token", ""), expira_en=int(d.get("expires_in") or 3600),
    )


def _validar_acceso(token: str) -> Perfil | None:
    """Perfil activo si el token es válido; None si no (vencido, revocado o sin perfil)."""
    if not token:
        return None
    huella = _huella(token)
    ahora = time.monotonic()
    with _candado:
        cacheado = _cache.get(huella)
        if cacheado and cacheado[0] > ahora:
            return cacheado[1]
    try:
        r = sb.auth("GET", "user", token=token)
    except sb.SupabaseError:
        return None
    if r.status_code != 200:
        return None
    correo = str(r.json().get("email") or "")
    perfil = cargar_perfil(token, correo) if correo else None
    if perfil is None:
        return None
    with _candado:
        if len(_cache) > 500:
            _cache.clear()
        _cache[huella] = (ahora + TTL_CACHE, perfil)
    return perfil


def _renovar(refresh: str) -> Sesion | None:
    if not refresh:
        return None
    try:
        r = sb.auth("POST", "token", params={"grant_type": "refresh_token"}, json={"refresh_token": refresh})
    except sb.SupabaseError:
        return None
    if r.status_code != 200:
        return None
    d = r.json()
    correo = str((d.get("user") or {}).get("email") or "")
    perfil = cargar_perfil(d["access_token"], correo) if correo else None
    if perfil is None:
        return None
    return Sesion(
        correo=correo, perfil=perfil, acceso=d["access_token"],
        renovar=d.get("refresh_token", refresh), expira_en=int(d.get("expires_in") or 3600),
    )


def resolver_sesion(acceso: str, renovar: str) -> tuple[Sesion | None, bool]:
    """(sesión, hay_cookies_nuevas). Usa el token de acceso; si no vale, intenta renovarlo."""
    perfil = _validar_acceso(acceso)
    if perfil:
        return Sesion(correo=perfil.correo, perfil=perfil, acceso=acceso, renovar=renovar), False
    nueva = _renovar(renovar)
    if nueva:
        return nueva, True
    return None, False


def invalidar_cache() -> None:
    """Tras cambiar un perfil, la próxima petición vuelve a consultarlo."""
    with _candado:
        _cache.clear()


def cerrar_sesion(acceso: str) -> None:
    """Revoca el token en Supabase (mejor esfuerzo) y olvida la caché."""
    if not acceso:
        return
    with _candado:
        _cache.pop(_huella(acceso), None)
    try:
        sb.auth("POST", "logout", token=acceso)
    except sb.SupabaseError:
        pass
