"""Corre guatecompras_ocds_items sobre todos los archivos OCDS locales y verifica resultados.

Para cada archivo:
  - Pipe a `node index.js -t guatecompras_ocds_items`
  - Captura stderr (errores)
  - Cuenta documentos de salida vs líneas de entrada
  - Verifica muestra aleatoria (5 documentos por archivo)

Al terminar imprime un resumen de errores y archivos problemáticos.

Uso:
  test_transformer_historico.py <directorio_ocds> [--muestra N] [--solo-errores]

Opciones:
  --muestra N     Documentos a inspeccionar al azar por archivo (default: 3)
  --solo-errores  Solo imprime archivos con errores o anomalías
"""
import argparse
import json
import os
import random
import subprocess
import sys

ap = argparse.ArgumentParser()
ap.add_argument("directorio")
ap.add_argument("--muestra", type=int, default=3)
ap.add_argument("--solo-errores", action="store_true")
args = ap.parse_args()

TRANSFORMER = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "index.js")
TRANSFORM   = "guatecompras_ocds_items"

archivos = sorted(f for f in os.listdir(args.directorio) if f.endswith(".json"))
print(f"{len(archivos)} archivos en {args.directorio}\n")

errores_total   = []
archivos_error  = []
archivos_ok     = 0

for nombre in archivos:
    ruta = os.path.join(args.directorio, nombre)

    # Contar líneas de entrada (releases)
    with open(ruta, encoding="utf-8") as f:
        lineas_entrada = sum(1 for _ in f)

    # Correr el transformer
    proc = subprocess.run(
        ["node", TRANSFORMER, "-t", TRANSFORM],
        stdin=open(ruta, encoding="utf-8"),
        capture_output=True,
        text=True,
    )

    stderr_lines = [l for l in proc.stderr.splitlines() if l.strip()]
    stdout_lines = [l for l in proc.stdout.splitlines() if l.strip()]

    # Parsear salida
    docs_ok   = []
    docs_err  = []
    for i, linea in enumerate(stdout_lines):
        try:
            docs_ok.append(json.loads(linea))
        except json.JSONDecodeError as e:
            docs_err.append((i, str(e), linea[:120]))

    hay_error = bool(stderr_lines) or bool(docs_err) or proc.returncode != 0

    if hay_error:
        archivos_error.append(nombre)
        print(f"[ERROR] {nombre}")
        if proc.returncode != 0:
            print(f"  exit code: {proc.returncode}")
        for l in stderr_lines[:10]:
            print(f"  stderr: {l}")
        for idx, msg, snippet in docs_err[:5]:
            print(f"  salida[{idx}] no es JSON: {msg} — {snippet}")
        print()
    else:
        archivos_ok += 1
        if not args.solo_errores:
            muestra = random.sample(docs_ok, min(args.muestra, len(docs_ok)))
            print(f"[OK] {nombre}  releases={lineas_entrada}  docs={len(docs_ok)}")
            for doc in muestra:
                cl  = doc.get("classification") or {}
                inf = doc.get("classificationInferred") or {}
                print(f"  desc={repr(doc.get('description', '')[:60])}")
                print(f"    unspsc={cl.get('id')}  method={inf.get('method')}  conf={inf.get('confidence')}")
            print()
        else:
            print(f"[OK] {nombre}  releases={lineas_entrada}  docs={len(docs_ok)}")

print()
print(f"=== RESUMEN ===")
print(f"Archivos procesados : {len(archivos)}")
print(f"Sin errores         : {archivos_ok}")
print(f"Con errores         : {len(archivos_error)}")
if archivos_error:
    print(f"Archivos con error  : {', '.join(archivos_error)}")
    sys.exit(1)
