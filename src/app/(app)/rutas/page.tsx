import type { Metadata } from "next";
import { Alerta, EncabezadoPagina, Stat } from "@/components/ui";
import { estaciones, leerConfig, viajes } from "@/lib/db/repo";
import { analizarRutas, conteoViajesPorRuta } from "@/lib/logica/rutas";
import { pluralizar } from "@/lib/logica/formato";
import { GestorRutas } from "./gestor-rutas";

export const metadata: Metadata = { title: "Rutas" };

export default async function PaginaRutas({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const [ests, cfg, vs] = await Promise.all([estaciones(), leerConfig(), viajes()]);
  const rutas = analizarRutas(cfg, ests, conteoViajesPorRuta(vs));
  const activas = ests.filter((e) => e.estado === "Activo").sort((a, b) => a.nombreempresa.localeCompare(b.nombreempresa, "es")).map((e) => ({ id: e.id_empresa, nombre: e.nombreempresa }));
  const ids = new Set(activas.map((e) => e.id));
  const prefill = q.ruta_salida && q.ruta_llegada && ids.has(q.ruta_salida) && ids.has(q.ruta_llegada) ? { salida: q.ruta_salida, llegada: q.ruta_llegada } : undefined;
  const n = Number(q.n ?? 0) || 0;
  const compartido = q.codigo ? rutas.filter((r) => r.codigo.toLowerCase() === q.codigo!.toLowerCase()) : [];
  const resumen = { total: rutas.length, listas: rutas.filter((r) => r.estado === "ok").length, problemas: rutas.filter((r) => r.estado !== "ok").length, compartidas: rutas.filter((r) => r.comparte_con.length).length };

  return (
    <>
      <EncabezadoPagina titulo="Rutas" subtitulo="Cada ruta es un par salida → llegada con su código, precio vigente y moneda. Los viajes toman el precio de aquí." />
      {q.guardada && <Alerta variante="success" titulo="Ruta guardada" mensaje={n ? `Se actualizaron ${pluralizar(n, "viaje pendiente", "viajes pendientes")} con el nuevo código y precio. Los viajes ya enviados conservan su precio.` : "No había viajes pendientes que actualizar."} />}
      {q.eliminada && <Alerta variante="success" mensaje="Ruta eliminada. Los viajes históricos conservan su código y precio." />}
      {compartido.length > 1 && <Alerta variante="info" titulo="Código compartido" mensaje={`El código ${compartido[0].codigo} lo usan ${compartido.length} rutas: ${compartido.map((r) => r.etiqueta).join(", ")}. Es normal cuando una empresa tiene varias bodegas con el mismo código.`} />}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat etiqueta="Rutas" valor={resumen.total} pista="registradas" tono="primary" />
        <Stat etiqueta="Listas para usar" valor={resumen.listas} pista="con código, precio y estaciones activas" tono="success" />
        <Stat etiqueta="Con problemas" valor={resumen.problemas} pista="revise la columna Estado" tono={resumen.problemas ? "warning" : "neutral"} />
        <Stat etiqueta="Comparten código" valor={resumen.compartidas} pista="varias bodegas, un mismo código" />
      </div>
      <GestorRutas estaciones={activas} rutas={rutas} prefill={prefill} />
    </>
  );
}
