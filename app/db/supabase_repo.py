"""Repositorio sobre Supabase (Postgres) con la misma interfaz que excel_repo.

Se activa con BITACORA_ALMACENAMIENTO=supabase (o automáticamente en Vercel). El resto de la app sigue llamando
`excel_repo.leer(...)`, `excel_repo.insertar(...)`, etc.; excel_repo redirige aquí cuando corresponde.

Correspondencia con el libro de Excel:
  * una hoja = una tabla (TABLAS); «Empresas» (nombre histórico) es la tabla `estaciones`.
  * una columna = una columna en minúsculas (`ID_Camion` -> `id_camion`).
  * los tipos reales (fecha, número, booleano) están en TIPOS; lo demás es texto.
Las lecturas devuelven los mismos valores que daba Excel ("" para vacío, ISO para fechas), así que la lógica
de negocio no cambia.
"""

from __future__ import annotations

import contextvars
import math
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime

from app.db import supabase_client as sb
from app.db.schema import HOJAS, columnas

TABLAS = {
    "Camiones": "camiones",
    "Seguros": "seguros",
    "Empresas": "estaciones",
    "Choferes": "choferes",
    "Viajes": "viajes",
    "Gasolina": "gasolina",
}

TIPOS = {
    "Desde": "date", "Hasta": "date", "Fecha": "date", "FechaRegistro": "date",
    "FechaInicio": "date", "FechaFin": "date", "FechaUltimoPago": "date",
    "Precio": "numeric", "MontoPrima": "numeric", "CantidadComprada": "numeric",
    "MontoTotal": "numeric", "PrecioPorLitro": "numeric",
    "Anio": "integer", "Semana": "integer",
    "Enviada": "boolean",
}

PAGINA = 1000  # PostgREST devuelve como máximo 1000 filas por llamada
INTENTOS_ID = 6


# Memoria de lecturas de UNA petición: una tabla se pide a la base una sola vez aunque varios servicios la lean,
# y se invalida en cuanto esa misma petición escribe en ella. Sin memoria activa (scripts, cron) todo se lee directo.
_memo: contextvars.ContextVar[dict | None] = contextvars.ContextVar("memo_lecturas", default=None)


def iniciar_memo():
    return _memo.set({})


def terminar_memo(marca) -> None:
    _memo.reset(marca)


def _invalidar(hoja: str) -> None:
    memo = _memo.get()
    if memo is not None:
        memo.pop(hoja, None)


def precargar(hojas: list[str]) -> None:
    """Pide varias tablas A LA VEZ (en vez de una tras otra) y las deja en la memoria de la petición."""
    memo = _memo.get()
    if memo is None:
        return
    pendientes = [h for h in dict.fromkeys(hojas) if h not in memo]
    if len(pendientes) < 2:
        return  # una sola tabla: leer() la pedirá cuando haga falta
    with ThreadPoolExecutor(max_workers=len(pendientes)) as pool:
        # copy_context(): los hilos ven el token del usuario y la misma memoria.
        futuros = [pool.submit(contextvars.copy_context().run, leer, h) for h in pendientes]
        for futuro in futuros:
            futuro.result()


def tabla_de(hoja: str) -> str:
    return TABLAS[hoja]


def col_db(columna: str) -> str:
    return columna.lower()


def _a_db(columna: str, valor):
    tipo = TIPOS.get(columna, "text")
    if tipo == "text":
        return "" if valor is None else str(valor)
    if valor is None or (isinstance(valor, str) and not valor.strip()):
        return None
    if tipo == "boolean":
        return valor is True or str(valor).strip().lower() in {"true", "1", "si", "sí"}
    if tipo == "date":
        from app.services.fechas import parse_fecha

        fecha = parse_fecha(valor)
        return fecha.isoformat() if fecha else None
    if tipo in {"numeric", "integer"}:
        from app.services.fechas import a_float

        numero = a_float(valor, math.nan)
        if not math.isfinite(numero):
            return None
        return int(numero) if tipo == "integer" else round(numero, 4)
    return valor


