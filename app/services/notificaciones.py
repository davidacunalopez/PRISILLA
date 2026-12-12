"""Correos automáticos: aviso diario de pólizas y resumen semanal.

Se envían con una cuenta de Gmail por SMTP (contraseña de aplicación). Las tareas las dispara Vercel Cron llamando
a /cron/diaria y /cron/semanal (ver app/routers/cron.py). Quién recibe y qué se envía se configura en
Configuración; las credenciales SMTP viven solo en variables de entorno.
"""

from __future__ import annotations

import contextlib
import os
import re
import smtplib
from datetime import date, timedelta
from email.message import EmailMessage
from html import escape

from app.config import EN_LA_NUBE, load_config, smtp_settings
from app.db import excel_repo
from app.db import supabase_client as sb
from app.services.alertas import resumen_alertas
from app.services.fechas import a_float, formato_crc, mostrar_fecha, parse_fecha
from app.services.mensajes import es_verdadero

_CORREO = re.compile(r"^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$")
MAX_DESTINATARIOS = 10


def lista_de_correos(texto: str) -> list[str]:
    """Correos separados por líneas, comas o punto y coma; sin repetir y en minúscula."""
    vistos, resultado = set(), []
    for crudo in re.split(r"[\n,;]+", texto or ""):
        correo = crudo.strip().lower()
        if correo and correo not in vistos:
            vistos.add(correo)
            resultado.append(correo)
    return resultado


def errores_de_correos(correos: list[str]) -> list[str]:
    errores = [f"«{c}» no es un correo válido." for c in correos if not _CORREO.match(c)]
    if len(correos) > MAX_DESTINATARIOS:
        errores.append(f"Puede registrar hasta {MAX_DESTINATARIOS} correos para los avisos.")
    return errores


def destinatarios() -> list[str]:
    """Los de Configuración; si no hay, ALERT_EMAIL_TO como respaldo."""
    configurados = [str(c) for c in (load_config().get("correos_alerta") or []) if str(c).strip()]
    return configurados or lista_de_correos(smtp_settings()["to"])


def estado() -> dict:
    smtp = smtp_settings()
    return {
        "smtp_listo": bool(smtp["user"] and smtp["password"]),
        "remitente": smtp["from_addr"],
        "destinatarios": destinatarios(),
        "cron_listo": bool(os.getenv("CRON_SECRET", "").strip()) and (not EN_LA_NUBE or bool(sb.llave_servicio())),
        "cron_secreto": bool(os.getenv("CRON_SECRET", "").strip()),
        "llave_servicio": bool(sb.llave_servicio()),
        "en_la_nube": EN_LA_NUBE,
    }


def enviar_correo(asunto: str, texto: str, html: str, para: list[str] | None = None) -> dict:
    """Envía un correo por SMTP. Devuelve {ok, mensaje, enviados}; nunca lanza por fallos de red."""
    smtp = smtp_settings()
    para = para if para is not None else destinatarios()
    if not smtp["user"] or not smtp["password"]:
        return {"ok": False, "enviados": 0, "mensaje": "Faltan SMTP_USER y SMTP_PASSWORD (contraseña de aplicación de Google) en las variables de entorno."}
    if not para:
        return {"ok": False, "enviados": 0, "mensaje": "No hay correos de destino: agréguelos en Configuración → Notificaciones por correo."}
    msg = EmailMessage()
    msg["Subject"] = asunto
    msg["From"] = smtp["from_addr"] or smtp["user"]
    msg["To"] = ", ".join(para)
    msg.set_content(texto)
    msg.add_alternative(html, subtype="html")
    try:
        if smtp["port"] == 465:
            servidor = smtplib.SMTP_SSL(smtp["host"], smtp["port"], timeout=20)
        else:
            servidor = smtplib.SMTP(smtp["host"], smtp["port"], timeout=20)
        with servidor:
            if smtp["port"] != 465:
                servidor.starttls()
            servidor.login(smtp["user"], smtp["password"])
            servidor.send_message(msg)
    except smtplib.SMTPAuthenticationError:
        return {"ok": False, "enviados": 0, "mensaje": "Google rechazó el usuario o la contraseña de aplicación (SMTP_USER / SMTP_PASSWORD)."}
    except Exception as exc:  # red, TLS, cuota…
        return {"ok": False, "enviados": 0, "mensaje": f"No se pudo enviar el correo: {exc}"}
    return {"ok": True, "enviados": len(para), "mensaje": f"Correo enviado a {', '.join(para)}."}


# ------------------------------------------------------------------ contenido

