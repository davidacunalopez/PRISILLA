import { actualizar, camiones, choferes, eliminar, estaciones, guardarConfig, insertar, leerConfig, leerPorId, viajes } from "@/lib/db/repo";
import type { Camion, Chofer, Config, Estacion, Viaje } from "@/lib/db/tipos";
import { CATEGORIAS } from "@/lib/db/tipos";
import { aIso, hoyIso } from "@/lib/logica/fechas";
import { normalizar, textoPrecio } from "@/lib/logica/formato";
import { normalizarMarca, validarCamion, validarChofer, validarEstacion } from "@/lib/logica/catalogos";
import { analizarRutas, conteoViajesPorRuta, quitarRuta, validarDatosRuta } from "@/lib/logica/rutas";
import { esEnviado } from "@/lib/logica/viajes";
import { guardarRutaCore } from "@/lib/servicios/rutas-servicio";
import { guardarViajeCore } from "@/lib/servicios/viajes-servicio";

/** El cambio pedido no se puede preparar o ya no se puede aplicar; el texto se muestra a la usuaria. */
export class PropuestaInvalida extends Error {}

export interface Datos { [k: string]: unknown }
export interface Preparada { titulo: string; detalles: string[]; datos: Datos }
interface Plan { estaciones: Set<string>; camiones: Set<string>; choferes: Set<string> }
export interface Ctx { ests: Estacion[]; cams: Camion[]; chofs: Chofer[]; cfg: Config; vs: Viaje[]; plan: Plan }

export interface Accion {
  nombre: string; etiqueta: string; descripcion: string; parametros: Record<string, [string, string]>; requeridos: string[]; destructiva: boolean;
  preparar: (a: Datos, c: Ctx) => Promise<Preparada> | Preparada; ejecutar: (d: Datos) => Promise<string>;
}

// ------------------------------------------------------------------ búsqueda (todo lo del modelo es contenido no confiable)
const s = (v: unknown) => String(v ?? "").trim();
const kNombre = (t: unknown) => normalizar(t).split(/\s+/).filter(Boolean).join(" ");
const kPlaca = (t: unknown) => normalizar(t).replace(/[^0-9a-z]/g, "");
const sinTexto = (a: Datos, k: string) => { if (!s(a[k])) throw new PropuestaInvalida(`Falta el dato «${k}».`); return s(a[k]); };

function estacion(nombre: string, c: Ctx, { activa = true, planificada = true } = {}): Estacion | null {
  const e = c.ests.find((x) => kNombre(x.nombreempresa) === kNombre(nombre));
  if (e) { if (activa && e.estado !== "Activo") throw new PropuestaInvalida(`La estación «${e.nombreempresa}» está archivada. Reactívela primero en Estaciones.`); return e; }
  if (planificada && c.plan.estaciones.has(kNombre(nombre))) return null; // se creará antes en este mismo lote
  throw new PropuestaInvalida(`No existe la estación «${nombre}». Propón primero crearla.`);
}
function camion(placa: string, c: Ctx, { activo = true } = {}): Camion | null {
  const x = c.cams.find((k) => kPlaca(k.placa) === kPlaca(placa));
  if (x) { if (activo && x.estado !== "Activo") throw new PropuestaInvalida(`El camión «${x.placa}» está archivado. Reactívelo primero.`); return x; }
  if (c.plan.camiones.has(kPlaca(placa))) return null;
  throw new PropuestaInvalida(`No existe el camión con placa «${placa}». Propón primero crearlo.`);
}
function chofer(nombre: string, c: Ctx, { activo = true } = {}): Chofer | null {
  const x = c.chofs.find((k) => kNombre(k.nombre) === kNombre(nombre));
  if (x) { if (activo && x.estado !== "Activo") throw new PropuestaInvalida(`El chofer «${x.nombre}» está archivado. Reactívelo primero.`); return x; }
  if (c.plan.choferes.has(kNombre(nombre))) return null;
  throw new PropuestaInvalida(`No existe el chofer «${nombre}». Propón primero crearlo.`);
}
const idEst = async (n: string) => { const e = (await estaciones()).find((x) => kNombre(x.nombreempresa) === kNombre(n)); if (!e) throw new PropuestaInvalida(`Ya no existe la estación «${n}».`); return e; };
const idCam = async (p: string) => { const e = (await camiones()).find((x) => kPlaca(x.placa) === kPlaca(p)); if (!e) throw new PropuestaInvalida(`Ya no existe el camión «${p}».`); return e; };
const idChof = async (n: string) => { const e = (await choferes()).find((x) => kNombre(x.nombre) === kNombre(n)); if (!e) throw new PropuestaInvalida(`Ya no existe el chofer «${n}».`); return e; };
const falla = (r: { error?: { mensaje: string } }) => { if (r.error) throw new PropuestaInvalida(r.error.mensaje); };

