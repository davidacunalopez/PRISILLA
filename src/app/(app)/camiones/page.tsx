import type { Metadata } from "next";
import Link from "next/link";
import { MensajeOk } from "@/components/mensaje-ok";
import { TablaCatalogo } from "@/components/tabla-catalogo";
import { BOTON_PRIMARIO, EncabezadoPagina, Vacio } from "@/components/ui";
import { Icono } from "@/components/icono";
import { camiones, choferes } from "@/lib/db/repo";

export const metadata: Metadata = { title: "Camiones" };

export default async function PaginaCamiones({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  const { ok, error } = await searchParams;
  const [cams, chofs] = await Promise.all([camiones(), choferes()]);
  const nombres = new Map(chofs.map((c) => [c.id_chofer, c.nombre]));
  const filas = [...cams].sort((a, b) => Number(a.estado !== "Activo") - Number(b.estado !== "Activo") || a.placa.localeCompare(b.placa));
  return (
    <>
      <EncabezadoPagina titulo="Camiones" subtitulo="La flota y su chofer habitual." acciones={<Link href="/camiones/nuevo" className={BOTON_PRIMARIO}><Icono nombre="plus" className="h-4 w-4" /> Nuevo camión</Link>} />
      <MensajeOk ok={ok} error={error} />
      {filas.length ? (
        <TablaCatalogo etiqueta="camiones" tabla="camiones" base="/camiones" filas={filas} id={(c) => c.id_camion} columnas={[
          { titulo: "Placa", celda: (c) => c.placa, clase: "font-semibold" }, { titulo: "Marca / modelo", celda: (c) => [c.marca, c.modelo].filter(Boolean).join(" ") },
          { titulo: "Año", celda: (c) => c.anio ?? "—", valor: (c) => c.anio }, { titulo: "Chofer habitual", celda: (c) => nombres.get(c.id_choferpredeterminado) ?? "—" },
          { titulo: "Capacidad", celda: (c) => c.capacidad || "—", oculta: true }, { titulo: "Notas", celda: (c) => c.notas || "—", oculta: true },
        ]} />
      ) : <Vacio texto="Todavía no hay camiones registrados." href="/camiones/nuevo" etiqueta="Registrar camión" icono="truck" />}
    </>
  );
}
