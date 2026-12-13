export const CLAVE_MIN = 10;
export const CLAVE_MAX = 72; // límite de bcrypt, que usa Supabase

export function erroresDeClaveNueva(clave: string, confirmacion: string, correo = "", actual = ""): string[] {
  const e: string[] = [];
  if (clave.length < CLAVE_MIN) e.push(`La contraseña nueva debe tener al menos ${CLAVE_MIN} caracteres.`);
  if (clave.length > CLAVE_MAX) e.push(`La contraseña nueva no puede pasar de ${CLAVE_MAX} caracteres.`);
  if (clave !== confirmacion) e.push("La confirmación no coincide con la contraseña nueva.");
  if (actual && clave === actual) e.push("La contraseña nueva debe ser distinta de la actual.");
  if (correo && clave.trim().toLowerCase() === correo.trim().toLowerCase()) e.push("La contraseña no puede ser igual al correo.");
  if (/^\d+$/.test(clave) || /^[\p{L}]+$/u.test(clave)) e.push("Combine letras y números (o símbolos) para que sea más segura.");
  return e;
}

/** Solo rutas internas: evita que /login?siguiente=https://otro.sitio redirija fuera de la app. */
export const destinoSeguro = (d: unknown): string => {
  const s = String(d ?? "");
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : "/";
};