def _de_db(columna: str, valor):
    if valor is None:
        return ""
    if isinstance(valor, (date, datetime)):
        return valor.isoformat()[:10]
    if isinstance(valor, float) and valor == int(valor):
        return int(valor)
    return valor


def fila_a_db(hoja: str, fila: dict) -> dict:
    return {col_db(c): _a_db(c, fila.get(c, "")) for c in columnas(hoja)}


def fila_de_db(hoja: str, registro: dict) -> dict:
    return {c: _de_db(c, registro.get(col_db(c))) for c in columnas(hoja)}


def _id_col(hoja: str) -> str:
    return HOJAS[hoja]["id_col"]


def crear_backup():
    """En la nube los respaldos los lleva Supabase (copias automáticas / PITR). Se mantiene por compatibilidad."""
    return None


def importar_respaldo(contenido: bytes):
    raise ValueError(
        "Importar un libro de Excel no está disponible en la nube. "
        "Use scripts/migrar_excel_a_supabase.py desde su computadora."
    )


def leer(hoja: str) -> list[dict]:
    memo = _memo.get()
    if memo is not None and hoja in memo:
        return [dict(f) for f in memo[hoja]]  # copias: quien llama puede modificar sus filas
    filas = _leer_de_la_base(hoja)
    if memo is not None:
        memo[hoja] = filas
        return [dict(f) for f in filas]
    return filas


def _leer_de_la_base(hoja: str) -> list[dict]:
    tabla = tabla_de(hoja)
    filas: list[dict] = []
    desplazamiento = 0
    while True:
        lote = sb.rest(
            "GET",
            tabla,
            params={
                "select": "*",
                "order": "creado_en.asc," + col_db(_id_col(hoja)) + ".asc",
                "limit": PAGINA,
                "offset": desplazamiento,
            },
        )
        lote = lote or []
        filas.extend(fila_de_db(hoja, r) for r in lote)
        if len(lote) < PAGINA:
            return filas
        desplazamiento += PAGINA


def leer_por_id(hoja: str, id_valor: str) -> dict | None:
    memo = _memo.get()
    if memo is not None and hoja in memo:
        clave = _id_col(hoja)
        return next((dict(f) for f in memo[hoja] if str(f.get(clave, "")).strip() == str(id_valor).strip()), None)
    id_col = col_db(_id_col(hoja))
    resultado = sb.rest("GET", tabla_de(hoja), params={"select": "*", id_col: f"eq.{str(id_valor).strip()}", "limit": 1})
    return fila_de_db(hoja, resultado[0]) if resultado else None


def _ids_existentes(hoja: str) -> list[str]:
    id_col = col_db(_id_col(hoja))
    ids: list[str] = []
    desplazamiento = 0
    while True:
        lote = sb.rest("GET", tabla_de(hoja), params={"select": id_col, "limit": PAGINA, "offset": desplazamiento}) or []
        ids.extend(str(r[id_col]) for r in lote)
        if len(lote) < PAGINA:
            return ids
        desplazamiento += PAGINA


def _siguiente_id(hoja: str, ids: list[str] | None = None) -> str:
    prefijo = HOJAS[hoja]["id_prefix"]
    maximo = 0
    for raw in ids if ids is not None else _ids_existentes(hoja):
        if raw.startswith(f"{prefijo}-"):
            try:
                maximo = max(maximo, int(raw.split("-", 1)[1]))
            except ValueError:
                continue
    return f"{prefijo}-{maximo + 1:03d}"


def siguiente_id(hoja: str) -> str:
    return _siguiente_id(hoja)


def insertar(hoja: str, datos: dict) -> dict:
    """Inserta una fila. Si el ID generado ya lo tomó otra petición (llave primaria duplicada) reintenta con el siguiente."""
    _invalidar(hoja)
    fila = {c: datos.get(c, "") for c in columnas(hoja)}
    id_col = _id_col(hoja)
    id_propio = bool(fila.get(id_col))
    ultimo_error: Exception | None = None
    for _ in range(INTENTOS_ID):
        if not id_propio:
            fila[id_col] = siguiente_id(hoja)
        try:
            creado = sb.rest("POST", tabla_de(hoja), json=fila_a_db(hoja, fila), prefer="return=representation")
        except sb.SupabaseConflicto as exc:
            if id_propio:
                raise
            ultimo_error = exc
            continue
        _invalidar(hoja)
        return fila_de_db(hoja, creado[0]) if creado else fila
    raise sb.SupabaseError(f"No se pudo asignar un ID nuevo en {hoja}: {ultimo_error}")