def _enlace_app() -> str:
    url = os.getenv("APP_URL", "").strip() or (
        f"https://{os.getenv('VERCEL_PROJECT_PRODUCTION_URL')}" if os.getenv("VERCEL_PROJECT_PRODUCTION_URL") else ""
    )
    return url.rstrip("/")


def _marco(titulo: str, cuerpo: str) -> str:
    nombre = escape(str(load_config().get("nombre_app", "BITACORA")))
    enlace = _enlace_app()
    boton = (
        f"<p style='margin:24px 0 0'><a href='{escape(enlace)}' style='background:#4f46e5;color:#fff;padding:10px 18px;"
        "border-radius:8px;text-decoration:none;font-weight:600'>Abrir la aplicación</a></p>"
        if enlace
        else ""
    )
    return (
        "<div style='font-family:Arial,Helvetica,sans-serif;color:#1c1917;max-width:680px'>"
        f"<h2 style='margin:0 0 4px'>{nombre}</h2><p style='margin:0 0 20px;color:#78716c'>{escape(titulo)}</p>"
        f"{cuerpo}{boton}"
        f"<p style='color:#a8a29e;font-size:12px;margin-top:28px'>Correo automático de {nombre}. No responder.</p></div>"
    )


def _tabla_polizas(items: list[dict]) -> str:
    colores = {"rojo": "#b42318", "amarillo": "#b45309", "verde": "#1b7a4e"}
    celda = "padding:8px;border-bottom:1px solid #eee"
    filas = "".join(
        f"<tr><td style='{celda}'>{escape(str(s.get('placa', '')))}</td><td style='{celda}'>{escape(str(s.get('TipoSeguro', '')))}</td>"
        f"<td style='{celda}'>{escape(str(s.get('Aseguradora', '')))}</td><td style='{celda}'>{escape(str(s.get('fecha_fin_txt', '')))}</td>"
        f"<td style='{celda};color:{colores.get(s['semaforo'], '#444')};font-weight:600'>{escape(str(s.get('urgencia', '')))}</td></tr>"
        for s in items
    )
    cab = "text-align:left;padding:8px;border-bottom:2px solid #1c1917"
    return (
        "<table style='border-collapse:collapse;width:100%'><thead><tr>"
        + "".join(f"<th style='{cab}'>{t}</th>" for t in ("Camión", "Tipo", "Aseguradora", "Vence", "Estado"))
        + f"</tr></thead><tbody>{filas}</tbody></table>"
    )


def _linea_poliza(s: dict) -> str:
    return f"- {s.get('placa')} | {s.get('TipoSeguro')} | {s.get('Aseguradora') or '—'} | vence {s.get('fecha_fin_txt')} | {s.get('urgencia')}"


def _dinero(totales: dict[str, float]) -> str:
    partes = []
    if totales.get("CRC"):
        partes.append(formato_crc(totales["CRC"]))
    if totales.get("USD"):
        partes.append(f"${totales['USD']:,.2f}")
    return " y ".join(partes) or "sin montos"


def aviso_diario() -> dict:
    """Pólizas rojas (umbral rojo o vencidas). Solo envía si hay alguna."""
    if not load_config().get("alerta_diaria", True):
        return {"ok": True, "enviados": 0, "mensaje": "El aviso diario está desactivado en Configuración."}
    rojos = resumen_alertas()["rojos"]
    if not rojos:
        return {"ok": True, "enviados": 0, "mensaje": "No hay pólizas rojas. No se envió correo."}
    vencidas = sum(1 for s in rojos if s["dias"] is not None and s["dias"] < 0)
    umbral = int(load_config().get("umbral_rojo_dias") or 7)
    intro = f"Pólizas activas que vencen en {umbral} días o menos" + (f" ({vencidas} ya vencida{'s' if vencidas != 1 else ''})" if vencidas else "") + ":"
    asunto = f"{load_config().get('nombre_app', 'BITACORA')}: {len(rojos)} póliza{'s' if len(rojos) != 1 else ''} por vencer o vencida{'s' if len(rojos) != 1 else ''}"
    texto = intro + "\n" + "\n".join(_linea_poliza(s) for s in rojos)
    html = _marco("Aviso de seguros", f"<p>{escape(intro)}</p>{_tabla_polizas(rojos)}")
    return enviar_correo(asunto, texto, html)


def _viajes_pendientes() -> tuple[int, dict[str, float], date | None]:
    pendientes = [
        v for v in excel_repo.leer("Viajes")
        if not (es_verdadero(v.get("Enviada")) or v.get("Estado") == "Enviado a contadora")
    ]
    totales: dict[str, float] = {}
    for v in pendientes:
        m = str(v.get("Moneda") or "CRC")
        totales[m] = totales.get(m, 0.0) + a_float(v.get("Precio"))
    fechas = [f for f in (parse_fecha(v.get("Fecha") or v.get("Desde")) for v in pendientes) if f]
    return len(pendientes), totales, min(fechas) if fechas else None


