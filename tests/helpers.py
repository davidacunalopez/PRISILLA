"""Base común de las pruebas nuevas: libro y configuración temporales, y una API de Supabase simulada."""

from __future__ import annotations

import json
import os
import re
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import parse_qsl, urlparse

import httpx
from fastapi.testclient import TestClient

from app import config as app_config
from app.db import excel_repo, plantilla_base, supabase_client as sb
from app.main import app
from app.routers import viajes as viajes_router


class LibroTemporal(unittest.TestCase):
    """Un libro de Excel y un config.json nuevos para cada prueba (nunca toca los datos reales)."""

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        raiz = Path(self.tmp.name)
        self.excel = raiz / "data" / "basedatos.xlsx"
        self.patches = [
            patch.dict(os.environ, {"GEMINI_API_KEY": "", "GEMINI_MODEL": "", "GEMINI_ENABLED": ""}),
            patch.object(app_config, "ENV_PATH", raiz / ".env"),
            patch.object(app_config, "CONFIG_PATH", raiz / "config.json"),
            patch.object(plantilla_base, "DATA_DIR", self.excel.parent),
            patch.object(plantilla_base, "EXCEL_PATH", self.excel),
            patch.object(excel_repo, "EXCEL_PATH", self.excel),
            patch.object(excel_repo, "BACKUP_DIR", raiz / "data" / "backups"),
            patch.object(viajes_router, "EXPORT_DIR", raiz / "data" / "exportaciones"),
        ]
        for activo in self.patches:
            activo.start()
        plantilla_base._verificado = False
        plantilla_base.asegurar_libro()
        self.cliente = TestClient(app)

    def tearDown(self):
        for activo in reversed(self.patches):
            activo.stop()
        plantilla_base._verificado = True
        self.tmp.cleanup()

    # --- atajos de datos ---
    def estacion(self, nombre: str, estado: str = "Activo") -> str:
        return excel_repo.insertar("Empresas", {"NombreEmpresa": nombre, "Estado": estado})["ID_Empresa"]

    def camion(self, placa: str = "CL-1") -> str:
        return excel_repo.insertar("Camiones", {"Placa": placa, "Marca": "Hino", "Estado": "Activo"})["ID_Camion"]

    def chofer(self, nombre: str = "Ana") -> str:
        return excel_repo.insertar("Choferes", {"Nombre": nombre, "Estado": "Activo"})["ID_Chofer"]

    def ruta(self, salida: str, llegada: str, codigo: str, precio: str = "1000", moneda: str = "CRC"):
        return self.cliente.post(
            "/rutas",
            data={"ID_Salida": salida, "ID_Llegada": llegada, "Codigo": codigo, "Precio": precio, "Moneda": moneda},
            follow_redirects=False,
        )

    def viaje(self, fecha: str, salida: str, llegada: str, camion: str, chofer: str, **extra):
        datos = {
            "Fecha": fecha, "ID_Salida": salida, "ID_Llegada": llegada, "ID_Camion": camion, "ID_Chofer": chofer,
            "EmpresaTrabajo": "Maersk", "Categoria": "Viaje completo", "Estado": "Pendiente", **extra,
        }
        return self.cliente.post("/viajes", data=datos, follow_redirects=False)


# ---------------------------------------------------------------------------------------------------------------
# Supabase simulado (PostgREST + Auth) con httpx.MockTransport
# ---------------------------------------------------------------------------------------------------------------

LLAVES_PRIMARIAS = {"configuracion": "clave", "ia_propuestas": "token", "perfiles": "correo"}
RESERVADOS = {"select", "order", "limit", "offset", "on_conflict"}


