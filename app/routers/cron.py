"""Tareas programadas (Vercel Cron). Se protegen con CRON_SECRET: Vercel envía «Authorization: Bearer <CRON_SECRET>»."""

from __future__ import annotations

import asyncio
import hmac
import os

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from app.db.supabase_client import SupabaseError
from app.services import notificaciones

router = APIRouter(prefix="/cron")


@router.get("/{tarea}")
async def ejecutar(request: Request, tarea: str):
    secreto = os.getenv("CRON_SECRET", "").strip()
    if not secreto:
        return JSONResponse({"ok": False, "mensaje": "CRON_SECRET no está configurado."}, status_code=503)
    enviado = request.headers.get("authorization", "")
    if not hmac.compare_digest(enviado.encode(), f"Bearer {secreto}".encode()):
        return JSONResponse({"ok": False, "mensaje": "No autorizado."}, status_code=401)
    if tarea not in notificaciones.TAREAS:
        return JSONResponse({"ok": False, "mensaje": "Tarea desconocida."}, status_code=404)
    try:
        resultado = await asyncio.to_thread(notificaciones.ejecutar_tarea, tarea)
    except SupabaseError as exc:
        return JSONResponse({"ok": False, "mensaje": str(exc)}, status_code=503)
    return JSONResponse(resultado, status_code=200 if resultado["ok"] else 502)
