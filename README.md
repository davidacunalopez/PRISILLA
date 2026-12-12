# BITACORA — Transportes

#

CRM de Prisilla. Sistema local para una flota pequeña en Costa Rica: vencimientos de seguros, bitácora de viajes (para la contadora) y gasto de gasolina. Corre en una sola máquina, un solo usuario. Los datos viven en `data/basedatos.xlsx`. El nombre visible y los datos generales pueden cambiarse desde **Configuración**.

## Cómo abrir la app

1. Instale [Python 3.11+](https://www.python.org/downloads/) y marque **Add python.exe to PATH**.
2. Doble clic en `iniciar_app.bat`.
3. La primera vez crea el entorno virtual, instala dependencias y genera el libro Excel vacío.
4. Se abre una ventana de Windows (pywebview). Si eso falla en su máquina, se abre el navegador en `http://127.0.0.1:8765`.

No abra `basedatos.xlsx` en Excel mientras la app está en uso: el archivo queda bloqueado y no se podrá guardar. Para ver o enviar datos, use **Exportar** en Viajes.

## Módulos

| Módulo | Para qué |
| --- | --- |
| Tablero | Semáforo de pólizas (rojo ≤ 7 días o vencido, amarillo 8–28 días, verde > 28). |
| Camiones | Alta de la flota y asignación opcional de un chofer habitual. |
| Seguros | Pólizas Auto / Carga / Riesgos Laborales, mensuales o trimestrales. La fecha límite de pago se sincroniza con la fecha fin; **Renovar** cierra el período y crea el siguiente. |
| Estaciones y choferes | Catálogos operativos para la bitácora; se archivan sin perder el historial. |
| Rutas | Códigos, precios y moneda de cada par salida → llegada. Vista previa del impacto antes de guardar o borrar, estado de cada ruta y viajes por ruta. |
| Viajes | Registro por fecha con semana ISO automática, categoría, código de ruta, empresa de trabajo, tarifa/moneda, camión/chofer y exportación Excel/CSV. Incluye columnas configurables, control booleano de envío y generación agrupada del mensaje para la contadora. |
| Gasolina | Facturas por tipo de combustible, vehículo y chofer; precio por litro automático, filtros por período, comparación mensual y gráficos con participación del gasto. |
| Pregúntale a la IA | Asistente Gemini: analiza viajes, gasolina, seguros y flota, y ayuda con rutas, estaciones, camiones, choferes y viajes. Puede proponer cambios, pero nada se guarda sin su confirmación. |
| Configuración | Nombre de la aplicación/empresa, moneda, umbrales, marcas, empresas de trabajo, Gemini, cantidad de respaldos e importación segura. |
| Inventario | Reservado; no se construye ahora. |

Los umbrales del semáforo están en `config.json`. Los días restantes **no** se guardan en Excel: se calculan al abrir.

`config.json` es local a cada máquina y no se versiona (la app lo reescribe con rutas, empresas y marcas). Si no existe, la app arranca con valores por defecto y lo crea al guardar la primera configuración.

Cada escritura hace una copia con fecha y hora en `data/backups/` y conserva las últimas 10 (configurable en `backups_conservar`).

## Rutas

Una ruta es un **par ordenado** estación de salida → estación de llegada, con su código, precio vigente y moneda (CRC o USD). En el menú **Rutas**:

- Varias rutas pueden **llegar a la misma estación** (A → C y B → C) o **salir de la misma** (A → B y A → C). Lo único que no se repite es el mismo par exacto: si se guarda otra vez, se actualiza esa ruta (y los viajes pendientes que la usan).
- **El sentido importa**: A → B y B → A son rutas distintas y se registran por separado.
- Varias rutas pueden **compartir el mismo código** (por ejemplo, una empresa con varias bodegas: Monte Bello 1 → APM y Monte Bello 2 → APM). Es parte de la lógica: el sistema lo permite y solo lo informa con la etiqueta «Comparte código».
- Al elegir salida y llegada, debajo aparece si la ruta es **nueva** o **ya existe**, qué cambia y **a cuántos viajes pendientes afecta** el nuevo precio. Al borrar una ruta, la confirmación avisa cuántos viajes pendientes quedarían sin ruta.
- Al **editar** una ruta las estaciones quedan fijas; para otro recorrido se crea una ruta nueva.
- En **Viajes → Registrar viaje** la ruta se elige en un solo buscador (código o estación) con solo rutas listas para usar, y si falta una se crea ahí mismo sin salir del formulario.
- La tabla permite **buscar** (por estación o código, sin importar tildes), **ordenar** por salida, llegada o código, y filtrar **solo códigos compartidos**. Si una ruta tiene un problema (estación archivada, precio faltante) se indica debajo de la llegada.

## Trabajo en dos computadoras (desarrollo y operación)

El repositorio solo lleva el **código**. Lo que la app escribe es propio de cada computadora y `git pull` nunca lo toca ni lo sube:

| Se queda local (está en `.gitignore`) | Contiene |
| --- | --- |
| `data/basedatos.xlsx`, `data/backups/`, `data/exportaciones/`, `data/ia_cambios.jsonl` | viajes, gasolina, seguros, flota, sus respaldos y la bitácora de cambios de la IA |
| `config.json` | nombre, umbrales, marcas, empresas, **rutas y tarifas** |
| `.env` | claves de Gemini y correo |
| `.venv/` | entorno de Python (lo crea `iniciar_app.bat`) |

Para actualizar la computadora de Priscilla, abrir una terminal en la carpeta del proyecto y ejecutar `git pull`. Una sola vez conviene dejar `git config pull.ff only`, así un `pull` nunca crea mezclas inesperadas.

Como nada de eso se versiona, lo que cada computadora registre (rutas, tarifas, viajes) **nunca genera conflictos** al hacer `git pull`; tampoco se mezcla con lo de la otra.

**Solo si `git pull` se queja de `config.json`** (hasta hace poco el archivo estaba versionado), no perderá nada si sigue estos pasos:

```
copy config.json ..\config_respaldo.json
git checkout -- config.json
git pull
copy ..\config_respaldo.json config.json
```

Si el `pull` ya terminó sin avisos, no hay nada que hacer.

## Cómo se almacenan los datos

- `data/basedatos.xlsx` es el libro principal. Cada entidad tiene su propia hoja y tabla: camiones, seguros, estaciones (hoja interna `Empresas` por compatibilidad), choferes, viajes y gasolina.
- La aplicación es la única que debe escribir en ese libro. Cada alta, edición, archivo o eliminación crea primero una copia completa en `data/backups/`.
- Los respaldos tienen nombres con fecha y hora. La cantidad conservada se define en **Configuración**; al superar ese número se eliminan los más antiguos.
- El guardado se realiza primero en un archivo temporal verificado y después reemplaza el libro principal, reduciendo el riesgo de corrupción si una escritura falla.

Excel admite hasta 1.048.576 filas por hoja, pero la aplicación se volverá lenta mucho antes porque `openpyxl` carga y guarda el libro completo en cada escritura. Para esta flota, varios miles de viajes y facturas siguen siendo un volumen razonable. Conviene revisar una migración o archivado anual cuando el libro se acerque a 25–50 MB o a decenas de miles de registros. Como referencia, 10 respaldos de un libro de 50 MB ocuparían aproximadamente 500 MB.

## Exportaciones e importación de respaldos

- **Exportar Excel/CSV** en Viajes guarda el resultado filtrado en `data/exportaciones/`. La pantalla confirma el nombre generado y permite abrir esa carpeta. Este flujo funciona tanto en la ventana de escritorio como en el navegador.
- **Generar mensaje** usa los viajes pendientes del filtro actual, los agrupa por empresa y código, prepara un texto listo para copiar y los marca como enviados. La opción **Con IA** mejora únicamente la redacción; BITACORA rechaza cualquier respuesta que altere las cifras calculadas.
- El filtro **Precio** de la bitácora busca la tarifa exacta; los filtros **Desde** y **Hasta** continúan funcionando como rango de fechas.
- La casilla **Enviada** congela la tarifa del viaje. Si se desmarca, el viaje vuelve a pendiente y recupera la tarifa vigente de la ruta. El selector **Columnas** permite mostrar u ocultar los datos secundarios y recuerda la preferencia en ese equipo.
- **Importar respaldo** está en Configuración. Solo acepta libros `.xlsx` válidos con la estructura de BITACORA, los migra si pertenecen a una versión anterior compatible y, antes de reemplazar los datos actuales, crea automáticamente otro respaldo de seguridad.
- La importación reemplaza el libro activo completo. La pantalla muestra una advertencia y solicita confirmación explícita porque los registros posteriores al respaldo dejarán de aparecer.

## Pregúntale a la IA

1. Cree una API key en Google AI Studio.
2. Abra **Configuración → Gemini · Pregúntale a la IA**.
3. Pegue la clave, seleccione **Habilitar** y guarde.
4. Use **Probar conexión** para verificar API key y modelo sin enviar datos operativos.
5. Abra **Pregúntale a la IA** desde el menú lateral.

La clave se guarda en `.env`, que está excluido del repositorio, y nunca se vuelve a mostrar en la interfaz. BITACORA calcula localmente los resúmenes y envía a Gemini únicamente la información necesaria para responder. No envía el libro completo ni teléfonos, correos, licencias, contactos, contenedores, chasis, guías o manifiestos. Gemini nunca escribe por su cuenta: solo puede proponer cambios que usted confirma (ver «Cambios con confirmación»).

**Ayuda con rutas.** Además de analizar datos, sirve para preguntar «¿tenemos una ruta de A a B?», «¿por qué no me deja guardar un viaje en esta ruta?» o «¿cómo registro la ruta de A a B?». BITACORA revisa localmente las rutas (si existe cada sentido, códigos compartidos, estaciones archivadas, precio faltante, viajes en rutas sin configurar) y le entrega ese diagnóstico a Gemini junto con las reglas de la app. Debajo de la respuesta aparece un botón que abre Configuración con la salida y la llegada ya elegidas. En cada pregunta se envían, además del resumen operativo: estaciones, rutas con su código y tarifa, camiones (placa, marca, estado y chofer habitual), nombres de choferes y los 20 viajes más recientes con su ID (sin contenedor, chasis ni guía). Si usted escribe un teléfono o una licencia en la pregunta, también viaja, porque es parte de lo que escribió.

**Cambios con confirmación.** Si usted lo pide («registra la ruta de A a B, código 51, precio 5000»), la IA puede *proponer* registrar o corregir **viajes**, **camiones** y **choferes**; crear, archivar o reactivar estaciones, camiones y choferes; y crear, actualizar o eliminar rutas (y eliminar viajes). Nada se guarda por sí solo: cada propuesta aparece en una tarjeta con el detalle exacto (por ejemplo `Código: 35145 → 35146`, o cuántos viajes pendientes cambian de precio) y solo se aplica al pulsar **Confirmar y guardar** o **Confirmar todos en orden**. Reglas de seguridad:

- Cada propuesta se valida con las mismas reglas que los formularios (placa única, año válido, estaciones y camiones activos, etc.), y otra vez al confirmar por si algo cambió mientras tanto.
- En un viaje, el código y el precio **nunca los decide la IA**: salen de la ruta registrada, igual que en el formulario. Si el modelo manda otro precio, se ignora.
- Proponer no escribe nada, ni siquiera la empresa o la marca nuevas que se agregan a los catálogos al guardar.
- Cada propuesta se usa una sola vez y vence a los 30 minutos. Las eliminaciones piden una segunda confirmación. Máximo 10 cambios por respuesta.
- Si algo depende de otra cosa nueva (una ruta que necesita una estación, un viaje que necesita su ruta, camión o chofer), se propone primero lo nuevo; confirmar en otro orden no pierde la propuesta, solo avisa qué falta.
- Cada cambio aplicado queda en `data/ia_cambios.jsonl`, con el estado anterior para poder reconstruirlo.
- Un viaje avisa si ya existe uno igual (mismo día, camión, chofer y ruta), y uno ya enviado a la contadora conserva su precio y no cambia de ruta.
- Por ahora quedan fuera gasolina y seguros, y marcar un viaje como enviado: se siguen haciendo a mano.

Las consultas requieren Internet y están sujetas a los precios, límites y condiciones del proyecto de Gemini utilizado. Para datos operativos reales se recomienda un proyecto con facturación activa por sus condiciones de tratamiento de datos.

También puede restaurar un respaldo desde **Configuración → Importar respaldo**. Como alternativa administrativa, cierre la aplicación y ejecute:

```
.venv\Scripts\python.exe scripts\restaurar_backup.py data\backups\NOMBRE_DEL_RESPALDO.xlsx
```

El comando valida el respaldo y conserva una copia adicional del libro reemplazado.

## Correos automáticos (Gmail + Vercel Cron)

Dos envíos, configurables en **Configuración → Notificaciones por correo** (quién recibe y cuáles están activos):

- **Aviso diario** (todos los días, 7:00 hora de Costa Rica): solo si hay pólizas activas con 7 días o menos para vencer, o ya vencidas.
- **Resumen semanal** (lunes, 6:00): pólizas por vencer en 28 días, viajes pendientes de enviar a la contadora (corte del lunes a mediodía) y cierre de la semana anterior (viajes y gasolina).

Los horarios están en `vercel.json` (hora UTC). En el plan Hobby de Vercel cada tarea corre una vez al día y puede atrasarse hasta una hora.

### Puesta en marcha (una sola vez)
1. **Contraseña de aplicación de Google** para la cuenta que envía (por ejemplo `transportesrodriguezacuna@gmail.com`): active la verificación en 2 pasos y cree la contraseña en <https://myaccount.google.com/apppasswords>. No use la contraseña normal.
2. **Variables en Vercel** (Settings → Environment Variables) y luego *Redeploy*:

| Variable | Valor |
| --- | --- |
| `SMTP_USER` | la cuenta de Gmail que envía |
| `SMTP_PASSWORD` | la contraseña de aplicación (16 letras) |
| `CRON_SECRET` | un texto largo y aleatorio. Vercel lo envía solo al llamar a las tareas; sin él, las tareas quedan cerradas |
| `SUPABASE_SERVICE_ROLE_KEY` | llave de servicio de Supabase (Project Settings → API Keys). **Solo** la usan las tareas programadas, porque no hay una persona con sesión; el resto de la app sigue usando la sesión de cada usuario |
| `ALERT_EMAIL_TO` | opcional: destinatario de respaldo si no hay correos en Configuración |

3. En la aplicación: Configuración → agregue los correos que reciben los avisos, guarde y pulse **Enviar correo de prueba**.

Opcional: `APP_URL` (o el dominio de producción de Vercel, que se detecta solo) agrega un botón «Abrir la aplicación» en los correos.

Gmail permite unos 500 correos por día, de sobra para estos avisos. Las tareas se pueden probar a mano: `GET /cron/diaria` o `/cron/semanal` con la cabecera `Authorization: Bearer <CRON_SECRET>`.

## Notas

- Moneda: CRC. “Hacienda” = Ministerio de Hacienda de Costa Rica.
- Facturación v1 solo exporta la bitácora; el esquema deja espacio para tarifas e `ID_Factura` más adelante.
- Si ya tiene una bitácora digital en otro Excel, avise antes de cargar viajes a mano: se puede armar un importador puntual.


## Publicar en la nube (Vercel + Supabase)

La aplicación se usa **solo desde la web**: Vercel aloja la app y Supabase guarda los datos y los usuarios. El modo se elige con `BITACORA_ALMACENAMIENTO=supabase` (en Vercel se activa solo). El modo `excel` queda únicamente para las pruebas automáticas y para leer el respaldo viejo al migrarlo.

### Cómo se protege
- **Inicio de sesión obligatorio** (Supabase Auth, correo y contraseña). Las cuentas las crea un administrador; el registro público debe estar desactivado (Authentication → Sign In / Providers → «Allow new users to sign up» apagado).
- **Perfiles**: tener cuenta no basta. Hace falta un perfil activo en la tabla `perfiles` con rol `admin` u `operadora`. Los administradores los gestionan en el menú **Usuarios**.
- **La base de datos manda**: cada consulta viaja con el token de la persona y las políticas RLS de Postgres (`supabase/migrations`) deciden el acceso. Por eso el servidor **no usa la llave secreta (service_role)** para atender a las personas: en Vercel solo van la URL y la llave pública. La llave de servicio es opcional y la usan únicamente las tareas programadas de correo.

### 1. Supabase
1. Aplique el esquema `supabase/migrations/20261212000000_esquema_inicial.sql` (ya está aplicado en el proyecto actual). Si cambia `app/db/schema.py`, regenérelo con `python scripts/generar_sql_supabase.py`.
2. Cree las cuentas en **Authentication → Users → Add user** (marque «Auto Confirm User») y luego su perfil en **Usuarios** (o con SQL: `insert into public.perfiles (correo, nombre, rol) values ('correo@dominio.com', 'Nombre', 'admin');`, siempre con el correo en minúscula).
3. (Más adelante) Copiar el respaldo de Excel: `python scripts/migrar_excel_a_supabase.py` simula; con `--aplicar` escribe, tras pedir correo y contraseña de un administrador. Se puede repetir sin duplicar.

### 2. Vercel
Importe el repositorio y defina estas **variables de entorno**:

| Variable | Valor |
| --- | --- |
| `SUPABASE_URL` | `https://<proyecto>.supabase.co` |
| `SUPABASE_ANON_KEY` | la llave pública («publishable») del proyecto |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_ENABLED` | opcional: asistente de IA |
| `SMTP_USER`, `SMTP_PASSWORD`, `CRON_SECRET`, `SUPABASE_SERVICE_ROLE_KEY` | opcional: correos automáticos (ver más abajo) |

Vercel detecta FastAPI por sí solo (`app/main.py` exporta `app`). `vercel.json` solo programa las tareas de correo; no agregue reescrituras hacia `api/index`: la app vería la ruta reescrita y no la que pidió el navegador. `/salud` responde sin tocar la base de datos.

### Qué cambia respecto a la versión local
- **Datos y configuración** (rutas, tarifas, marcas, empresas) viven en Postgres, no en `basedatos.xlsx` ni `config.json`.
- **Respaldos**: los lleva Supabase; «Importar respaldo» no aparece. **Exportar** descarga el archivo.
- **IA**: la clave de Gemini se define en Vercel; las propuestas pendientes se guardan en la base.
- **Correos automáticos** con Vercel Cron: ver la sección «Correos automáticos».

### Estilos y scripts
`app/static/tailwind.css` es el CSS compilado; HTMX y las fuentes están en `app/static/vendor/`. Para cambiar estilos: `npm install` una vez y luego `npm run build:css`.
