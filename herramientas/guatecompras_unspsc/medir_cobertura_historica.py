"""Mide la cobertura de clasificación UNSPSC sobre todos los archivos OCDS locales.

Para cada ítem reporta cuántos tienen código oficial, cuántos cubre v2 (lookup exacto),
cuántos cubre v3 adicionalmente (embeddings), y cuántos quedan sin clasificar.

Uso:
  medir_cobertura_historica.py <directorio_ocds> <v2.json> <v3.json>

Ejemplo:
  medir_cobertura_historica.py /home/fernando/data/guatecompras/ocds \\
    /home/fernando/projects/json-transformer/lookups/guatecompras/unspsc/v2.json \\
    /home/fernando/tmp/unspsc/v3.json
"""
import json
import os
import re
import sys
import unicodedata
from collections import defaultdict

dir_ocds, ruta_v2, ruta_v3 = sys.argv[1], sys.argv[2], sys.argv[3]

# --- normalización (misma lógica que comun.py) ---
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

def codigo_valido(c):
    return c is not None and bool(CODIGO_VALIDO.match(str(c)))

def codigo_oficial(item):
    cl = item.get("classification")
    if not cl or item.get("classificationInferred") or not codigo_valido(cl.get("id")):
        return None
    return str(cl["id"])

# --- cargar lookups ---
print("Cargando v2...", flush=True)
with open(ruta_v2, encoding="utf-8") as f:
    v2 = json.load(f)
v2n = v2["n"]
v2p = v2["p"]

print("Cargando v3...", flush=True)
with open(ruta_v3, encoding="utf-8") as f:
    v3 = json.load(f)

v3n = v3["n"]
v3p = v3.get("p", {})
print(f"  v2: {len(v2n):,} entradas (n) + {len(v2p):,} (p)")
print(f"  v3: {len(v3n):,} entradas (n)")

# --- recorrer archivos ---
archivos = sorted(f for f in os.listdir(dir_ocds) if f.endswith(".json"))
print(f"\n{len(archivos)} archivos OCDS en {dir_ocds}\n")

totales = defaultdict(int)  # por año
global_t = global_oficial = global_v2 = global_v3 = global_sin = 0

for nombre in archivos:
    anio = nombre[:4]
    ruta = os.path.join(dir_ocds, nombre)
    t = oficial = v2_hits = v3_hits = sin = 0
    with open(ruta, encoding="utf-8") as f:
        for linea in f:
            try:
                release = json.loads(linea)
            except json.JSONDecodeError:
                continue
            items = (release.get("tender") or {}).get("items") or []
            for item in items:
                t += 1
                if codigo_oficial(item) is not None:
                    oficial += 1
                    continue
                desc = item.get("description") or ""
                k, k2 = norm(desc), norm2(desc)
                e = v2n.get(k)
                e2 = v2p.get(k2)
                base = e if e is not None else e2
                if base is not None and base[0]:
                    v2_hits += 1
                elif (v3n.get(k) or [None])[0] or (v3p.get(k2) or [None])[0]:
                    v3_hits += 1
                else:
                    sin += 1

    pct_cob = (oficial + v2_hits + v3_hits) / t * 100 if t else 0
    print(f"  {nombre:35s}  items={t:7,}  oficial={oficial:7,}  v2={v2_hits:6,}  "
          f"v3={v3_hits:5,}  sin={sin:6,}  cobertura={pct_cob:.1f}%")
    global_t     += t
    global_oficial += oficial
    global_v2    += v2_hits
    global_v3    += v3_hits
    global_sin   += sin

print()
pct_total = (global_oficial + global_v2 + global_v3) / global_t * 100 if global_t else 0
print(f"TOTAL")
print(f"  items          : {global_t:>10,}")
print(f"  oficial        : {global_oficial:>10,}  ({global_oficial/global_t*100:.1f}%)")
print(f"  v2 (exacto)    : {global_v2:>10,}  ({global_v2/global_t*100:.1f}%)")
print(f"  v3 (semántico) : {global_v3:>10,}  ({global_v3/global_t*100:.1f}%)")
print(f"  sin clasificar : {global_sin:>10,}  ({global_sin/global_t*100:.1f}%)")
print(f"  cobertura total: {pct_total:.1f}%")
