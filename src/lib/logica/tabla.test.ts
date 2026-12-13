import { describe, expect, it } from "vitest";
import { comparar, leerParamsTabla, procesarTabla } from "./tabla";

const filas = Array.from({ length: 45 }, (_, i) => ({ id: i + 1, nombre: i % 2 ? `Árbol ${i}` : `Zeta ${i}`, monto: i * 10 }));
const def = { valores: (f: (typeof filas)[number]) => ({ id: f.id, nombre: f.nombre, monto: f.monto }) };

describe("tabla (servidor)", () => {
  it("lee parámetros raros sin romperse", () => {
    expect(leerParamsTabla({})).toEqual({ q: "", orden: "", desc: false, pagina: 1, n: 20 });
    expect(leerParamsTabla({ t_pag: "-4", t_n: "999999", t_dir: "desc", t_orden: "monto" })).toMatchObject({ pagina: 1, n: 5000, desc: true, orden: "monto" });
    expect(leerParamsTabla({ t_n: "abc" }, 50).n).toBe(20);
    expect(leerParamsTabla({}, 50).n).toBe(50);
  });
  it("devuelve solo la página pedida y el total", () => {
    const r = procesarTabla(filas, leerParamsTabla({ t_pag: "3", t_n: "20" }), def);
    expect(r).toMatchObject({ total: 45, sinBuscar: 45, pagina: 3, paginas: 3 });
    expect(r.items.map((f) => f.id)).toEqual([41, 42, 43, 44, 45]);
  });
  it("una página mayor que la última se ajusta a la última", () => {
    expect(procesarTabla(filas, leerParamsTabla({ t_pag: "99" }), def).pagina).toBe(3);
  });
  it("busca sin importar tildes ni mayúsculas y cuenta lo encontrado", () => {
    const r = procesarTabla(filas, leerParamsTabla({ t_q: "arbol 1" }), def);
    expect(r.items.map((f) => f.nombre)).toEqual(["Árbol 1", "Árbol 11", "Árbol 13", "Árbol 15", "Árbol 17", "Árbol 19"]);
    expect(r.total).toBe(6);
    expect(r.sinBuscar).toBe(45);
  });
  it("ordena por columna, con números como números y orden por defecto", () => {
    const asc = procesarTabla(filas, leerParamsTabla({ t_orden: "monto", t_n: "3" }), def);
    expect(asc.items.map((f) => f.monto)).toEqual([0, 10, 20]);
    const desc = procesarTabla(filas, leerParamsTabla({ t_orden: "monto", t_dir: "desc", t_n: "3" }), def);
    expect(desc.items.map((f) => f.monto)).toEqual([440, 430, 420]);
    const porDefecto = procesarTabla(filas, leerParamsTabla({ t_n: "2" }), { ...def, ordenPorDefecto: { clave: "id", desc: true } });
    expect(porDefecto.items.map((f) => f.id)).toEqual([45, 44]);
    expect(porDefecto).toMatchObject({ orden: "id", desc: true });
  });
  it("vacíos al final y números naturales en texto", () => {
    expect(comparar(null, 5)).toBe(1);
    expect(comparar("", "a")).toBe(1);
    expect(comparar("A2", "A10")).toBeLessThan(0);
    expect(comparar("árbol", "Arbol")).toBe(0);
  });
  it("sin resultados no revienta", () => {
    expect(procesarTabla(filas, leerParamsTabla({ t_q: "zzzz" }), def)).toMatchObject({ total: 0, paginas: 1, pagina: 1, items: [] });
  });
});
