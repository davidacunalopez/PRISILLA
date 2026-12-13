"""Modo nube: repositorio sobre Supabase, configuración en Postgres, propuestas de IA persistentes e inicio de sesión.

Todo contra una API de Supabase simulada (tests/helpers.SupabaseFalso): estas pruebas no necesitan red ni cuenta.
"""

from __future__ import annotations

import os
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app import config as app_config
from app.db import supabase_client as sb, supabase_repo as repo
from app.main import app
from app.services import acciones_ia, auth
from helpers import ENV_SUPABASE, LibroTemporal, instalar_supabase_falso, quitar_supabase_falso


class NubeBase(unittest.TestCase):
    con_token = True  # simula una persona con sesión; las pruebas de inicio de sesión lo apagan

    def setUp(self):
        self.env = patch.dict(os.environ, ENV_SUPABASE)
        self.env.start()
        self.falso = instalar_supabase_falso()
        self._marca = sb.token_actual.set("token-de-prueba") if self.con_token else None

    def tearDown(self):
        if self._marca is not None:
            sb.token_actual.reset(self._marca)
        quitar_supabase_falso()
        self.env.stop()


class RepositorioSupabaseTest(NubeBase):
    def test_conversiones_de_tipos_ida_y_vuelta(self):
        fila = {
            "ID_Viaje": "VIA-001", "Fecha": "15/08/2026", "Semana": "33", "Precio": "85000", "Moneda": "CRC",
            "Enviada": "true", "Contenedor": None, "EmpresaTrabajo": "TCC",
        }
        db = repo.fila_a_db("Viajes", fila)
        self.assertEqual(db["fecha"], "2026-08-15")
        self.assertEqual(db["semana"], 33)
        self.assertEqual(db["precio"], 85000.0)
        self.assertIs(db["enviada"], True)
        self.assertEqual(db["contenedor"], "")
        self.assertIsNone(db["fechaultimopago"] if "fechaultimopago" in db else None)
        self.assertIsNone(db["desde"])  # fecha vacía -> NULL, no ""
        vuelta = repo.fila_de_db("Viajes", {**db, "precio": 85000.0, "desde": None})
        self.assertEqual(vuelta["Fecha"], "2026-08-15")
        self.assertEqual(vuelta["Precio"], 85000)  # 85000.0 -> 85000, como daba Excel
        self.assertEqual(vuelta["Desde"], "")
        self.assertIs(vuelta["Enviada"], True)

    def test_precios_no_finitos_no_llegan_a_la_base(self):
        self.assertIsNone(repo.fila_a_db("Viajes", {"Precio": "inf"})["precio"])
        self.assertIsNone(repo.fila_a_db("Viajes", {"Precio": "abc"})["precio"])

    def test_insertar_genera_ids_consecutivos_y_leer_conserva_el_orden(self):
        for placa in ("A1", "B2", "C3"):
            repo.insertar("Camiones", {"Placa": placa, "Marca": "Hino", "Estado": "Activo"})
        filas = repo.leer("Camiones")
        self.assertEqual([f["ID_Camion"] for f in filas], ["CAM-001", "CAM-002", "CAM-003"])
        self.assertEqual([f["Placa"] for f in filas], ["A1", "B2", "C3"])
        self.assertEqual(repo.siguiente_id("Camiones"), "CAM-004")

    def test_id_duplicado_por_carrera_reintenta_con_el_siguiente(self):
        repo.insertar("Camiones", {"Placa": "A1", "Marca": "M", "Estado": "Activo"})
        # Otra petición tomó CAM-002 mientras esta calculaba el ID: el primer intento choca (409) y reintenta.
        with patch.object(repo, "_ids_existentes", side_effect=[["CAM-001"], ["CAM-001", "CAM-002"]]):
            repo.insertar("Camiones", {"Placa": "OTRA", "Marca": "M", "Estado": "Activo"})
            conflicto = repo.insertar("Camiones", {"Placa": "B2", "Marca": "M", "Estado": "Activo"})
        self.assertEqual(conflicto["ID_Camion"], "CAM-003")

    def test_id_propio_duplicado_es_error(self):
        repo.insertar("Camiones", {"ID_Camion": "CAM-900", "Placa": "A", "Marca": "M", "Estado": "Activo"})
        with self.assertRaises(sb.SupabaseConflicto):
            repo.insertar("Camiones", {"ID_Camion": "CAM-900", "Placa": "B", "Marca": "M", "Estado": "Activo"})

    def test_leer_pagina_de_a_PAGINA_filas(self):
        for i in range(5):
            repo.insertar("Choferes", {"Nombre": f"C{i}", "Estado": "Activo"})
        with patch.object(repo, "PAGINA", 2):
            self.assertEqual([f["Nombre"] for f in repo.leer("Choferes")], ["C0", "C1", "C2", "C3", "C4"])

    def test_actualizar_eliminar_y_ids_inexistentes(self):
        repo.insertar("Choferes", {"Nombre": "Ana", "Estado": "Activo"})
        self.assertEqual(repo.actualizar("Choferes", "CHF-001", {"Estado": "Inactivo", "ID_Chofer": "CHF-777"})["Estado"], "Inactivo")
        self.assertEqual(repo.leer_por_id("Choferes", "CHF-001")["ID_Chofer"], "CHF-001")  # el ID no se puede cambiar
        with self.assertRaises(KeyError):
            repo.actualizar("Choferes", "CHF-099", {"Estado": "Activo"})
        repo.eliminar("Choferes", "CHF-001")
        self.assertIsNone(repo.leer_por_id("Choferes", "CHF-001"))
        with self.assertRaises(KeyError):
            repo.eliminar("Choferes", "CHF-001")

    def test_actualizar_varios_agrupa_cambios_iguales_en_una_llamada(self):
        for _ in range(3):
            repo.insertar("Viajes", {"Fecha": "2026-08-10", "Estado": "Pendiente"})
        self.falso.llamadas.clear()
        n = repo.actualizar_varios(
            "Viajes",
            {"VIA-001": {"Precio": 1500}, "VIA-002": {"Precio": 1500}, "VIA-003": {"Precio": 2000, "CodigoRuta": "X"}},
        )
        self.assertEqual(n, 3)
        self.assertEqual(sum(1 for m, *_ in self.falso.llamadas if m == "PATCH"), 2)  # 2 valores distintos, 2 llamadas
        self.assertEqual([f["Precio"] for f in repo.leer("Viajes")], [1500, 1500, 2000])
        self.assertEqual(repo.actualizar_varios("Viajes", {}), 0)

    def test_actualizar_e_insertar_revierte_si_falla_la_insercion(self):
        repo.insertar("Seguros", {"ID_Camion": "CAM-001", "TipoSeguro": "Auto", "Estado": "Activo"})
        with patch.object(repo, "insertar", side_effect=sb.SupabaseError("caído")):
            with self.assertRaises(sb.SupabaseError):
                repo.actualizar_e_insertar("Seguros", "SEG-001", {"Estado": "Renovado"}, {"Estado": "Activo"})
        self.assertEqual(repo.leer_por_id("Seguros", "SEG-001")["Estado"], "Activo")

    def test_mapa_display_e_importar_respaldo_no_disponible(self):
        repo.insertar("Camiones", {"Placa": "ABC123", "Marca": "M", "Estado": "Activo"})
        self.assertEqual(repo.mapa_display("Camiones"), {"CAM-001": "ABC123"})
        with self.assertRaises(ValueError):
            repo.importar_respaldo(b"x")

    def test_sin_sesion_no_hay_acceso_aunque_exista_la_llave_de_servicio(self):
        sb.token_actual.set("")
        with self.assertRaises(sb.SupabaseSinSesion):
            repo.leer("Camiones")  # ENV_SUPABASE trae la llave de servicio y aun así no se usa como respaldo implícito

    def test_la_llave_de_servicio_solo_se_usa_dentro_del_bloque_explicito(self):
        sb.token_actual.set("")
        with sb.con_llave_de_servicio():
            repo.leer("Camiones")
        llamada = self.falso.llamadas[-1][2]
        self.assertEqual(llamada["autorizacion"], "Bearer llave-servicio")
        with self.assertRaises(sb.SupabaseSinSesion):
            repo.leer("Camiones")
        with patch.dict(os.environ, {"SUPABASE_SERVICE_ROLE_KEY": ""}):
            with self.assertRaises(sb.SupabaseNoConfigurado):
                with sb.con_llave_de_servicio():
                    pass


