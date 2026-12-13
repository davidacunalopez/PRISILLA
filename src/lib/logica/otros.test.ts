import { describe, expect, it } from "vitest";
import type { Camion, Chofer, Gasto, Seguro } from "@/lib/db/tipos";
import { resumenAlertas } from "./alertas";
import { normalizarMarca, validarCamion, validarEstacion, validarGasto, validarSeguro } from "./catalogos";
import { analiticaGasolina, completarGasto } from "./gasolina";

const cam = (id: string, placa: string): Camion => ({ id_camion: id, placa, marca: "M", modelo: "", anio: null, capacidad: "", estado: "Activo", notas: "", id_choferpredeterminado: "" });
const seg = (o: Partial<Seguro>): Seguro => ({ id_seguro: "S", id_camion: "C1", tiposeguro: "Auto", aseguradora: "INS", numeropoliza: "", periodicidad: "Mensual", fechainicio: null, fechafin: null, montoprima: null, moneda: "CRC", estado: "Activo", fechaultimopago: null, notas: "", ...o });
const u = { umbral_rojo_dias: 7, umbral_amarillo_dias: 28 };

describe("alertas de pólizas", () => {
  const hoy = "2026-06-01";
  const r = resumenAlertas([seg({ id_seguro: "1", fechafin: "2026-06-04" }), seg({ id_seguro: "2", fechafin: "2026-05-30" }), seg({ id_seguro: "3", fechafin: "2026-06-20" }), seg({ id_seguro: "4", fechafin: "2026-09-01" }), seg({ id_seguro: "5", fechafin: "2026-06-02", estado: "Renovado" }), seg({ id_seguro: "6", fechafin: null })], [cam("C1", "CL-1")], u, hoy);
  it("clasifica y ordena por urgencia; ignora las no activas", () => {
    expect(r.todos.map((s) => s.id_seguro)).toEqual(["2", "1", "3", "4", "6"]);
    expect([r.rojos.length, r.amarillos.length, r.verdes.length, r.vencidos.length]).toEqual([2, 1, 1, 1]);
    expect(r.todos[0]).toMatchObject({ placa: "CL-1", urgencia: "Venció hace 2 días", fecha_fin_txt: "30/05/2026" });
  });
});

describe("gasolina", () => {
  const g = (o: Partial<Gasto>): Gasto => ({ id_registro: "G", fecha: "2026-01-10", tipocombustible: "Diesel", cantidadcomprada: 100, id_camion: "C1", numeroboleta: "1", id_chofer: "H1", montototal: 65000, precioporlitro: 650, moneda: "CRC", ...o });
  const choferes: Chofer[] = [{ id_chofer: "H1", nombre: "Ana", telefono: "", licencia: "", estado: "Activo" }];
  it("totales, comparación mensual y participación", () => {
    const a = analiticaGasolina([g({}), g({ fecha: "2026-02-03", montototal: 78000, cantidadcomprada: 100 }), g({ fecha: "2026-02-20", tipocombustible: "Super", montototal: 22000, cantidadcomprada: 25 })], [cam("C1", "CL-1")], choferes);
    expect(a.resumen).toMatchObject({ total_txt: "₡165.000,00", litros: "225.00", facturas: 3, ultimo_mes: "Febrero 2026", variacion_mes: 53.8, variacion_mes_txt: "53.8% más" });
    expect(a.meses.map((m) => m.etiqueta)).toEqual(["Enero 2026", "Febrero 2026"]);
    expect(a.meses[1]).toMatchObject({ pct: 100, participacion: 60.6 });
    expect(a.tipos[0].etiqueta).toBe("Diesel");
    expect(a.choferes[0].etiqueta).toBe("Ana");
    expect(a.camiones[0].etiqueta).toBe("CL-1");
  });
  it("sin datos no rompe", () => {
    const a = analiticaGasolina([], [], []);
    expect(a.resumen).toMatchObject({ total_txt: "₡0,00", precio_promedio_txt: "—", variacion_mes_txt: "Sin comparación", ultimo_mes: "Sin datos" });
  });
  it("precio por litro calculado", () => expect(completarGasto("40", "26000")).toEqual({ cantidadcomprada: 40, montototal: 26000, precioporlitro: 650 }));
});

describe("validaciones de catálogos", () => {
  it("camión: placa única, año y chofer válidos", () => {
    const base = { placa: "ABC123", marca: "Hino", estado: "Activo", anio: "2020", chofer: "" };
    expect(validarCamion(base, [{ id: "X", valor: "abc123" }], "", 2026, new Set())).toContain("Ya existe un camión con esa placa.");
    expect(validarCamion(base, [{ id: "X", valor: "abc123" }], "X", 2026, new Set())).toEqual([]); // editando el mismo
    expect(validarCamion({ ...base, anio: "1850" }, [], "", 2026, new Set()).join()).toContain("año válido");
    expect(validarCamion({ ...base, chofer: "H9" }, [], "", 2026, new Set()).join()).toContain("ID_ChoferPredeterminado");
  });
  it("marca: usa la ya registrada sin importar mayúsculas", () => {
    expect(normalizarMarca(" hino ", { marcas_camiones: ["Hino"] }, [])).toEqual({ marca: "Hino", esNueva: false, errores: [] });
    expect(normalizarMarca("Scania", { marcas_camiones: ["Hino"] }, ["Volvo"])).toMatchObject({ marca: "Scania", esNueva: true });
    expect(normalizarMarca("x".repeat(51), { marcas_camiones: [] }, []).errores.length).toBe(1);
  });
  it("estación única; póliza con fechas y prima; factura con litros y total", () => {
    expect(validarEstacion({ nombre: "Caldera", estado: "Activo" }, [{ id: "E", valor: "CALDERA" }], "")).toContain("Ya existe una estación con ese nombre.");
    const ok = { id_camion: "C1", tipo: "Auto", periodicidad: "Mensual", inicio: "2026-01-01", fin: "2026-01-31", estado: "Activo", prima: "100", limite: "" };
    expect(validarSeguro(ok, new Set(["C1"]))).toEqual([]);
    expect(validarSeguro({ ...ok, fin: "2025-12-31" }, new Set(["C1"])).join()).toContain("anterior");
    expect(validarSeguro({ ...ok, prima: "-5", limite: "99/99/9999" }, new Set(["C1"])).length).toBe(2);
    const gok = { fecha: "2026-01-01", tipo: "Diesel", litros: "10", total: "6500", id_camion: "C1", boleta: "B1", id_chofer: "H1" };
    expect(validarGasto(gok, [], "", new Set(["C1"]), new Set(["H1"]))).toEqual([]);
    expect(validarGasto({ ...gok, litros: "0" }, [{ id: "G2", valor: "b1" }], "", new Set(["C1"]), new Set(["H1"])).length).toBe(2);
  });
});
