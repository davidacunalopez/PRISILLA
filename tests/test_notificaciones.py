"""Correos automáticos: aviso diario, resumen semanal, endpoints cron protegidos y ajustes en Configuración."""

from __future__ import annotations

import os
import smtplib
import unittest
from datetime import date, timedelta
from unittest.mock import MagicMock, patch

from fastapi.testclient import TestClient

from app import config as app_config
from app.db import excel_repo
from app.db import supabase_client as sb
from app.main import app
from app.services import auth, notificaciones
from helpers import ENV_SUPABASE, LibroTemporal, instalar_supabase_falso, quitar_supabase_falso

SMTP = {"SMTP_USER": "envia@gmail.com", "SMTP_PASSWORD": "contrasena-de-app", "SMTP_HOST": "", "SMTP_PORT": "",
        "ALERT_EMAIL_TO": "", "ALERT_EMAIL_FROM": "", "CRON_SECRET": "secreto-largo"}


def en_dias(n: int) -> str:
    return (date.today() + timedelta(days=n)).isoformat()


class CorreosBase(LibroTemporal):
    def setUp(self):
        super().setUp()
        self.env = patch.dict(os.environ, SMTP)
        self.env.start()
        self.smtp = MagicMock()
        self.smtp.return_value.__enter__.return_value = self.smtp.return_value
        self.parche_smtp = patch.object(smtplib, "SMTP", self.smtp)
        self.parche_smtp.start()
        app_config.save_config({"correos_alerta": ["dueno@correo.com", "contadora@correo.com"]})
        self.camion_id = self.camion("CL-77")

    def tearDown(self):
        self.parche_smtp.stop()
        self.env.stop()
        super().tearDown()

    def poliza(self, dias: int, estado: str = "Activo", tipo: str = "Auto"):
        return excel_repo.insertar("Seguros", {
            "ID_Camion": self.camion_id, "TipoSeguro": tipo, "Aseguradora": "INS", "Periodicidad": "Mensual",
            "FechaInicio": en_dias(dias - 30), "FechaFin": en_dias(dias), "Estado": estado,
        })

    def enviado(self):
        """(asunto, destinatarios, texto, html) del último correo."""
        msg = self.smtp.return_value.send_message.call_args.args[0]
        return msg["Subject"], msg["To"], msg.get_body(("plain",)).get_content(), msg.get_body(("html",)).get_content()


class AvisoDiarioTest(CorreosBase):
    def test_envia_solo_polizas_rojas_o_vencidas_a_los_correos_configurados(self):
        self.poliza(3)
        self.poliza(-2, tipo="Carga")
        self.poliza(20, tipo="Riesgos Laborales")  # amarilla: no entra en el aviso diario
        self.poliza(-5, estado="Renovado")  # no activa: se ignora
        r = notificaciones.aviso_diario()
        self.assertTrue(r["ok"])
        self.assertEqual(r["enviados"], 2)
        asunto, para, texto, html = self.enviado()
        self.assertIn("2 pólizas por vencer o vencidas", asunto)
        self.assertEqual(para, "dueno@correo.com, contadora@correo.com")
        self.assertIn("CL-77", texto)
        self.assertIn("Carga", html)
        self.assertNotIn("Riesgos Laborales", html)
        self.assertIn("1 ya vencida", texto)
        self.smtp.return_value.starttls.assert_called_once()
        self.smtp.return_value.login.assert_called_once_with("envia@gmail.com", "contrasena-de-app")
        self.smtp.assert_called_once_with("smtp.gmail.com", 587, timeout=20)  # Gmail por defecto

    def test_sin_polizas_rojas_no_envia_nada(self):
        self.poliza(25)
        r = notificaciones.aviso_diario()
        self.assertEqual((r["ok"], r["enviados"]), (True, 0))
        self.smtp.return_value.send_message.assert_not_called()

    def test_se_puede_desactivar(self):
        self.poliza(1)
        app_config.save_config({"alerta_diaria": False})
        self.assertIn("desactivado", notificaciones.aviso_diario()["mensaje"])
        self.smtp.return_value.send_message.assert_not_called()

    def test_texto_de_la_base_se_escapa_en_el_html(self):
        self.poliza(1)
        excel_repo.actualizar("Seguros", "SEG-001", {"Aseguradora": "<script>alert(1)</script>"})
        notificaciones.aviso_diario()
        self.assertNotIn("<script>", self.enviado()[3])


