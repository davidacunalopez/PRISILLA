"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actualizar, actualizarVarios, camiones, choferes, eliminar, estaciones, guardarConfig, insertar, leerConfig, leerPorId, viajes as todosViajes } from "@/lib/db/repo";
import { ESTADO_ENVIADO, type Viaje } from "@/lib/db/tipos";
import { hoyIso } from "@/lib/logica/fechas";
import { aNumero } from "@/lib/logica/formato";
import { generarMensajeContadora, type FilaMensaje } from "@/lib/logica/mensajes";
import { limpiarFiltros, filtrarViajes, esEnviado, mapaRutas, prepararViaje, validarViaje, type DatosViaje, resumirViajes } from "@/lib/logica/viajes";
import { exigirPerfil, texto, type Estado } from "./util";
import { redactarMensajeConIa } from "@/lib/ia/redactar";

export async function guardarViaje(_previo: Estado, f: FormData): Promise<Estado> {
  await exigirPerfil();
  const id = texto(f, "id");
  const empresa = texto(f, "empresa_sel") === "__nueva__" ? texto(f, "empresa_nueva") : texto(f, "empresa_sel");
  const datos: DatosViaje = {
    fecha: texto(f, "fecha"), id_salida: texto(f, "id_salida"), id_llegada: texto(f, "id_llegada"), id_camion: texto(f, "id_camion"),
    id_chofer: texto(f, "id_chofer"), empresatrabajo: empresa, categoria: texto(f, "categoria"), contenedor: texto(f, "contenedor"),
    chasis: texto(f, "chasis"), guiatirmanifiesto: texto(f, "guiatirmanifiesto"),
  };
  const [cfg, ests, cams, chofs, original] = await Promise.all([leerConfig(), estaciones(), camiones(), choferes(), id ? leerPorId<Viaje>("viajes", id) : Promise.resolve(null)]);
  if (id && !original) return { errores: ["Ese viaje ya no existe."] };
  const { viaje, errores: reglas } = prepararViaje(datos, cfg.rutas_configuradas, original);
  const errores = [...validarViaje(viaje, { estaciones: new Set(ests.map((e) => e.id_empresa)), camiones: new Set(cams.map((c) => c.id_camion)), choferes: new Set(chofs.map((c) => c.id_chofer)) }), ...reglas];
  if (errores.length) return { errores };

  if (!cfg.empresas_trabajo.some((e) => e.toLowerCase() === viaje.empresatrabajo.toLowerCase())) await guardarConfig({ empresas_trabajo: [...cfg.empresas_trabajo, viaje.empresatrabajo] });
  const campos = {
    fecha: viaje.fecha, desde: viaje.desde, hasta: viaje.hasta, semana: viaje.semana, id_salida: viaje.id_salida, id_llegada: viaje.id_llegada,
    id_camion: viaje.id_camion, id_chofer: viaje.id_chofer, contenedor: viaje.contenedor, chasis: viaje.chasis, guiatirmanifiesto: viaje.guiatirmanifiesto,
    codigoruta: viaje.codigoruta, precio: viaje.precio, moneda: viaje.moneda, empresatrabajo: viaje.empresatrabajo, categoria: viaje.categoria,
  };
  if (original) {
    const r = await actualizar("viajes", original.id_viaje, campos);
    if (r.error) return { errores: [r.error.mensaje] };
    revalidatePath("/viajes");
    redirect("/viajes?ok=actualizado");
  }
  const r = await insertar<Viaje>("viajes", { ...campos, estado: "Pendiente", fecharegistro: hoyIso(), enviada: false });
  if (r.error || !r.fila) return { errores: [r.error?.mensaje ?? "No se pudo guardar el viaje."] };
  revalidatePath("/viajes");
  if (texto(f, "accion_guardar") === "otro") redirect(`/viajes/nuevo?repetir=${r.fila.id_viaje}&ok=creado_otro`);
  redirect("/viajes?ok=creado");
}

