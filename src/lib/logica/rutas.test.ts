import { describe, expect, it } from "vitest";
import type { Estacion, RutaCfg, Viaje } from "@/lib/db/tipos";
import { analizarRutas, aplicarRuta, conteoViajesPorRuta, opcionesDeRuta, validarDatosRuta, validarRuta, vistaPreviaRuta, estacionesMencionadas } from "./rutas";

const est = (id: string, nombre: string, estado = "Activo"): Estacion => ({ id_empresa: id, nombreempresa: nombre, contacto: "", telefono: "", email: "", notas: "", estado });
const estaciones = [est("E1", "Puerto Moín"), est("E2", "Planta Alajuela"), est("E3", "Vieja", "Inactivo"), est("E4", "Caldera")];
const viaje = (o: Partial<Viaje>): Viaje => ({ id_viaje: "V", desde: null, hasta: null, semana: 1, id_salida: "E1", id_llegada: "E2", id_camion: "", id_chofer: "", contenedor: "", chasis: "", guiatirmanifiesto: "", estado: "Pendiente", fecharegistro: null, fecha: "2026-01-05", codigoruta: "51", precio: 100, moneda: "CRC", empresatrabajo: "M", categoria: "Viaje completo", enviada: false, ...o });
const rutas: RutaCfg[] = [
  { salida: "E1", llegada: "E2", codigo: "51", precio: 85000, moneda: "CRC" },
  { salida: "E2", llegada: "E1", codigo: "51", precio: 85000, moneda: "CRC" },
  { salida: "E4", llegada: "E2", codigo: "", precio: "", moneda: "CRC" },
];

describe("precios y validación de rutas", () => {
  it("rechaza precios inválidos", () => {
    for (const p of ["inf", "nan", "0", "-5", "0.001", "abc", "", "2000000000"]) expect(validarDatosRuta("X", p, "CRC"), p).not.toEqual([]);
    for (const p of ["1500", "85.000,50", "1,500.50", "0.01"]) expect(validarDatosRuta("X", p, "CRC"), p).toEqual([]);
    expect(validarDatosRuta("", "10", "CRC")).not.toEqual([]);
    expect(validarDatosRuta("X".repeat(51), "10", "CRC")).not.toEqual([]);
    expect(validarDatosRuta("X", "10", "EUR")).not.toEqual([]);
  });
  it("no acepta estaciones archivadas ni inexistentes", () => {
    expect(validarRuta("E1", "E3", "X", "10", "CRC", estaciones).join(" ")).toContain("está archivada");
    expect(validarRuta("E1", "NO", "X", "10", "CRC", estaciones).join(" ")).toContain("estación de llegada válida");
    expect(validarRuta("E1", "E2", "X", "10", "CRC", estaciones)).toEqual([]);
  });
});

describe("análisis", () => {
  const conteos = conteoViajesPorRuta([viaje({}), viaje({}), viaje({ enviada: true, estado: "Enviado a contadora" }), viaje({ id_salida: "E2", id_llegada: "E1" })]);
  const a = analizarRutas({ rutas_configuradas: rutas }, estaciones, conteos);
  it("marca estado, conteo de viajes y códigos compartidos", () => {
    const r12 = a.find((r) => r.salida_id === "E1")!;
    expect(r12.estado).toBe("ok");
    expect([r12.viajes_total, r12.viajes_pendientes]).toEqual([3, 2]);
    expect(r12.comparte_con).toEqual(["Planta Alajuela → Puerto Moín"]);
    expect(a.find((r) => r.salida_id === "E4")!.estado).toBe("sin_codigo");
  });
  it("detecta estación archivada o eliminada", () => {
    const x = analizarRutas({ rutas_configuradas: [{ salida: "E1", llegada: "E3", codigo: "1", precio: 5, moneda: "CRC" }, { salida: "E1", llegada: "NOPE", codigo: "2", precio: 0, moneda: "EUR" }] }, estaciones);
    expect(x.map((r) => r.estado).sort()).toEqual(["archivada", "falta"]);
    expect(x.flatMap((r) => r.problemas).join(" ")).toContain("ya no existe");
  });
  it("las opciones del viaje son solo rutas listas (más la histórica)", () => {
    expect(opcionesDeRuta(a).map((o) => o.codigo)).toEqual(["51", "51"]);
    expect(opcionesDeRuta(a, ["E4", "E2"]).some((o) => o.historica)).toBe(true);
  });
  it("vista previa: pendientes, cambios y código compartido", () => {
    const vp = vistaPreviaRuta(a, "E1", "E2", "51", "90000", "CRC");
    expect(vp).toMatchObject({ existe: true, pendientes: 2, enviados: 1, cambia_precio: true, cambia_codigo: false });
    expect(vp.precio_nuevo_txt).toBe("₡90.000,00");
    expect(vistaPreviaRuta(a, "E1", "E2", "51", "85000", "CRC").cambia_precio).toBe(false);
    const nueva = vistaPreviaRuta(a, "E1", "E4", "51", "100", "CRC");
    expect(nueva.existe).toBe(false);
    expect(nueva.comparte_con.length).toBe(2);
  });
});

describe("guardar y buscar", () => {
  it("el par exacto actualiza; otro par crea; el código compartido se avisa", () => {
    const r1 = aplicarRuta(rutas, "E1", "E2", "51", 90000, "CRC");
    expect([r1.creada, r1.rutas.length, r1.rutas[0].precio, r1.antes?.precio]).toEqual([false, 3, 90000, 85000]);
    const r2 = aplicarRuta(rutas, "E1", "E4", "51", 1000, "CRC");
    expect([r2.creada, r2.rutas.length, r2.codigoCompartido]).toEqual([true, 4, true]);
    expect(aplicarRuta(rutas, "E1", "E4", "NUEVO", 1000, "CRC").codigoCompartido).toBe(false);
  });
  it("encuentra estaciones nombradas en un texto, el nombre más largo primero", () => {
    const mas = [...estaciones, est("E5", "Montebello"), est("E6", "Montebello 3")];
    expect(estacionesMencionadas("ruta de Montebello 3 a Caldera", mas).map((e) => e.nombreempresa)).toEqual(["Montebello 3", "Caldera"]);
    expect(estacionesMencionadas("¿cuánta gasolina gastamos?", mas)).toEqual([]);
  });
});
