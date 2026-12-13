import type { Camion, Config, Gasto, Seguro, Viaje } from "@/lib/db/tipos";
import { segurosConAlerta, type SeguroAlerta } from "./alertas";
import { aIso, diaDeSemana, diferenciaDias, mostrarFecha, sumarDias, sumarMeses } from "./fechas";
import { aNumero, formatoCRC, formatoUSD, pluralizar } from "./formato";
import { esEnviado, fechaDe } from "./viajes";

/** Preferencias de avisos de UNA persona. Cada aviso se activa y se ajusta por separado. */
export interface PrefsAvisos {
  canales: { correo: boolean; push: boolean };
  /** Pólizas que están en rojo (vencen dentro del umbral rojo y aún no han vencido). Todos los días. */
  diario_rojas: { activo: boolean };
  /** Recordatorios anticipados: solo el día en que faltan exactamente estos días. */
  escalonadas: { activo: boolean; dias: number[] };
  /** Pólizas que ya vencieron y siguen «Activo»; se repite cada N días. */
  sin_renovar: { activo: boolean; cada: number };
  /** Viajes pendientes de enviar a la contadora desde hace N días o más; se repite cada N días. */
  viajes_sin_enviar: { activo: boolean; dias: number; cada: number };
  gasolina: { activo: boolean; mensual: boolean; dia_mes: number; factura_alta: boolean; factura_alta_pct: number };
  /** Resumen de los lunes. */
  resumen_semanal: { activo: boolean };
}

export const PREFS_POR_DEFECTO: PrefsAvisos = {
  canales: { correo: true, push: true },
  diario_rojas: { activo: true },
  escalonadas: { activo: false, dias: [30, 15, 7, 1] },
  sin_renovar: { activo: true, cada: 1 },
  viajes_sin_enviar: { activo: false, dias: 7, cada: 7 },
  gasolina: { activo: false, mensual: true, dia_mes: 1, factura_alta: true, factura_alta_pct: 50 },
  resumen_semanal: { activo: true },
};

const entero = (v: unknown, min: number, max: number, defecto: number) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : defecto; };
const bool = (v: unknown, defecto: boolean) => (typeof v === "boolean" ? v : defecto);

/** Completa y acota lo guardado: tolera datos viejos, incompletos o manipulados. */
export function normalizarPrefs(raw: unknown): PrefsAvisos {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown> | undefined>;
  const d = PREFS_POR_DEFECTO;
  const dias = Array.isArray(r.escalonadas?.dias) ? [...new Set((r.escalonadas!.dias as unknown[]).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 365))].sort((a, b) => b - a).slice(0, 8) : d.escalonadas.dias;
  return {
    canales: { correo: bool(r.canales?.correo, d.canales.correo), push: bool(r.canales?.push, d.canales.push) },
    diario_rojas: { activo: bool(r.diario_rojas?.activo, d.diario_rojas.activo) },
    escalonadas: { activo: bool(r.escalonadas?.activo, d.escalonadas.activo), dias: dias.length ? dias : d.escalonadas.dias },
    sin_renovar: { activo: bool(r.sin_renovar?.activo, d.sin_renovar.activo), cada: entero(r.sin_renovar?.cada, 1, 30, d.sin_renovar.cada) },
    viajes_sin_enviar: { activo: bool(r.viajes_sin_enviar?.activo, d.viajes_sin_enviar.activo), dias: entero(r.viajes_sin_enviar?.dias, 1, 90, d.viajes_sin_enviar.dias), cada: entero(r.viajes_sin_enviar?.cada, 1, 30, d.viajes_sin_enviar.cada) },
    gasolina: {
      activo: bool(r.gasolina?.activo, d.gasolina.activo), mensual: bool(r.gasolina?.mensual, d.gasolina.mensual), dia_mes: entero(r.gasolina?.dia_mes, 1, 28, d.gasolina.dia_mes),
      factura_alta: bool(r.gasolina?.factura_alta, d.gasolina.factura_alta), factura_alta_pct: entero(r.gasolina?.factura_alta_pct, 5, 500, d.gasolina.factura_alta_pct),
    },
    resumen_semanal: { activo: bool(r.resumen_semanal?.activo, d.resumen_semanal.activo) },
  };
}

