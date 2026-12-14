"""Exporta ítems de 2012-2017 ya clasificados por v3 como nuevas entradas de referencia.

Estos registros expanden el conjunto de referencia con vocabulario histórico
(terminología pre-2018) para que el modelo tenga vecinos más cercanos en esa
época al correr el k-NN del siguiente lookup.

Uso:
  exportar_ref_historica.py <directorio_ocds> <v3.json> <salida.jsonl>
                             [--anios 2012-2017] [--confianza-min 0.70]

Ejemplo:
  exportar_ref_historica.py /home/fernando/data/guatecompras/ocds \\
    lookups/guatecompras/unspsc/v3.json \\
    /home/fernando/tmp/unspsc/embeddings/nuevas_referencias.jsonl
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

# --- argumentos ---
import argparse
ap = argparse.ArgumentParser()
ap.add_argument("dir_ocds")
ap.add_argument("v3_json")
ap.add_argument("salida")
ap.add_argument("--anios", default="2012-2017",
                help="Rango de años a procesar, ej. 2012-2017 o 2012,2013")
ap.add_argument("--confianza-min", type=float, default=0.70,
                help="Confianza mínima del lookup para incluir la entrada (default: 0.70)")
args = ap.parse_args()

# --- rango de años ---
if "-" in args.anios:
    a, b = args.anios.split("-")
    ANIOS = set(str(y) for y in range(int(a), int(b) + 1))
else:
    ANIOS = set(args.anios.split(","))

CONF_MIN = args.confianza_min

# --- normalización ---
PREFIJO = re.compile(r"^((COD(IGO)?\.?\s*(IGSS|PPR)?\s*:?\s*\d+\s*[,\-:]?\s*)+|\d+\s*[-)]\s*)")
SUFIJO  = re.compile(r"(\s*[-,]?\s*(COD(IGO)?\.?\s*IGSS\s*:?\s*\d+\s*-?|AMPARO\s+[\d-]+.*|MARCA\s+\w+\s+PARA DAR CUMPLIMIENTO.*))$")
CODIGO_VALIDO = re.compile(r"^\d{8}$")

def norm(s):
    if not s: return ""
    s = unicodedata.normalize("NFKD", str(s).upper())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", s).strip(" .,;:-")

def norm2(s):
    k = PREFIJO.sub("", norm(s))
    return SUFIJO.sub("", k).strip(" .,;:-")

def codigo_oficial(item):
    cl = item.get("classification")
    if not cl or item.get("classificationInferred") or not CODIGO_VALIDO.match(str(cl.get("id") or "")):
        return None
    return str(cl["id"])

# --- cargar v3 ---
print("Cargando v3...", flush=True)
with open(args.v3_json, encoding="utf-8") as f:
    v3 = json.load(f)
v3n = v3["n"]
v3p = v3.get("p", {})
print(f"  v3n: {len(v3n):,}  v3p: {len(v3p):,}", flush=True)

# --- recorrer archivos ---
dir_ocds = Path(args.dir_ocds)
archivos = sorted(f for f in dir_ocds.iterdir()
                  if f.suffix == ".json" and f.name[:4] in ANIOS)
print(f"{len(archivos)} archivos en años {args.anios}", flush=True)

vistos = set()      # norm_keys ya emitidos (deduplicar)
total = exportados = oficiales_skip = 0

with open(args.salida, "w", encoding="utf-8") as fout:
    for archivo in archivos:
        with open(archivo, encoding="utf-8") as f:
            for linea in f:
                try:
                    release = json.loads(linea)
                except json.JSONDecodeError:
                    continue
                items = (release.get("tender") or {}).get("items") or []
                for item in items:
                    total += 1
                    # saltar ítems con código oficial
                    if codigo_oficial(item) is not None:
                        oficiales_skip += 1
                        continue
                    desc = item.get("description") or ""
                    k, k2 = norm(desc), norm2(desc)
                    # buscar en v3
                    entry = v3n.get(k)
                    if entry is None:
                        entry = v3p.get(k2)
                        key_usado = k2
                    else:
                        key_usado = k
                    if entry is None or entry[0] is None:
                        continue
                    cod, level, conf, support, _ = entry
                    if conf < CONF_MIN:
                        continue
                    if key_usado in vistos:
                        continue
                    vistos.add(key_usado)
                    fout.write(json.dumps({
                        "norm": key_usado,
                        "cod": cod,
                        "conf": conf,
                        "support": support,
                    }, ensure_ascii=False) + "\n")
                    exportados += 1

print(f"\nTotal ítems: {total:,}")
print(f"  Oficiales saltados: {oficiales_skip:,}")
print(f"  Exportados (únicos con conf>={CONF_MIN}): {exportados:,}")
print(f"  Salida: {args.salida}")
