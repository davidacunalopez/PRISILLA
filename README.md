# BITACORA — Transportes (versión Next.js)

Sistema web para una flota pequeña en Costa Rica: bitácora de viajes (para la contadora), rutas con tarifas, gasolina, pólizas de seguro, camiones, choferes y estaciones, con asistente de IA (Gemini) y avisos por correo.

Esta rama (`nextjs`) es la **reescritura completa** de la app Python/FastAPI que sigue en `main`. Usa **la misma base de datos de Supabase** (mismas tablas, mismas políticas RLS), así que no hay migración de datos.

## Tecnología

- **Next.js 16** (App Router, Server Components + Server Actions) y **React 19**, TypeScript.
- **Tailwind 3** con los mismos colores y tema claro/oscuro de la versión anterior; instalable como app en el celular (PWA).
- **Supabase** (Postgres + Auth). Las personas acceden con **su propia sesión** y las políticas RLS deciden qué ven; la llave `service_role` solo la usa el cron de correos.
- **Gemini** (`@google/genai`) para preguntas y para proponer cambios; **nodemailer** (Gmail) para correos; **exceljs** para exportar.
- Pruebas con **vitest** (reglas de negocio puras: rutas, viajes, fechas, formatos, alertas, correos, acciones de la IA).

## Variables de entorno

Ver [`.env.example`](.env.example). En Vercel: *Settings → Environment Variables*.

| Variable | Para qué |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Obligatorias. Llave pública («publishable»). |
| `SUPABASE_SERVICE_ROLE_KEY` | Solo para `/api/cron/*` (no hay persona con sesión). |
| `CRON_SECRET` | Protege `/api/cron/*`; Vercel lo envía como `Authorization: Bearer`. |
| `SMTP_USER`, `SMTP_PASSWORD` (+ `SMTP_HOST`, `SMTP_PORT`, `ALERT_EMAIL_FROM`, `ALERT_EMAIL_TO`) | Correos (contraseña de **aplicación** de Google). |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_ENABLED` | Asistente de IA (`GEMINI_ENABLED=true` para activarlo). |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` (+ `VAPID_SUBJECT`) | Notificaciones al celular (Web Push). Se generan una vez con `npx web-push generate-vapid-keys`. Sin ellas solo se envía correo. |
| `APP_URL` | Opcional: enlaces de recuperación de contraseña y correos. |

## Desarrollo

```powershell
npm install
copy .env.example .env.local   # complete los valores
npm run dev                    # http://localhost:3000
npm run typecheck
npm test
npm run build
```

## Módulos

Tablero (semáforo de pólizas) · Viajes (bitácora, filtros, exportar Excel/CSV, mensaje para la contadora, con IA opcional) · Rutas (par salida → llegada con código, precio y moneda; al cambiarlas se reprecian los viajes **pendientes**, los enviados conservan su precio) · Gasolina · Camiones · Seguros · Estaciones · Choferes · Pregúntale a la IA · Configuración · Usuarios (solo administrador) · Mi cuenta.

Reglas que se mantienen de la versión anterior: A → B y B → A son rutas distintas; varias rutas pueden compartir código; un viaje solo se guarda si su ruta existe con código y precio; camiones, choferes y estaciones se archivan, no se borran; la IA **nunca** guarda nada sin confirmación explícita.

## Notificaciones

Cada persona elige sus avisos en **Mi cuenta → Notificaciones** y los recibe por correo, en el celular o ambos. Una sola tarea diaria (7:00 a. m., hora de Costa Rica) reparte a cada quien **un solo mensaje** con lo que le toque ese día, y no envía nada si no hay novedades:

| Aviso | Cuándo | Se puede ajustar |
| --- | --- | --- |
| Pólizas por vencer | Cada día mientras estén en rojo | Umbral rojo (Configuración) |
| Recordatorios anticipados | Solo el día en que faltan exactamente N días | Los días (por defecto 30, 15, 7 y 1) |
| Pólizas vencidas sin renovar | Pólizas vencidas que siguen «Activo» | Repetir cada N días |
| Viajes sin enviar | Pendientes de hace N días o más | N y cada cuántos días repetir |
| Gasolina | Resumen mensual y alerta de factura alta | Día del mes y % sobre el promedio |
| Resumen semanal | Los lunes | Activar o no |

Las preferencias viven en `preferencias_avisos` y los dispositivos del celular en `suscripciones_push` (ver `supabase/migrations/20261213000000_avisos_por_persona.sql`; cada persona solo ve lo suyo por RLS). Solo reciben avisos las personas con cuenta activa; todo se configura en Mi cuenta (Configuración ya no tiene opciones de notificaciones). En iPhone las notificaciones solo funcionan con la app instalada (Compartir → Agregar a pantalla de inicio).

## Acceso y roles

Inicio de sesión con correo y contraseña de Supabase Auth. Solo entran quienes tienen una fila activa en `perfiles` (`admin` u `operadora`). El administrador crea y desactiva perfiles en **Usuarios**. Recuperación y cambio de contraseña desde la app.

## Despliegue en Vercel

`vercel.json` declara `framework: nextjs` y una tarea diaria: `/api/cron/diaria` (13:00 UTC = 7:00 a. m. en Costa Rica). Con esta rama conectada, Vercel crea una **vista previa** por cada push; para producción hay que hacer merge a `main` (ver el plan de corte abajo).

## Plan de corte desde la versión Python

1. Probar la vista previa de esta rama con las mismas variables de entorno (marcar *Preview* en cada variable de Vercel).
2. Confirmar que el login, el tablero, los viajes y los correos funcionan con los datos reales.
3. Hacer merge de `nextjs` a `main`; Vercel despliega la app nueva sobre el mismo dominio y la misma base de datos.
4. La versión Python queda en el historial de git (`git log`) por si hace falta volver atrás.

## Carga de respaldo (Excel → Supabase)

El script `scripts/migrar_excel_a_supabase.py` de la versión Python sigue en `main`; no depende de esta app. Úselo una sola vez para cargar el respaldo de Prisilla.