class MemoriaPorPeticionTest(NubeBase):
    """Una tabla se lee una sola vez por petición, en paralelo con las demás, y se invalida al escribir."""

    def lecturas(self, tabla):
        return sum(1 for m, t, _ in self.falso.llamadas if m == "GET" and t == tabla)

    def setUp(self):
        super().setUp()
        repo.insertar("Camiones", {"Placa": "A1", "Marca": "M", "Estado": "Activo"})
        self.marca = repo.iniciar_memo()
        self.falso.llamadas.clear()

    def tearDown(self):
        repo.terminar_memo(self.marca)
        super().tearDown()

    def test_leer_repetido_va_una_sola_vez_a_la_base(self):
        for _ in range(5):
            repo.leer("Camiones")
            repo.leer_por_id("Camiones", "CAM-001")
            repo.mapa_display("Camiones")
        self.assertEqual(self.lecturas("camiones"), 1)

    def test_quien_llama_puede_modificar_sus_filas_sin_contaminar_a_los_demas(self):
        repo.leer("Camiones")[0]["Placa"] = "MODIFICADA"
        self.assertEqual(repo.leer("Camiones")[0]["Placa"], "A1")
        self.assertEqual(repo.leer_por_id("Camiones", "CAM-001")["Placa"], "A1")

    def test_escribir_invalida_solo_esa_tabla(self):
        repo.leer("Camiones")
        repo.leer("Choferes")
        self.falso.llamadas.clear()
        repo.insertar("Camiones", {"Placa": "B2", "Marca": "M", "Estado": "Activo"})
        self.assertEqual([f["Placa"] for f in repo.leer("Camiones")], ["A1", "B2"])  # ve su propia escritura
        repo.leer("Choferes")
        self.assertEqual(self.lecturas("choferes"), 0)  # la otra tabla sigue en memoria
        repo.actualizar("Camiones", "CAM-001", {"Placa": "A9"})
        self.assertEqual(repo.leer_por_id("Camiones", "CAM-001")["Placa"], "A9")
        repo.eliminar("Camiones", "CAM-002")
        self.assertEqual(len(repo.leer("Camiones")), 1)
        repo.actualizar_varios("Camiones", {"CAM-001": {"Placa": "Z1"}})
        self.assertEqual(repo.leer("Camiones")[0]["Placa"], "Z1")

    def test_precargar_pide_cada_tabla_una_vez_y_el_resto_sale_de_memoria(self):
        repo.precargar(["Camiones", "Choferes", "Viajes", "Camiones"])
        for tabla in ("camiones", "choferes", "viajes"):
            self.assertEqual(self.lecturas(tabla), 1)
        for hoja in ("Camiones", "Choferes", "Viajes"):
            repo.leer(hoja)
        self.assertEqual(len(self.falso.llamadas), 3)

    def test_los_hilos_de_la_precarga_usan_el_token_de_la_persona(self):
        sb.token_actual.set("token-de-prueba")
        repo.terminar_memo(self.marca)
        self.marca = repo.iniciar_memo()
        self.falso.llamadas.clear()
        repo.precargar(["Camiones", "Choferes"])
        self.assertTrue(all(d["autorizacion"] == "Bearer token-de-prueba" for _, _, d in self.falso.llamadas))

    def test_sin_memoria_activa_cada_lectura_va_a_la_base_y_precargar_no_hace_nada(self):
        repo.terminar_memo(self.marca)
        self.marca = repo._memo.set(None)
        repo.precargar(["Camiones", "Choferes"])
        self.assertEqual(len(self.falso.llamadas), 0)
        repo.leer("Camiones")
        repo.leer("Camiones")
        self.assertEqual(self.lecturas("camiones"), 2)


