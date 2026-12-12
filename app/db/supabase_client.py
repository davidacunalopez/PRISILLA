"""Cliente mínimo de Supabase (PostgREST y Auth) sobre httpx.

Se usa httpx directamente en lugar de supabase-py: es mucho más liviano para funciones serverless (Vercel)
y la app solo necesita unas pocas operaciones. Las llaves viven en variables de entorno:

  SUPABASE_URL          https://<proyecto>.supabase.co
  SUPABASE_ANON_KEY     llave pública («publishable»): identifica el proyecto; no da acceso por sí sola.
                        También se acepta el nombre SUPABASE_PUBLISHABLE_KEY.

Seguridad: cada consulta a la base viaja con el token de la persona que inició sesión, y las políticas RLS de
Postgres (supabase/migrations) deciden qué puede leer o escribir según su perfil. Por eso el servidor NO necesita
la llave de servicio. SUPABASE_SERVICE_ROLE_KEY existe solo para scripts de mantenimiento en una computadora de
confianza y para las tareas programadas (cron de correos), y SOLO se usa dentro de `con_llave_de_servicio()`:
nunca como respaldo implícito cuando falta la sesión de una persona.
"""

from __future__ import annotations

import contextlib
import contextvars
import os
import threading

import httpx


class SupabaseError(Exception):
    """Error devuelto por Supabase o falta de configuración."""


class SupabaseNoConfigurado(SupabaseError):
    """Faltan variables de entorno (SUPABASE_URL o SUPABASE_ANON_KEY)."""


class SupabaseSinSesion(SupabaseError):
    """No hay una sesión de usuario con la que consultar la base de datos."""


class SupabaseConflicto(SupabaseError):
    """Violación de unicidad (409): el registro ya existe."""


# Token de acceso de la persona que hace la petición actual (lo fija el middleware de sesión).
token_actual: contextvars.ContextVar[str] = contextvars.ContextVar("token_actual", default="")

# Verdadero solo dentro de con_llave_de_servicio(): tareas programadas sin una persona detrás.
_servicio_actual: contextvars.ContextVar[bool] = contextvars.ContextVar("servicio_actual", default=False)


@contextlib.contextmanager
def con_llave_de_servicio():
    """Las consultas dentro del bloque usan la llave de servicio (salta RLS). Úsese solo en tareas del servidor."""
    if not llave_servicio():
        raise SupabaseNoConfigurado("Falta la variable de entorno SUPABASE_SERVICE_ROLE_KEY (necesaria para las tareas programadas).")
    marca = _servicio_actual.set(True)
    try:
        yield
    finally:
        _servicio_actual.reset(marca)


_cliente: httpx.Client | None = None
_candado = threading.Lock()
_transporte = None  # solo las pruebas lo cambian


def usar_transporte(transporte) -> None:
    """Pruebas: reemplaza el transporte HTTP (httpx.MockTransport) y reinicia el cliente."""
    global _transporte, _cliente
    with _candado:
        _transporte = transporte
        if _cliente is not None:
            _cliente.close()
            _cliente = None


def url_base() -> str:
    url = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    if not url:
        raise SupabaseNoConfigurado("Falta la variable de entorno SUPABASE_URL.")
    return url


def llave_servicio() -> str:
    return os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()


def llave_anonima() -> str:
    llave = (os.getenv("SUPABASE_ANON_KEY") or os.getenv("SUPABASE_PUBLISHABLE_KEY") or "").strip()
    if not llave:
        raise SupabaseNoConfigurado("Falta la variable de entorno SUPABASE_ANON_KEY (la llave pública del proyecto).")
    return llave


def _cabeceras_datos() -> dict:
    """apikey pública + token del usuario; la llave de servicio solo dentro de con_llave_de_servicio()."""
    if _servicio_actual.get():
        servicio = llave_servicio()
        return {"apikey": servicio, "Authorization": f"Bearer {servicio}"}
    token = token_actual.get()
    if token:
        return {"apikey": llave_anonima(), "Authorization": f"Bearer {token}"}
    raise SupabaseSinSesion("Inicie sesión para consultar los datos.")


def cliente() -> httpx.Client:
    global _cliente
    with _candado:
        if _cliente is None:
            _cliente = httpx.Client(timeout=15.0, transport=_transporte)
        return _cliente


def _mensaje_de(respuesta: httpx.Response) -> str:
    try:
        datos = respuesta.json()
        if isinstance(datos, dict):
            return str(datos.get("message") or datos.get("msg") or datos.get("error_description") or datos)
    except ValueError:
        pass
    return respuesta.text[:300] or f"HTTP {respuesta.status_code}"


def rest(
    metodo: str,
    tabla: str,
    *,
    params: dict | list | None = None,
    json: object = None,
    prefer: str = "",
) -> list | dict | None:
    """Una llamada a PostgREST con la sesión de la persona (RLS decide el acceso). Devuelve el JSON (o None si no hay cuerpo)."""
    cabeceras = {**_cabeceras_datos(), "Content-Type": "application/json"}
    if prefer:
        cabeceras["Prefer"] = prefer
    try:
        respuesta = cliente().request(
            metodo, f"{url_base()}/rest/v1/{tabla}", params=params, json=json, headers=cabeceras
        )
    except httpx.HTTPError as exc:
        raise SupabaseError(f"No se pudo conectar con Supabase: {exc}") from exc
    if respuesta.status_code == 409:
        raise SupabaseConflicto(_mensaje_de(respuesta))
    if respuesta.status_code >= 400:
        raise SupabaseError(f"Supabase respondió {respuesta.status_code}: {_mensaje_de(respuesta)}")
    if not respuesta.content:
        return None
    return respuesta.json()


def auth(metodo: str, ruta: str, *, json: object = None, params: dict | None = None, token: str = "") -> httpx.Response:
    """Llamada a Supabase Auth (GoTrue). Devuelve la respuesta cruda; quien llama decide cómo tratar los errores."""
    cabeceras = {"apikey": llave_anonima(), "Content-Type": "application/json"}
    if token:
        cabeceras["Authorization"] = f"Bearer {token}"
    try:
        return cliente().request(metodo, f"{url_base()}/auth/v1/{ruta}", json=json, params=params, headers=cabeceras)
    except httpx.HTTPError as exc:
        raise SupabaseError(f"No se pudo conectar con Supabase Auth: {exc}") from exc