export async function eliminarViaje(f: FormData) {
  await exigirPerfil();
  const r = await eliminar("viajes", texto(f, "id"));
  revalidatePath("/viajes");
  redirect(r.error ? "/viajes?error=eliminar" : "/viajes?ok=eliminado");
}

/** Casilla «Enviada». Al desmarcar, el viaje vuelve a tomar la tarifa vigente de su ruta. */
export async function alternarEnviada(id: string, enviada: boolean): Promise<{ error?: string }> {
  await exigirPerfil();
  const cambios: Record<string, unknown> = { enviada, estado: enviada ? ESTADO_ENVIADO : "Pendiente" };
  if (!enviada) {
    const [v, cfg] = await Promise.all([leerPorId<Viaje>("viajes", id), leerConfig()]);
    const ruta = v ? mapaRutas(cfg.rutas_configuradas).get(`${v.id_salida}|${v.id_llegada}`) : undefined;
    if (ruta && ruta.codigo && ruta.precio !== null && ruta.precio !== "" && aNumero(ruta.precio, -1) > 0) {
      Object.assign(cambios, { codigoruta: ruta.codigo, precio: Math.round(aNumero(ruta.precio) * 100) / 100, moneda: ruta.moneda || "CRC" });
    }
  }
  const r = await actualizar("viajes", id, cambios);
  revalidatePath("/viajes");
  return r.error ? { error: r.error.mensaje } : {};
}

export interface VistaMensaje { errores: string[]; mensaje: string; ids: string[]; n: number; totales: { moneda: string; texto: string }[] }

/** Vista previa del mensaje para la contadora: arma el texto con los viajes PENDIENTES del filtro. No marca nada como enviado. */
export async function generarMensaje(consulta: Record<string, string>, usarIa: boolean): Promise<VistaMensaje> {
  await exigirPerfil();
  const { filtros } = limpiarFiltros(consulta);
  const [vs, ests] = await Promise.all([todosViajes(), estaciones()]);
  const pendientes = filtrarViajes(vs, filtros).filter((v) => !esEnviado(v));
  const errores: string[] = [];
  if (!pendientes.length) errores.push("No hay viajes pendientes de envío en el filtro actual.");
  if (pendientes.some((v) => !v.empresatrabajo?.trim())) errores.push("Todos los viajes deben tener una empresa de trabajo antes de generar el mensaje.");
  if (pendientes.some((v) => !v.codigoruta || v.precio === null)) errores.push("Todos los viajes deben tener código y precio antes de generar el mensaje.");
  const nombres = new Map(ests.map((e) => [e.id_empresa, e.nombreempresa]));
  let mensaje = errores.length ? "" : generarMensajeContadora(pendientes.map<FilaMensaje>((v) => ({
    empresatrabajo: v.empresatrabajo, codigoruta: v.codigoruta, categoria: v.categoria, salida: nombres.get(v.id_salida) ?? v.id_salida,
    llegada: nombres.get(v.id_llegada) ?? v.id_llegada, precio: v.precio, moneda: v.moneda,
  })));
  if (mensaje && usarIa) {
    const r = await redactarMensajeConIa(mensaje);
    if (r.error) { errores.push(r.error); mensaje = ""; } else mensaje = r.mensaje;
  }
  const res = resumirViajes(pendientes);
  return { errores, mensaje, ids: mensaje ? pendientes.map((v) => v.id_viaje) : [], n: pendientes.length, totales: res.totales };
}

/** Marca como enviados los viajes del mensaje que la persona ya copió y envió. Ignora los que ya estaban enviados. */
export async function confirmarEnvio(ids: string[]): Promise<{ n: number; error?: string }> {
  await exigirPerfil();
  const vs = await todosViajes();
  const validos = vs.filter((v) => ids.includes(v.id_viaje) && !esEnviado(v)).map((v) => v.id_viaje);
  const r = await actualizarVarios("viajes", validos, { enviada: true, estado: ESTADO_ENVIADO });
  revalidatePath("/viajes");
  return { n: r.n, error: r.error?.mensaje };
}
