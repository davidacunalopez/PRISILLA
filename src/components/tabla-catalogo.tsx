import Link from "next/link";
import type { ReactNode } from "react";
import { cambiarEstadoCatalogo } from "@/lib/acciones/catalogos";
import { TablaDatos, type ColumnaTabla, type FilaTabla } from "./tabla-datos";
import { InsigniaEstado } from "./ui";

export interface Columna<T> { titulo: string; celda: (f: T) => ReactNode; clase?: string; /** Valor simple para ordenar/buscar si la celda no es texto. */ valor?: (f: T) => string | number | null; oculta?: boolean }

/** Tabla de un catálogo (camiones, choferes, estaciones) con Editar y Archivar / Reactivar, sobre la tabla estándar. */
export function TablaCatalogo<T extends { estado: string }>({ tabla, base, filas, columnas, id, etiqueta }: { tabla: string; base: string; filas: T[]; columnas: Columna<T>[]; id: (f: T) => string; etiqueta?: string }) {
  const cols: ColumnaTabla[] = [
    ...columnas.map((c, i) => ({ clave: `c${i}`, titulo: c.titulo, clase: c.clase, oculta: c.oculta, fija: i === 0 })),
    { clave: "estado", titulo: "Estado" },
  ];
  const datos: FilaTabla[] = filas.map((f) => {
    const celdas: Record<string, ReactNode> = { estado: <InsigniaEstado estado={f.estado} /> };
    const valores: Record<string, string | number | null> = { estado: f.estado };
    columnas.forEach((c, i) => { celdas[`c${i}`] = c.celda(f); if (c.valor) valores[`c${i}`] = c.valor(f); });
    return {
      id: id(f), celdas, valores, apagada: f.estado !== "Activo",
      acciones: (
        <>
          <Link href={`${base}/${id(f)}/editar`} className="text-primary hover:underline">Editar</Link>
          <form action={cambiarEstadoCatalogo} className="inline">
            <input type="hidden" name="tabla" value={tabla} /><input type="hidden" name="id" value={id(f)} /><input type="hidden" name="estado" value={f.estado === "Activo" ? "Inactivo" : "Activo"} />
            <button type="submit" className="text-soft hover:underline">{f.estado === "Activo" ? "Archivar" : "Reactivar"}</button>
          </form>
        </>
      ),
    };
  });
  return <TablaDatos id={tabla} columnas={cols} filas={datos} etiqueta={etiqueta ?? tabla} />;
}