class ConfiguracionEnLaNubeTest(NubeBase):
    def test_guardar_y_cargar_pasa_por_la_tabla_configuracion(self):
        with patch.object(app_config, "EN_LA_NUBE", True):
            app_config._CACHE_CONFIG.update(valor=None, hasta=0.0)
            self.assertEqual(app_config.load_config()["nombre_app"], "BITACORA")  # valores por defecto
            app_config.save_config({"nombre_app": "Prisilla", "rutas_configuradas": [{"salida": "EMP-001"}]})
            app_config.save_config({"empresas_trabajo": ["Maersk"]})  # fusiona, no pisa lo anterior
            cfg = app_config.load_config()
        self.assertEqual(cfg["nombre_app"], "Prisilla")
        self.assertEqual(cfg["rutas_configuradas"], [{"salida": "EMP-001"}])
        self.assertEqual(cfg["empresas_trabajo"], ["Maersk"])
        self.assertEqual(len(self.falso.tablas["configuracion"]), 1)

    def test_la_configuracion_se_cachea_unos_segundos(self):
        with patch.object(app_config, "EN_LA_NUBE", True):
            app_config._CACHE_CONFIG.update(valor=None, hasta=0.0)
            app_config.load_config()
            self.falso.llamadas.clear()
            for _ in range(5):
                app_config.load_config()
        self.assertEqual(self.falso.llamadas, [])

    def test_gemini_no_se_guarda_desde_la_app_en_la_nube(self):
        with patch.object(app_config, "EN_LA_NUBE", True):
            with self.assertRaises(RuntimeError):
                app_config.save_gemini_settings(api_key="x" * 20, model="m", enabled=True)


