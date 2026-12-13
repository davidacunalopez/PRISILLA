import type { Config } from "@/lib/db/tipos";
import { COMBUSTIBLES, PERIODICIDADES, TIPOS_SEGURO } from "@/lib/db/tipos";
import { aIso } from "./fechas";
import { aNumero } from "./formato";

const unica = (lista: { id: string; valor: string }[], id: string, valor: string) => !!valor && lista.some((x) => x.valor.trim().toLowerCase() === valor.trim().toLowerCase() && x.id !== id);

/** Marca: canónica si ya existe (sin importar mayúsculas), con el límite de largo; `esNueva` indica que hay que registrarla. */
export function normalizarMarca(marca: string, cfg: Pick<Config, "marcas_camiones">, existentes: string[]): { marca: string; esNueva: boolean; errores: string[] } {
  const m = marca.trim();
  const errores: string[] = [];
  if (!m) return { marca: m, esNueva: false, errores: ["Elija la marca del camión (o agregue una nueva)."] };
  if (m.length > 50 || /[\r\n]/.test(m)) errores.push("La marca debe ocupar una sola línea de hasta 50 caracteres.");
  const conocida = [...cfg.marcas_camiones, ...existentes].find((x) => x.trim().toLowerCase() === m.toLowerCase());
  return { marca: conocida ?? m, esNueva: !conocida && !errores.length, errores };
}

export function validarCamion(d: { placa: string; marca: string; estado: string; anio: string; chofer: string }, otras: { id: string; valor: string }[], id: string, anioMax: number, choferes: Set<string>): string[] {
  const e: string[] = [];
  if (!d.placa) e.push("Escriba la placa del camión.");
  if (!d.marca) e.push("Elija la marca del camión (o agregue una nueva).");
  if (!["Activo", "Inactivo"].includes(d.estado)) e.push("Elija un estado válido: Activo o Inactivo.");
  if (unica(otras, id, d.placa)) e.push("Ya existe un camión con esa placa.");
  if (d.anio) { const n = Number(d.anio); if (!Number.isInteger(n) || n < 1900 || n > anioMax + 1) e.push(`El año debe ser un número entero entre 1900 y ${anioMax + 1}.`); }
  if (d.chofer && !choferes.has(d.chofer)) e.push("El chofer habitual elegido ya no existe. Elija otro.");
  return e;
}

export function validarChofer(d: { nombre: string; estado: string }): string[] {
  const e: string[] = [];
  if (!d.nombre) e.push("Escriba el nombre del chofer.");
  if (!["Activo", "Inactivo"].includes(d.estado)) e.push("Elija un estado válido: Activo o Inactivo.");
  return e;
}

export function validarEstacion(d: { nombre: string; estado: string }, otras: { id: string; valor: string }[], id: string): string[] {
  const e: string[] = [];
  if (!d.nombre) e.push("Escriba el nombre de la estación.");
  if (!["Activo", "Inactivo"].includes(d.estado)) e.push("Elija un estado válido: Activo o Inactivo.");
  if (unica(otras, id, d.nombre)) e.push("Ya existe una estación con ese nombre.");
  return e;
}

export function validarSeguro(d: { id_camion: string; tipo: string; periodicidad: string; inicio: string; fin: string; estado: string; prima: string; limite: string }, camiones: Set<string>): string[] {
  const e: string[] = [];
  if (!d.id_camion) e.push("Elija el camión de la póliza.");
  else if (!camiones.has(d.id_camion)) e.push("El camión elegido ya no existe. Elija otro.");
  if (!(TIPOS_SEGURO as readonly string[]).includes(d.tipo)) e.push("Elija un tipo de seguro de la lista.");
  if (!(PERIODICIDADES as readonly string[]).includes(d.periodicidad)) e.push("Elija una periodicidad de la lista.");
  if (!["Activo", "Renovado", "Cancelado"].includes(d.estado)) e.push("Elija un estado válido: Activo, Renovado o Cancelado.");
  for (const [campo, v, obligatoria] of [["«Vigencia desde»", d.inicio, true], ["«Vigencia hasta»", d.fin, true], ["La fecha límite de pago", d.limite, false]] as const) {
    if (obligatoria && !v) e.push(`Indique la fecha ${campo}.`);
    else if (v && !aIso(v)) e.push(`${campo} no es una fecha válida.`.replace(/^«/, "La fecha «"));
  }
  const i = aIso(d.inicio), f = aIso(d.fin);
  if (i && f && f < i) e.push("«Vigencia hasta» no puede ser anterior a «Vigencia desde».");
  if (d.prima && aNumero(d.prima, -1) < 0) e.push("El monto de la prima no puede ser negativo.");
  return e;
}

export function validarGasto(d: { fecha: string; tipo: string; litros: string; total: string; id_camion: string; boleta: string; id_chofer: string }, otras: { id: string; valor: string }[], id: string, camiones: Set<string>, choferes: Set<string>, choferOpcional = false): string[] {
  const e: string[] = [];
  if (!d.fecha) e.push("Escriba la fecha de la factura."); else if (!aIso(d.fecha)) e.push("La fecha de la factura no es válida.");
  if (!(COMBUSTIBLES as readonly string[]).includes(d.tipo)) e.push("Elija un tipo de combustible de la lista.");
  if (!d.id_camion) e.push("Elija el camión."); else if (!camiones.has(d.id_camion)) e.push("El camión elegido ya no existe. Elija otro.");
  if (!d.id_chofer) { if (!choferOpcional) e.push("Elija el chofer."); } else if (!choferes.has(d.id_chofer)) e.push("El chofer elegido ya no existe. Elija otro.");
  if (!d.boleta) e.push("Escriba el número de boleta.");
  if (aNumero(d.litros) <= 0 || aNumero(d.total) <= 0) e.push("Los litros y el total pagado deben ser mayores a cero.");
  if (unica(otras, id, d.boleta)) e.push("Ya existe una factura con ese número de boleta.");
  return e;
}
