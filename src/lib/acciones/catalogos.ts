"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { actualizar, camiones as leerCamiones, choferes as leerChoferes, eliminar, estaciones as leerEstaciones, gastos as leerGastos, guardarConfig, insertar, leerConfig, leerPorId, seguros as leerSeguros } from "@/lib/db/repo";
import type { Camion, Gasto, Seguro } from "@/lib/db/tipos";
import { hoyIso, aIso, diferenciaDias, sumarDias, sumarMeses } from "@/lib/logica/fechas";
import { aNumero } from "@/lib/logica/formato";
import { normalizarMarca, validarCamion, validarChofer, validarEstacion, validarGasto, validarSeguro } from "@/lib/logica/catalogos";
import { completarGasto } from "@/lib/logica/gasolina";
import { exigirPerfil, texto, type Estado } from "./util";

type Tabla = "camiones" | "choferes" | "estaciones";
const RUTA: Record<Tabla, string> = { camiones: "/camiones", choferes: "/choferes", estaciones: "/estaciones" };

async function terminar(tabla: string, r: { error?: { mensaje: string } }, ok: string): Promise<Estado | never> {
  if (r.error) return { errores: [r.error.mensaje] };
  revalidatePath(`/${tabla}`);
  redirect(`/${tabla}?ok=${ok}`);
}

// ------------------------------------------------------------------ camiones

export async function guardarCamion(_p: Estado, f: FormData): Promise<Estado> {
  await exigirPerfil();
  const id = texto(f, "id");
  const [cfg, cams, chofs] = await Promise.all([leerConfig(), leerCamiones(), leerChoferes()]);
  const marcaCruda = texto(f, "marca_sel") === "__nueva__" ? texto(f, "marca_nueva") : texto(f, "marca_sel");
  const m = normalizarMarca(marcaCruda, cfg, cams.map((c) => c.marca).filter(Boolean));
  const d = { placa: texto(f, "placa").toUpperCase(), marca: m.marca, estado: texto(f, "estado") || "Activo", anio: texto(f, "anio"), chofer: texto(f, "id_choferpredeterminado") };
  const errores = [...validarCamion(d, cams.map((c) => ({ id: c.id_camion, valor: c.placa })), id, Number(hoyIso().slice(0, 4)), new Set(chofs.map((c) => c.id_chofer))), ...m.errores.filter((e) => !e.includes("obligatorio"))];
  if (errores.length) return { errores: [...new Set(errores)] };
  if (m.esNueva) await guardarConfig({ marcas_camiones: [...cfg.marcas_camiones, m.marca] });
  const campos = { placa: d.placa, marca: d.marca, modelo: texto(f, "modelo"), anio: d.anio ? Number(d.anio) : null, capacidad: texto(f, "capacidad"), estado: d.estado, notas: texto(f, "notas"), id_choferpredeterminado: d.chofer };
  return terminar("camiones", id ? await actualizar("camiones", id, campos) : await insertar<Camion>("camiones", campos), id ? "actualizado" : "creado");
}

// ------------------------------------------------------------------ choferes y estaciones

export async function guardarChofer(_p: Estado, f: FormData): Promise<Estado> {
  await exigirPerfil();
  const id = texto(f, "id");
  const d = { nombre: texto(f, "nombre"), estado: texto(f, "estado") || "Activo" };
  const errores = validarChofer(d);
  if (errores.length) return { errores };
  const campos = { nombre: d.nombre, telefono: texto(f, "telefono"), licencia: texto(f, "licencia"), estado: d.estado };
  return terminar("choferes", id ? await actualizar("choferes", id, campos) : await insertar("choferes", campos), id ? "actualizado" : "creado");
}

export async function guardarEstacion(_p: Estado, f: FormData): Promise<Estado> {
  await exigirPerfil();
  const id = texto(f, "id");
  const d = { nombre: texto(f, "nombreempresa"), estado: texto(f, "estado") || "Activo" };
  const errores = validarEstacion(d, (await leerEstaciones()).map((e) => ({ id: e.id_empresa, valor: e.nombreempresa })), id);
  if (errores.length) return { errores };
  const campos = { nombreempresa: d.nombre, contacto: texto(f, "contacto"), telefono: texto(f, "telefono"), email: texto(f, "email"), notas: texto(f, "notas"), estado: d.estado };
  return terminar("estaciones", id ? await actualizar("estaciones", id, campos) : await insertar("estaciones", campos), id ? "actualizado" : "creado");
}

/** Archivar o reactivar sin perder el historial. */
export async function cambiarEstadoCatalogo(f: FormData) {
  await exigirPerfil();
  const tabla = texto(f, "tabla") as Tabla;
  if (!(tabla in RUTA)) return;
  const estado = texto(f, "estado") === "Activo" ? "Activo" : "Inactivo";
  const r = await actualizar(tabla, texto(f, "id"), { estado });
  revalidatePath(RUTA[tabla]);
  redirect(`${RUTA[tabla]}?${r.error ? "error=1" : `ok=${estado === "Activo" ? "reactivado" : "archivado"}`}`);
}

// ------------------------------------------------------------------ seguros

