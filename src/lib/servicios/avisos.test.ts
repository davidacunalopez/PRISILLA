import { describe, expect, it } from "vitest";
import type { Camion, Seguro, Viaje } from "@/lib/db/tipos";
import { CONFIG_POR_DEFECTO } from "@/lib/db/tipos";
import { PREFS_POR_DEFECTO } from "@/lib/logica/avisos";
import { sumarDias } from "@/lib/logica/fechas";
import { correoDeAvisos, prefsDeCorreoExterno, prepararEnvios } from "./avisos";

const HOY = "2026-12-15"; // martes
const seg = (id: string, dias: number) => ({ id_seguro: id, id_camion: "C1", tiposeguro: "Auto", aseguradora: "INS", estado: "Activo", fechafin: sumarDias(HOY, dias), fechainicio: "2026-01-01" }) as unknown as Seguro;
const datos = { seguros: [seg("A", 3), seg("B", -4)], camiones: [{ id_camion: "C1", placa: "CL-1" } as Camion], viajes: [] as Viaje[], gastos: [], config: CONFIG_POR_DEFECTO, hoy: HOY };

describe("avisos por persona", () => {
  it("cada persona recibe lo suyo y quien no tiene novedades no recibe nada", () => {
    const e = prepararEnvios(datos, [
      { correo: "a@x.com", nombre: "Ana", prefs: PREFS_POR_DEFECTO },
      { correo: "b@x.com", nombre: "Beto", prefs: { ...PREFS_POR_DEFECTO, diario_rojas: { activo: false }, sin_renovar: { activo: false, cada: 1 } } },
      { correo: "c@x.com", nombre: "Carla", prefs: { ...PREFS_POR_DEFECTO, diario_rojas: { activo: false }, sin_renovar: { activo: true, cada: 1 } } },
    ], "15/12/2026");
    expect(e.map((x) => x.correo)).toEqual(["a@x.com", "c@x.com"]);
    expect(e[0].secciones.map((s) => s.clave)).toEqual(["diario_rojas", "sin_renovar"]);
    expect(e[1].secciones.map((s) => s.clave)).toEqual(["sin_renovar"]);
    expect(e[0].mail.asunto).toContain("2 avisos de hoy");
    expect(e[1].mail.asunto).toContain("vencida");
    expect(e[1].push.url).toBe("/seguros");
  });
  it("el correo escapa el HTML y trae texto plano", () => {
    const e = prepararEnvios({ ...datos, seguros: [{ ...seg("A", 2), aseguradora: "<b>INS</b>" }] }, [{ correo: "a@x.com", nombre: "Ana", prefs: PREFS_POR_DEFECTO }], "15/12/2026")[0];
    expect(e.mail.html).not.toContain("<b>INS</b>");
    expect(e.mail.texto).toContain("POLIZAS POR VENCER".replace("POLIZAS", "PÓLIZAS"));
    expect(correoDeAvisos("X", "hoy", e.secciones).html).toContain("Avisos del hoy");
  });
  it("los correos sin cuenta siguen con diario y semanal según Configuración", () => {
    const p = prefsDeCorreoExterno({ alerta_diaria: false, resumen_semanal: true });
    expect(p.canales).toEqual({ correo: true, push: false });
    expect(p.diario_rojas.activo).toBe(false);
    expect(p.resumen_semanal.activo).toBe(true);
    expect(p.viajes_sin_enviar.activo).toBe(false);
  });
});