def _semana_pasada(hoy: date) -> tuple[int, int, float]:
    """(viajes, semana ISO, total gasolina) de la semana ISO anterior a hoy."""
    inicio = hoy - timedelta(days=hoy.weekday() + 7)
    fin = inicio + timedelta(days=6)
    viajes = sum(1 for v in excel_repo.leer("Viajes") if (f := parse_fecha(v.get("Fecha") or v.get("Desde"))) and inicio <= f <= fin)
    gas = sum(a_float(g.get("MontoTotal")) for g in excel_repo.leer("Gasolina") if (f := parse_fecha(g.get("Fecha"))) and inicio <= f <= fin)
    return viajes, inicio.isocalendar().week, gas


def resumen_semanal(hoy: date | None = None) -> dict:
    """Recordatorio del lunes: pólizas por vencer, viajes por enviar a la contadora y cierre de la semana pasada."""
    cfg = load_config()
    if not cfg.get("resumen_semanal", True):
        return {"ok": True, "enviados": 0, "mensaje": "El resumen semanal está desactivado en Configuración."}
    hoy = hoy or date.today()
    alertas = resumen_alertas()
    por_vencer = alertas["rojos"] + alertas["amarillos"]
    n_pend, totales, mas_antiguo = _viajes_pendientes()
    viajes_pasados, semana, gasolina = _semana_pasada(hoy)

    umbral = int(cfg.get("umbral_amarillo_dias") or 28)
    if por_vencer:
        polizas_txt = f"{len(por_vencer)} póliza{'s' if len(por_vencer) != 1 else ''} vence{'n' if len(por_vencer) != 1 else ''} en {umbral} días o menos (o ya venció)."
    else:
        polizas_txt = f"Ninguna póliza vence en los próximos {umbral} días."
    if n_pend:
        desde = f", el más antiguo del {mostrar_fecha(mas_antiguo)}" if mas_antiguo else ""
        viajes_txt = f"{n_pend} viaje{'s' if n_pend != 1 else ''} sin enviar a la contadora ({_dinero(totales)}){desde}. El corte es hoy a mediodía."
    else:
        viajes_txt = "No hay viajes pendientes de enviar a la contadora."
    pasada_txt = f"Semana {semana}: {viajes_pasados} viaje{'s' if viajes_pasados != 1 else ''} registrado{'s' if viajes_pasados != 1 else ''}"
    pasada_txt += f" y {formato_crc(gasolina)} en gasolina." if gasolina else " y sin gasto de gasolina registrado."

    texto = "\n".join(
        ["RESUMEN SEMANAL", "", "Seguros", polizas_txt, *(_linea_poliza(s) for s in por_vencer), "", "Bitácora", viajes_txt, "", "Semana anterior", pasada_txt]
    )
    seccion = "margin:18px 0 6px;font-size:15px"
    cuerpo = (
        f"<h3 style='{seccion}'>Seguros</h3><p style='margin:0 0 10px'>{escape(polizas_txt)}</p>"
        + (_tabla_polizas(por_vencer) if por_vencer else "")
        + f"<h3 style='{seccion}'>Bitácora</h3><p style='margin:0'>{escape(viajes_txt)}</p>"
        + f"<h3 style='{seccion}'>Semana anterior</h3><p style='margin:0'>{escape(pasada_txt)}</p>"
    )
    asunto = f"{cfg.get('nombre_app', 'BITACORA')}: resumen semanal"
    return enviar_correo(asunto, texto, _marco(f"Resumen del lunes {mostrar_fecha(hoy)}", cuerpo))


def enviar_prueba() -> dict:
    cfg = load_config()
    html = _marco("Correo de prueba", "<p>Si usted lee esto, los avisos por correo están bien configurados. ✔</p>")
    return enviar_correo(f"{cfg.get('nombre_app', 'BITACORA')}: correo de prueba", "Si usted lee esto, los avisos por correo están bien configurados.", html)


TAREAS = {"diaria": aviso_diario, "semanal": resumen_semanal}


def ejecutar_tarea(nombre: str) -> dict:
    """Corre una tarea programada. En la nube usa la llave de servicio, porque no hay una persona con sesión."""
    tarea = TAREAS[nombre]
    contexto = sb.con_llave_de_servicio() if EN_LA_NUBE else contextlib.nullcontext()
    with contexto:
        return tarea()
