import type { Viaje } from "@/lib/db/tipos";
import { mostrarFecha } from "./fechas";
import { esEnviado, fechaDe } from "./viajes";

export interface FilaExport { viaje: Viaje; salida: string; llegada: string; placa: string; chofer: string }

export const COLUMNAS_EXPORT = ["Fecha", "Semana", "Código de ruta", "Categoría", "Estación de salida", "Estación de llegada", "Empresa para la que se trabaja", "Precio", "Moneda", "Camión", "Chofer", "Contenedor", "Chasis", "Guía / TIR / Manifiesto", "Enviada"];

/** Evita que Excel interprete un texto como fórmula («=», «+», «-», «@»). */
const seguro = (v: string) => (/^[=+\-@]/.test(v) ? `'${v}` : v);

export type Celda = string | number;

export function celdasViaje(f: FilaExport): Celda[] {
  const v = f.viaje;
  return [
    mostrarFecha(fechaDe(v)) || String(v.fecha ?? ""), v.semana === null ? "" : `Semana ${v.semana}`, seguro(v.codigoruta ?? ""), v.categoria || "Viaje completo",
    seguro(f.salida), seguro(f.llegada), seguro(v.empresatrabajo ?? ""), v.precio ?? "", v.moneda || "CRC", seguro(f.placa), seguro(f.chofer),
    seguro(v.contenedor ?? ""), seguro(v.chasis ?? ""), seguro(v.guiatirmanifiesto ?? ""), esEnviado(v) ? "Sí" : "No",
  ];
}

const campoCsv = (c: Celda) => { const t = String(c); return /[;"\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };

/** CSV con «;» y BOM UTF-8 (se abre bien en Excel en español). */
export function csvViajes(filas: FilaExport[]): string {
  return "﻿" + [COLUMNAS_EXPORT, ...filas.map(celdasViaje)].map((fila) => fila.map(campoCsv).join(";")).join("\n") + "\n";
}

export const nombreExport = (extension: string, ahora = new Date()) => `bitacora_viajes_${ahora.toISOString().replace(/[-:T]/g, "").slice(0, 14)}.${extension}`;
