/** Filas tal como están en Supabase (columnas en minúscula; ver supabase/migrations). */

export type Estado = "Activo" | "Inactivo";

export interface Camion {
  id_camion: string; placa: string; marca: string; modelo: string; anio: number | null; capacidad: string;
  estado: string; notas: string; id_choferpredeterminado: string;
}
export interface Chofer { id_chofer: string; nombre: string; telefono: string; licencia: string; estado: string }
/** «estaciones» (en el Excel antiguo se llamaba Empresas). */
export interface Estacion {
  id_empresa: string; nombreempresa: string; contacto: string; telefono: string; email: string; notas: string; estado: string;
}
export interface Seguro {
  id_seguro: string; id_camion: string; tiposeguro: string; aseguradora: string; numeropoliza: string; periodicidad: string;
  fechainicio: string | null; fechafin: string | null; montoprima: number | null; moneda: string; estado: string;
  fechaultimopago: string | null; notas: string;
}
export interface Viaje {
  id_viaje: string; desde: string | null; hasta: string | null; semana: number | null; id_salida: string; id_llegada: string;
  id_camion: string; id_chofer: string; contenedor: string; chasis: string; guiatirmanifiesto: string; estado: string;
  fecharegistro: string | null; fecha: string | null; codigoruta: string; precio: number | null; moneda: string;
  empresatrabajo: string; categoria: string; enviada: boolean | null;
}
export interface Gasto {
  id_registro: string; fecha: string | null; tipocombustible: string; cantidadcomprada: number | null; id_camion: string;
  numeroboleta: string; id_chofer: string; montototal: number | null; precioporlitro: number | null; moneda: string;
}
export interface Perfil { correo: string; nombre: string; rol: "admin" | "operadora"; activo: boolean }

export interface RutaCfg { salida: string; llegada: string; codigo: string; precio: number | string | null; moneda: string }

export interface Config {
  nombre_app: string; nombre_empresa: string; umbral_amarillo_dias: number; umbral_rojo_dias: number;
  backups_conservar: number; moneda: string; marcas_camiones: string[]; empresas_trabajo: string[];
  rutas_configuradas: RutaCfg[]; correos_alerta: string[]; alerta_diaria: boolean; resumen_semanal: boolean;
}

export const CONFIG_POR_DEFECTO: Config = {
  nombre_app: "BITACORA", nombre_empresa: "Transportes", umbral_amarillo_dias: 28, umbral_rojo_dias: 7,
  backups_conservar: 10, moneda: "CRC", marcas_camiones: [], empresas_trabajo: [], rutas_configuradas: [],
  correos_alerta: [], alerta_diaria: true, resumen_semanal: true,
};

export const CATEGORIAS = ["Viaje completo", "Desvío", "Ruptura"] as const;
export const TIPOS_SEGURO = ["Auto", "Carga", "Riesgos Laborales"] as const;
export const PERIODICIDADES = ["Mensual", "Trimestral"] as const;
export const COMBUSTIBLES = ["Diesel", "Super", "Regular"] as const;
export const ESTADO_ENVIADO = "Enviado a contadora";