class ResumenSemanalTest(CorreosBase):
    def test_incluye_polizas_pendientes_y_cierre_de_la_semana_anterior(self):
        a, b, cho = self.estacion("Alfa"), self.estacion("Beta"), self.chofer()
        self.ruta(a, b, "10", "85000")
        pasado = (date.today() - timedelta(days=date.today().weekday() + 5)).isoformat()  # viernes de la semana anterior
        self.viaje(pasado, a, b, self.camion_id, cho)
        self.viaje(en_dias(0), a, b, self.camion_id, cho)
        excel_repo.insertar("Gasolina", {"Fecha": pasado, "TipoCombustible": "Diesel", "CantidadComprada": 10, "MontoTotal": 6500, "Moneda": "CRC"})
        self.poliza(5)
        self.poliza(22, tipo="Carga")
        self.poliza(90, tipo="Riesgos Laborales")
        r = notificaciones.resumen_semanal()
        self.assertTrue(r["ok"])
        asunto, para, texto, html = self.enviado()
        self.assertIn("resumen semanal", asunto)
        self.assertIn("2 pólizas vencen en 28 días o menos", texto)
        self.assertNotIn("Riesgos Laborales", texto)
        self.assertIn("2 viajes sin enviar a la contadora", texto)
        self.assertIn("170.000,00", texto)  # 2 × ₡85.000
        self.assertIn("1 viaje registrado", texto)
        self.assertIn("6.500,00 en gasolina", texto)
        self.assertIn("Semana anterior", html)

    def test_siempre_envia_aunque_todo_este_al_dia(self):
        r = notificaciones.resumen_semanal()
        self.assertTrue(r["ok"] and r["enviados"] == 2)
        self.assertIn("Ninguna póliza vence", self.enviado()[2])
        self.assertIn("No hay viajes pendientes", self.enviado()[2])

    def test_se_puede_desactivar(self):
        app_config.save_config({"resumen_semanal": False})
        self.assertEqual(notificaciones.resumen_semanal()["enviados"], 0)
        self.smtp.return_value.send_message.assert_not_called()


class EnvioTest(CorreosBase):
    def test_sin_credenciales_o_destinatarios_explica_que_falta(self):
        with patch.dict(os.environ, {"SMTP_PASSWORD": ""}):
            self.assertIn("SMTP_PASSWORD", notificaciones.enviar_prueba()["mensaje"])
        app_config.save_config({"correos_alerta": []})
        self.assertIn("No hay correos de destino", notificaciones.enviar_prueba()["mensaje"])
        with patch.dict(os.environ, {"ALERT_EMAIL_TO": "respaldo@correo.com"}):
            self.assertEqual(notificaciones.destinatarios(), ["respaldo@correo.com"])  # variable de respaldo

    def test_google_rechaza_la_contrasena_y_la_red_cae_sin_romper(self):
        self.smtp.return_value.login.side_effect = smtplib.SMTPAuthenticationError(535, b"bad")
        self.assertIn("contraseña de aplicación", notificaciones.enviar_prueba()["mensaje"])
        self.smtp.return_value.login.side_effect = OSError("sin red")
        r = notificaciones.enviar_prueba()
        self.assertFalse(r["ok"])
        self.assertIn("sin red", r["mensaje"])

    def test_lista_y_validacion_de_correos(self):
        self.assertEqual(notificaciones.lista_de_correos("A@x.com, b@x.com;\n a@x.com \n"), ["a@x.com", "b@x.com"])
        self.assertEqual(notificaciones.errores_de_correos(["ok@x.com"]), [])
        self.assertTrue(notificaciones.errores_de_correos(["malo"]))
        self.assertTrue(notificaciones.errores_de_correos([f"u{i}@x.com" for i in range(11)]))


