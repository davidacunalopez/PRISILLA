"""Mejoras de rutas y viajes: validaciones, menú Rutas, selector de ruta, filtros, resumen y vista previa del mensaje."""

from __future__ import annotations

import json
import re
import unittest
from unittest.mock import patch

from app import config as app_config
from app.db import excel_repo
from app.services.fechas import a_float
from app.services.rutas import vista_previa_ruta
from helpers import LibroTemporal


class NumerosTest(unittest.TestCase):
    def test_a_float_rechaza_infinito_y_nan(self):
        for malo in ("inf", "-inf", "nan", "Infinity", float("inf"), float("nan")):
            self.assertEqual(a_float(malo, -1), -1, malo)

    def test_a_float_entiende_ambos_formatos_con_dos_separadores(self):
        self.assertEqual(a_float("1.500,50"), 1500.5)
        self.assertEqual(a_float("1,500.50"), 1500.5)
        self.assertEqual(a_float("85000,5"), 85000.5)
        self.assertEqual(a_float("₡85 000"), 85000.0)


class RutasTest(LibroTemporal):
    def test_precios_invalidos_se_rechazan(self):
        a, b = self.estacion("Alfa"), self.estacion("Beta")
        for precio in ("inf", "nan", "0", "-5", "0.001", "abc", "", "2000000000"):
            r = self.ruta(a, b, "X", precio)
            self.assertEqual(r.status_code, 422, precio)
        self.assertEqual(app_config.load_config()["rutas_configuradas"], [])

    def test_no_se_guarda_una_ruta_con_estacion_archivada(self):
        a, vieja = self.estacion("Alfa"), self.estacion("Vieja", "Inactivo")
        r = self.ruta(a, vieja, "X", "1000")
        self.assertEqual(r.status_code, 422)
        self.assertIn("está archivada", r.text)

    def test_guardar_informa_cuantos_viajes_pendientes_se_actualizaron(self):
        a, b, cam, cho = self.estacion("Alfa"), self.estacion("Beta"), self.camion(), self.chofer()
        self.ruta(a, b, "10", "1000")
        for dia in ("2026-08-10", "2026-08-11"):
            self.assertEqual(self.viaje(dia, a, b, cam, cho).status_code, 303)
        destino = self.ruta(a, b, "10", "1500").headers["location"]
        self.assertIn("actualizados=2", destino)
        pagina = self.cliente.get(destino).text
        self.assertIn("Se actualizaron 2 viajes pendientes", pagina)
        self.assertEqual({v["Precio"] for v in excel_repo.leer("Viajes")}, {1500})

    def test_vista_previa_cuenta_pendientes_y_detecta_cambios(self):
        a, b, cam, cho = self.estacion("Alfa"), self.estacion("Beta"), self.camion(), self.chofer()
        self.ruta(a, b, "10", "1000")
        self.viaje("2026-08-10", a, b, cam, cho)
        self.viaje("2026-08-11", a, b, cam, cho)
        enviado = excel_repo.leer("Viajes")[0]["ID_Viaje"]
        excel_repo.actualizar("Viajes", enviado, {"Enviada": True, "Estado": "Enviado a contadora"})

        prev = vista_previa_ruta(a, b, "10", "1500", "CRC")
        self.assertTrue(prev["existe"])
        self.assertEqual((prev["pendientes"], prev["enviados"]), (1, 1))
        self.assertTrue(prev["cambia_precio"])
        self.assertFalse(prev["cambia_codigo"])
        self.assertFalse(vista_previa_ruta(a, b, "10", "1000", "CRC")["cambia_precio"])
        nueva = vista_previa_ruta(b, a, "10", "1000", "CRC")
        self.assertFalse(nueva["existe"])
        self.assertEqual(nueva["comparte_con"], ["Alfa → Beta"])  # compartir código es válido: solo se informa

        r = self.cliente.get("/rutas/vista-previa", params={"salida": a, "llegada": b, "codigo": "10", "precio": "1500"})
        self.assertEqual(r.status_code, 200)
        self.assertEqual(r.json()["pendientes"], 1)

    def test_menu_rutas_muestra_estado_y_conteo_de_viajes(self):
        a, b, c, cam, cho = self.estacion("Alfa"), self.estacion("Beta"), self.estacion("Gamma"), self.camion(), self.chofer()
        self.ruta(a, b, "10", "1000")
        self.ruta(a, c, "10", "2000")  # mismo código: válido
        self.viaje("2026-08-10", a, b, cam, cho)
        app_config.save_config(
            {"rutas_configuradas": app_config.load_config()["rutas_configuradas"]
             + [{"salida": b, "llegada": a, "codigo": "7", "precio": "", "moneda": "CRC"}]}
        )
        pagina = self.cliente.get("/rutas").text
        self.assertIn("Lista para usar", pagina)
        self.assertIn("Sin precio", pagina)
        self.assertIn("Comparte código", pagina)
        self.assertIn(f"/viajes?salida={a}&llegada={b}", pagina)
        self.assertIn('data-pendientes="1"', pagina)  # el aviso de borrado conoce los viajes pendientes
        self.assertEqual(self.cliente.get("/configuracion").status_code, 200)
        self.assertNotIn('id="form-ruta"', self.cliente.get("/configuracion").text)

    def test_ruta_vieja_de_configuracion_sigue_funcionando(self):
        a, b = self.estacion("Alfa"), self.estacion("Beta")
        r = self.cliente.post(
            "/configuracion/rutas",
            data={"ID_Salida": a, "ID_Llegada": b, "Codigo": "10", "Precio": "1000", "Moneda": "CRC"},
            follow_redirects=False,
        )
        self.assertEqual(r.status_code, 303)
        self.assertTrue(r.headers["location"].startswith("/rutas?"))

    def test_alta_rapida_devuelve_json_y_no_pisa_una_ruta_existente(self):
        a, b = self.estacion("Alfa"), self.estacion("Beta")
        datos = {"ID_Salida": a, "ID_Llegada": b, "Codigo": "APM", "Precio": "5000", "Moneda": "USD"}
        r = self.cliente.post("/rutas/rapida", data=datos)
        self.assertEqual(r.status_code, 200)
        cuerpo = r.json()
        self.assertTrue(cuerpo["ok"])
        self.assertEqual(cuerpo["ruta"]["codigo"], "APM")
        self.assertEqual(cuerpo["ruta"]["moneda"], "USD")
        repetida = self.cliente.post("/rutas/rapida", data={**datos, "Precio": "9999"})
        self.assertEqual(repetida.status_code, 422)
        self.assertEqual(app_config.load_config()["rutas_configuradas"][0]["precio"], 5000)
        # Código compartido por otra bodega: permitido y avisado.
        c = self.estacion("Gamma")
        compartida = self.cliente.post("/rutas/rapida", data={**datos, "ID_Llegada": c}).json()
        self.assertTrue(compartida["ok"] and compartida["codigo_compartido"])
        self.assertEqual(compartida["comparte_con"], ["Alfa → Beta"])
        malo = self.cliente.post("/rutas/rapida", data={**datos, "ID_Llegada": c, "Precio": "inf"})
        self.assertEqual(malo.status_code, 422)