// ------------------------------------------------------------------ definición de acciones
const T = "STRING", N = "NUMBER";
const acciones: Accion[] = [];
const def = (a: Accion) => acciones.push(a);

def({
  nombre: "guardar_ruta", etiqueta: "Guardar ruta", destructiva: false, requeridos: ["salida", "llegada", "codigo", "precio"],
  descripcion: "Crea o actualiza una ruta (par ordenado salida → llegada) con su código y precio. Si el par ya existe, actualiza su código y precio y los viajes pendientes.",
  parametros: { salida: [T, "Nombre exacto de la estación de salida"], llegada: [T, "Nombre exacto de la estación de llegada"], codigo: [T, "Código de la ruta"], precio: [N, "Precio de la ruta (mayor que cero)"], moneda: [T, "CRC (por defecto) o USD"] },
  async preparar(a, c) {
    const [sN, lN, codigo, moneda] = [sinTexto(a, "salida"), sinTexto(a, "llegada"), sinTexto(a, "codigo"), (s(a.moneda) || "CRC").toUpperCase()];
    const e1 = estacion(sN, c), e2 = estacion(lN, c);
    const errores = validarDatosRuta(codigo, s(a.precio), moneda);
    if (errores.length) throw new PropuestaInvalida(errores.join(" "));
    const detalles: string[] = [`Código ${codigo} · ${textoPrecio(a.precio, moneda)} ${moneda}`];
    const rutas = analizarRutas(c.cfg, c.ests, conteoViajesPorRuta(c.vs));
    const ex = e1 && e2 ? rutas.find((r) => r.salida_id === e1.id_empresa && r.llegada_id === e2.id_empresa) : null;
    detalles.push(ex ? `Ya existe (código ${ex.codigo}, ${ex.precio_txt}): se actualiza y cambian ${ex.viajes_pendientes} viaje(s) pendiente(s).` : "Es una ruta nueva.");
    if (rutas.some((r) => r.codigo.toLowerCase() === codigo.toLowerCase() && r !== ex)) detalles.push("El código ya lo usa otra ruta (permitido: varias bodegas pueden compartirlo).");
    return { titulo: `Guardar ruta ${e1?.nombreempresa ?? sN} → ${e2?.nombreempresa ?? lN}`, detalles, datos: { salida: sN, llegada: lN, codigo, precio: s(a.precio), moneda } };
  },
  async ejecutar(d) {
    const e1 = await idEst(s(d.salida)), e2 = await idEst(s(d.llegada));
    const r = await guardarRutaCore(e1.id_empresa, e2.id_empresa, s(d.codigo), s(d.precio), s(d.moneda));
    if (r.errores.length) throw new PropuestaInvalida(r.errores.join(" "));
    return `Ruta ${e1.nombreempresa} → ${e2.nombreempresa} ${r.creada ? "creada" : "actualizada"}${r.actualizados ? ` (${r.actualizados} viaje(s) pendiente(s) actualizados)` : ""}.`;
  },
});
def({
  nombre: "eliminar_ruta", etiqueta: "Eliminar ruta", destructiva: true, requeridos: ["salida", "llegada"],
  descripcion: "Elimina una ruta configurada. Los viajes históricos conservan su código y precio. Solo si la usuaria lo pidió de forma explícita.",
  parametros: { salida: [T, "Estación de salida"], llegada: [T, "Estación de llegada"] },
  async preparar(a, c) {
    const e1 = estacion(sinTexto(a, "salida"), c, { activa: false, planificada: false })!, e2 = estacion(sinTexto(a, "llegada"), c, { activa: false, planificada: false })!;
    const r = analizarRutas(c.cfg, c.ests, conteoViajesPorRuta(c.vs)).find((x) => x.salida_id === e1.id_empresa && x.llegada_id === e2.id_empresa);
    if (!r) throw new PropuestaInvalida(`La ruta ${e1.nombreempresa} → ${e2.nombreempresa} no está registrada.`);
    return { titulo: `Eliminar ruta ${r.etiqueta}`, detalles: [`Código ${r.codigo} · ${r.precio_txt}`, r.viajes_pendientes ? `Tiene ${r.viajes_pendientes} viaje(s) pendiente(s) que no se podrán editar hasta volver a crearla.` : "No tiene viajes pendientes."], datos: { salida: e1.nombreempresa, llegada: e2.nombreempresa } };
  },
  async ejecutar(d) {
    const e1 = await idEst(s(d.salida)), e2 = await idEst(s(d.llegada));
    const cfg = await leerConfig();
    if (!cfg.rutas_configuradas.some((r) => r.salida === e1.id_empresa && r.llegada === e2.id_empresa)) throw new PropuestaInvalida("Esa ruta ya no existe.");
    const g = await guardarConfig({ rutas_configuradas: quitarRuta(cfg.rutas_configuradas, e1.id_empresa, e2.id_empresa) });
    falla(g);
    return `Ruta ${e1.nombreempresa} → ${e2.nombreempresa} eliminada.`;
  },
});
def({
  nombre: "crear_estacion", etiqueta: "Crear estación", destructiva: false, requeridos: ["nombre"],
  descripcion: "Crea una estación (punto de salida o llegada).", parametros: { nombre: [T, "Nombre de la estación"], contacto: [T, "Contacto (opcional)"], telefono: [T, "Teléfono (opcional)"] },
  preparar(a, c) {
    const nombre = sinTexto(a, "nombre");
    const e = validarEstacion({ nombre, estado: "Activo" }, c.ests.map((x) => ({ id: x.id_empresa, valor: x.nombreempresa })), "");
    if (e.length) throw new PropuestaInvalida(e.join(" "));
    c.plan.estaciones.add(kNombre(nombre));
    return { titulo: `Crear estación «${nombre}»`, detalles: [], datos: { nombre, contacto: s(a.contacto), telefono: s(a.telefono) } };
  },
  async ejecutar(d) {
    const e = validarEstacion({ nombre: s(d.nombre), estado: "Activo" }, (await estaciones()).map((x) => ({ id: x.id_empresa, valor: x.nombreempresa })), "");
    if (e.length) throw new PropuestaInvalida(e.join(" "));
    const r = await insertar("estaciones", { nombreempresa: s(d.nombre), contacto: s(d.contacto), telefono: s(d.telefono), email: "", notas: "", estado: "Activo" });
    falla(r);
    return `Estación «${s(d.nombre)}» creada.`;
  },
});

