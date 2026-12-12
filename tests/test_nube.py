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


if __name__ == "__main__":
    unittest.main()
