import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLICAS = ["/login", "/olvide", "/restablecer", "/salud"];
const esPublica = (ruta: string) =>
  PUBLICAS.some((p) => ruta === p || ruta.startsWith(p + "/")) || ruta.startsWith("/api/cron/");

/** Renueva la sesión de Supabase en cada petición y manda a /login a quien no la tenga. */
export async function proxy(request: NextRequest) {
  let respuesta = NextResponse.next({ request });
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const llave = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !llave) return esPublica(request.nextUrl.pathname) ? respuesta : NextResponse.redirect(new URL("/login", request.url));

  const supabase = createServerClient(url, llave, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(lista) {
        lista.forEach(({ name, value }) => request.cookies.set(name, value));
        respuesta = NextResponse.next({ request });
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
    return NextResponse.redirect(destino);
  }
  return respuesta;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/|logo\\.|manifest\\.webmanifest|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2?)$).*)"],
};
