import { describe, expect, it } from "vitest";
import type { RutaCfg, Viaje } from "@/lib/db/tipos";
import { generarMensajeContadora } from "./mensajes";
import { atajosDeFecha, avisosDeResultado, filtrarViajes, limpiarFiltros, prepararViaje, resumirViajes, validarViaje, type DatosViaje } from "./viajes";

const base = (o: Partial<Viaje>): Viaje => ({ id_viaje: "V", desde: null, hasta: null, semana: 1, id_salida: "A", id_llegada: "B", id_camion: "C", id_chofer: "H", contenedor: "", chasis: "", guiatirmanifiesto: "", estado: "Pendiente", fecharegistro: null, fecha: "2026-01-05", codigoruta: "51", precio: 85000, moneda: "CRC", empresatrabajo: "Maersk", categoria: "Viaje completo", enviada: false, ...o });
const datos = (o: Partial<DatosViaje> = {}): DatosViaje => ({ fecha: "2026-08-15", id_salida: "A", id_llegada: "B", id_camion: "C", id_chofer: "H", empresatrabajo: "TCC", categoria: "Viaje completo", contenedor: "", chasis: "", guiatirmanifiesto: "", ...o });
const rutas: RutaCfg[] = [{ salida: "A", llegada: "B", codigo: "51", precio: 85000, moneda: "CRC" }, { salida: "B", llegada: "A", codigo: "9", precio: "", moneda: "CRC" }];

describe("prepararViaje", () => {
  it("toma código, precio y moneda de la ruta y calcula la semana", () => {
    const { viaje, errores } = prepararViaje(datos(), rutas);
    expect(errores).toEqual([]);
    expect(viaje).toMatchObject({ codigoruta: "51", precio: 85000, moneda: "CRC", semana: 33, desde: "2026-08-15", hasta: "2026-08-15" });
  });
  it("explica si falta la ruta, el precio o la empresa", () => {
    expect(prepararViaje(datos({ id_salida: "X" }), rutas).errores.join(" ")).toContain("no tiene un código configurado");
    expect(prepararViaje(datos({ id_salida: "B", id_llegada: "A" }), rutas).errores.join(" ")).toContain("no tiene un precio vigente");
    expect(prepararViaje(datos({ empresatrabajo: "  " }), rutas).errores.join(" ")).toContain("empresa");
  });
  it("un viaje pendiente toma la tarifa nueva; uno enviado conserva la suya y no cambia de ruta", () => {
    const nuevas = [{ ...rutas[0], precio: 90000 }];
    expect(prepararViaje(datos(), nuevas, base({})).viaje.precio).toBe(90000);
    const enviado = base({ enviada: true, estado: "Enviado a contadora", precio: 85000 });
    expect(prepararViaje(datos(), nuevas, enviado).viaje.precio).toBe(85000);
    expect(prepararViaje(datos({ id_llegada: "Z" }), nuevas, enviado).errores.join(" ")).toContain("desmarque la casilla Enviada");
  });
});

describe("validarViaje", () => {
  const ex = { estaciones: new Set(["A", "B"]), camiones: new Set(["C"]), choferes: new Set(["H"]) };
  it("acepta un viaje completo y detecta referencias inexistentes", () => {
    const ok = prepararViaje(datos(), rutas).viaje;
    expect(validarViaje(ok, ex)).toEqual([]);
    expect(validarViaje({ ...ok, id_camion: "ZZ" }, ex).join(" ")).toContain("camión");
    expect(validarViaje({ ...ok, fecha: "31/02/2026" }, ex).join(" ")).toContain("fecha del viaje no es válida");
    expect(validarViaje({ ...ok, categoria: "Otra" }, ex).join(" ")).toContain("categoría");
  });
});

