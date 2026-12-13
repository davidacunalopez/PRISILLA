import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { Alerta, BOTON_ACENTO, EncabezadoPagina, Vacio } from "@/components/ui";
import { Icono } from "@/components/icono";
import { camiones, choferes, estaciones, leerConfig, viajes as leerViajes } from "@/lib/db/repo";
import { CATEGORIAS } from "@/lib/db/tipos";
import { hoyIso, mostrarFecha } from "@/lib/logica/fechas";
import { formatoMoneda, normalizar } from "@/lib/logica/formato";
import { anioIso, atajosDeFecha, avisosDeResultado, esEnviado, fechaDe, filtrarViajes, limpiarFiltros } from "@/lib/logica/viajes";
import { perfilActual } from "@/lib/db/repo";
import { FiltrosViajes } from "./filtros-viajes";
import { ListaViajes, type FilaViaje } from "./lista-viajes";
import { resumirViajes } from "@/lib/logica/viajes";
import { leerParamsTabla, procesarTabla } from "@/lib/logica/tabla";

export const metadata: Metadata = { title: "Viajes" };

const MENSAJES: Record<string, string> = {
  creado: "Registro guardado correctamente.", actualizado: "Cambios guardados correctamente.", eliminado: "Registro eliminado correctamente.",
};