function cambioDeEstado(nombre: string, etiqueta: string, singular: string, estado: "Activo" | "Inactivo", tabla: "estaciones" | "camiones" | "choferes", param: string, buscar: (v: string, c: Ctx) => { estado: string } & Datos, actual: (v: string) => Promise<Datos & { estado: string }>, rotulo: (x: Datos) => string, id: (x: Datos) => string): Accion {
  return {
    nombre, etiqueta, destructiva: estado === "Inactivo", requeridos: [param],
    descripcion: `${etiqueta}. ${estado === "Inactivo" ? "Se conserva el historial. Solo si la usuaria lo pidió de forma explícita." : "Vuelve a estar disponible."}`,
    parametros: { [param]: [T, `${singular} (nombre exacto o placa)`] },
    preparar(a, c) {
      const x = buscar(sinTexto(a, param), c);
      if (x.estado === estado) throw new PropuestaInvalida(`«${rotulo(x)}» ya está ${estado === "Activo" ? "activo" : "archivado"}.`);
      return { titulo: `${etiqueta} «${rotulo(x)}»`, detalles: [], datos: { [param]: rotulo(x) } };
    },
    async ejecutar(d) { const x = await actual(s(d[param])); falla(await actualizar(tabla, id(x), { estado })); return `«${rotulo(x)}» ${estado === "Activo" ? "reactivado" : "archivado"}.`; },
  };
}
const R = (x: Datos) => String((x as unknown as Estacion).nombreempresa ?? (x as unknown as Camion).placa ?? (x as unknown as Chofer).nombre);
for (const [estado, v] of [["Inactivo", "archivar"], ["Activo", "reactivar"]] as const) {
  const et = v === "archivar" ? "Archivar" : "Reactivar";
  def(cambioDeEstado(`${v}_estacion`, `${et} estación`, "Estación", estado, "estaciones", "nombre", (n, c) => estacion(n, c, { activa: false, planificada: false })! as never, async (n) => (await idEst(n)) as never, R, (x) => (x as unknown as Estacion).id_empresa));
  def(cambioDeEstado(`${v}_camion`, `${et} camión`, "Camión", estado, "camiones", "placa", (n, c) => camion(n, c, { activo: false })! as never, async (n) => (await idCam(n)) as never, R, (x) => (x as unknown as Camion).id_camion));
  def(cambioDeEstado(`${v}_chofer`, `${et} chofer`, "Chofer", estado, "choferes", "nombre", (n, c) => chofer(n, c, { activo: false })! as never, async (n) => (await idChof(n)) as never, R, (x) => (x as unknown as Chofer).id_chofer));
}

