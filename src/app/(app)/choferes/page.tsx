import type { Metadata } from "next";
import Link from "next/link";
import { MensajeOk } from "@/components/mensaje-ok";
import { TablaCatalogo } from "@/components/tabla-catalogo";
import { BOTON_PRIMARIO, EncabezadoPagina, Vacio } from "@/components/ui";
import { Icono } from "@/components/icono";
import { choferes } from "@/lib/db/repo";

export const metadata: Metadata = { title: "Choferes" };

export default async function PaginaChoferes({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const filas = [...(await choferes())].sort((a, b) => Number(a.estado !== "Activo") - Number(b.estado !== "Activo") || a.nombre.localeCompare(b.nombre, "es"));
  return (
    <>
      <EncabezadoPagina titulo="Choferes" subtitulo="Catálogo para la bitácora; se archivan sin perder el historial." acciones={<Link href="/choferes/nuevo" className={BOTON_PRIMARIO}><Icono nombre="plus" className="h-4 w-4" /> Nuevo chofer</Link>} />
      <MensajeOk ok={ok} error={error} />
      {filas.length ? <TablaCatalogo tabla="choferes" base="/choferes" filas={filas} id={(c) => c.id_chofer} columnas={[{ titulo: "Nombre", celda: (c) => c.nombre, clase: "font-semibold" }, { titulo: "Teléfono", celda: (c) => c.telefono || "—" }, { titulo: "Licencia", celda: (c) => c.licencia || "—" }]} />
        : <Vacio texto="Todavía no hay choferes registrados." href="/choferes/nuevo" etiqueta="Registrar chofer" icono="users" />}
    </>
  );
}