class PropuestasDeIaEnLaNubeTest(NubeBase):
    def setUp(self):
        super().setUp()
        self.almacen = acciones_ia._AlmacenNube()

    def _propuesta(self, **extra):
        return {"titulo": "T", "lote": "L1", "orden": 0, "expira": time.time() + 600, "datos": {"x": 1}, **extra}

    def test_sobrevive_entre_peticiones_y_sirve_una_sola_vez(self):
        self.almacen.guardar("tok", self._propuesta())
        # «otra instancia» con su propia memoria: lee de la base
        otra = acciones_ia._AlmacenNube()
        self.assertEqual(otra.del_lote("L1")[0][0], "tok")
        self.assertEqual(otra.sacar("tok")["datos"], {"x": 1})
        self.assertIsNone(self.almacen.sacar("tok"))

    def test_las_vencidas_no_se_sirven_y_el_lote_conserva_el_orden(self):
        self.almacen.guardar("a", self._propuesta(orden=1))
        self.almacen.guardar("b", self._propuesta(orden=0))
        self.almacen.guardar("vieja", self._propuesta(expira=time.time() - 5))
        self.assertEqual([t for t, _ in self.almacen.del_lote("L1")], ["b", "a"])
        self.assertIsNone(self.almacen.sacar("vieja"))