class FormularioDeViajeTest(LibroTemporal):
    def _opciones(self, html: str) -> list[dict]:
        return json.loads(re.search(r"const rutasIniciales = (\[.*?\]);", html, re.S).group(1))

    def test_el_selector_ofrece_solo_rutas_listas(self):
        a, b, vieja = self.estacion("Alfa"), self.estacion("Beta"), self.estacion("Vieja")
        self.ruta(a, b, "10", "1000")
        app_config.save_config(
            {"rutas_configuradas": app_config.load_config()["rutas_configuradas"] + [
                {"salida": b, "llegada": a, "codigo": "7", "precio": "", "moneda": "CRC"},
                {"salida": vieja, "llegada": a, "codigo": "8", "precio": 500, "moneda": "CRC"},
            ]}
        )
        excel_repo.actualizar("Empresas", vieja, {"Estado": "Inactivo"})
        html = self.cliente.get("/viajes/nuevo").text
        self.assertEqual([o["codigo"] for o in self._opciones(html)], ["10"])
        self.assertIn("Créela aquí mismo", html)

    def test_viaje_enviado_congela_ruta_y_la_ruta_historica_sigue_editable(self):
        a, b, cam, cho = self.estacion("Alfa"), self.estacion("Beta"), self.camion(), self.chofer()
        self.ruta(a, b, "10", "1000")
        self.viaje("2026-08-10", a, b, cam, cho)
        v = excel_repo.leer("Viajes")[0]["ID_Viaje"]
        excel_repo.actualizar("Viajes", v, {"Enviada": True, "Estado": "Enviado a contadora"})
        self.cliente.post(f"/configuracion/rutas/{a}/{b}/eliminar")  # la ruta ya no existe
        html = self.cliente.get(f"/viajes/{v}/editar").text
        self.assertIn("ruta y precio quedan congelados", html)
        self.assertIn("disabled", re.search(r'<input id="ruta-buscar"[^>]*>', html).group(0))

    def test_guardar_sin_ruta_valida_sigue_fallando_en_servidor(self):
        a, b, cam, cho = self.estacion("Alfa"), self.estacion("Beta"), self.camion(), self.chofer()
        r = self.viaje("2026-08-10", a, b, cam, cho)  # el par no está registrado
        self.assertEqual(r.status_code, 422)
        self.assertIn("menú Rutas", r.text)


