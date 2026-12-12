"""Cálculo del semáforo de seguros. Los correos viven en notificaciones.py."""

from __future__ import annotations

from app.config import load_config
from app.db import excel_repo
from app.services.fechas import dias_restantes, etiqueta_urgencia, mostrar_fecha, semaforo


def seguros_con_alerta(solo_activos: bool = True) -> list[dict]:
    cfg = load_config()
    camiones = excel_repo.mapa_display("Camiones")
    filas = []
    for seguro in excel_repo.leer("Seguros"):
        if solo_activos and str(seguro.get("Estado", "")).strip() != "Activo":
            continue
        dias = dias_restantes(seguro.get("FechaFin"))
        color = semaforo(seguro.get("FechaFin"), cfg)
        item = dict(seguro)
        item["dias"] = dias
        item["semaforo"] = color
        item["urgencia"] = etiqueta_urgencia(dias)
        item["placa"] = camiones.get(str(seguro.get("ID_Camion", "")), seguro.get("ID_Camion", ""))
        item["fecha_fin_txt"] = mostrar_fecha(seguro.get("FechaFin"))
        filas.append(item)
    filas.sort(key=lambda s: (s["dias"] is None, s["dias"] if s["dias"] is not None else 9999))
    return filas


def resumen_alertas() -> dict:
    todos = seguros_con_alerta()
    return {
        "todos": todos,
        "rojos": [s for s in todos if s["semaforo"] == "rojo"],
        "amarillos": [s for s in todos if s["semaforo"] == "amarillo"],
        "verdes": [s for s in todos if s["semaforo"] == "verde"],
        "vencidos": [s for s in todos if s["dias"] is not None and s["dias"] < 0],
    }