class CronTest(CorreosBase):
    def llamar(self, tarea="diaria", cabecera=None):
        headers = {"Authorization": cabecera} if cabecera else {}
        return self.cliente.get(f"/cron/{tarea}", headers=headers)

    def test_exige_el_secreto(self):
        self.assertEqual(self.llamar().status_code, 401)
        self.assertEqual(self.llamar(cabecera="Bearer otro").status_code, 401)
        self.assertEqual(self.llamar(cabecera="secreto-largo").status_code, 401)  # sin «Bearer»
        with patch.dict(os.environ, {"CRON_SECRET": ""}):
            self.assertEqual(self.llamar(cabecera="Bearer ").status_code, 503)  # sin secreto configurado el endpoint queda cerrado
        self.smtp.return_value.send_message.assert_not_called()

    def test_con_el_secreto_ejecuta_la_tarea(self):
        self.poliza(2)
        r = self.llamar("diaria", "Bearer secreto-largo")
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["enviados"], 2)
        self.assertEqual(self.llamar("semanal", "Bearer secreto-largo").status_code, 200)
        self.assertEqual(self.llamar("inexistente", "Bearer secreto-largo").status_code, 404)

    def test_un_fallo_de_envio_devuelve_error_para_verlo_en_los_logs_de_vercel(self):
        self.poliza(2)
        self.smtp.return_value.login.side_effect = OSError("caido")
        self.assertEqual(self.llamar("diaria", "Bearer secreto-largo").status_code, 502)

    def test_el_cron_no_exige_sesion_de_usuario_pero_el_resto_si(self):
        with patch.object(auth, "auth_activa", return_value=True):
            cliente = TestClient(app, follow_redirects=False)
            self.assertEqual(cliente.get("/cron/diaria").status_code, 401)  # pide el secreto, no redirige al login
            self.assertEqual(cliente.get("/viajes").status_code, 303)

    def test_el_json_de_vercel_programa_las_dos_tareas(self):
        import json
        from pathlib import Path

        config = json.loads((Path(__file__).resolve().parent.parent / "vercel.json").read_text(encoding="utf-8"))
        self.assertEqual({c["path"] for c in config["crons"]}, {"/cron/diaria", "/cron/semanal"})
        self.assertNotIn("rewrites", config)  # una reescritura hacia /api/index causó un bucle de login


class CronEnLaNubeTest(unittest.TestCase):
    """En la nube las tareas leen con la llave de servicio (no hay sesión), y solo ahí."""

    def setUp(self):
        self.env = patch.dict(os.environ, {**ENV_SUPABASE, **SMTP})
        self.env.start()
        self.falso = instalar_supabase_falso()
        self.nube = patch.object(notificaciones, "EN_LA_NUBE", True)
        self.nube.start()
        app_config._CACHE_CONFIG.update(valor=None, hasta=0.0)
        self.parche_config = patch.object(app_config, "EN_LA_NUBE", True)
        self.parche_config.start()

    def tearDown(self):
        self.parche_config.stop()
        self.nube.stop()
        quitar_supabase_falso()
        self.env.stop()

    def test_ejecutar_tarea_usa_la_llave_de_servicio_y_la_libera_despues(self):
        from app.db import supabase_repo as repo

        self.falso.tablas["seguros"] = [{"id_seguro": "SEG-001", "id_camion": "CAM-001", "tiposeguro": "Auto", "estado": "Activo",
                                         "fechafin": en_dias(2), "aseguradora": "INS", "periodicidad": "Mensual", "creado_en": "1"}]
        self.falso.tablas["camiones"] = [{"id_camion": "CAM-001", "placa": "CL-1", "creado_en": "1"}]
        self.falso.tablas["configuracion"] = [{"clave": "general", "valor": {"correos_alerta": ["dueno@correo.com"]}}]
        with patch.object(notificaciones, "resumen_alertas", wraps=notificaciones.resumen_alertas), \
                patch.object(notificaciones.excel_repo, "leer", repo.leer), patch("app.services.alertas.excel_repo.leer", repo.leer), \
                patch("app.services.alertas.excel_repo.mapa_display", repo.mapa_display), patch.object(smtplib, "SMTP") as smtp:
            smtp.return_value.__enter__.return_value = smtp.return_value
            resultado = notificaciones.ejecutar_tarea("diaria")
        self.assertEqual(resultado["enviados"], 1)
        self.assertTrue(self.falso.llamadas)
        self.assertTrue(all(d["autorizacion"] == "Bearer llave-servicio" for _, _, d in self.falso.llamadas))
        with self.assertRaises(sb.SupabaseSinSesion):
            sb.rest("GET", "seguros")  # fuera del bloque ya no hay llave de servicio

    def test_sin_llave_de_servicio_la_tarea_explica_que_falta(self):
        with patch.dict(os.environ, {"SUPABASE_SERVICE_ROLE_KEY": ""}):
            with self.assertRaises(sb.SupabaseNoConfigurado):
                notificaciones.ejecutar_tarea("diaria")