class FiltrosDeViajesTest(LibroTemporal):
    def setUp(self):
        super().setUp()
        self.a, self.b, self.c = self.estacion("Puerto Moín"), self.estacion("Planta Alajuela"), self.estacion("Caldera")
        self.cam, self.cho = self.camion(), self.chofer()
        for dest, cod, precio, mon in ((self.b, "51", "85000", "CRC"), (self.c, "5", "30000", "CRC")):
            self.ruta(self.a, dest, cod, precio, mon)
        self.ruta(self.b, self.a, "510", "900", "USD")
        # 2025-12-29 es semana ISO 1 de 2026; 2026-01-05 es semana 2; 2026-12-28 es semana 53/1 según el año.
        self.viaje("2025-12-29", self.a, self.b, self.cam, self.cho, Contenedor="MSKU-ÁÑO1", Chasis="CH1", GuiaTirManifiesto="G1")
        self.viaje("2026-01-02", self.a, self.c, self.cam, self.cho, Contenedor="TEMU2", Chasis="CH2", GuiaTirManifiesto="G2")
        self.viaje("2026-03-02", self.b, self.a, self.cam, self.cho, Contenedor="TEMU3", Chasis="CH3", GuiaTirManifiesto="G3")
        self.viaje("2026-03-09", self.a, self.b, self.cam, self.cho, Contenedor="TEMU4", Chasis="CH4", GuiaTirManifiesto="G4")

    def n(self, consulta: str) -> int:
        texto = self.cliente.get("/viajes" + consulta).text
        m = re.search(r"(\d+) viaje\(s\) en el filtro", texto)
        return int(m.group(1)) if m else 0

    def test_codigo_es_exacto(self):
        self.assertEqual(self.n("?codigo=5"), 1)  # antes devolvía también 51 y 510
        self.assertEqual(self.n("?codigo=51"), 2)
        self.assertEqual(self.n("?codigo=510"), 1)

    def test_buscador_unico_documentos_sin_tildes_y_codigo_exacto(self):
        self.assertEqual(self.n("?buscar=temu"), 3)
        self.assertEqual(self.n("?buscar=ano1"), 1)  # MSKU-ÁÑO1, sin importar tildes ni mayúsculas
        self.assertEqual(self.n("?buscar=g4"), 1)
        self.assertEqual(self.n("?buscar=5"), 1)  # código exacto "5", no 51 ni 510
        self.assertEqual(self.n("?buscar=51"), 2)

    def test_semana_y_anio(self):
        # Semana 1 existe en 2025-12-29 (ISO 2026-W01) y en 2026-01-02 (W01): ambas del año ISO 2026.
        self.assertEqual(self.n("?semana=1"), 2)
        self.assertEqual(self.n("?semana=1&anio=2026"), 2)
        self.assertEqual(self.n("?semana=1&anio=2025"), 0)
        self.viaje("2025-01-02", self.a, self.b, self.cam, self.cho)  # semana 1 de 2025
        pagina = self.cliente.get("/viajes?semana=1").text
        self.assertIn("incluye viajes de 2025 y 2026", pagina)
        self.assertNotIn("incluye viajes de", self.cliente.get("/viajes?semana=1&anio=2026").text)

    def test_filtros_invalidos_se_explican_en_lugar_de_dar_cero_en_silencio(self):
        pagina = self.cliente.get("/viajes?desde=2026-03-01&hasta=2026-01-01").text
        self.assertIn("es posterior a «Hasta»", pagina)
        self.assertEqual(self.n("?precio=abc"), 4)  # se ignora y se avisa
        self.assertIn("no es un número válido", self.cliente.get("/viajes?precio=abc").text)
        self.assertEqual(self.n("?desde=hola"), 4)
        self.assertIn("no es válida", self.cliente.get("/viajes?desde=hola").text)

    def test_estaciones_archivadas_siguen_apareciendo_en_los_filtros(self):
        excel_repo.actualizar("Empresas", self.c, {"Estado": "Inactivo"})
        pagina = self.cliente.get("/viajes").text
        self.assertIn("Caldera (archivada)", pagina)
        self.assertEqual(self.n(f"?llegada={self.c}"), 1)

    def test_resumen_con_totales_por_moneda_y_pendientes(self):
        v = excel_repo.leer("Viajes")[0]["ID_Viaje"]
        excel_repo.actualizar("Viajes", v, {"Enviada": True, "Estado": "Enviado a contadora"})
        pagina = self.cliente.get("/viajes").text
        self.assertIn("4 viaje(s) en el filtro actual", pagina)
        self.assertIn("3 pendientes", pagina)
        self.assertIn("1 enviados", pagina)
        self.assertIn("CRC", pagina)
        self.assertIn("USD", pagina)
        self.assertIn("₡85.000,00", pagina)

    def test_atajos_conservan_los_otros_filtros(self):
        pagina = self.cliente.get("/viajes?enviada=no&categoria=Ruptura").text
        self.assertRegex(pagina, r'href="/viajes\?[^"]*categoria=Ruptura[^"]*desde=')
        self.assertIn("Pendientes de enviar", pagina)

    def test_filtro_de_ruta_ofrece_pares_con_viajes_y_codigo(self):
        pagina = self.cliente.get("/viajes").text
        etiquetas = [r["label"] for r in json.loads(re.search(r"items: (\[.*?\]),\n", pagina, re.S).group(1))]
        self.assertIn("51 · Puerto Moín → Planta Alajuela", etiquetas)
        self.assertIn("510 · Planta Alajuela → Puerto Moín", etiquetas)


