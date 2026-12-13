import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/repo", () => ({}));
vi.mock("@/lib/servicios/rutas-servicio", () => ({}));
vi.mock("@/lib/servicios/viajes-servicio", () => ({}));

import { CONFIG_POR_DEFECTO } from "@/lib/db/tipos";
import { ACCIONES, PropuestaInvalida, type Ctx } from "./herramientas";

const est = (id: string, nombre: string, estado = "Activo") => ({ id_empresa: id, nombreempresa: nombre, contacto: "", telefono: "", email: "", notas: "", estado });
const ctx = (): Ctx => ({
  ests: [est("EMP-001", "Puerto Moín"), est("EMP-002", "Planta Alajuela"), est("EMP-003", "Vieja", "Inactivo")],
  cams: [{ id_camion: "CAM-001", placa: "CL-1234", marca: "Freightliner", modelo: "", anio: null, capacidad: "", estado: "Activo", notas: "", id_choferpredeterminado: "" }],
  chofs: [{ id_chofer: "CHF-001", nombre: "Juan Pérez", telefono: "", licencia: "", estado: "Activo" }],
  cfg: { ...CONFIG_POR_DEFECTO, rutas_configuradas: [{ salida: "EMP-001", llegada: "EMP-002", codigo: "APM", precio: 85000, moneda: "CRC" }] },
  vs: [], plan: { estaciones: new Set(), camiones: new Set(), choferes: new Set() },
});

describe("acciones de la IA (preparar)", () => {
  it("normaliza nombres con otra capitalización y tildes", async () => {
    const p = await ACCIONES.guardar_ruta.preparar({ salida: "puerto moin", llegada: "PLANTA ALAJUELA", codigo: "APM", precio: 90000 }, ctx());
    expect(p.titulo).toContain("Puerto Moín → Planta Alajuela");
    expect(p.detalles.join(" ")).toContain("Ya existe");
  });
  it("rechaza estaciones inexistentes o archivadas", async () => {
    await expect(Promise.resolve().then(() => ACCIONES.guardar_ruta.preparar({ salida: "Narnia", llegada: "Planta Alajuela", codigo: "X", precio: 1 }, ctx()))).rejects.toBeInstanceOf(PropuestaInvalida);
    await expect(Promise.resolve().then(() => ACCIONES.guardar_ruta.preparar({ salida: "Vieja", llegada: "Planta Alajuela", codigo: "X", precio: 1 }, ctx()))).rejects.toThrow(/archivada/);
  });
  it("encadena: estación nueva y luego ruta hacia ella en el mismo lote", async () => {
    const c = ctx();
    await ACCIONES.crear_estacion.preparar({ nombre: "Bodega Norte" }, c);
    const p = await ACCIONES.guardar_ruta.preparar({ salida: "Puerto Moín", llegada: "Bodega Norte", codigo: "BN", precio: 5000 }, c);
    expect(p.titulo).toContain("Bodega Norte");
  });
  it("registrar_viaje exige ruta lista y valida la categoría", async () => {
    const base = { fecha: "2026-12-12", salida: "Puerto Moín", llegada: "Planta Alajuela", camion: "cl-1234", chofer: "Juan Pérez", empresa: "ACME" };
    expect((await ACCIONES.registrar_viaje.preparar(base, ctx())).detalles.join(" ")).toContain("APM");
    await expect(Promise.resolve().then(() => ACCIONES.registrar_viaje.preparar({ ...base, categoria: "Otra" }, ctx()))).rejects.toThrow(/categoría/);
    await expect(Promise.resolve().then(() => ACCIONES.registrar_viaje.preparar({ ...base, salida: "Planta Alajuela", llegada: "Puerto Moín" }, ctx()))).rejects.toThrow(/no está lista/);
  });
  it("las acciones destructivas están marcadas", () => {
    for (const n of ["eliminar_ruta", "eliminar_viaje", "archivar_camion", "archivar_chofer", "archivar_estacion"]) expect(ACCIONES[n].destructiva).toBe(true);
    for (const n of ["guardar_ruta", "registrar_viaje", "reactivar_camion"]) expect(ACCIONES[n].destructiva).toBe(false);
    expect(Object.keys(ACCIONES)).toHaveLength(16);
  });
});