/** Lee el formulario de «Mi cuenta» y valida con mensajes claros. `campo` devuelve el texto; `marcado`, si la casilla está activa. */
export function prefsDeFormulario(campo: (n: string) => string, marcado: (n: string) => boolean): { prefs: PrefsAvisos; errores: string[] } {
  const errores: string[] = [];
  const num = (n: string, etiqueta: string, min: number, max: number, defecto: number) => {
    const t = campo(n).trim();
    if (t === "") return defecto;
    const v = Number(t.replace(",", "."));
    if (!Number.isInteger(v) || v < min || v > max) { errores.push(`${etiqueta} debe ser un número entero entre ${min} y ${max}.`); return defecto; }
    return v;
  };
  const crudos = campo("esc_dias").split(/[\s,;]+/).filter(Boolean);
  const dias = crudos.map(Number);
  if (!crudos.length) errores.push("Escriba al menos un día para los recordatorios anticipados (por ejemplo: 30, 15, 7, 1).");
  else if (dias.some((n) => !Number.isInteger(n) || n < 0 || n > 365)) errores.push("Los días de los recordatorios anticipados deben ser números enteros entre 0 y 365, separados por comas.");
  else if (new Set(dias).size > 8) errores.push("Puede usar hasta 8 recordatorios anticipados distintos.");
  const d = PREFS_POR_DEFECTO;
  const prefs: PrefsAvisos = {
    canales: { correo: marcado("canal_correo"), push: marcado("canal_push") },
    diario_rojas: { activo: marcado("diario_activo") },
    escalonadas: { activo: marcado("esc_activo"), dias: errores.length ? d.escalonadas.dias : [...new Set(dias)].sort((a, b) => b - a) },
    sin_renovar: { activo: marcado("renov_activo"), cada: num("renov_cada", "«Repetir cada» de pólizas sin renovar", 1, 30, d.sin_renovar.cada) },
    viajes_sin_enviar: { activo: marcado("viajes_activo"), dias: num("viajes_dias", "Los días de atraso de los viajes", 1, 90, d.viajes_sin_enviar.dias), cada: num("viajes_cada", "«Repetir cada» de viajes sin enviar", 1, 30, d.viajes_sin_enviar.cada) },
    gasolina: { activo: marcado("gas_activo"), mensual: marcado("gas_mensual"), dia_mes: num("gas_dia", "El día del mes del resumen de gasolina", 1, 28, d.gasolina.dia_mes), factura_alta: marcado("gas_alta"), factura_alta_pct: num("gas_alta_pct", "El porcentaje de factura alta", 5, 500, d.gasolina.factura_alta_pct) },
    resumen_semanal: { activo: marcado("sem_activo") },
  };
  if (!prefs.canales.correo && !prefs.canales.push && (prefs.diario_rojas.activo || prefs.escalonadas.activo || prefs.sin_renovar.activo || prefs.viajes_sin_enviar.activo || prefs.gasolina.activo || prefs.resumen_semanal.activo)) {
    errores.push("Hay avisos activos pero ningún canal: marque correo, celular o ambos.");
  }
  return { prefs, errores };
}

// ------------------------------------------------------------------ qué toca avisar hoy

export interface DatosAvisos { seguros: Seguro[]; camiones: Camion[]; viajes: Viaje[]; gastos: Gasto[]; config: Config; hoy: string }

export interface SeccionAviso {
  clave: "diario_rojas" | "escalonadas" | "sin_renovar" | "viajes_sin_enviar" | "gasolina" | "resumen_semanal";
  titulo: string;
  /** Una línea para el asunto y la notificación al celular. */
  resumen: string;
  /** Detalle en texto. */
  lineas: string[];
  /** Pólizas para dibujar la tabla en el correo. */
  polizas?: SeguroAlerta[];
}

const diasDesdeEpoca = (hoy: string) => diferenciaDias(hoy, "1970-01-01");
/** «Cada N días»: toca cuando el día corrido es múltiplo de N (sin guardar historial). */
export const tocaCadaDias = (hoy: string, cada: number) => cada <= 1 || diasDesdeEpoca(hoy) % cada === 0;

