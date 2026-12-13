import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Política de contenido: solo se ejecuta JavaScript propio (con nonce por petición), nada de plugins, nadie puede
 * enmarcar la página y los formularios solo envían a este mismo sitio. En desarrollo Next necesita eval para recargar en caliente.
 */
function politicaCsp(https: boolean) {
  const nonce = btoa(crypto.randomUUID());
  const produccion = process.env.NODE_ENV === "production";
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${produccion ? "" : " 'unsafe-eval'"}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self'",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(produccion && https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
  return { csp, nonce };
}

const PUBLICAS = ["/login", "/olvide", "/restablecer", "/salud"];
const esPublica = (ruta: string) =>
  PUBLICAS.some((p) => ruta === p || ruta.startsWith(p + "/")) || ruta.startsWith("/api/cron/");

/** Renueva la sesión de Supabase en cada petición y manda a /login a quien no la tenga. */
export async function proxy(request: NextRequest) {
  const { csp, nonce } = politicaCsp(request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https");
  // Next lee el nonce de la cabecera de la petición para marcar sus scripts; la política también viaja en la respuesta.
  request.headers.set("x-nonce", nonce);
  request.headers.set("content-security-policy", csp);
  const conCabeceras = (r: NextResponse) => { r.headers.set("Content-Security-Policy", csp); return r; };
  let respuesta = conCabeceras(NextResponse.next({ request }));
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const llave = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !llave) return esPublica(request.nextUrl.pathname) ? respuesta : conCabeceras(NextResponse.redirect(new URL("/login", request.url)));

  const supabase = createServerClient(url, llave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(lista) {
        lista.forEach(({ name, value }) => request.cookies.set(name, value));
        respuesta = conCabeceras(NextResponse.next({ request }));
        lista.forEach(({ name, value, options }) => respuesta.cookies.set(name, value, options));
      },
    },
  });
  // getClaims valida el JWT sin ir a la red cuando el proyecto usa claves asimétricas.
  const { data } = await supabase.auth.getClaims();
  const hay = Boolean(data?.claims);
  const { pathname, search } = request.nextUrl;

  if (!hay && !esPublica(pathname)) {
    const destino = new URL("/login", request.url);
    if (request.method === "GET") destino.searchParams.set("siguiente", pathname + search);
    return conCabeceras(NextResponse.redirect(destino));
  }
  return respuesta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|logo\\.|manifest\\.webmanifest|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)"],
};
