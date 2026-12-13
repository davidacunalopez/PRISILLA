import { describe, expect, it } from "vitest";
import type { Camion, Gasto, Seguro, Viaje } from "@/lib/db/tipos";
import { CONFIG_POR_DEFECTO } from "@/lib/db/tipos";
import { normalizarPrefs, PREFS_POR_DEFECTO, prefsDeFormulario, seccionesDelDia, tocaCadaDias, type DatosAvisos, type PrefsAvisos } from "./avisos";
import { sumarDias } from "./fechas";

const HOY = "2026-12-14"; // lunes
const cam = { id_camion: "C1", placa: "CL-1" } as Camion;
const seg = (id: string, fin: string, estado = "Activo") => ({ id_seguro: id, id_camion: "C1", tiposeguro: "Auto", aseguradora: "INS", estado, fechafin: fin, fechainicio: "2026-01-01" }) as unknown as Seguro;
const viaje = (id: string, fecha: string, enviada = false, precio = 1000) => ({ id_viaje: id, fecha, desde: fecha, precio, moneda: "CRC", enviada, estado: enviada ? "Enviado a contadora" : "Pendiente" }) as unknown as Viaje;
const gasto = (id: string, fecha: string, monto: number) => ({ id_registro: id, fecha, montototal: monto, cantidadcomprada: monto / 700, numeroboleta: id, id_camion: "C1" }) as unknown as Gasto;
const datos = (extra: Partial<DatosAvisos> = {}, hoy = HOY): DatosAvisos => ({ seguros: [], camiones: [cam], viajes: [], gastos: [], config: CONFIG_POR_DEFECTO, hoy, ...extra });
const sinSemanal: PrefsAvisos = { ...PREFS_POR_DEFECTO, resumen_semanal: { activo: false } };
const todoApagado: PrefsAvisos = { ...PREFS_POR_DEFECTO, diario_rojas: { activo: false }, sin_renovar: { ...PREFS_POR_DEFECTO.sin_renovar, activo: false }, resumen_semanal: { activo: false } };
const con = (p: Partial<PrefsAvisos>): PrefsAvisos => ({ ...todoApagado, ...p });

describe("preferencias", () => {
  it("completa lo que falta y acota valores raros", () => {
    expect(normalizarPrefs(null)).toEqual(PREFS_POR_DEFECTO);
    const p = normalizarPrefs({ escalonadas: { activo: true, dias: [7, "30", 7, -3, 9999, "x", 1] }, viajes_sin_enviar: { activo: true, dias: 0, cada: 500 }, gasolina: { dia_mes: 31, factura_alta_pct: 1 } });
    expect(p.escalonadas.dias).toEqual([30, 7, 1]);
    expect(p.viajes_sin_enviar).toMatchObject({ activo: true, dias: 1, cada: 30 });
    expect(p.gasolina).toMatchObject({ dia_mes: 28, factura_alta_pct: 5 });
  });
  it("valida el formulario con mensajes claros", () => {
    const f = (c: Record<string, string>, m: string[]) => prefsDeFormulario((n) => c[n] ?? "", (n) => m.includes(n));
    const ok = f({ esc_dias: "30, 15 7;1", renov_cada: "3", viajes_dias: "5", viajes_cada: "2", gas_dia: "2", gas_alta_pct: "40" }, ["canal_correo", "esc_activo", "diario_activo"]);
    expect(ok.errores).toEqual([]);
    expect(ok.prefs.escalonadas).toEqual({ activo: true, dias: [30, 15, 7, 1] });
    expect(ok.prefs.sin_renovar.cada).toBe(3);
    const mal = f({ esc_dias: "abc", renov_cada: "0", viajes_dias: "100", gas_dia: "29", gas_alta_pct: "2" }, ["canal_correo"]);
    expect(mal.errores.length).toBe(5);
    expect(mal.errores.join(" ")).toContain("recordatorios anticipados");
    expect(f({ esc_dias: "7" }, ["diario_activo"]).errores.join(" ")).toContain("ningún canal");
    expect(f({ esc_dias: "7" }, []).errores).toEqual([]); // sin avisos y sin canales es válido
  });
});