export default async function PaginaViajes({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  const { filtros, avisos } = limpiarFiltros(q);
  const [vs, ests, cams, chofs, cfg] = await Promise.all([leerViajes(), estaciones(), camiones(), choferes(), leerConfig()]);
  await perfilActual();
  const encontrados = filtrarViajes(vs, filtros);
  const nombres = new Map(ests.map((e) => [e.id_empresa, e.nombreempresa]));
  const placas = new Map(cams.map((c) => [c.id_camion, c.placa]));
  const personas = new Map(chofs.map((c) => [c.id_chofer, c.nombre]));

  // Solo la página visible viaja al navegador: busca, ordena y pagina aquí (los parámetros t_* van en la URL).
  const params = leerParamsTabla(q, Number((await cookies()).get("bitacora-n-viajes")?.value) || undefined);
  const ruta = (v: (typeof vs)[number]) => { const s = nombres.get(v.id_salida) ?? v.id_salida, l = nombres.get(v.id_llegada) ?? v.id_llegada; return s === l ? s : `${s} → ${l}`; };
  const pagina = procesarTabla(encontrados, params, {
    valores: (v) => ({ fecha: fechaDe(v) ?? "", semana: v.semana, codigo: v.codigoruta, categoria: v.categoria, ruta: ruta(v), empresa: v.empresatrabajo, precio: v.precio, enviada: esEnviado(v) ? 1 : 0, camion: placas.get(v.id_camion) ?? "", chofer: personas.get(v.id_chofer) ?? "", contenedor: v.contenedor, chasis: v.chasis, guia: v.guiatirmanifiesto, estado: v.estado }),
    buscar: (v) => mostrarFecha(v.fecha ?? v.desde),
    ordenPorDefecto: { clave: "fecha", desc: true },
  });

  const filas: FilaViaje[] = pagina.items.map((v) => ({
    id: v.id_viaje, fecha_iso: fechaDe(v) ?? "", precio_num: v.precio, fecha_txt: mostrarFecha(v.fecha ?? v.desde), semana: v.semana, codigo: v.codigoruta, categoria: v.categoria,
    salida: nombres.get(v.id_salida) ?? v.id_salida, llegada: nombres.get(v.id_llegada) ?? v.id_llegada, empresa: v.empresatrabajo,
    precio_txt: v.precio === null ? "—" : formatoMoneda(v.precio, v.moneda || "CRC"), enviada: esEnviado(v), placa: placas.get(v.id_camion) ?? v.id_camion,
    chofer: personas.get(v.id_chofer) ?? v.id_chofer, contenedor: v.contenedor, chasis: v.chasis, guia: v.guiatirmanifiesto, estado: v.estado,
  }));

  // Opciones de los filtros: rutas que ya tienen viajes, todas las estaciones (también archivadas) y los años con viajes.
  const pares = new Map<string, { codigo: string; n: number }>();
  for (const v of [...vs].sort((a, b) => (fechaDe(a) ?? "").localeCompare(fechaDe(b) ?? ""))) {
    if (!v.id_salida || !v.id_llegada) continue;
    const k = `${v.id_salida}|${v.id_llegada}`;
    const d = pares.get(k) ?? { codigo: "", n: 0 };
    d.n++; if (v.codigoruta) d.codigo = v.codigoruta;
    pares.set(k, d);
  }
  const rutas = [...pares.entries()].map(([value, d]) => {
    const [s, l] = value.split("|");
    const sn = nombres.get(s) ?? s, ln = nombres.get(l) ?? l;
    return { value, label: `${d.codigo ? d.codigo + " · " : ""}${s === l ? sn : `${sn} → ${ln}`}`, detail: `${d.n} viaje${d.n === 1 ? "" : "s"}`, busqueda: `${d.codigo} ${sn} ${ln}` };
  }).sort((a, b) => normalizar(a.label).localeCompare(normalizar(b.label)));
  const opciones = {
    rutas, iaLista: !!process.env.GEMINI_API_KEY && /^(1|true|yes|si|sí)$/i.test(process.env.GEMINI_ENABLED ?? ""),
    estaciones: ests.map((e) => ({ id: e.id_empresa, nombre: e.nombreempresa, archivada: e.estado !== "Activo" })).sort((a, b) => normalizar(a.nombre).localeCompare(normalizar(b.nombre))),
    anios: [...new Set(vs.map(anioIso).filter((a): a is number => !!a))].sort((a, b) => b - a),
    empresas: cfg.empresas_trabajo, categorias: [...CATEGORIAS], monedas: ["CRC", "USD"],
  };
  const avanzados = ["semana", "anio", "categoria", "salida", "llegada", "empresa_trabajo", "moneda", "precio", "codigo"].some((k) => k in filtros);
  const resumen = resumirViajes(encontrados);

  return (
    <>
      <EncabezadoPagina seccion="Viajes" titulo="Bitácora" subtitulo="Registre rutas, precios y datos operativos; filtre y exporte la bitácora para la contadora."
        acciones={<Link href="/viajes/nuevo" className={BOTON_ACENTO + " px-6 py-3 shadow-lg"}><Icono nombre="plus" className="h-5 w-5" /> Registrar nuevo viaje</Link>} />
      {q.ok && MENSAJES[q.ok] && <Alerta variante="success" mensaje={MENSAJES[q.ok]} />}
      {q.ok === "lote_enviado" && <Alerta variante="success" mensaje={`${q.n ?? 0} viaje(s) marcados como enviados a la contadora. Sus precios quedaron congelados.`} />}
      {q.error && <Alerta variante="danger" mensaje="No se pudo completar la acción. Intente de nuevo." />}
      {[...avisos, ...avisosDeResultado(encontrados, filtros)].length > 0 && <Alerta variante="warning" titulo="Revise los filtros" items={[...avisos, ...avisosDeResultado(encontrados, filtros)]} />}
      <FiltrosViajes filtros={filtros} atajos={atajosDeFecha(filtros, hoyIso())} opciones={opciones} avanzadosActivos={avanzados} />
      {encontrados.length > 0 ? (
        <>
          <p className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-soft">
            <span className="font-semibold text-ink">{resumen.total} viaje(s) en el filtro actual.</span><span>{resumen.pendientes} pendientes</span><span>{resumen.enviados} enviados</span>
            {resumen.totales.map((t) => <span key={t.moneda} className="rounded-full bg-primary/10 px-2.5 py-0.5 font-semibold text-primary">Total {t.texto} {t.moneda}</span>)}
          </p>
          <ListaViajes filas={filas} servidor={{ total: pagina.total, sinBuscar: pagina.sinBuscar, pagina: pagina.pagina, n: params.n, q: params.q, orden: pagina.orden, desc: pagina.desc }} />
        </>
      ) : <Vacio texto="No hay viajes con esos filtros." href="/viajes/nuevo" etiqueta="Registrar viaje" icono="route" />}
    </>
  );
}
