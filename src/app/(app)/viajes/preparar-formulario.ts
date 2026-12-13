import { camiones, choferes, estaciones, leerConfig } from "@/lib/db/repo";
import { analizarRutas, opcionesDeRuta } from "@/lib/logica/rutas";
import type { Viaje } from "@/lib/db/tipos";
import { CATEGORIAS } from "@/lib/db/tipos";
import { aIso, hoyIso } from "@/lib/logica/fechas";
import { esEnviado } from "@/lib/logica/viajes";
import type { InicialViaje } from "@/components/formulario-viaje";

/** Datos que necesita el formulario del viaje (nuevo o edición). */
export async function datosFormulario(viaje: Viaje | null, repetir: Viaje | null) {
  const [ests, cams, chofs, cfg] = await Promise.all([estaciones(), camiones(), choferes(), leerConfig()]);
  const base = viaje ?? repetir;
  const par: [string, string] | null = base?.id_salida && base?.id_llegada ? [base.id_salida, base.id_llegada] : null;
  const rutasIniciales = opcionesDeRuta(analizarRutas(cfg, ests), viaje ? par : null);
  const activos = <T extends { estado: string }>(lista: T[], actual: string, id: (x: T) => string) => lista.filter((x) => x.estado === "Activo" || id(x) === actual);
  const inicial: InicialViaje = {
    id: viaje?.id_viaje ?? "", fecha: aIso(base?.fecha ?? base?.desde) ?? hoyIso(), id_salida: base?.id_salida ?? "", id_llegada: base?.id_llegada ?? "",
    categoria: base?.categoria || CATEGORIAS[0], empresatrabajo: base?.empresatrabajo ?? "", id_camion: base?.id_camion ?? "", id_chofer: base?.id_chofer ?? "",
    contenedor: viaje?.contenedor ?? "", chasis: viaje?.chasis ?? "", guiatirmanifiesto: viaje?.guiatirmanifiesto ?? "",
    codigoruta: viaje?.codigoruta ?? "", precio: viaje?.precio ?? null, moneda: viaje?.moneda || "CRC",
  };
  return {
    inicial, rutasIniciales,
    estaciones: ests.filter((e) => e.estado === "Activo").sort((a, b) => a.nombreempresa.localeCompare(b.nombreempresa, "es")).map((e) => ({ id: e.id_empresa, nombre: e.nombreempresa })),
    camiones: activos(cams, inicial.id_camion, (c) => c.id_camion).map((c) => ({ id: c.id_camion, placa: c.placa, chofer: chofs.some((h) => h.id_chofer === c.id_choferpredeterminado && h.estado === "Activo") ? c.id_choferpredeterminado : "", archivado: c.estado !== "Activo" })),
    choferes: activos(chofs, inicial.id_chofer, (c) => c.id_chofer).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map((c) => ({ id: c.id_chofer, nombre: c.nombre, archivado: c.estado !== "Activo" })),
    empresas: cfg.empresas_trabajo, categorias: [...CATEGORIAS], enviado: !!viaje && esEnviado(viaje),
  };
}
