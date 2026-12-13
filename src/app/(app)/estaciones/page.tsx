import type { Metadata } from "next";
import Link from "next/link";
import { MensajeOk } from "@/components/mensaje-ok";
import { TablaCatalogo } from "@/components/tabla-catalogo";
import { BOTON_PRIMARIO, EncabezadoPagina, Vacio } from "@/components/ui";
import { Icono } from "@/components/icono";
import { estaciones } from "@/lib/db/repo";

export const metadata: Metadata = { title: "Estaciones" };

export default async function PaginaEstaciones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const filas = [...(await estaciones())].sort((a, b) => Number(a.estado !== "Activo") - Number(b.estado !== "Activo") || a.nombreempresa.localeCompare(b.nombreempresa, "es"));
  return (
    <>
      <EncabezadoPagina titulo="Estaciones" subtitulo="Puntos de salida y llegada de las rutas." acciones={<Link href="/estaciones/nuevo" className={BOTON_PRIMARIO}><Icono nombre="plus" className="h-4 w-4" /> Nueva estación</Link>} />
      <MensajeOk ok={ok} error={error} />
      {filas.length ? <TablaCatalogo tabla="estaciones" base="/estaciones" filas={filas} id={(e) => e.id_empresa} columnas={[{ titulo: "Nombre", celda: (e) => e.nombreempresa, clase: "font-semibold" }, { titulo: "Contacto", celda: (e) => e.contacto || "—" }, { titulo: "Teléfono", celda: (e) => e.telefono || "—" }, { titulo: "Correo", celda: (e) => e.email || "—", clase: "break-all" }, { titulo: "Notas", celda: (e) => e.notas || "—", oculta: true }]} />
        : <Vacio texto="Todavía no hay estaciones registradas." href="/estaciones/nuevo" etiqueta="Registrar estación" icono="building" />}
    </>
  );
}
