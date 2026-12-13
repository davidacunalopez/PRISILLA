import { describe, expect, it } from "vitest";
import { aNumero, formatoCRC, formatoMoneda, formatoUSD, normalizar, textoPrecio } from "./formato";

describe("aNumero", () => {
  it("rechaza infinito, nan y texto", () => {
    for (const malo of ["inf", "-inf", "nan", "Infinity", "abc", Infinity, NaN, "1e999"]) expect(aNumero(malo, -1)).toBe(-1);
  });
  it("entiende ambos formatos con dos separadores", () => {
    expect(aNumero("1.500,50")).toBe(1500.5);
    expect(aNumero("1,500.50")).toBe(1500.5);
    expect(aNumero("85000,5")).toBe(85000.5);
    expect(aNumero("₡85 000")).toBe(85000);
    expect(aNumero("$12.5")).toBe(12.5);
    expect(aNumero("")).toBe(0);
    expect(aNumero(null, 7)).toBe(7);
    expect(aNumero(true, 3)).toBe(3);
  });
});

describe("dinero", () => {
  it("colones con formato de Costa Rica", () => {
    expect(formatoCRC(85000)).toBe("₡85.000,00");
    expect(formatoCRC(1234567.891)).toBe("₡1.234.567,89");
    expect(formatoCRC(-1500)).toBe("-₡1.500,00");
    expect(formatoCRC("")).toBe("—");
    expect(formatoCRC("texto")).toBe("texto");
  });
  it("dólares y selección por moneda", () => {
    expect(formatoUSD(1234.5)).toBe("$1,234.50");
    expect(formatoMoneda(900, "USD")).toBe("$900.00");
    expect(formatoMoneda(900, "CRC")).toBe("₡900,00");
    expect(textoPrecio("", "CRC")).toBe("Sin configurar");
    expect(textoPrecio(null, "USD")).toBe("Sin configurar");
  });
  it("normaliza para comparar sin tildes", () => expect(normalizar("Peñas BLANCAS Ñandú")).toBe("penas blancas nandu"));
});
