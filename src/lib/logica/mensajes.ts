import { aNumero } from "./formato";

export interface FilaMensaje {
  empresatrabajo: string; codigoruta: string; categoria: string; salida: string; llegada: string; precio: number | null; moneda: string;
}

const dinero = (precio: unknown, moneda: string) => {
  const [entero, dec] = aNumero(precio).toFixed(2).split(".");
  return `${entero.replace(/\B(?=(\d{3})+(?!\d))/g, " ")},${dec} ${moneda === "USD" ? "dólares" : "colones"}`;
};

const FORMAS: Record<string, [string, string]> = { "Viaje completo": ["viaje completo", "viajes completos"], "Desvío": ["desvío", "desvíos"], Ruptura: ["ruptura", "rupturas"] };
const descripcion = (n: number, categoria: string) => { const c = categoria || "Viaje completo"; const f = FORMAS[c] ?? [c.toLowerCase(), c.toLowerCase()]; return n === 1 ? f[0] : f[1]; };

/** Agrupa por empresa y código sin delegar cifras ni cálculos a la IA. */
export function generarMensajeContadora(filas: FilaMensaje[]): string {
  const grupos = new Map<string, Map<string, FilaMensaje[]>>();
  for (const f of filas) {
    const empresa = f.empresatrabajo || "Sin empresa especificada";
    const clave = JSON.stringify([f.codigoruta || "Sin código", f.categoria || "Viaje completo", f.salida || "", f.llegada || "", aNumero(f.precio), f.moneda || "CRC"]);
    const g = grupos.get(empresa) ?? new Map();
    g.set(clave, [...(g.get(clave) ?? []), f]);
    grupos.set(empresa, g);
  }
  const bloques: string[] = [];
  for (const empresa of [...grupos.keys()].sort((a, b) => a.localeCompare(b, "es", { sensitivity: "base" }))) {
    const lineas = [`Factura a ${empresa}`];
    const items = [...grupos.get(empresa)!.entries()].map(([k, v]) => [JSON.parse(k) as [string, string, string, string, number, string], v] as const);
    items.sort((a, b) => a[0][0].toLowerCase().localeCompare(b[0][0].toLowerCase()));
    for (const [[codigo, categoria, salida, llegada, precio, moneda], viajes] of items) {
      const n = viajes.length;
      const trayecto = salida === llegada ? `en ${salida}` : `de ${salida} a ${llegada}`;
      lineas.push("", `**${codigo}**`, `${n} ${descripcion(n, categoria)} ${trayecto}, a ${dinero(precio, moneda)}${n > 1 ? " cada uno" : ""}.`);
    }
    bloques.push(lineas.join("\n"));
  }
  return bloques.join("\n\n");
}
