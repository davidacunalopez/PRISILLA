"""Las pruebas corren siempre contra el libro de Excel temporal, aunque el .env del equipo apunte a Supabase."""

import os

os.environ["BITACORA_ALMACENAMIENTO"] = "excel"  # debe fijarse antes de importar app.config (load_dotenv no pisa lo ya definido)
os.environ.pop("BITACORA_AUTH", None)