class AjustesDeCorreoTest(CorreosBase):
    def test_configuracion_guarda_destinatarios_y_activaciones(self):
        r = self.cliente.get("/configuracion")
        self.assertIn("Notificaciones por correo", r.text)
        self.assertIn("Cuenta de envío: envia@gmail.com", r.text)
        self.assertIn("Envíos programados activos", r.text)
        datos = {
            "nombre_app": "BITACORA", "moneda": "CRC", "backups_conservar": "10", "umbral_rojo_dias": "7", "umbral_amarillo_dias": "28",
            "marcas_camiones": "Hino", "empresas_trabajo": "", "correos_alerta": "Uno@x.com\nDos@x.com, uno@x.com", "resumen_semanal": "1",
        }
        ok = self.cliente.post("/configuracion", data=datos, follow_redirects=False)
        self.assertEqual(ok.status_code, 303)
        cfg = app_config.load_config()
        self.assertEqual(cfg["correos_alerta"], ["uno@x.com", "dos@x.com"])
        self.assertFalse(cfg["alerta_diaria"])  # casilla sin marcar
        self.assertTrue(cfg["resumen_semanal"])
        malo = self.cliente.post("/configuracion", data={**datos, "correos_alerta": "no-es-correo"})
        self.assertEqual(malo.status_code, 422)
        self.assertIn("no es un correo válido", malo.text)

    def test_correo_de_prueba(self):
        r = self.cliente.post("/configuracion/correo/probar", follow_redirects=False)
        self.assertEqual(r.status_code, 303)
        self.assertIn("correo de prueba", self.enviado()[0])
        self.smtp.return_value.login.side_effect = OSError("no hay red")
        self.assertEqual(self.cliente.post("/configuracion/correo/probar").status_code, 502)

    def test_solo_un_administrador_envia_la_prueba_cuando_hay_inicio_de_sesion(self):
        from app.services.auth import Perfil

        with patch.object(auth, "auth_activa", return_value=True), patch.object(auth, "resolver_sesion") as sesion:
            sesion.return_value = (auth.Sesion(correo="a@x.com", perfil=Perfil("a@x.com", "A", "operadora"), acceso="t"), False)
            cliente = TestClient(app, follow_redirects=False)
            cliente.cookies.set(auth.COOKIE_ACCESO, "t")
            self.assertEqual(cliente.post("/configuracion/correo/probar").status_code, 403)
            sesion.return_value = (auth.Sesion(correo="b@x.com", perfil=Perfil("b@x.com", "B", "admin"), acceso="t"), False)
            self.assertEqual(cliente.post("/configuracion/correo/probar").status_code, 303)


if __name__ == "__main__":
    unittest.main()