describe("filtros", () => {
  const v = [
    base({ id_viaje: "1", fecha: "2025-12-29", semana: 1, codigoruta: "51", contenedor: "MSKU-ÁÑO1", guiatirmanifiesto: "G1" }),
    base({ id_viaje: "2", fecha: "2026-01-02", semana: 1, codigoruta: "5", contenedor: "TEMU2", guiatirmanifiesto: "G2", moneda: "USD", precio: 900 }),
    base({ id_viaje: "3", fecha: "2026-03-02", semana: 10, codigoruta: "510", contenedor: "TEMU3", enviada: true, estado: "Enviado a contadora" }),
    base({ id_viaje: "4", fecha: "2025-01-02", semana: 1, codigoruta: "51", contenedor: "TEMU4" }),
  ];
  const n = (f: object) => filtrarViajes(v, f).length;
  it("el código es exacto", () => { expect([n({ codigo: "5" }), n({ codigo: "51" }), n({ codigo: "510" })]).toEqual([1, 2, 1]); });
  it("un buscador: documentos sin tildes y código exacto", () => {
    expect([n({ buscar: "temu" }), n({ buscar: "ano1" }), n({ buscar: "g2" }), n({ buscar: "5" }), n({ buscar: "51" })]).toEqual([3, 1, 1, 1, 2]);
  });
  it("la semana distingue el año ISO", () => {
    expect(n({ semana: "1" })).toBe(3);
    expect(n({ semana: "1", anio: "2026" })).toBe(2);
    expect(n({ semana: "1", anio: "2025" })).toBe(1);
    expect(avisosDeResultado(filtrarViajes(v, { semana: "1" }), { semana: "1" })[0]).toContain("2025 y 2026");
    expect(avisosDeResultado(filtrarViajes(v, { semana: "1", anio: "2026" }), { semana: "1", anio: "2026" })).toEqual([]);
  });
  it("rango de fechas, moneda, enviada y precio", () => {
    expect(n({ desde: "2026-01-01", hasta: "2026-12-31" })).toBe(2);
    expect(n({ moneda: "USD" })).toBe(1);
    expect([n({ enviada: "si" }), n({ enviada: "no" })]).toEqual([1, 3]);
    expect(n({ precio: "900" })).toBe(1);
  });
  it("los filtros inválidos se ignoran y se explican", () => {
    const { filtros, avisos } = limpiarFiltros({ desde: "hola", precio: "abc", semana: "x", categoria: "" });
    expect(filtros).toEqual({});
    expect(avisos.length).toBe(3);
    expect(limpiarFiltros({ desde: "2026-03-01", hasta: "2026-01-01" }).avisos[0]).toContain("posterior a «Hasta»");
    expect(n({ precio: "abc" })).toBe(4);
  });
  it("resumen con totales por moneda", () => {
    const r = resumirViajes(v);
    expect([r.total, r.pendientes, r.enviados]).toEqual([4, 3, 1]);
    expect(r.totales).toEqual([{ moneda: "CRC", texto: "₡255.000,00" }, { moneda: "USD", texto: "$900.00" }]);
  });
  it("atajos conservan los demás filtros", () => {
    const a = atajosDeFecha({ enviada: "no", categoria: "Ruptura" }, "2026-08-12");
    expect(a[0]).toMatchObject({ texto: "Esta semana", params: { categoria: "Ruptura", desde: "2026-08-10", hasta: "2026-08-16" } });
    expect(a[1].params).toMatchObject({ desde: "2026-08-01", hasta: "2026-08-31" });
    expect(a[2].params).toMatchObject({ desde: "2026-07-01", hasta: "2026-07-31" });
    expect(a[3].params).toEqual({ categoria: "Ruptura", enviada: "no" });
    expect(a[3].activo).toBe(true);
  });
});

describe("mensaje para la contadora", () => {
  it("agrupa por empresa y código con redacción determinista", () => {
    const f = (o = {}) => ({ empresatrabajo: "TCC", codigoruta: "58654", categoria: "Viaje completo", salida: "Monte Verde", llegada: "MB3", precio: 159437.49, moneda: "CRC", ...o });
    const m = generarMensajeContadora([f(), f(), f({ salida: "Carrusel", llegada: "Carrusel", codigoruta: "74745", categoria: "Ruptura", precio: 79718.75 })]);
    expect(m).toContain("Factura a TCC");
    expect(m).toContain("**58654**");
    expect(m).toContain("2 viajes completos de Monte Verde a MB3, a 159 437,49 colones cada uno.");
    expect(m).toContain("1 ruptura en Carrusel, a 79 718,75 colones.");
    expect(generarMensajeContadora([{ empresatrabajo: "TCC", codigoruta: "77", categoria: "Ruptura", salida: "Patio", llegada: "Patio", precio: 1000, moneda: "CRC" }])).toBe("Factura a TCC\n\n**77**\n1 ruptura en Patio, a 1 000,00 colones.");
    expect(generarMensajeContadora([f({ moneda: "USD", precio: 100, categoria: "Desvío" })])).toContain("1 desvío de Monte Verde a MB3, a 100,00 dólares.");
  });
});
