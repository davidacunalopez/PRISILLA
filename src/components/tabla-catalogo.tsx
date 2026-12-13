import Link from "next/link";
import type { ReactNode } from "react";
import { cambiarEstadoCatalogo } from "@/lib/acciones/catalogos";
import { InsigniaEstado } from "./ui";

export interface Columna<T> { titulo: string; celda: (f: T) => ReactNode; clase?: string }

/** Tabla de un catálogo con Editar y Archivar / Reactivar. */
export function TablaCatalogo<T extends { estado: string }>({ tabla, base, filas, columnas, id }: { tabla: string; base: string; filas: T[]; columnas: Columna<T>[]; id: (f: T) => string }) {
  return (
    <div className="table-wrap rounded-2xl border border-line bg-surface card-shadow">
      <table className="data w-full min-w-[640px] text-left text-sm">
        <thead className="bg-surface2"><tr>{columnas.map((c) => <th key={c.titulo} className="px-4 py-3">{c.titulo}</th>)}<th className="px-4 py-3">Estado</th><th className="px-4 py-3" /></tr></thead>
        <tbody>
          {filas.map((f) => (
            <tr key={id(f)} className={`border-t border-line hover:bg-surface2/70 ${f.estado !== "Activo" ? "opacity-70" : ""}`}>
              {columnas.map((c) => <td key={c.titulo} className={`px-4 py-3 ${c.clase ?? ""}`}>{c.celda(f)}</td>)}
              <td className="px-4 py-3"><InsigniaEstado estado={f.estado} /></td>
              <td className="whitespace-nowrap px-4 py-3 text-right">
                <Link href={`${base}/${id(f)}/editar`} className="mr-3 text-primary hover:underline">Editar</Link>
                <form action={cambiarEstadoCatalogo} className="inline">
                  <input type="hidden" name="tabla" value={tabla} /><input type="hidden" name="id" value={id(f)} /><input type="hidden" name="estado" value={f.estado === "Activo" ? "Inactivo" : "Activo"} />
                  <button type="submit" className="text-soft hover:underline">{f.estado === "Activo" ? "Archivar" : "Reactivar"}</button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
