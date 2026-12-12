"""Copia los datos de data/basedatos.xlsx y config.json a Supabase.

Se ejecuta UNA vez desde una computadora de confianza, después de aplicar la migración SQL:

    set SUPABASE_URL=https://<proyecto>.supabase.co
    set SUPABASE_ANON_KEY=<llave pública>
    python scripts/migrar_excel_a_supabase.py            (muestra qué copiaría; no pide contraseña)
    python scripts/migrar_excel_a_supabase.py --aplicar  (pide el correo y la contraseña de un ADMINISTRADOR)

Escribe con la sesión de ese administrador (RLS), así que no hace falta ninguna llave secreta.
Es seguro repetirlo: usa «upsert» por ID, así que no duplica filas. No borra nada de Supabase.
"""

from __future__ import annotations

import os
import sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(RAIZ))
os.environ["BITACORA_ALMACENAMIENTO"] = "excel"  # leer SIEMPRE del libro local

from app.config import load_config  # noqa: E402
from app.db import excel_repo, supabase_client as sb, supabase_repo as nube  # noqa: E402
from app.db.schema import HOJAS  # noqa: E402

LOTE = 200


def iniciar_sesion_admin() -> None:
    """Pide las credenciales del administrador y deja su token activo para las escrituras."""
    import getpass

    correo = input("Correo del administrador: ").strip()
    clave = getpass.getpass("Contraseña (no se muestra): ")
    r = sb.auth("POST", "token", params={"grant_type": "password"}, json={"email": correo, "password": clave})
    if r.status_code != 200:
        raise SystemExit("No se pudo iniciar sesión: correo o contraseña incorrectos.")
    token = r.json()["access_token"]
    from app.services.auth import cargar_perfil

    perfil = cargar_perfil(token, correo)
    if perfil is None or not perfil.es_admin:
        raise SystemExit("Esa cuenta no es administradora: no puede copiar datos.")
    sb.token_actual.set(token)


def main() -> int:
    aplicar = "--aplicar" in sys.argv
    if aplicar:
        sb.url_base()
        iniciar_sesion_admin()
    total = 0
    for hoja in HOJAS:
        filas = excel_repo.leer(hoja)
        print(f"{hoja:10} -> {nube.tabla_de(hoja):10} {len(filas):5} filas")
        total += len(filas)
        if not aplicar or not filas:
            continue
        for i in range(0, len(filas), LOTE):
            lote = [nube.fila_a_db(hoja, f) for f in filas[i : i + LOTE]]
            sb.rest(
                "POST",
                nube.tabla_de(hoja),
                params={"on_conflict": nube.col_db(HOJAS[hoja]["id_col"])},
                json=lote,
                prefer="resolution=merge-duplicates,return=minimal",
            )
    cfg = load_config()
    print(f"configuracion      {len(cfg.get('rutas_configuradas') or [])} rutas, {len(cfg.get('empresas_trabajo') or [])} empresas de trabajo")
    if aplicar:
        sb.rest(
            "POST",
            "configuracion",
            params={"on_conflict": "clave"},
            json={"clave": "general", "valor": cfg},
            prefer="resolution=merge-duplicates,return=minimal",
        )
    print(f"\n{'Copiado' if aplicar else 'Simulación (no se escribió nada)'}: {total} filas.")
    if not aplicar:
        print("Ejecute con --aplicar para copiar de verdad.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
