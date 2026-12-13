import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { Camion, Config, Gasto, Seguro, Viaje } from "@/lib/db/tipos";
import { CONFIG_POR_DEFECTO } from "@/lib/db/tipos";
import { crearClienteDeServicio } from "@/lib/supabase/admin";
import { normalizarPrefs } from "@/lib/logica/avisos";
import { mostrarFecha } from "@/lib/logica/fechas";
import { prefsDeCorreoExterno, prepararEnvios } from "@/lib/servicios/avisos";
import { enviarCorreo, hoyDeLaTarea, TAREAS } from "@/lib/servicios/notificaciones";
import { enviarPush, pushListo } from "@/lib/servicios/push";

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
    const [seguros, camiones, viajes, gastos, perfiles, preferencias, suscripciones] = await Promise.all([
      leerTodo<Seguro>("seguros"), leerTodo<Camion>("camiones"), leerTodo<Viaje>("viajes"), leerTodo<Gasto>("gasolina"),
      leerTodo<{ correo: string; nombre: string; activo: boolean }>("perfiles"), leerTodo<{ correo: string; valor: unknown }>("preferencias_avisos"),
      leerTodo<{ endpoint: string; correo: string; p256dh: string; auth: string }>("suscripciones_push"),
    ]);
    const hoy = hoyDeLaTarea();
    const datos = { seguros, camiones, viajes, gastos, config, hoy };
    const prefs = new Map(preferencias.map((p) => [p.correo.toLowerCase(), normalizarPrefs(p.valor)]));
    const cuentas = perfiles.filter((p) => p.activo).map((p) => ({ correo: p.correo.toLowerCase(), nombre: p.nombre, prefs: prefs.get(p.correo.toLowerCase()) ?? normalizarPrefs({}) }));
    // Correos de la lista vieja de Configuración que no tienen cuenta: siguen con el aviso diario y el resumen semanal.
    const conCuenta = new Set(cuentas.map((c) => c.correo));
    const externos = (config.correos_alerta ?? []).map((c) => c.toLowerCase()).filter((c) => !conCuenta.has(c)).map((correo) => ({ correo, nombre: correo, prefs: prefsDeCorreoExterno(config) }));

    const envios = prepararEnvios(datos, [...cuentas, ...externos], mostrarFecha(hoy));
    const resumen = { personas: envios.length, correos: 0, pushes: 0, errores: [] as string[] };
    for (const e of envios) {
      if (e.prefs.canales.correo) {
        const r = await enviarCorreo(e.mail, [e.correo]);
        if (r.ok) resumen.correos++; else resumen.errores.push(`${e.correo}: ${r.mensaje}`);
      }
      if (e.prefs.canales.push && pushListo()) {
        for (const s of suscripciones.filter((x) => x.correo.toLowerCase() === e.correo)) {
          const r = await enviarPush(s, e.push);
          if (r.ok) resumen.pushes++;
          else { resumen.errores.push(`${e.correo} (celular): ${r.mensaje}`); if (r.expirada) await sb.from("suscripciones_push").delete().eq("endpoint", s.endpoint); }
        }
      }
    }
    return NextResponse.json({ ok: resumen.errores.length === 0, ...resumen, mensaje: envios.length ? `Avisos enviados a ${envios.length} persona(s).` : "Hoy no hay avisos para nadie." }, { status: resumen.errores.length && !resumen.correos && !resumen.pushes ? 502 : 200 });
  } catch (e) {
    return NextResponse.json({ ok: false, mensaje: (e as Error).message }, { status: 503 });
  }
}