def({
  nombre: "crear_camion", etiqueta: "Crear camión", destructiva: false, requeridos: ["placa", "marca"],
  descripcion: "Crea un camión. La placa es única y la marca es obligatoria.",
  parametros: { placa: [T, "Placa"], marca: [T, "Marca"], modelo: [T, "Modelo (opcional)"], anio: [N, "Año (opcional)"], chofer_habitual: [T, "Nombre exacto del chofer habitual (opcional)"] },
  preparar(a, c) {
    const placa = sinTexto(a, "placa").toUpperCase();
    const m = normalizarMarca(sinTexto(a, "marca"), c.cfg, c.cams.map((x) => x.marca));
    const ch = s(a.chofer_habitual) ? chofer(s(a.chofer_habitual), c) : null;
    const e = validarCamion({ placa, marca: m.marca, estado: "Activo", anio: s(a.anio), chofer: ch?.id_chofer ?? "" }, c.cams.map((x) => ({ id: x.id_camion, valor: x.placa })), "", Number(hoyIso().slice(0, 4)), new Set(c.chofs.map((x) => x.id_chofer)));
    if (e.length || m.errores.length) throw new PropuestaInvalida([...e, ...m.errores].join(" "));
    c.plan.camiones.add(kPlaca(placa));
    return { titulo: `Crear camión ${placa} (${m.marca})`, detalles: [m.esNueva ? `La marca «${m.marca}» se agrega al catálogo.` : "", s(a.chofer_habitual) ? `Chofer habitual: ${s(a.chofer_habitual)}` : ""].filter(Boolean), datos: { placa, marca: m.marca, modelo: s(a.modelo), anio: s(a.anio), chofer_habitual: s(a.chofer_habitual) } };
  },
  async ejecutar(d) {
    const [cfg, cams, chofs] = await Promise.all([leerConfig(), camiones(), choferes()]);
    const m = normalizarMarca(s(d.marca), cfg, cams.map((x) => x.marca));
    const ch = s(d.chofer_habitual) ? await idChof(s(d.chofer_habitual)) : null;
    const e = validarCamion({ placa: s(d.placa), marca: m.marca, estado: "Activo", anio: s(d.anio), chofer: ch?.id_chofer ?? "" }, cams.map((x) => ({ id: x.id_camion, valor: x.placa })), "", Number(hoyIso().slice(0, 4)), new Set(chofs.map((x) => x.id_chofer)));
    if (e.length) throw new PropuestaInvalida(e.join(" "));
    if (m.esNueva) await guardarConfig({ marcas_camiones: [...cfg.marcas_camiones, m.marca] });
    falla(await insertar("camiones", { placa: s(d.placa), marca: m.marca, modelo: s(d.modelo), anio: s(d.anio) ? Number(d.anio) : null, capacidad: "", estado: "Activo", notas: "", id_choferpredeterminado: ch?.id_chofer ?? "" }));
    return `Camión ${s(d.placa)} creado.`;
  },
});
def({
  nombre: "editar_camion", etiqueta: "Editar camión", destructiva: false, requeridos: ["placa"],
  descripcion: "Cambia datos de un camión existente (marca, modelo, año o chofer habitual). Menciona solo lo que cambia.",
  parametros: { placa: [T, "Placa del camión"], marca: [T, "Marca nueva"], modelo: [T, "Modelo nuevo"], anio: [N, "Año nuevo"], chofer_habitual: [T, "Nombre exacto del chofer habitual nuevo"] },
  preparar(a, c) {
    const x = camion(sinTexto(a, "placa"), c, { activo: false })!;
    const cambios: Datos = {}; const det: string[] = [];
    if (s(a.marca)) { const m = normalizarMarca(s(a.marca), c.cfg, c.cams.map((k) => k.marca)); if (m.errores.length) throw new PropuestaInvalida(m.errores.join(" ")); cambios.marca = m.marca; det.push(`Marca: ${x.marca} → ${m.marca}`); }
    if (s(a.modelo)) { cambios.modelo = s(a.modelo); det.push(`Modelo: ${x.modelo || "—"} → ${s(a.modelo)}`); }
    if (s(a.anio)) { const e = validarCamion({ placa: x.placa, marca: x.marca, estado: x.estado, anio: s(a.anio), chofer: "" }, [], x.id_camion, Number(hoyIso().slice(0, 4)), new Set()); if (e.length) throw new PropuestaInvalida(e.join(" ")); cambios.anio = s(a.anio); det.push(`Año: ${x.anio ?? "—"} → ${s(a.anio)}`); }
    if (s(a.chofer_habitual)) { const ch = chofer(s(a.chofer_habitual), c)!; cambios.chofer_habitual = ch?.nombre ?? s(a.chofer_habitual); det.push(`Chofer habitual: ${cambios.chofer_habitual}`); }
    if (!det.length) throw new PropuestaInvalida("No indicó qué cambiar del camión.");
    return { titulo: `Editar camión ${x.placa}`, detalles: det, datos: { placa: x.placa, ...cambios } };
  },
  async ejecutar(d) {
    const x = await idCam(s(d.placa)); const cambios: Datos = {};
    const cfg = await leerConfig();
    if (d.marca) { const m = normalizarMarca(s(d.marca), cfg, []); if (m.esNueva) await guardarConfig({ marcas_camiones: [...cfg.marcas_camiones, m.marca] }); cambios.marca = m.marca; }
    if (d.modelo) cambios.modelo = s(d.modelo);
    if (d.anio) cambios.anio = Number(d.anio);
    if (d.chofer_habitual) cambios.id_choferpredeterminado = (await idChof(s(d.chofer_habitual))).id_chofer;
    falla(await actualizar("camiones", x.id_camion, cambios));
    return `Camión ${x.placa} actualizado.`;
  },
});
def({
  nombre: "crear_chofer", etiqueta: "Crear chofer", destructiva: false, requeridos: ["nombre"],
  descripcion: "Crea un chofer.", parametros: { nombre: [T, "Nombre completo"], telefono: [T, "Teléfono (opcional)"], licencia: [T, "Licencia (opcional)"] },
  preparar(a, c) {
    const nombre = sinTexto(a, "nombre");
    const e = validarChofer({ nombre, estado: "Activo" });
    if (e.length) throw new PropuestaInvalida(e.join(" "));
    if (c.chofs.some((x) => kNombre(x.nombre) === kNombre(nombre))) throw new PropuestaInvalida(`Ya existe un chofer llamado «${nombre}».`);
    c.plan.choferes.add(kNombre(nombre));
    return { titulo: `Crear chofer «${nombre}»`, detalles: [], datos: { nombre, telefono: s(a.telefono), licencia: s(a.licencia) } };
  },
  async ejecutar(d) { falla(await insertar("choferes", { nombre: s(d.nombre), telefono: s(d.telefono), licencia: s(d.licencia), estado: "Activo" })); return `Chofer «${s(d.nombre)}» creado.`; },
});
def({
  nombre: "editar_chofer", etiqueta: "Editar chofer", destructiva: false, requeridos: ["nombre"],
  descripcion: "Cambia teléfono o licencia de un chofer existente.", parametros: { nombre: [T, "Nombre exacto del chofer"], telefono: [T, "Teléfono nuevo"], licencia: [T, "Licencia nueva"] },
  preparar(a, c) {
    const x = chofer(sinTexto(a, "nombre"), c, { activo: false })!;
    const det = [s(a.telefono) && `Teléfono: ${s(a.telefono)}`, s(a.licencia) && `Licencia: ${s(a.licencia)}`].filter(Boolean) as string[];
    if (!det.length) throw new PropuestaInvalida("No indicó qué cambiar del chofer.");
    return { titulo: `Editar chofer «${x.nombre}»`, detalles: det, datos: { nombre: x.nombre, telefono: s(a.telefono), licencia: s(a.licencia) } };
  },
  async ejecutar(d) { const x = await idChof(s(d.nombre)); const c: Datos = {}; if (s(d.telefono)) c.telefono = s(d.telefono); if (s(d.licencia)) c.licencia = s(d.licencia); falla(await actualizar("choferes", x.id_chofer, c)); return `Chofer «${x.nombre}» actualizado.`; },
});

