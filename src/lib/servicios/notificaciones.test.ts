import { describe, expect, it } from "vitest";
import { CONFIG_POR_DEFECTO, type Camion, type Seguro, type Viaje } from "@/lib/db/tipos";
import { avisoDiario, erroresDeCorreos, listaDeCorreos, resumenSemanal } from "./notificaciones";

const HOY = "2026-06-08"; // lunes
const cam: Camion = { id_camion: "C1", placa: "CL-77", marca: "M", modelo: "", anio: null, capacidad: "", estado: "Activo", notas: "", id_choferpredeterminado: "" };
const seg = (id: string, dias: number, o: Partial<Seguro> = {}): Seguro => { const d = new Date(Date.UTC(2026, 5, 8 + dias)).toISOString().slice(0, 10); return { id_seguro: id, id_camion: "C1", tiposeguro: "Auto", aseguradora: "INS", numeropoliza: "", periodicidad: "Mensual", fechainicio: null, fechafin: d, montoprima: null, moneda: "CRC", estado: "Activo", fechaultimopago: null, notas: "", ...o }; };
const viaje = (o: Partial<Viaje>): Viaje => ({ id_viaje: "V", desde: null, hasta: null, semana: 1, id_salida: "A", id_llegada: "B", id_camion: "C1", id_chofer: "H", contenedor: "", chasis: "", guiatirmanifiesto: "", estado: "Pendiente", fecharegistro: null, fecha: "2026-06-01", codigoruta: "51", precio: 85000, moneda: "CRC", empresatrabajo: "M", categoria: "Viaje completo", enviada: false, ...o });
const base = { camiones: [cam], viajes: [] as Viaje[], gastos: [], config: CONFIG_POR_DEFECTO, hoy: HOY };

describe("aviso diario", () => {
  it("solo incluye pólizas rojas o vencidas, y escapa el HTML", () => {
    const c = avisoDiario({ ...base, seguros: [seg("1", 3), seg("2", -2, { tiposeguro: "Carga", aseguradora: "<script>x</script>" }), seg("3", 20), seg("4", -5, { estado: "Renovado" })] })!;
    expect(c.asunto).toContain("2 pólizas por vencer o vencidas");
    expect(c.texto).toContain("CL-77");
    expect(c.texto).toContain("1 ya vencida");
    expect(c.html).not.toContain("<script>");
    expect(c.html).not.toContain("Riesgos");
  });
  it("sin rojas no envía; se puede desactivar", () => {
    expect(avisoDiario({ ...base, seguros: [seg("1", 25)] })).toBeNull();
    expect(avisoDiario({ ...base, seguros: [seg("1", 1)], config: { ...CONFIG_POR_DEFECTO, alerta_diaria: false } })).toBeNull();
  });
});

describe("resumen semanal", () => {
  it("incluye pólizas, viajes pendientes y cierre de la semana anterior", () => {
    const c = resumenSemanal({
      ...base, seguros: [seg("1", 5), seg("2", 22), seg("3", 90)],
      viajes: [viaje({ fecha: "2026-06-03" }), viaje({ fecha: "2026-06-08" }), viaje({ fecha: "2026-06-04", enviada: true, estado: "Enviado a contadora" })],
      gastos: [{ id_registro: "G", fecha: "2026-06-02", tipocombustible: "Diesel", cantidadcomprada: 10, id_camion: "C1", numeroboleta: "1", id_chofer: "H", montototal: 6500, precioporlitro: 650, moneda: "CRC" }],
    })!;
    expect(c.texto).toContain("2 pólizas vencen en 28 días o menos");
    expect(c.texto).toContain("2 viajes sin enviar a la contadora (₡170.000,00)");
    expect(c.texto).toContain("Del 01/06/2026 al 07/06/2026: 2 viajes registrados y ₡6.500,00 en gasolina");
  });
  it("siempre envía aunque todo esté al día; se puede desactivar", () => {
    const c = resumenSemanal({ ...base, seguros: [] })!;
    expect(c.texto).toContain("Ninguna póliza vence");
    expect(c.texto).toContain("No hay viajes pendientes");
    expect(resumenSemanal({ ...base, seguros: [], config: { ...CONFIG_POR_DEFECTO, resumen_semanal: false } })).toBeNull();
  });
});

describe("correos", () => {
  it("lista y valida", () => {
    expect(listaDeCorreos("A@x.com, b@x.com;\n a@x.com \n")).toEqual(["a@x.com", "b@x.com"]);
    expect(erroresDeCorreos(["ok@x.com"])).toEqual([]);
    expect(erroresDeCorreos(["malo"]).length).toBe(1);
    expect(erroresDeCorreos(Array.from({ length: 11 }, (_, i) => `u${i}@x.com`)).length).toBe(1);
  });
});
