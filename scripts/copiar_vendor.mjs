// Copia HTMX y las fuentes desde node_modules a app/static/vendor (se versionan: la app no necesita Node para correr).
import { copyFileSync, mkdirSync } from "node:fs";
const destino = "app/static/vendor";
mkdirSync(`${destino}/fonts`, { recursive: true });
copyFileSync("node_modules/htmx.org/dist/htmx.min.js", `${destino}/htmx.min.js`);
copyFileSync("node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2", `${destino}/fonts/inter-latin.woff2`);
copyFileSync("node_modules/@fontsource-variable/sora/files/sora-latin-wght-normal.woff2", `${destino}/fonts/sora-latin.woff2`);
console.log("Vendor copiado.");