class InicioDeSesionTest(NubeBase, LibroTemporal):
    con_token = False

    """Hereda LibroTemporal para que las páginas protegidas tengan datos locales; la autenticación sí usa el Supabase falso."""

    def setUp(self):
        NubeBase.setUp(self)
        LibroTemporal.setUp(self)
        self.auth = patch.object(auth, "auth_activa", return_value=True)
        self.auth.start()
        auth._cache.clear()
        self.cliente = TestClient(app, follow_redirects=False)

    def tearDown(self):
        self.auth.stop()
        LibroTemporal.tearDown(self)
        NubeBase.tearDown(self)

    def entrar(self, correo="ana@correo.com", clave="clave-buena"):
        return self.cliente.post("/login", data={"correo": correo, "clave": clave, "siguiente": "/viajes"})

    def test_sin_sesion_todo_redirige_al_login_menos_login_static_y_salud(self):
        r = self.cliente.get("/viajes?enviada=no")
        self.assertEqual(r.status_code, 303)
        self.assertEqual(r.headers["location"], "/login?siguiente=%2Fviajes%3Fenviada%3Dno")
        self.assertEqual(self.cliente.post("/viajes", data={}).headers["location"], "/login")
        self.assertEqual(self.cliente.get("/login").status_code, 200)
        self.assertEqual(self.cliente.get("/salud").json(), {"ok": True})
        self.assertEqual(self.cliente.get("/static/app.css").status_code, 200)
        self.assertEqual(self.cliente.get("/rutas").status_code, 303)

    def test_peticiones_htmx_sin_sesion_reciben_hx_redirect(self):
        r = self.cliente.get("/viajes", headers={"HX-Request": "true"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.headers["HX-Redirect"], "/login?siguiente=%2Fviajes")

    def test_sin_variables_de_entorno_el_login_explica_que_falta_configurar(self):
        with patch.dict(os.environ, {"SUPABASE_URL": "", "SUPABASE_ANON_KEY": "", "SUPABASE_PUBLISHABLE_KEY": ""}):
            r = self.entrar()
        self.assertEqual(r.status_code, 401)
        self.assertIn("SUPABASE_URL y SUPABASE_ANON_KEY", r.text)
        self.assertNotIn(auth.COOKIE_ACCESO, r.headers.get("set-cookie", ""))

    def test_credenciales_incorrectas_no_dan_sesion_ni_revelan_detalles(self):
        r = self.entrar(clave="mala")
        self.assertEqual(r.status_code, 401)
        self.assertIn("Correo o contraseña incorrectos.", r.text)
        self.assertNotIn(auth.COOKIE_ACCESO, r.headers.get("set-cookie", ""))

    def test_login_correcto_guarda_cookies_httponly_y_abre_el_sitio(self):
        r = self.entrar()
        self.assertEqual(r.status_code, 303)
        self.assertEqual(r.headers["location"], "/viajes")
        cookies = r.headers.get_list("set-cookie")
        self.assertEqual(len(cookies), 2)
        self.assertTrue(all("HttpOnly" in c and "samesite=lax" in c.lower() for c in cookies))
        pagina = self.cliente.get("/viajes")
        self.assertEqual(pagina.status_code, 200)
        self.assertIn("Ana", pagina.text)
        self.assertIn("Operadora", pagina.text)
        self.assertIn("Cerrar sesión", pagina.text)

    def test_marca_secure_cuando_la_peticion_llego_por_https(self):
        r = self.cliente.post(
            "/login", data={"correo": "ana@correo.com", "clave": "clave-buena"}, headers={"x-forwarded-proto": "https"}
        )
        self.assertTrue(all("Secure" in c for c in r.headers.get_list("set-cookie")))

    def test_token_vencido_se_renueva_con_el_refresh_y_se_reescriben_las_cookies(self):
        self.entrar()
        refresh = self.cliente.cookies.get(auth.COOKIE_RENOVAR)
        self.falso.tokens_validos.clear()  # el access token expiró
        auth._cache.clear()
        r = self.cliente.get("/viajes")
        self.assertEqual(r.status_code, 200)
        self.assertIn(auth.COOKIE_ACCESO, r.headers.get("set-cookie", ""))
        self.assertNotEqual(self.cliente.cookies.get(auth.COOKIE_RENOVAR), refresh)

    def test_salir_revoca_el_token_y_borra_las_cookies(self):
        self.entrar()
        acceso = self.cliente.cookies.get(auth.COOKIE_ACCESO)
        r = self.cliente.post("/salir")
        self.assertEqual(r.headers["location"], "/login")
        self.assertNotIn(acceso, self.falso.tokens_validos)
        self.assertEqual(self.cliente.get("/viajes").status_code, 303)

    def test_siguiente_no_permite_redirigir_a_otros_sitios(self):
        for malo in ("https://evil.com", "//evil.com", "javascript:alert(1)"):
            r = self.cliente.post("/login", data={"correo": "ana@correo.com", "clave": "clave-buena", "siguiente": malo})
            self.assertEqual(r.headers["location"], "/", malo)
        self.assertIn('value="/"', self.cliente.get("/login?siguiente=//evil.com").text)

    def test_tener_cuenta_no_basta_hace_falta_un_perfil_activo(self):
        r = self.entrar(correo="sinperfil@correo.com")
        self.assertEqual(r.status_code, 401)
        self.assertIn("todavía no tiene un perfil activo", r.text)
        self.assertNotIn(auth.COOKIE_ACCESO, r.headers.get("set-cookie", ""))
        # Un perfil desactivado pierde el acceso aunque la cuenta siga existiendo.
        self.falso.tablas["perfiles"][0]["activo"] = False
        self.assertEqual(self.entrar().status_code, 401)

    def test_desactivar_un_perfil_corta_el_acceso_de_una_sesion_ya_abierta(self):
        self.entrar()
        self.assertEqual(self.cliente.get("/viajes").status_code, 200)
        self.falso.tablas["perfiles"][0]["activo"] = False
        auth.invalidar_cache()
        self.assertEqual(self.cliente.get("/viajes").status_code, 303)

    def test_las_consultas_a_la_base_viajan_con_el_token_de_la_persona_y_la_llave_publica(self):
        self.entrar("luis@correo.com")
        acceso = self.cliente.cookies.get(auth.COOKIE_ACCESO)
        self.falso.llamadas.clear()
        with patch("app.routers.usuarios.EN_LA_NUBE", True), patch.dict(os.environ, {"SUPABASE_SERVICE_ROLE_KEY": ""}):
            r = self.cliente.get("/usuarios")
        self.assertEqual(r.status_code, 200)
        consultas = [d for m, t, d in self.falso.llamadas if t == "perfiles"]
        self.assertTrue(consultas)
        self.assertTrue(all(d["autorizacion"] == f"Bearer {acceso}" and d["apikey"] == "llave-anonima" for d in consultas))

    def test_el_contexto_de_la_peticion_no_se_filtra_a_otra_persona(self):
        self.entrar("luis@correo.com")
        with patch.dict(os.environ, {"SUPABASE_SERVICE_ROLE_KEY": ""}):
            self.assertEqual(sb.token_actual.get(), "")
            with self.assertRaises(sb.SupabaseSinSesion):
                sb.rest("GET", "viajes")  # sin sesión y sin llave de servicio: no hay forma de consultar

    def test_usuarios_solo_para_administradores(self):
        with patch("app.routers.usuarios.EN_LA_NUBE", True):
            self.entrar("ana@correo.com")  # operadora
            self.assertEqual(self.cliente.get("/usuarios").status_code, 403)
            self.assertNotIn('href="/usuarios"', self.cliente.get("/viajes").text)
            self.assertEqual(self.cliente.post("/usuarios", data={"correo": "x@y.com", "nombre": "X", "rol": "admin"}).status_code, 403)
            self.cliente.post("/salir")
            self.entrar("luis@correo.com")  # administrador
            pagina = self.cliente.get("/usuarios")
            self.assertEqual(pagina.status_code, 200)
            self.assertIn("Dar acceso a una persona nueva", pagina.text)
            self.assertIn('href="/usuarios"', self.cliente.get("/viajes").text)

    def test_admin_crea_y_edita_perfiles_con_las_reglas_de_seguridad(self):
        with patch("app.routers.usuarios.EN_LA_NUBE", True):
            self.entrar("luis@correo.com")
            creado = self.cliente.post("/usuarios", data={"correo": "  Nueva@Correo.com ", "nombre": "Nueva", "rol": "operadora"})
            self.assertEqual(creado.status_code, 303)
            self.assertIn("nueva@correo.com", [p["correo"] for p in self.falso.tablas["perfiles"]])  # siempre en minúscula
            repetido = self.cliente.post("/usuarios", data={"correo": "nueva@correo.com", "nombre": "N", "rol": "operadora"})
            self.assertEqual(repetido.status_code, 422)
            self.assertIn("Ya existe un perfil", repetido.text)
            self.assertEqual(self.cliente.post("/usuarios", data={"correo": "malo", "nombre": "", "rol": "dios"}).status_code, 422)
            ok = self.cliente.post("/usuarios/actualizar", data={"correo": "nueva@correo.com", "nombre": "Nueva P.", "rol": "admin", "activo": "1"})
            self.assertEqual(ok.status_code, 303)
            # Nadie se quita su propio acceso ni deja la app sin administradores.
            propio = self.cliente.post("/usuarios/actualizar", data={"correo": "luis@correo.com", "nombre": "Luis", "rol": "operadora", "activo": "1"})
            self.assertEqual(propio.status_code, 422)
            propio = self.cliente.post("/usuarios/actualizar", data={"correo": "luis@correo.com", "nombre": "Luis", "rol": "admin"})
            self.assertEqual(propio.status_code, 422)
            self.assertIn("No puede quitarse a sí mismo", propio.text)

    def test_no_se_puede_dejar_sin_administradores(self):
        from app.services import perfiles

        sb.token_actual.set("token-de-prueba")
        errores = perfiles.actualizar("luis@correo.com", "Luis", "operadora", True, quien="ana@correo.com")
        self.assertEqual(errores, ["Debe quedar al menos un administrador activo."])
        self.assertEqual(perfiles.actualizar("nadie@x.com", "N", "admin", True, quien="luis@correo.com"), ["Ese perfil no existe."])

    def test_usuarios_no_existe_fuera_de_la_nube(self):
        self.entrar("luis@correo.com")
        self.assertEqual(self.cliente.get("/usuarios").status_code, 404)

    def test_sin_autenticacion_local_el_login_redirige_y_nada_se_exige(self):
        self.auth.stop()
        try:
            self.assertEqual(self.cliente.get("/viajes").status_code, 200)
            self.assertEqual(self.cliente.get("/login").headers["location"], "/")
        finally:
            self.auth.start()

    def test_origen_de_otro_sitio_se_rechaza_pero_el_propio_se_acepta(self):
        self.entrar()
        malo = self.cliente.post("/salir", headers={"origin": "https://evil.com"})
        self.assertEqual(malo.status_code, 403)
        bueno = self.cliente.post("/salir", headers={"origin": "http://testserver"})
        self.assertEqual(bueno.status_code, 303)
        detras_de_proxy = self.cliente.post(
            "/salir", headers={"origin": "https://bitacora.vercel.app", "x-forwarded-host": "bitacora.vercel.app"}
        )
        self.assertEqual(detras_de_proxy.status_code, 303)


class ContrasenaTest(NubeBase, LibroTemporal):
    """Cambio de contraseña desde Mi cuenta y recuperación por correo."""

    con_token = False

    def setUp(self):
        NubeBase.setUp(self)
        LibroTemporal.setUp(self)
        self.auth = patch.object(auth, "auth_activa", return_value=True)
        self.auth.start()
        auth._cache.clear()
        self.cliente = TestClient(app, follow_redirects=False)

    def tearDown(self):
        self.auth.stop()
        LibroTemporal.tearDown(self)
        NubeBase.tearDown(self)

    def entrar(self, correo="ana@correo.com", clave="clave-buena"):
        return self.cliente.post("/login", data={"correo": correo, "clave": clave})

    def cambiar(self, actual="clave-buena", nueva="NuevaClave2026", confirmacion=None):
        return self.cliente.post(
            "/cuenta/clave", data={"actual": actual, "nueva": nueva, "confirmacion": nueva if confirmacion is None else confirmacion}
        )

    # --- Mi cuenta ---
    def test_mi_cuenta_muestra_los_datos_y_exige_sesion(self):
        self.assertEqual(self.cliente.get("/cuenta").status_code, 303)
        self.entrar()
        pagina = self.cliente.get("/cuenta")
        self.assertEqual(pagina.status_code, 200)
        for texto in ("Ana", "ana@correo.com", "Operadora", "Cambiar contraseña"):
            self.assertIn(texto, pagina.text)
        self.assertIn('href="/cuenta"', self.cliente.get("/viajes").text)  # el nombre del menú lleva a Mi cuenta

    def test_cambio_correcto_y_la_nueva_contrasena_es_la_que_vale(self):
        self.entrar()
        r = self.cambiar()
        self.assertEqual(r.status_code, 303)
        self.assertEqual(r.headers["location"], "/cuenta?ok=clave")
        self.assertIn("Contraseña cambiada correctamente", self.cliente.get("/cuenta?ok=clave").text)
        self.cliente.post("/salir")
        self.assertEqual(self.entrar(clave="clave-buena").status_code, 401)  # la vieja ya no sirve
        self.assertEqual(self.entrar(clave="NuevaClave2026").status_code, 303)

    def test_pide_la_contrasena_actual_y_la_verifica(self):
        self.entrar()
        r = self.cambiar(actual="otra-clave")
        self.assertEqual(r.status_code, 422)
        self.assertIn("La contraseña actual no es correcta.", r.text)
        self.assertEqual(self.falso.cambios_de_clave, [])

    def test_reglas_de_la_contrasena_nueva(self):
        self.entrar()
        casos = {
            "corta1": "al menos 10 caracteres",
            "soloLetrasLargas": "Combine letras y números",
            "12345678901": "Combine letras y números",
            "clave-buena": "distinta de la actual",
        }
        for nueva, mensaje in casos.items():
            r = self.cambiar(nueva=nueva)
            self.assertEqual(r.status_code, 422, nueva)
            self.assertIn(mensaje, r.text)
        self.assertIn("no coincide", self.cambiar(nueva="NuevaClave2026", confirmacion="Otra2026Clave").text)
        self.assertIn("débil", self.cambiar(nueva="Password12345").text)  # rechazada por Supabase
        self.assertEqual(self.falso.cambios_de_clave, [])

    def test_las_contrasenas_no_se_guardan_en_la_base_ni_viajan_en_la_url(self):
        self.entrar()
        r = self.cambiar()
        self.assertNotIn("NuevaClave2026", r.headers["location"])
        self.assertTrue(all("NuevaClave2026" not in str(d) for _, _, d in self.falso.llamadas))

    # --- Olvidé mi contraseña ---
    def test_olvide_responde_igual_exista_o_no_la_cuenta(self):
        existe = self.cliente.post("/olvide", data={"correo": "ana@correo.com"})
        no_existe = self.cliente.post("/olvide", data={"correo": "nadie@correo.com"})
        self.assertEqual(existe.status_code, no_existe.status_code)
        self.assertEqual(existe.text, no_existe.text)
        self.assertIn("Si ese correo tiene una cuenta", existe.text)
        self.assertEqual([r["correo"] for r in self.falso.recuperaciones], ["ana@correo.com", "nadie@correo.com"])

    def test_el_enlace_de_recuperacion_apunta_a_la_url_publica(self):
        with patch.dict(os.environ, {"APP_URL": "https://prisilla.vercel.app/"}):
            self.cliente.post("/olvide", data={"correo": "ana@correo.com"})
        self.assertEqual(self.falso.recuperaciones[-1]["redirect_to"], "https://prisilla.vercel.app/restablecer")
        with patch.dict(os.environ, {"APP_URL": ""}):
            self.cliente.post("/olvide", data={"correo": "ana@correo.com"}, headers={"x-forwarded-proto": "https", "x-forwarded-host": "mi.dominio.com"})
        self.assertEqual(self.falso.recuperaciones[-1]["redirect_to"], "https://mi.dominio.com/restablecer")

    def test_olvide_no_pide_nada_si_el_correo_es_basura(self):
        self.cliente.post("/olvide", data={"correo": "sin-arroba"})
        self.assertEqual(self.falso.recuperaciones, [])

    def test_pantallas_de_recuperacion_son_publicas(self):
        for ruta in ("/olvide", "/restablecer", "/login"):
            self.assertEqual(self.cliente.get(ruta).status_code, 200, ruta)
        self.assertIn("¿Olvidó su contraseña?", self.cliente.get("/login").text)

    # --- Restablecer con el token del correo ---
    def test_restablecer_con_el_token_del_enlace(self):
        token = self.falso._emitir("luis@correo.com").json()["access_token"]
        r = self.cliente.post("/restablecer", data={"token": token, "nueva": "Recuperada2026", "confirmacion": "Recuperada2026"})
        self.assertEqual(r.status_code, 303)
        self.assertEqual(r.headers["location"], "/login?ok=clave")
        self.assertIn("Contraseña cambiada", self.cliente.get("/login?ok=clave").text)
        self.assertEqual(self.entrar("luis@correo.com", "Recuperada2026").status_code, 303)

    def test_restablecer_rechaza_token_invalido_o_clave_floja(self):
        r = self.cliente.post("/restablecer", data={"token": "falso", "nueva": "Recuperada2026", "confirmacion": "Recuperada2026"})
        self.assertEqual(r.status_code, 422)
        self.assertIn("ya no son válidos", r.text)
        vacio = self.cliente.post("/restablecer", data={"nueva": "Recuperada2026", "confirmacion": "Recuperada2026"})
        self.assertIn("El enlace no es válido", vacio.text)
        token = self.falso._emitir("luis@correo.com").json()["access_token"]
        corta = self.cliente.post("/restablecer", data={"token": token, "nueva": "corta", "confirmacion": "corta"})
        self.assertEqual(corta.status_code, 422)
        self.assertEqual(self.falso.cambios_de_clave, [])

    def test_la_pagina_de_restablecer_lee_el_token_del_fragmento_y_lo_borra_de_la_url(self):
        html = self.cliente.get("/restablecer").text
        self.assertIn("location.hash", html)
        self.assertIn("history.replaceState", html)
        self.assertIn('name="token"', html)


class CelularTest(LibroTemporal):
    """La interfaz funciona en pantallas chicas: menú de cajón, tarjetas, instalable en la pantalla de inicio."""

    def test_menu_de_cajon_y_barra_superior(self):
        html = self.cliente.get("/").text
        self.assertIn("viewport-fit=cover", html)
        self.assertIn('onclick="abrirMenu()"', html)
        self.assertIn('id="velo-menu"', html)
        self.assertIn("-translate-x-full", html)  # cerrado en celular
        self.assertIn("lg:translate-x-0", html)  # siempre visible en escritorio
        self.assertIn("function cerrarMenu", html)

    def test_estaticos_con_cache_larga_si_llevan_version(self):
        versionado = self.cliente.get("/static/app.css?v=123")
        self.assertIn("immutable", versionado.headers["cache-control"])
        self.assertIn("max-age=31536000", versionado.headers["cache-control"])
        self.assertEqual(self.cliente.get("/static/manifest.webmanifest").headers["cache-control"], "public, max-age=3600")

    def test_se_puede_instalar_como_app(self):
        html = self.cliente.get("/").text
        self.assertIn('rel="manifest"', html)
        self.assertIn('rel="apple-touch-icon"', html)
        self.assertIn('name="theme-color"', html)
        manifiesto = self.cliente.get("/static/manifest.webmanifest").json()
        self.assertEqual((manifiesto["display"], manifiesto["start_url"]), ("standalone", "/"))
        for icono in manifiesto["icons"]:
            self.assertEqual(self.cliente.get(icono["src"]).status_code, 200)
        self.assertEqual(self.cliente.get("/static/apple-touch-icon.png").status_code, 200)

    def test_viajes_muestra_tarjetas_en_celular_y_tabla_en_pantalla_grande(self):
        a, b, cam, cho = self.estacion("Alfa"), self.estacion("Beta"), self.camion(), self.chofer()
        self.ruta(a, b, "10", "85000")
        self.viaje("2026-08-10", a, b, cam, cho, Contenedor="MSKU123")
        html = self.cliente.get("/viajes").text
        self.assertIn('class="space-y-3 md:hidden"', html)
        self.assertIn("hidden overflow-x-auto", html)  # la tabla queda oculta en celular
        self.assertIn("MSKU123", html)
        self.assertIn("Filtros y acciones", html)

    def test_los_filtros_activos_dejan_el_panel_abierto_en_celular(self):
        self.assertIn('id="filtros-cuerpo" class="hidden', self.cliente.get("/viajes").text)
        self.assertNotIn('id="filtros-cuerpo" class="hidden', self.cliente.get("/viajes?enviada=no").text)

    def test_formularios_con_teclado_correcto_para_celular(self):
        pagina = self.cliente.get("/login")  # con auth apagada redirige: probamos la plantilla de acceso directamente
        from app.main import app as aplicacion

        html = aplicacion.state.templates.get_template("login.html").render(
            request=None, siguiente="/", error="", aviso="", configuracion_general=lambda: {"nombre_app": "B", "nombre_empresa": "T"}, static_version="1"
        )
        self.assertIn('inputmode="email"', html)
        self.assertIn('autocapitalize="none"', html)
        self.assertIn('autocomplete="current-password"', html)


if __name__ == "__main__":
    unittest.main()