class SupabaseFalso:
    """Implementa lo suficiente de PostgREST para ejercitar supabase_repo, la configuración y las propuestas de IA."""

    def __init__(self, llaves_primarias: dict[str, str]):
        self.tablas: dict[str, list[dict]] = {}
        self.llaves = {**LLAVES_PRIMARIAS, **llaves_primarias}
        self.llamadas: list[tuple[str, str, dict]] = []
        self.contador = 0
        self.usuarios = {"ana@correo.com": "clave-buena", "luis@correo.com": "clave-buena", "sinperfil@correo.com": "clave-buena"}
        self.tablas["perfiles"] = [
            {"correo": "ana@correo.com", "nombre": "Ana", "rol": "operadora", "activo": True, "creado_en": "1"},
            {"correo": "luis@correo.com", "nombre": "Luis", "rol": "admin", "activo": True, "creado_en": "2"},
        ]
        self.tokens_validos: dict[str, str] = {}
        self.contrasenas_debiles = {"Password12345"}
        self.cambios_de_clave: list[str] = []
        self.recuperaciones: list[dict] = []
        self.refresh_validos: dict[str, str] = {}

    def pk(self, tabla: str) -> str:
        return self.llaves.get(tabla, "id")

    # -- filtros --
    @staticmethod
    def _coincide(fila: dict, columna: str, expresion: str) -> bool:
        operador, _, valor = expresion.partition(".")
        actual = fila.get(columna)
        if operador == "eq":
            return str(actual) == valor
        if operador == "in":
            return str(actual) in {v.strip().strip('"') for v in valor.strip("()").split(",")}
        if operador in {"gte", "lt"}:
            return (float(actual) >= float(valor)) if operador == "gte" else (float(actual) < float(valor))
        raise AssertionError(f"operador no soportado en el simulador: {operador}")

    def _filtrar(self, tabla: str, params: dict) -> list[dict]:
        filas = self.tablas.get(tabla, [])
        for columna, expresion in params.items():
            if columna not in RESERVADOS:
                filas = [f for f in filas if self._coincide(f, columna, expresion)]
        return filas

    def __call__(self, request: httpx.Request) -> httpx.Response:
        url = urlparse(str(request.url))
        params = dict(parse_qsl(url.query))
        cuerpo = json.loads(request.content) if request.content else None
        if url.path.startswith("/auth/v1/"):
            return self._auth(request, url.path.removeprefix("/auth/v1/"), params, cuerpo)
        tabla = url.path.removeprefix("/rest/v1/")
        prefer = request.headers.get("Prefer", "")
        self.llamadas.append(
            (request.method, tabla, {"params": params, "json": cuerpo, "autorizacion": request.headers.get("Authorization", ""), "apikey": request.headers.get("apikey", "")})
        )
        devolver = "return=representation" in prefer
        pk = self.pk(tabla)

        if request.method == "GET":
            filas = self._filtrar(tabla, params)
            if "order" in params:
                for clave in reversed([c.split(".")[0] for c in params["order"].split(",")]):
                    filas = sorted(filas, key=lambda f: str(f.get(clave, "")))
            desde = int(params.get("offset", 0))
            filas = filas[desde : desde + int(params.get("limit", 1000))]
            if params.get("select", "*") != "*":
                columnas = params["select"].split(",")
                filas = [{c: f.get(c) for c in columnas} for f in filas]
            return httpx.Response(200, json=filas)

        if request.method == "POST":
            nuevas = cuerpo if isinstance(cuerpo, list) else [cuerpo]
            lista = self.tablas.setdefault(tabla, [])
            resultado = []
            for nueva in nuevas:
                existente = next((f for f in lista if pk in nueva and f.get(pk) == nueva[pk]), None)
                if existente is not None:
                    if "merge-duplicates" in prefer:
                        existente.update(nueva)
                        resultado.append(existente)
                        continue
                    return httpx.Response(409, json={"message": f"duplicate key value violates unique constraint ({pk})"})
                self.contador += 1
                fila = {**nueva, "creado_en": f"2026-01-01T00:00:{self.contador:02d}"}
                if pk == "id" and "id" not in fila:
                    fila["id"] = self.contador
                lista.append(fila)
                resultado.append(fila)
            return httpx.Response(201, json=resultado) if devolver else httpx.Response(201)

        if request.method == "PATCH":
            filas = self._filtrar(tabla, params)
            for fila in filas:
                fila.update(cuerpo)
            return httpx.Response(200, json=filas) if devolver else httpx.Response(204)

        if request.method == "DELETE":
            filas = self._filtrar(tabla, params)
            self.tablas[tabla] = [f for f in self.tablas.get(tabla, []) if f not in filas]
            return httpx.Response(200, json=filas) if devolver else httpx.Response(204)
        raise AssertionError(request.method)

    # -- Auth --
    def _auth(self, request, ruta: str, params: dict, cuerpo) -> httpx.Response:
        if ruta == "token" and params.get("grant_type") == "password":
            if self.usuarios.get(cuerpo["email"]) != cuerpo["password"]:
                return httpx.Response(400, json={"error_description": "Invalid login credentials"})
            return self._emitir(cuerpo["email"])
        if ruta == "token" and params.get("grant_type") == "refresh_token":
            correo = self.refresh_validos.get(cuerpo["refresh_token"])
            return self._emitir(correo) if correo else httpx.Response(400, json={"error_description": "bad refresh"})
        if ruta == "user" and request.method == "GET":
            token = request.headers.get("Authorization", "").removeprefix("Bearer ")
            correo = self.tokens_validos.get(token)
            return httpx.Response(200, json={"email": correo}) if correo else httpx.Response(401, json={"msg": "invalid"})
        if ruta == "user" and request.method == "PUT":
            token = request.headers.get("Authorization", "").removeprefix("Bearer ")
            correo = self.tokens_validos.get(token)
            if not correo:
                return httpx.Response(401, json={"msg": "invalid", "error_code": "bad_jwt"})
            nueva = cuerpo["password"]
            if nueva == self.usuarios[correo]:
                return httpx.Response(422, json={"error_code": "same_password", "msg": "same"})
            if nueva in self.contrasenas_debiles:
                return httpx.Response(422, json={"error_code": "weak_password", "msg": "weak"})
            self.usuarios[correo] = nueva
            self.cambios_de_clave.append(correo)
            return httpx.Response(200, json={"email": correo})
        if ruta == "recover":
            self.recuperaciones.append({"correo": cuerpo["email"], "redirect_to": params.get("redirect_to", "")})
            return httpx.Response(200, json={})
        if ruta == "logout":
            self.tokens_validos.pop(request.headers.get("Authorization", "").removeprefix("Bearer "), None)
            return httpx.Response(204)
        raise AssertionError(ruta)

    def _emitir(self, correo: str) -> httpx.Response:
        self.contador += 1
        acceso, renovar = f"acceso-{self.contador}", f"renovar-{self.contador}"
        self.tokens_validos[acceso] = correo
        self.refresh_validos[renovar] = correo
        return httpx.Response(
            200, json={"access_token": acceso, "refresh_token": renovar, "expires_in": 3600, "user": {"email": correo}}
        )


def instalar_supabase_falso() -> SupabaseFalso:
    from app.db.supabase_repo import TABLAS
    from app.db.schema import HOJAS

    falso = SupabaseFalso({tabla: HOJAS[hoja]["id_col"].lower() for hoja, tabla in TABLAS.items()})
    sb.usar_transporte(httpx.MockTransport(falso))
    return falso


def quitar_supabase_falso() -> None:
    sb.usar_transporte(None)


# Producción: solo URL y llave pública. La llave de servicio es de mantenimiento (scripts) y las pruebas de datos la usan
# para consultar sin sesión; las pruebas de inicio de sesión la quitan para comprobar que no se necesita.
ENV_SUPABASE = {
    "SUPABASE_URL": "https://proyecto.supabase.co",
    "SUPABASE_SERVICE_ROLE_KEY": "llave-servicio",
    "SUPABASE_ANON_KEY": "llave-anonima",
}
