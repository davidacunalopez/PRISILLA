import { describe, expect, it } from "vitest";
import type { Viaje } from "@/lib/db/tipos";
import { celdasViaje, csvViajes, nombreExport } from "./exportar";

const v = (o: Partial<Viaje> = {}): Viaje => ({ id_viaje: "V1", desde: null, hasta: null, semana: 33, id_salida: "A", id_llegada: "B", id_camion: "C", id_chofer: "H", contenedor: "MSKU1", chasis: "", guiatirmanifiesto: "", estado: "Pendiente", fecharegistro: null, fecha: "2026-08-15", codigoruta: "51", precio: 85000, moneda: "CRC", empresatrabajo: "Maersk", categoria: "Desvío", enviada: false, ...o });
const f = (o: Partial<Viaje> = {}) => ({ viaje: v(o), salida: "Puerto Moín", llegada: "Alajuela", placa: "CL-1", chofer: "Ana" });

describe("exportar", () => {
  it("formatea fecha, semana y enviada", () => {
    const c = celdasViaje(f({ enviada: true }));
    expect(c.slice(0, 4)).toEqual(["15/08/2026", "Semana 33", "51", "Desvío"]);
    expect(c[7]).toBe(85000);
    expect(c[14]).toBe("Sí");
    expect(celdasViaje(f())[14]).toBe("No");
  });
  it("neutraliza textos que Excel tomaría como fórmula", () => {
    const c = celdasViaje(f({ contenedor: "=HYPERLINK(\"http://x\")", empresatrabajo: "+cmd", chasis: "@x", guiatirmanifiesto: "-1" }));
    expect(c.filter((x) => typeof x === "string" && x.startsWith("'")).length).toBe(4);
  });
  it("CSV con punto y coma, BOM y comillas escapadas", () => {
    const t = csvViajes([f({ contenedor: 'A;"B"' })]);
    expect(t.startsWith("﻿Fecha;Semana;")).toBe(true);
    expect(t).toContain('"A;""B"""');
    expect(t.trim().split("\n").length).toBe(2);
  });
  it("nombre con marca de tiempo", () => expect(nombreExport("csv", new Date("2026-08-15T10:20:30Z"))).toBe("bitacora_viajes_20260815102030.csv"));
});

import { strFromU8, unzipSync } from "fflate";
import { crearXlsx, letraDeColumna } from "./xlsx";

describe("xlsx propio", () => {
  it("nombra bien las columnas", () => { expect([0, 25, 26, 27, 701, 702].map(letraDeColumna)).toEqual(["A", "Z", "AA", "AB", "ZZ", "AAA"]); });
  it("genera un libro válido con texto escapado, números y filtro", () => {
    const zip = unzipSync(crearXlsx("Bitácora", [["Fecha", "Monto"], ["a & <b> \"c\"", 85000.5], ["", null]]));
    expect(Object.keys(zip).sort()).toEqual(["[Content_Types].xml", "_rels/.rels", "xl/_rels/workbook.xml.rels", "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml"]);
    const hoja = strFromU8(zip["xl/worksheets/sheet1.xml"]);
    expect(hoja).toContain("a &amp; &lt;b&gt; &quot;c&quot;");
    expect(hoja).toContain("<v>85000.5</v>");
    expect(hoja).toContain('<autoFilter ref="A1:B3"/>');
    expect(strFromU8(zip["xl/workbook.xml"])).toContain('name="Bitácora"');
  });
  it("las fórmulas llegan como texto, nunca como fórmula", () => {
    const hoja = strFromU8(unzipSync(crearXlsx("H", [["x"], ["'=1+1"]]))["xl/worksheets/sheet1.xml"]);
    expect(hoja).toContain("t=\"inlineStr\"");
    expect(hoja).not.toContain("<f>");
  });
});
