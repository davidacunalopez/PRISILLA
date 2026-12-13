import { describe, expect, it } from "vitest";
import { aIso, diasRestantes, diferenciaDias, etiquetaUrgencia, hoyIso, mostrarFecha, semanaIso, semaforo, sumarDias, sumarMeses } from "./fechas";

describe("fechas", () => {
  it("lee los formatos habituales y rechaza fechas imposibles", () => {
    expect(aIso("2026-08-15")).toBe("2026-08-15");
    expect(aIso("15/08/2026")).toBe("2026-08-15");
    expect(aIso("5-8-2026")).toBe("2026-08-05");
    expect(aIso("2026-08-15T10:00:00Z")).toBe("2026-08-15");
    expect(aIso("2026-02-30")).toBeNull();
    expect(aIso("hola")).toBeNull();
    expect(aIso("")).toBeNull();
    expect(aIso(null)).toBeNull();
  });
  it("muestra dd/mm/aaaa", () => expect(mostrarFecha("2026-01-05")).toBe("05/01/2026"));
  it("suma días y meses respetando fin de mes", () => {
    expect(sumarDias("2026-12-30", 3)).toBe("2027-01-02");
    expect(sumarMeses("2026-01-31", 1)).toBe("2026-02-28");
    expect(sumarMeses("2026-11-15", 3)).toBe("2027-02-15");
    expect(diferenciaDias("2026-03-01", "2026-02-01")).toBe(28);
  });
  it("calcula la semana ISO con su año", () => {
    expect(semanaIso("2025-12-29")).toEqual({ anio: 2026, semana: 1 });
    expect(semanaIso("2026-01-02")).toEqual({ anio: 2026, semana: 1 });
    expect(semanaIso("2026-01-05")).toEqual({ anio: 2026, semana: 2 });
    expect(semanaIso("2025-01-02")).toEqual({ anio: 2025, semana: 1 });
    expect(semanaIso("2026-12-28")).toEqual({ anio: 2026, semana: 53 });
    expect(semanaIso("2026-08-15")).toEqual({ anio: 2026, semana: 33 });
  });
  it("semáforo con los umbrales configurados", () => {
    const u = { umbral_rojo_dias: 7, umbral_amarillo_dias: 28 };
    const hoy = "2026-06-01";
    expect(semaforo("2026-05-30", u, hoy)).toBe("rojo");
    expect(semaforo("2026-06-08", u, hoy)).toBe("rojo");
    expect(semaforo("2026-06-09", u, hoy)).toBe("amarillo");
    expect(semaforo("2026-06-29", u, hoy)).toBe("amarillo");
    expect(semaforo("2026-06-30", u, hoy)).toBe("verde");
    expect(semaforo("", u, hoy)).toBe("gris");
  });
  it("etiquetas de urgencia", () => {
    expect(etiquetaUrgencia(null)).toBe("Sin fecha");
    expect(etiquetaUrgencia(-1)).toBe("Venció hace 1 día");
    expect(etiquetaUrgencia(-5)).toBe("Venció hace 5 días");
    expect(etiquetaUrgencia(0)).toBe("Vence hoy");
    expect(etiquetaUrgencia(1)).toBe("Vence mañana");
    expect(etiquetaUrgencia(12)).toBe("Vence en 12 días");
    expect(diasRestantes("2026-06-10", "2026-06-01")).toBe(9);
  });
  it("«hoy» es el día de Costa Rica aunque el servidor esté en UTC", () => {
    expect(hoyIso(new Date("2026-08-15T03:00:00Z"))).toBe("2026-08-14"); // 21:00 del 14 en Costa Rica
    expect(hoyIso(new Date("2026-08-15T07:00:00Z"))).toBe("2026-08-15");
  });
});