const lineaPoliza = (s: SeguroAlerta) => `${s.placa} · ${s.tiposeguro}${s.aseguradora ? ` · ${s.aseguradora}` : ""} · vence ${s.fecha_fin_txt} · ${s.urgencia}`;
const dinero = (t: Record<string, number>) => [t.CRC ? formatoCRC(t.CRC) : "", t.USD ? formatoUSD(t.USD) : ""].filter(Boolean).join(" y ") || "sin montos";

export function seccionesDelDia(d: DatosAvisos, p: PrefsAvisos): SeccionAviso[] {
  const out: SeccionAviso[] = [];
  const activas = segurosConAlerta(d.seguros, d.camiones, d.config, d.hoy);
  const rojas = activas.filter((s) => s.semaforo === "rojo" && s.dias !== null && s.dias >= 0);
  const yaListadas = new Set<string>();

  if (p.diario_rojas.activo && rojas.length) {
    rojas.forEach((s) => yaListadas.add(s.id_seguro));
    out.push({ clave: "diario_rojas", titulo: "Pólizas por vencer", resumen: `${pluralizar(rojas.length, "póliza vence", "pólizas vencen")} en ${d.config.umbral_rojo_dias} días o menos`, lineas: rojas.map(lineaPoliza), polizas: rojas });
  }

  if (p.escalonadas.activo) {
    const marcas = new Set(p.escalonadas.dias);
    const toca = activas.filter((s) => s.dias !== null && marcas.has(s.dias) && !yaListadas.has(s.id_seguro));
    if (toca.length) {
      toca.forEach((s) => yaListadas.add(s.id_seguro));
      out.push({ clave: "escalonadas", titulo: "Recordatorio anticipado de pólizas", resumen: toca.length === 1 ? `Una póliza vence en ${toca[0].dias} día(s)` : `${toca.length} pólizas llegan a un recordatorio anticipado`, lineas: toca.map(lineaPoliza), polizas: toca });
    }
  }

  if (p.sin_renovar.activo && tocaCadaDias(d.hoy, p.sin_renovar.cada)) {
    const vencidas = activas.filter((s) => s.dias !== null && s.dias < 0);
    if (vencidas.length) out.push({ clave: "sin_renovar", titulo: "Pólizas vencidas sin renovar", resumen: `${pluralizar(vencidas.length, "póliza vencida sigue", "pólizas vencidas siguen")} como «Activo»`, lineas: [...vencidas.map(lineaPoliza), "Renuévelas en Seguros (botón «Renovar») o cámbielas a Renovado/Cancelado."], polizas: vencidas });
  }

  if (p.viajes_sin_enviar.activo && tocaCadaDias(d.hoy, p.viajes_sin_enviar.cada)) {
    const limite = sumarDias(d.hoy, -p.viajes_sin_enviar.dias);
    const atrasados = d.viajes.filter((v) => !esEnviado(v) && (fechaDe(v) ?? "9999") <= limite);
    if (atrasados.length) {
      const totales: Record<string, number> = {};
      for (const v of atrasados) { const m = v.moneda || "CRC"; totales[m] = (totales[m] ?? 0) + aNumero(v.precio); }
      const fechas = atrasados.map((v) => fechaDe(v)).filter((f): f is string => !!f).sort();
      out.push({
        clave: "viajes_sin_enviar", titulo: "Viajes sin enviar a la contadora",
        resumen: `${pluralizar(atrasados.length, "viaje lleva", "viajes llevan")} ${p.viajes_sin_enviar.dias}+ días sin enviar`,
        lineas: [`${pluralizar(atrasados.length, "viaje pendiente", "viajes pendientes")} de hace ${p.viajes_sin_enviar.dias} días o más (${dinero(totales)}).`, fechas.length ? `El más antiguo es del ${mostrarFecha(fechas[0])}.` : "", "Márquelos como enviados en Viajes cuando los entregue."].filter(Boolean),
      });
    }
  }

  if (p.gasolina.activo) {
    const lineas: string[] = [];
    let resumen = "";
    if (p.gasolina.mensual && Number(d.hoy.slice(8, 10)) === p.gasolina.dia_mes) {
      const primero = `${d.hoy.slice(0, 8)}01`;
      const rango = (ini: string, fin: string) => d.gastos.filter((g) => { const f = aIso(g.fecha); return !!f && f >= ini && f <= fin; });
      const mes = rango(sumarMeses(primero, -1), sumarDias(primero, -1)), antes = rango(sumarMeses(primero, -2), sumarDias(sumarMeses(primero, -1), -1));
      const total = mes.reduce((s, g) => s + aNumero(g.montototal), 0), totalAntes = antes.reduce((s, g) => s + aNumero(g.montototal), 0);
      const litros = mes.reduce((s, g) => s + aNumero(g.cantidadcomprada), 0);
      const variacion = totalAntes > 0 ? Math.round(((total - totalAntes) / totalAntes) * 100) : null;
      lineas.push(`Mes anterior: ${formatoCRC(total)} en ${pluralizar(mes.length, "factura", "facturas")}, ${Math.round(litros * 100) / 100} litros${litros > 0 ? ` (${formatoCRC(total / litros)} por litro)` : ""}.`);
      if (variacion !== null) lineas.push(`${variacion >= 0 ? "Subió" : "Bajó"} ${Math.abs(variacion)}% frente al mes anterior (${formatoCRC(totalAntes)}).`);
      resumen = `Gasolina del mes anterior: ${formatoCRC(total)}`;
    }
    if (p.gasolina.factura_alta) {
      const ayer = sumarDias(d.hoy, -1);
      const previas = d.gastos.filter((g) => { const f = aIso(g.fecha); return !!f && f < ayer; }).sort((a, b) => (aIso(b.fecha) ?? "").localeCompare(aIso(a.fecha) ?? "")).slice(0, 30).map((g) => aNumero(g.montototal)).filter((m) => m > 0);
      if (previas.length >= 5) {
        const promedio = previas.reduce((s, m) => s + m, 0) / previas.length;
        const altas = d.gastos.filter((g) => aIso(g.fecha) === ayer && aNumero(g.montototal) > promedio * (1 + p.gasolina.factura_alta_pct / 100));
        for (const g of altas) lineas.push(`Factura alta del ${mostrarFecha(ayer)}: ${formatoCRC(g.montototal)} (boleta ${g.numeroboleta || "s/n"}), ${Math.round((aNumero(g.montototal) / promedio - 1) * 100)}% sobre el promedio reciente de ${formatoCRC(promedio)}.`);
        if (altas.length) resumen = resumen || `${pluralizar(altas.length, "factura de gasolina alta", "facturas de gasolina altas")}`;
      }
    }
    if (lineas.length) out.push({ clave: "gasolina", titulo: "Gasolina", resumen, lineas });
  }

  if (p.resumen_semanal.activo && diaDeSemana(d.hoy) === 0) {
    const { rojas: r, amarillas: a } = { rojas, amarillas: activas.filter((s) => s.semaforo === "amarillo") };
    const pendientes = d.viajes.filter((v) => !esEnviado(v));
    const totales: Record<string, number> = {};
    for (const v of pendientes) { const m = v.moneda || "CRC"; totales[m] = (totales[m] ?? 0) + aNumero(v.precio); }
    const inicio = sumarDias(d.hoy, -(diaDeSemana(d.hoy) + 7)), fin = sumarDias(inicio, 6);
    const enRango = (f: string | null) => !!f && f >= inicio && f <= fin;
    const viajesPasados = d.viajes.filter((v) => enRango(fechaDe(v))).length;
    const gasolina = d.gastos.filter((g) => enRango(aIso(g.fecha))).reduce((s, g) => s + aNumero(g.montototal), 0);
    const porVencer = [...r, ...a];
    out.push({
      clave: "resumen_semanal", titulo: "Resumen semanal", resumen: "Resumen de la semana",
      lineas: [
        porVencer.length ? `${pluralizar(porVencer.length, "póliza vence", "pólizas vencen")} en ${d.config.umbral_amarillo_dias} días o menos.` : `Ninguna póliza vence en los próximos ${d.config.umbral_amarillo_dias} días.`,
        pendientes.length ? `${pluralizar(pendientes.length, "viaje", "viajes")} sin enviar a la contadora (${dinero(totales)}).` : "No hay viajes pendientes de enviar a la contadora.",
        `Del ${mostrarFecha(inicio)} al ${mostrarFecha(fin)}: ${pluralizar(viajesPasados, "viaje registrado", "viajes registrados")}${gasolina ? ` y ${formatoCRC(gasolina)} en gasolina.` : " y sin gasto de gasolina."}`,
      ],
    });
  }
  return out;
}
