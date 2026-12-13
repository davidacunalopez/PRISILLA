import { camiones, choferes, estaciones, gastos, leerConfig, seguros, viajes } from "@/lib/db/repo";
import { CATEGORIAS } from "@/lib/db/tipos";
import { aIso, diasRestantes, hoyIso, semaforo, semanaIso } from "@/lib/logica/fechas";
import { aNumero } from "@/lib/logica/formato";
import { analizarRutas, conteoViajesPorRuta, estacionesMencionadas } from "@/lib/logica/rutas";
import { esEnviado, fechaDe } from "@/lib/logica/viajes";

export const REGLAS_DE_RUTAS = [
  "Una ruta es un par ordenado: estación de salida → estación de llegada. A → B y B → A son rutas distintas y cada una se registra por separado.",
  "Varias rutas pueden llegar a la misma estación o salir de la misma. Lo único que no se repite es el mismo par exacto: si se guarda otra vez, se actualiza el código y el precio de la ruta que ya existía.",
  "Cada ruta guarda un código, un precio vigente y una moneda (CRC o USD). Varias rutas pueden compartir el mismo código (por ejemplo, una empresa con varias bodegas): el sistema lo permite y solo lo informa.",
  "Al cambiar el código o el precio de una ruta se actualizan los viajes pendientes de esa ruta; los viajes ya enviados a la contadora conservan su precio.",
  "Un viaje solo se puede guardar si su ruta (salida y llegada) está registrada con código y precio.",
  "Solo las estaciones activas se pueden elegir al registrar rutas y viajes. Una estación archivada conserva su historial y se reactiva en Estaciones.",
  "La categoría del viaje (Viaje completo, Desvío o Ruptura) se elige en cada viaje; no depende de la ruta.",
];
export const DONDE_REGISTRAR = [
  "Estaciones: menú Estaciones → botón «Nueva estación». Una estación debe existir y estar activa antes de usarla en una ruta.",
  "Rutas: menú Rutas. Elegir Salida y Llegada, escribir Código, Precio y Moneda y pulsar «Guardar ruta». Debajo de los selectores la pantalla indica si la ruta es nueva o ya existe y cuántos viajes pendientes cambian.",
  "Para corregir una ruta: botón «Editar» en la tabla de rutas. Para quitarla: botón «Eliminar» (los viajes históricos conservan su código y precio).",
  "Viajes: menú Viajes → «Registrar nuevo viaje». La ruta se elige en un solo buscador y el código y el precio salen de ella; si falta, se crea ahí mismo.",
];
export const REGLAS_DE_REGISTROS = [
  "Un viaje necesita fecha, estación de salida y de llegada, camión, chofer, empresa de trabajo y categoría. El código y el precio no se escriben: salen de la ruta registrada.",
  "Un viaje enviado a la contadora conserva su precio y no puede cambiar de ruta. Marcarlo o desmarcarlo como enviado se hace desde la bitácora de Viajes, no desde la IA.",
  "Camión: la placa es única, la marca es obligatoria y el año debe estar entre 1900 y el año siguiente. El chofer habitual es opcional.",
  "Chofer: el nombre es obligatorio. Camiones, choferes y estaciones no se eliminan: se archivan (conservan su historial) y se reactivan.",
];

type Resumen = Record<string, { registros: number; monto_crc: number; litros: number }>;
const acumular = (m: Resumen, k: string, monto: number, litros: number) => { const a = (m[k || "Sin asignar"] ??= { registros: 0, monto_crc: 0, litros: 0 }); a.registros++; a.monto_crc += monto; a.litros += litros; };
const ordenar = (m: Resumen, limite = 20) => Object.entries(m).sort((a, b) => b[1].monto_crc - a[1].monto_crc || b[1].registros - a[1].registros).slice(0, limite).map(([nombre, v]) => ({ nombre, ...v, monto_crc: Math.round(v.monto_crc), litros: Math.round(v.litros * 100) / 100 }));
const contar = (m: Record<string, number>, limite = 20) => Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, limite).map(([nombre, viajes]) => ({ nombre, viajes }));

