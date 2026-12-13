import { describe, expect, it } from "vitest";
import { destinoSeguro, erroresDeClaveNueva } from "./clave";

describe("contraseña nueva", () => {
  it("acepta una contraseña razonable", () => expect(erroresDeClaveNueva("NuevaClave2026", "NuevaClave2026", "a@x.com", "vieja")).toEqual([]));
  it("aplica cada regla", () => {
    expect(erroresDeClaveNueva("corta1", "corta1").join()).toContain("al menos 10");
    expect(erroresDeClaveNueva("soloLetrasLargas", "soloLetrasLargas").join()).toContain("Combine letras y números");
    expect(erroresDeClaveNueva("12345678901", "12345678901").join()).toContain("Combine letras y números");
    expect(erroresDeClaveNueva("NuevaClave2026", "Otra2026Clave").join()).toContain("no coincide");
    expect(erroresDeClaveNueva("claveActual123", "claveActual123", "", "claveActual123").join()).toContain("distinta de la actual");
    expect(erroresDeClaveNueva("a@x.com123", "a@x.com123", "a@x.com123").join()).toContain("igual al correo");
    expect(erroresDeClaveNueva("a".repeat(73) + "1", "a".repeat(73) + "1").join()).toContain("72");
  });
});

describe("destino seguro", () => {
  it("solo rutas internas", () => {
    for (const malo of ["https://evil.com", "//evil.com", "javascript:alert(1)", "/\\evil.com", "", null, undefined]) expect(destinoSeguro(malo)).toBe("/");
    expect(destinoSeguro("/viajes?enviada=no")).toBe("/viajes?enviada=no");
  });
});
