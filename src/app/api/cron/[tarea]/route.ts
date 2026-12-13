import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { Camion, Config, Gasto, Seguro, Viaje } from "@/lib/db/tipos";
import { CONFIG_POR_DEFECTO } from "@/lib/db/tipos";
import { crearClienteDeServicio } from "@/lib/supabase/admin";
import { avisoDiario, destinatarios, enviarCorreo, hoyDeLaTarea, resumenSemanal, TAREAS, type Tarea } from "@/lib/servicios/notificaciones";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function leerTodo<T>(tabla: string): Promise<T[]> {
  const sb = crearClienteDeServicio();
  const filas: T[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await sb.from(tabla).select("*").range(desde, desde + 999);
    if (error) throw new Error(error.message);
    filas.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < 1000) return filas;
  }
}

function autorizado(req: NextRequest, secreto: string): boolean {
  const esperado = Buffer.from(`Bearer ${secreto}`);
  const recibido = Buffer.from(req.headers.get("authorization") ?? "");
  return recibido.length === esperado.length && timingSafeEqual(recibido, esperado);
}

/** Tareas programadas de Vercel Cron. Protegidas con CRON_SECRET; leen con la llave de servicio porque no hay una persona con sesión. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ tarea: string }> }) {
  const secreto = process.env.CRON_SECRET?.trim();
  if (!secreto) return NextResponse.json({ ok: false, mensaje: "CRON_SECRET no está configurado." }, { status: 503 });
  if (!autorizado(req, secreto)) return NextResponse.json({ ok: false, mensaje: "No autorizado." }, { status: 401 });
  const { tarea } = await params;
  if (!(TAREAS as readonly string[]).includes(tarea)) return NextResponse.json({ ok: false, mensaje: "Tarea desconocida." }, { status: 404 });
  try {
    const sb = crearClienteDeServicio();
    const { data: fila } = await sb.from("configuracion").select("valor").eq("clave", "general").maybeSingle();
    const config: Config = { ...CONFIG_POR_DEFECTO, ...((fila?.valor as Partial<Config> | undefined) ?? {}) };
    const [seguros, camiones, viajes, gastos] = await Promise.all([leerTodo<Seguro>("seguros"), leerTodo<Camion>("camiones"), leerTodo<Viaje>("viajes"), leerTodo<Gasto>("gasolina")]);
    const datos = { seguros, camiones, viajes, gastos, config, hoy: hoyDeLaTarea() };
    const correo = (tarea as Tarea) === "diaria" ? avisoDiario(datos) : resumenSemanal(datos);
    if (!correo) return NextResponse.json({ ok: true, enviados: 0, mensaje: tarea === "diaria" ? "No hay pólizas rojas (o el aviso está desactivado). No se envió correo." : "El resumen semanal está desactivado." });
    const r = await enviarCorreo(correo, destinatarios(config));
    return NextResponse.json(r, { status: r.ok ? 200 : 502 });
  } catch (e) {
    return NextResponse.json({ ok: false, mensaje: (e as Error).message }, { status: 503 });
  }
}