class VistaPreviaDelMensajeTest(LibroTemporal):
    def setUp(self):
        super().setUp()
        self.a, self.b, self.cam, self.cho = self.estacion("Alfa"), self.estacion("Beta"), self.camion(), self.chofer()
        self.ruta(self.a, self.b, "10", "1000")
        self.viaje("2026-08-10", self.a, self.b, self.cam, self.cho)

    def test_generar_no_marca_nada_y_confirmar_marca_solo_pendientes_conocidos(self):
        r = self.cliente.post("/viajes/generar-mensaje", data={"query": ""})
        self.assertEqual(r.status_code, 200)
        self.assertIn("Todavía no se marcó nada como enviado", r.text)
        viaje = excel_repo.leer("Viajes")[0]
        self.assertFalse(viaje["Enviada"])
        ids = re.findall(r'name="ids" value="([^"]+)"', r.text)
        self.assertEqual(ids, [viaje["ID_Viaje"]])
        # ids inventados o repetidos no hacen nada extra
        c = self.cliente.post("/viajes/confirmar-envio", data={"query": "", "ids": ids + ["VIA-999"]}, follow_redirects=False)
        self.assertIn("n=1", c.headers["location"])
        self.assertTrue(excel_repo.leer("Viajes")[0]["Enviada"])
        otra = self.cliente.post("/viajes/confirmar-envio", data={"query": "", "ids": ids}, follow_redirects=False)
        self.assertIn("n=0", otra.headers["location"])

    def test_sin_pendientes_en_el_filtro_explica_por_que(self):
        r = self.cliente.post("/viajes/generar-mensaje", data={"query": "enviada=si"})
        self.assertEqual(r.status_code, 422)
        self.assertIn("No hay viajes pendientes", r.text)

    def test_exportar_en_la_nube_descarga_sin_escribir_en_disco(self):
        with patch("app.routers.viajes.EN_LA_NUBE", True):
            r = self.cliente.get("/viajes/exportar/csv", follow_redirects=False)
        self.assertEqual(r.status_code, 200)
        self.assertIn("attachment", r.headers["content-disposition"])


if __name__ == "__main__":
    unittest.main()
