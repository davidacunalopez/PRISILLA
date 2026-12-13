import type { Config } from "@/lib/db/tipos";
import { COMBUSTIBLES, PERIODICIDADES, TIPOS_SEGURO } from "@/lib/db/tipos";
import { aIso } from "./fechas";
import { aNumero } from "./formato";

const unica = (lista: { id: string; valor: string }[], id: string, valor: string) => !!valor && lista.some((x) => x.valor.trim().toLowerCase() === valor.trim().toLowerCase() && x.id !== id);

/** Marca: canónica si ya existe (sin importar mayúsculas), con el límite de largo; `esNueva` indica que hay que registrarla. */
export function normalizarMarca(marca: string, cfg: Pick<Config, "marcas_camiones">, existentes: string[]): { marca: string; esNueva: boolean; errores: string[] } {
  const m = marca.trim();
  const errores: string[] = [];
  if (!m) return { marca: m, esNueva: false, errores: ["El campo Marca es obligatorio."] };
  if (m.length > 50 || /[\r\n]/.test(m)) errores.push("La marca debe ocupar una sola línea de hasta 50 caracteres.");
  const conocida = [...cfg.marcas_camiones, ...existentes].find((x) => x.trim().toLowerCase() === m.toLowerCase());
  return { marca: conocida ?? m, esNueva: !conocida && !errores.length, errores };
}

export function validarCamion(d: { placa: string; marca: string; estado: string; anio: string; chofer: string }, otras: { id: string; valor: string }[], id: string, anioMax: number, choferes: Set<string>): string[] {
  const e: string[] = [];
  if (!d.placa) e.push("El campo Placa es obligatorio.");
  if (!d.marca) e.push("El campo Marca es obligatorio.");
  if (!["Activo", "Inactivo"].includes(d.estado)) e.push("Estado no es un valor válido.");
  if (unica(otras, id, d.placa)) e.push("Ya existe un camión con esa placa.");
  if (d.anio) { const n = Number(d.anio); if (!Number.isInteger(n) || n < 1900 || n > anioMax + 1) e.push(`Anio debe ser un año válido entre 1900 y ${anioMax + 1}.`); }
  if (d.chofer && !choferes.has(d.chofer)) e.push("ID_ChoferPredeterminado no corresponde a un registro existente.");
  return e;
}

export function validarChofer(d: { nombre: string; estado: string }): string[] {
  const e: string[] = [];
  if (!d.nombre) e.push("El campo Nombre es obligatorio.");
  if (!["Activo", "Inactivo"].includes(d.estado)) e.push("Estado no es un valor válido.");
  return e;
}

export function validarEstacion(d: { nombre: string; estado: string }, otras: { id: string; valor: string }[], id: string): string[] {
  const e: string[] = [];
  if (!d.nombre) e.push("El campo NombreEmpresa es obligatorio.");
  if (!["Activo", "Inactivo"].includes(d.estado)) e.push("Estado no es un valor válido.");
  if (unica(otras, id, d.nombre)) e.push("Ya existe una estación con ese nombre.");
  return e;
}

export function validarSeguro(d: { id_camion: string; tipo: string; periodicidad: string; inicio: string; fin: string; estado: string; prima: string; limite: string }, camiones: Set<string>): string[] {
  const e: string[] = [];
  if (!d.id_camion) e.push("El campo ID_Camion es obligatorio.");
  else if (!camiones.has(d.id_camion)) e.push("ID_Camion no corresponde a un registro existente.");
  if (!(TIPOS_SEGURO as readonly string[]).includes(d.tipo)) e.push("TipoSeguro no es un valor válido.");
  if (!(PERIODICIDADES as readonly string[]).includes(d.periodicidad)) e.push("Periodicidad no es un valor válido.");
  if (!["Activo", "Renovado", "Cancelado"].includes(d.estado)) e.push("Estado no es un valor válido.");
  for (const [campo, v] of [["FechaInicio", d.inicio], ["FechaFin", d.fin], ["FechaUltimoPago", d.limite]] as const) {
    if (campo !== "FechaUltimoPago" && !v) e.push(`El campo ${campo} es obligatorio.`);
    else if (v && !aIso(v)) e.push(`${campo} no contiene una fecha válida.`);
  }
  const i = aIso(d.inicio), f = aIso(d.fin);
  if (i && f && f < i) e.push("La fecha final no puede ser anterior a la fecha inicial.");
  if (d.prima && aNumero(d.prima, -1) < 0) e.push("El monto de la prima no puede ser negativo.");
  return e;
}

export function validarGasto(d: { fecha: string; tipo: string; litros: string; total: string; id_camion: string; boleta: string; id_chofer: string }, otras: { id: string; valor: string }[], id: string, camiones: Set<string>, choferes: Set<string>): string[] {
  const e: string[] = [];
  if (!d.fecha) e.push("El campo Fecha es obligatorio."); else if (!aIso(d.fecha)) e.push("Fecha no contiene una fecha válida.");
  if (!(COMBUSTIBLES as readonly string[]).includes(d.tipo)) e.push("TipoCombustible no es un valor válido.");
  if (!d.id_camion) e.push("El campo ID_Camion es obligatorio."); else if (!camiones.has(d.id_camion)) e.push("ID_Camion no corresponde a un registro existente.");
  if (!d.id_chofer) e.push("El campo ID_Chofer es obligatorio."); else if (!choferes.has(d.id_chofer)) e.push("ID_Chofer no corresponde a un registro existente.");
  if (!d.boleta) e.push("El campo NumeroBoleta es obligatorio.");
  if (aNumero(d.litros) <= 0 || aNumero(d.total) <= 0) e.push("Litros y total pagado deben ser mayores a cero.");
  if (unica(otras, id, d.boleta)) e.push("Ya existe una factura con ese número de boleta.");
  return e;
}