def _cambios_a_db(hoja: str, cambios: dict) -> dict:
    validas = set(columnas(hoja))
    id_col = _id_col(hoja)
    return {col_db(c): _a_db(c, v) for c, v in cambios.items() if c in validas and c != id_col}


def actualizar(hoja: str, id_valor: str, datos: dict) -> dict:
    _invalidar(hoja)
    id_col = col_db(_id_col(hoja))
    cambios = _cambios_a_db(hoja, datos)
    if not cambios:
        existente = leer_por_id(hoja, id_valor)
        if existente is None:
            raise KeyError(f"No existe {_id_col(hoja)}={id_valor} en {hoja}")
        return existente
    resultado = sb.rest(
        "PATCH", tabla_de(hoja), params={id_col: f"eq.{str(id_valor).strip()}"}, json=cambios, prefer="return=representation"
    )
    if not resultado:
        raise KeyError(f"No existe {_id_col(hoja)}={id_valor} en {hoja}")
    return fila_de_db(hoja, resultado[0])


def actualizar_varios(hoja: str, cambios_por_id: dict[str, dict]) -> int:
    """Aplica cambios a varias filas. Las que reciben exactamente los mismos valores se actualizan en una sola llamada."""
    if not cambios_por_id:
        return 0
    _invalidar(hoja)
    id_col = col_db(_id_col(hoja))
    grupos: dict[str, tuple[dict, list[str]]] = defaultdict(lambda: ({}, []))
    for id_valor, cambios in cambios_por_id.items():
        db = _cambios_a_db(hoja, cambios)
        if not db:
            continue
        clave = repr(sorted(db.items(), key=lambda kv: kv[0]))
        grupo = grupos[clave]
        grupos[clave] = (db, grupo[1] + [str(id_valor).strip()])
    actualizadas = 0
    for db, ids in grupos.values():
        for inicio in range(0, len(ids), 100):
            trozo = ids[inicio : inicio + 100]
            filtro = "in.(" + ",".join('"' + i.replace('"', "") + '"' for i in trozo) + ")"
            resultado = sb.rest("PATCH", tabla_de(hoja), params={id_col: filtro}, json=db, prefer="return=representation")
            actualizadas += len(resultado or [])
    return actualizadas


def eliminar(hoja: str, id_valor: str) -> None:
    _invalidar(hoja)
    id_col = col_db(_id_col(hoja))
    resultado = sb.rest(
        "DELETE", tabla_de(hoja), params={id_col: f"eq.{str(id_valor).strip()}"}, prefer="return=representation"
    )
    if not resultado:
        raise KeyError(f"No existe {_id_col(hoja)}={id_valor} en {hoja}")


def actualizar_e_insertar(hoja: str, id_valor: str, cambios: dict, nueva_fila: dict) -> dict:
    """Actualiza una fila e inserta otra. Si la inserción falla, se revierte el cambio hecho a la primera."""
    anterior = leer_por_id(hoja, id_valor)
    if anterior is None:
        raise KeyError(f"No existe {_id_col(hoja)}={id_valor} en {hoja}")
    actualizar(hoja, id_valor, cambios)
    try:
        return insertar(hoja, nueva_fila)
    except Exception:
        actualizar(hoja, id_valor, {c: anterior.get(c, "") for c in cambios})
        raise


def mapa_display(hoja: str) -> dict[str, str]:
    meta = HOJAS[hoja]
    return {
        str(f.get(meta["id_col"], "")): str(f.get(meta["display"]) or f.get(meta["id_col"]) or "")
        for f in leer(hoja)
    }