describe("qué toca avisar hoy", () => {
  it("rojas: solo las que aún no vencieron; las vencidas van en «sin renovar»", () => {
    const d = datos({ seguros: [seg("A", sumarDias(HOY, 3)), seg("B", sumarDias(HOY, -2)), seg("C", sumarDias(HOY, 40))] });
    const s = seccionesDelDia(d, PREFS_POR_DEFECTO);
    expect(s.find((x) => x.clave === "diario_rojas")!.polizas!.map((p) => p.id_seguro)).toEqual(["A"]);
    expect(s.find((x) => x.clave === "sin_renovar")!.polizas!.map((p) => p.id_seguro)).toEqual(["B"]);
  });
  it("escalonadas: solo el día exacto y sin repetir lo que ya sale en rojo", () => {
    const d = datos({ seguros: [seg("A", sumarDias(HOY, 30)), seg("B", sumarDias(HOY, 29)), seg("C", sumarDias(HOY, 1)), seg("D", sumarDias(HOY, 15))] });
    const solo = seccionesDelDia(d, con({ escalonadas: { activo: true, dias: [30, 15, 7, 1] } }));
    expect(solo.find((x) => x.clave === "escalonadas")!.polizas!.map((p) => p.id_seguro).sort()).toEqual(["A", "C", "D"]);
    const conRojas = seccionesDelDia(d, con({ diario_rojas: { activo: true }, escalonadas: { activo: true, dias: [30, 15, 7, 1] } }));
    expect(conRojas.find((x) => x.clave === "diario_rojas")!.polizas!.map((p) => p.id_seguro)).toEqual(["C"]);
    expect(conRojas.find((x) => x.clave === "escalonadas")!.polizas!.map((p) => p.id_seguro).sort()).toEqual(["A", "D"]);
  });
  it("pólizas canceladas o renovadas no avisan", () => {
    const d = datos({ seguros: [seg("A", sumarDias(HOY, 1), "Renovado"), seg("B", sumarDias(HOY, -5), "Cancelado")] });
    expect(seccionesDelDia(d, { ...sinSemanal, escalonadas: { activo: true, dias: [1] } })).toEqual([]);
  });
  it("viajes sin enviar: umbral de días, solo pendientes y repetición", () => {
    const d = datos({ viajes: [viaje("V1", sumarDias(HOY, -10)), viaje("V2", sumarDias(HOY, -2)), viaje("V3", sumarDias(HOY, -30), true)] });
    const s = seccionesDelDia(d, con({ viajes_sin_enviar: { activo: true, dias: 7, cada: 1 } }));
    expect(s).toHaveLength(1);
    expect(s[0].lineas[0]).toContain("1 viaje pendiente");
    expect(seccionesDelDia(datos({ viajes: [viaje("V2", sumarDias(HOY, -2))] }), con({ viajes_sin_enviar: { activo: true, dias: 7, cada: 1 } }))).toEqual([]);
  });
  it("«cada N días» es estable y reparte los días", () => {
    const dias = Array.from({ length: 14 }, (_, i) => sumarDias("2026-12-01", i));
    expect(dias.filter((d) => tocaCadaDias(d, 7))).toHaveLength(2);
    expect(dias.every((d) => tocaCadaDias(d, 1))).toBe(true);
  });
  it("gasolina: resumen del mes anterior solo el día elegido, con variación", () => {
    const gastos = [gasto("a", "2026-10-10", 100_000), gasto("b", "2026-11-05", 150_000), gasto("c", "2026-11-20", 50_000)];
    const dia1 = seccionesDelDia(datos({ gastos }, "2026-12-01"), con({ gasolina: { ...PREFS_POR_DEFECTO.gasolina, activo: true, factura_alta: false } }));
    expect(dia1[0].lineas.join(" ")).toContain("Subió 100%");
    expect(seccionesDelDia(datos({ gastos }, "2026-12-02"), con({ gasolina: { ...PREFS_POR_DEFECTO.gasolina, activo: true, factura_alta: false } }))).toEqual([]);
  });
  it("gasolina: factura alta de ayer frente al promedio reciente", () => {
    const base = Array.from({ length: 6 }, (_, i) => gasto(`p${i}`, sumarDias(HOY, -(i + 3)), 40_000));
    const gastos = [...base, gasto("alta", sumarDias(HOY, -1), 100_000), gasto("normal", sumarDias(HOY, -1), 41_000)];
    const s = seccionesDelDia(datos({ gastos }), con({ gasolina: { ...PREFS_POR_DEFECTO.gasolina, activo: true, mensual: false, factura_alta_pct: 50 } }));
    expect(s[0].lineas).toHaveLength(1);
    expect(s[0].lineas[0]).toContain("alta");
    expect(seccionesDelDia(datos({ gastos: gastos.slice(0, 3) }), con({ gasolina: { ...PREFS_POR_DEFECTO.gasolina, activo: true, mensual: false } }))).toEqual([]); // sin historial suficiente
  });
  it("resumen semanal solo los lunes", () => {
    const p = { ...todoApagado, resumen_semanal: { activo: true } };
    expect(seccionesDelDia(datos(), p).map((s) => s.clave)).toEqual(["resumen_semanal"]);
    expect(seccionesDelDia(datos({}, sumarDias(HOY, 1)), p)).toEqual([]);
  });
  it("sin nada activo o sin novedades no hay avisos", () => {
    expect(seccionesDelDia(datos({ seguros: [seg("A", sumarDias(HOY, 3))] }), todoApagado)).toEqual([]);
    expect(seccionesDelDia(datos(), sinSemanal)).toEqual([]);
  });
});