export async function guardarSeguro(_p: Estado, f: FormData): Promise<Estado> {
  await exigirPerfil();
  const id = texto(f, "id");
  const cams = await leerCamiones();
  const d = { id_camion: texto(f, "id_camion"), tipo: texto(f, "tiposeguro"), periodicidad: texto(f, "periodicidad"), inicio: texto(f, "fechainicio"), fin: texto(f, "fechafin"), estado: texto(f, "estado") || "Activo", prima: texto(f, "montoprima"), limite: texto(f, "fechaultimopago") };
  const errores = validarSeguro(d, new Set(cams.map((c) => c.id_camion)));
  if (errores.length) return { errores };
  const campos = {
    id_camion: d.id_camion, tiposeguro: d.tipo, aseguradora: texto(f, "aseguradora"), numeropoliza: texto(f, "numeropoliza"), periodicidad: d.periodicidad,
    fechainicio: aIso(d.inicio), fechafin: aIso(d.fin), montoprima: d.prima ? aNumero(d.prima) : null, moneda: "CRC", estado: d.estado,
    fechaultimopago: aIso(d.limite), notas: texto(f, "notas"),
  };
  return terminar("seguros", id ? await actualizar("seguros", id, campos) : await insertar("seguros", campos), id ? "actualizado" : "creado");
}

/** Cierra el período (queda «Renovado») y abre el siguiente con la misma duración. La fecha límite de pago conserva el margen anterior. */
export async function renovarSeguro(f: FormData) {
  await exigirPerfil();
  const actual = await leerPorId<Seguro>("seguros", texto(f, "id"));
  if (!actual || actual.estado !== "Activo") redirect("/seguros");
  const fin = aIso(actual.fechafin);
  if (!fin) redirect("/seguros?error=fecha");
  const meses = actual.periodicidad === "Mensual" ? 1 : 3;
  const inicioNuevo = sumarDias(fin, 1);
  const finNuevo = sumarDias(sumarMeses(inicioNuevo, meses), -1);
  const inicioActual = aIso(actual.fechainicio), limiteActual = aIso(actual.fechaultimopago);
  const limiteNuevo = inicioActual && limiteActual ? sumarDias(inicioNuevo, diferenciaDias(limiteActual, inicioActual)) : null;
  const nuevo = await insertar<Seguro>("seguros", {
    id_camion: actual.id_camion, tiposeguro: actual.tiposeguro, aseguradora: actual.aseguradora, numeropoliza: actual.numeropoliza, periodicidad: actual.periodicidad,
    fechainicio: inicioNuevo, fechafin: finNuevo, montoprima: actual.montoprima, moneda: actual.moneda || "CRC", estado: "Activo", fechaultimopago: limiteNuevo, notas: `Renovación de ${actual.id_seguro}`,
  });
  if (nuevo.error) redirect("/seguros?error=renovar");
  // Si marcar la anterior falla, se deshace el período nuevo para no dejar dos pólizas activas.
  const r = await actualizar("seguros", actual.id_seguro, { estado: "Renovado" });
  if (r.error) { await eliminar("seguros", nuevo.fila!.id_seguro); redirect("/seguros?error=renovar"); }
  revalidatePath("/seguros");
  revalidatePath("/");
  redirect("/seguros?ok=renovado");
}

export async function eliminarSeguro(f: FormData) {
  await exigirPerfil();
  const r = await eliminar("seguros", texto(f, "id"));
  revalidatePath("/seguros");
  redirect(r.error ? "/seguros?error=1" : "/seguros?ok=eliminado");
}

// ------------------------------------------------------------------ gasolina

export async function guardarGasto(_p: Estado, f: FormData): Promise<Estado> {
  await exigirPerfil();
  const id = texto(f, "id");
  const [cams, chofs, gs] = await Promise.all([leerCamiones(), leerChoferes(), leerGastos()]);
  const d = { fecha: texto(f, "fecha"), tipo: texto(f, "tipocombustible") || "Diesel", litros: texto(f, "cantidadcomprada"), total: texto(f, "montototal"), id_camion: texto(f, "id_camion"), boleta: texto(f, "numeroboleta"), id_chofer: texto(f, "id_chofer") };
  // Facturas antiguas sin chofer se pueden seguir editando sin tener que inventar uno.
  const sinChoferAntes = !!id && gs.some((g) => g.id_registro === id && !g.id_chofer);
  const errores = validarGasto(d, gs.map((g) => ({ id: g.id_registro, valor: g.numeroboleta })), id, new Set(cams.map((c) => c.id_camion)), new Set(chofs.map((c) => c.id_chofer)), sinChoferAntes);
  if (errores.length) return { errores };
  const campos = { fecha: aIso(d.fecha), tipocombustible: d.tipo, ...completarGasto(d.litros, d.total), id_camion: d.id_camion, numeroboleta: d.boleta, id_chofer: d.id_chofer, moneda: "CRC" };
  if (!id) {
    const r = await insertar<Gasto>("gasolina", campos);
    if (r.error || !r.fila) return { errores: [r.error?.mensaje ?? "No se pudo guardar la factura."] };
    revalidatePath("/gasolina");
    if (texto(f, "accion_guardar") === "otro") redirect(`/gasolina/nuevo?repetir=${r.fila.id_registro}&ok=creado_otro`);
    redirect("/gasolina?ok=creado");
  }
  return terminar("gasolina", await actualizar("gasolina", id, campos), "actualizado");
}

export async function eliminarGasto(f: FormData) {
  await exigirPerfil();
  const r = await eliminar("gasolina", texto(f, "id"));
  revalidatePath("/gasolina");
  redirect(r.error ? "/gasolina?error=1" : "/gasolina?ok=eliminado");
}