/** Resumen calculado (solo lectura) que se envía a Gemini. Sin datos personales ni documentos de viaje. */
export async function construirContexto(pregunta: string) {
  const [cams, chofs, ests, vs, gs, segs, cfg] = await Promise.all([camiones(), choferes(), estaciones(), viajes(), gastos(), seguros(), leerConfig()]);
  const placas = new Map(cams.map((c) => [c.id_camion, c.placa])), personas = new Map(chofs.map((c) => [c.id_chofer, c.nombre])), nombresE = new Map(ests.map((e) => [e.id_empresa, e.nombreempresa]));
  const gasMes: Resumen = {}, gasChofer: Resumen = {}, gasCamion: Resumen = {}, gasTipo: Resumen = {};
  let gasTotal = 0, litrosTotal = 0;
  for (const g of gs) {
    const monto = aNumero(g.montototal), litros = aNumero(g.cantidadcomprada);
    gasTotal += monto; litrosTotal += litros;
    const f = aIso(g.fecha);
    if (f) acumular(gasMes, f.slice(0, 7), monto, litros);
    acumular(gasChofer, personas.get(g.id_chofer) ?? "Sin chofer", monto, litros);
    acumular(gasCamion, placas.get(g.id_camion) ?? "Sin vehículo", monto, litros);
    acumular(gasTipo, g.tipocombustible || "Diesel", monto, litros);
  }
  const porMes: Record<string, number> = {}, porSemana: Record<string, number> = {}, porChofer: Record<string, number> = {}, porCamion: Record<string, number> = {}, porRuta: Record<string, number> = {}, porEstado: Record<string, number> = {}, porEmpresa: Record<string, number> = {}, porCategoria: Record<string, number> = {};
  for (const v of vs) {
    const f = fechaDe(v);
    if (f) { porMes[f.slice(0, 7)] = (porMes[f.slice(0, 7)] ?? 0) + 1; const s = semanaIso(f); const k = `${s.anio}-W${String(s.semana).padStart(2, "0")}`; porSemana[k] = (porSemana[k] ?? 0) + 1; }
    const inc = (m: Record<string, number>, k: string) => { m[k] = (m[k] ?? 0) + 1; };
    inc(porChofer, personas.get(v.id_chofer) ?? "Sin chofer"); inc(porCamion, placas.get(v.id_camion) ?? "Sin vehículo");
    inc(porRuta, `${nombresE.get(v.id_salida) ?? v.id_salida} → ${nombresE.get(v.id_llegada) ?? v.id_llegada}`);
    inc(porEstado, esEnviado(v) ? "Enviado a contadora" : "Pendiente"); inc(porEmpresa, v.empresatrabajo || "Sin empresa"); inc(porCategoria, v.categoria || "Viaje completo");
  }
  const hoy = hoyIso();
  const rutas = analizarRutas(cfg, ests, conteoViajesPorRuta(vs));
  const mencionadas = estacionesMencionadas(pregunta, ests);
  const configurados = new Set(rutas.filter((r) => r.codigo).map((r) => `${r.salida_id}|${r.llegada_id}`));
  const sinRuta: Record<string, number> = {};
  for (const v of vs) if (v.id_salida && v.id_llegada && !configurados.has(`${v.id_salida}|${v.id_llegada}`)) { const k = `${nombresE.get(v.id_salida) ?? "?"} → ${nombresE.get(v.id_llegada) ?? "?"}`; sinRuta[k] = (sinRuta[k] ?? 0) + 1; }
  const consulta = mencionadas.length >= 2 ? (() => {
    const d = (o: typeof ests[number], t: typeof ests[number]) => { const r = rutas.find((x) => x.salida_id === o.id_empresa && x.llegada_id === t.id_empresa); return { salida: o.nombreempresa, llegada: t.nombreempresa, registrada: !!r, datos: r ? { codigo: r.codigo, precio: r.precio, moneda: r.moneda, comparte_con: r.comparte_con, problemas: r.problemas } : null }; };
    return { estaciones_mencionadas: mencionadas.map((e) => e.nombreempresa), nota: "La primera estación nombrada se tomó como salida; revisa también el sentido contrario.", primera_a_segunda: d(mencionadas[0], mencionadas[1]), segunda_a_primera: d(mencionadas[1], mencionadas[0]) };
  })() : null;

  return {
    fecha_actual: hoy,
    seguros: segs.filter((s) => s.estado === "Activo").map((s) => ({ camion: placas.get(s.id_camion) ?? s.id_camion, tipo: s.tiposeguro, aseguradora: s.aseguradora, vence: s.fechafin, dias_restantes: diasRestantes(s.fechafin, hoy), semaforo: semaforo(s.fechafin, cfg, hoy) })).slice(0, 100),
    flota: { camiones_activos: cams.filter((c) => c.estado === "Activo").length, choferes_activos: chofs.filter((c) => c.estado === "Activo").length },
    gasolina: { total: { facturas: gs.length, monto_crc: Math.round(gasTotal), litros: Math.round(litrosTotal * 100) / 100 }, por_mes: Object.entries(gasMes).sort().slice(-12).map(([mes, v]) => ({ mes, ...v })), por_chofer: ordenar(gasChofer), por_camion: ordenar(gasCamion), por_tipo: ordenar(gasTipo, 5) },
    viajes: { total: vs.length, por_mes: Object.entries(porMes).sort().slice(-12).map(([mes, viajes]) => ({ mes, viajes })), por_semana: Object.entries(porSemana).sort().slice(-12).map(([semana, viajes]) => ({ semana, viajes })), por_chofer: contar(porChofer), por_camion: contar(porCamion), por_ruta: contar(porRuta), por_estado: porEstado, por_empresa: contar(porEmpresa), por_categoria: porCategoria },
    rutas: {
      estaciones: ests.map((e) => ({ nombre: e.nombreempresa, estado: e.estado })).slice(0, 200),
      configuradas: rutas.slice(0, 300).map((r) => ({ salida: r.salida, llegada: r.llegada, codigo: r.codigo, precio: r.precio, moneda: r.moneda, comparte_codigo_con: r.comparte_con, problemas: r.problemas })),
      viajes_en_rutas_sin_configurar: contar(sinRuta, 10).map((x) => ({ ruta: x.nombre, viajes: x.viajes })), consulta_detectada: consulta, como_funcionan: REGLAS_DE_RUTAS, donde_registrar: DONDE_REGISTRAR,
    },
    operacion: {
      camiones: cams.slice(0, 200).map((c) => ({ id: c.id_camion, placa: c.placa, marca: c.marca, estado: c.estado, chofer_habitual: personas.get(c.id_choferpredeterminado) ?? "" })),
      choferes: chofs.slice(0, 200).map((c) => ({ id: c.id_chofer, nombre: c.nombre, estado: c.estado })),
      marcas_de_camion: cfg.marcas_camiones.slice(0, 100), empresas_de_trabajo: cfg.empresas_trabajo.slice(0, 100), categorias_de_viaje: [...CATEGORIAS],
      viajes_recientes: [...vs].sort((a, b) => (fechaDe(b) ?? "").localeCompare(fechaDe(a) ?? "") || b.id_viaje.localeCompare(a.id_viaje)).slice(0, 20).map((v) => ({ id: v.id_viaje, fecha: fechaDe(v), salida: nombresE.get(v.id_salida) ?? "", llegada: nombresE.get(v.id_llegada) ?? "", camion: placas.get(v.id_camion) ?? "", chofer: personas.get(v.id_chofer) ?? "", empresa: v.empresatrabajo, categoria: v.categoria, estado: v.estado, codigo: v.codigoruta, precio: v.precio, moneda: v.moneda })),
      como_funcionan: REGLAS_DE_REGISTROS,
    },
  };
}