const PARAMS_VIAJE: Record<string, [string, string]> = {
  fecha: [T, "Fecha AAAA-MM-DD (usa fecha_actual si dice «hoy»)"], salida: [T, "Estación de salida"], llegada: [T, "Estación de llegada"], camion: [T, "Placa del camión"], chofer: [T, "Nombre del chofer"],
  empresa: [T, "Empresa para la que se trabaja"], categoria: [T, "Viaje completo, Desvío o Ruptura"], contenedor: [T, "Contenedor (opcional)"], chasis: [T, "Chasis (opcional)"], guia: [T, "Guía / TIR / Manifiesto (opcional)"],
};
def({
  nombre: "registrar_viaje", etiqueta: "Registrar viaje", destructiva: false, requeridos: ["fecha", "salida", "llegada", "camion", "chofer", "empresa"],
  descripcion: "Registra un viaje. El código y el precio salen de la ruta registrada; nunca se piden. Si la ruta no existe, propón crearla antes.", parametros: PARAMS_VIAJE,
  async preparar(a, c) {
    const fecha = aIso(sinTexto(a, "fecha")); if (!fecha) throw new PropuestaInvalida("La fecha no es válida (use AAAA-MM-DD).");
    const e1 = estacion(sinTexto(a, "salida"), c), e2 = estacion(sinTexto(a, "llegada"), c), cm = camion(sinTexto(a, "camion"), c), ch = chofer(sinTexto(a, "chofer"), c);
    const categoria = s(a.categoria) || "Viaje completo";
    if (!(CATEGORIAS as readonly string[]).includes(categoria)) throw new PropuestaInvalida("La categoría debe ser Viaje completo, Desvío o Ruptura.");
    const ruta = e1 && e2 ? analizarRutas(c.cfg, c.ests).find((r) => r.salida_id === e1.id_empresa && r.llegada_id === e2.id_empresa) : null;
    if (e1 && e2 && (!ruta || ruta.problemas.length)) throw new PropuestaInvalida(`La ruta ${e1.nombreempresa} → ${e2.nombreempresa} no está lista (falta registrarla con código y precio). Propón primero guardarla.`);
    return { titulo: `Registrar viaje del ${fecha}: ${e1?.nombreempresa ?? s(a.salida)} → ${e2?.nombreempresa ?? s(a.llegada)}`, detalles: [`Camión ${cm?.placa ?? s(a.camion)} · chofer ${ch?.nombre ?? s(a.chofer)}`, `Empresa ${s(a.empresa)} · ${categoria}`, ruta ? `Código ${ruta.codigo} · ${ruta.precio_txt} ${ruta.moneda}` : "El código y el precio saldrán de la ruta."], datos: { fecha, salida: s(a.salida), llegada: s(a.llegada), camion: s(a.camion), chofer: s(a.chofer), empresa: s(a.empresa), categoria, contenedor: s(a.contenedor), chasis: s(a.chasis), guia: s(a.guia) } };
  },
  async ejecutar(d) {
    const [e1, e2, cm, ch] = [await idEst(s(d.salida)), await idEst(s(d.llegada)), await idCam(s(d.camion)), await idChof(s(d.chofer))];
    const r = await guardarViajeCore({ fecha: s(d.fecha), id_salida: e1.id_empresa, id_llegada: e2.id_empresa, id_camion: cm.id_camion, id_chofer: ch.id_chofer, empresatrabajo: s(d.empresa), categoria: s(d.categoria) || "Viaje completo", contenedor: s(d.contenedor), chasis: s(d.chasis), guiatirmanifiesto: s(d.guia) }, "");
    if (r.errores.length) throw new PropuestaInvalida(r.errores.join(" "));
    return `Viaje ${r.fila!.id_viaje} registrado.`;
  },
});
def({
  nombre: "editar_viaje", etiqueta: "Editar viaje", destructiva: false, requeridos: ["id"],
  descripcion: "Cambia datos de un viaje existente (usa el ID de operacion.viajes_recientes). Menciona solo lo que cambia. Un viaje enviado no puede cambiar de ruta.",
  parametros: { id: [T, "ID del viaje, por ejemplo VIA-012"], ...Object.fromEntries(Object.entries(PARAMS_VIAJE).filter(([k]) => k !== "fecha" || true)) },
  async preparar(a, c) {
    const v = c.vs.find((x) => x.id_viaje === sinTexto(a, "id")); if (!v) throw new PropuestaInvalida(`No existe el viaje «${s(a.id)}».`);
    const det: string[] = [];
    for (const k of ["fecha", "salida", "llegada", "camion", "chofer", "empresa", "categoria", "contenedor", "chasis", "guia"]) if (s(a[k])) det.push(`${k}: ${s(a[k])}`);
    if (!det.length) throw new PropuestaInvalida("No indicó qué cambiar del viaje.");
    if (esEnviado(v) && (s(a.salida) || s(a.llegada))) throw new PropuestaInvalida("Un viaje enviado no puede cambiar de ruta: primero desmarque «Enviada» en la bitácora.");
    return { titulo: `Editar viaje ${v.id_viaje}`, detalles: det, datos: { id: v.id_viaje, ...Object.fromEntries(["fecha", "salida", "llegada", "camion", "chofer", "empresa", "categoria", "contenedor", "chasis", "guia"].filter((k) => s(a[k])).map((k) => [k, s(a[k])])) } };
  },
  async ejecutar(d) {
    const v = await leerPorId<Viaje>("viajes", s(d.id)); if (!v) throw new PropuestaInvalida("Ese viaje ya no existe.");
    const [sal, lle, cam, cho] = await Promise.all([d.salida ? idEst(s(d.salida)) : null, d.llegada ? idEst(s(d.llegada)) : null, d.camion ? idCam(s(d.camion)) : null, d.chofer ? idChof(s(d.chofer)) : null]);
    const r = await guardarViajeCore({
      fecha: s(d.fecha) || (aIso(v.fecha) ?? ""), id_salida: sal?.id_empresa ?? v.id_salida, id_llegada: lle?.id_empresa ?? v.id_llegada, id_camion: cam?.id_camion ?? v.id_camion, id_chofer: cho?.id_chofer ?? v.id_chofer,
      empresatrabajo: s(d.empresa) || v.empresatrabajo, categoria: s(d.categoria) || v.categoria, contenedor: d.contenedor !== undefined ? s(d.contenedor) : v.contenedor, chasis: d.chasis !== undefined ? s(d.chasis) : v.chasis, guiatirmanifiesto: d.guia !== undefined ? s(d.guia) : v.guiatirmanifiesto,
    }, v.id_viaje);
    if (r.errores.length) throw new PropuestaInvalida(r.errores.join(" "));
    return `Viaje ${v.id_viaje} actualizado.`;
  },
});
def({
  nombre: "eliminar_viaje", etiqueta: "Eliminar viaje", destructiva: true, requeridos: ["id"],
  descripcion: "Elimina un viaje. Solo si la usuaria lo pidió de forma explícita.", parametros: { id: [T, "ID del viaje, por ejemplo VIA-012"] },
  preparar(a, c) { const v = c.vs.find((x) => x.id_viaje === sinTexto(a, "id")); if (!v) throw new PropuestaInvalida(`No existe el viaje «${s(a.id)}».`); return { titulo: `Eliminar viaje ${v.id_viaje}`, detalles: [`${v.fecha ?? ""} · código ${v.codigoruta}`, esEnviado(v) ? "Ya fue enviado a la contadora." : ""].filter(Boolean), datos: { id: v.id_viaje } }; },
  async ejecutar(d) { falla(await eliminar("viajes", s(d.id))); return `Viaje ${s(d.id)} eliminado.`; },
});

export const ACCIONES: Record<string, Accion> = Object.fromEntries(acciones.map((a) => [a.nombre, a]));

export async function cargarCtx(): Promise<Ctx> {
  const [ests, cams, chofs, cfg, vs] = await Promise.all([estaciones(), camiones(), choferes(), leerConfig(), viajes()]);
  return { ests, cams, chofs, cfg, vs, plan: { estaciones: new Set(), camiones: new Set(), choferes: new Set() } };
}
