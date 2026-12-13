import type { Camion, Config, Seguro } from "@/lib/db/tipos";
import { diasRestantes, etiquetaUrgencia, hoyIso, mostrarFecha, semaforo, type Semaforo } from "./fechas";

export interface SeguroAlerta extends Seguro { dias: number | null; semaforo: Semaforo; urgencia: string; placa: string; fecha_fin_txt: string }

/** Pólizas con su semáforo, ordenadas por urgencia. Los días restantes se calculan al abrir, nunca se guardan. */
export function segurosConAlerta(seguros: Seguro[], camiones: Camion[], cfg: Pick<Config, "umbral_rojo_dias" | "umbral_amarillo_dias">, hoy: string = hoyIso(), soloActivos = true): SeguroAlerta[] {
  const placas = new Map(camiones.map((c) => [c.id_camion, c.placa]));
  return seguros
    .filter((s) => !soloActivos || (s.estado || "").trim() === "Activo")
    .map((s) => {
      const dias = diasRestantes(s.fechafin, hoy);
      return { ...s, dias, semaforo: semaforo(s.fechafin, cfg, hoy), urgencia: etiquetaUrgencia(dias), placa: placas.get(s.id_camion) ?? s.id_camion, fecha_fin_txt: mostrarFecha(s.fechafin) };
    })
    .sort((a, b) => (a.dias === null ? 1 : 0) - (b.dias === null ? 1 : 0) || (a.dias ?? 9999) - (b.dias ?? 9999));
}

export function resumenAlertas(seguros: Seguro[], camiones: Camion[], cfg: Pick<Config, "umbral_rojo_dias" | "umbral_amarillo_dias">, hoy: string = hoyIso()) {
  const todos = segurosConAlerta(seguros, camiones, cfg, hoy);
  return {
    todos,
    rojos: todos.filter((s) => s.semaforo === "rojo"),
    amarillos: todos.filter((s) => s.semaforo === "amarillo"),
    verdes: todos.filter((s) => s.semaforo === "verde"),
    vencidos: todos.filter((s) => s.dias !== null && s.dias < 0),
  };
}
