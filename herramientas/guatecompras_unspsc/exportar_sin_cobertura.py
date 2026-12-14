"""Exporta las descripciones únicas de ítems sin código UNSPSC válido que el lookup v2 no cubre.

Produce dos archivos en <salida>/:
  - descripciones_sin_cobertura.jsonl: una línea por descripción única, con su form norm y norm2.
    {"desc": "...", "norm": "...", "norm2": "..."}
  - descripciones_sin_cobertura.meta.json: conteos por año y totales.

También produce el conjunto de referencia para el k-NN:
  - referencia.jsonl: descripciones únicas con código UNSPSC válido (el conjunto de entrenamiento
    del lookup). {"norm": "...", "unspsc": "42131600", "nivel": 8, "n": 42}
    n = número de ítems con esa descripción y ese código (usado como peso de confianza).

Uso: exportar_sin_cobertura.py <carpeta_items> <carpeta_lookup> <salida>
"""
import gzip
import json
import os
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import codigo_valido, leer, norm, norm2  # noqa: E402

DATOS = sys.argv[1]
LOOKUP_DIR = sys.argv[2]
SALIDA = sys.argv[3]
os.makedirs(SALIDA, exist_ok=True)

with open(os.path.join(LOOKUP_DIR, "v2.json"), encoding="utf-8") as f:
    lookup = json.load(f)
lookup_n = lookup["n"]
lookup_p = lookup["p"]


def en_lookup(description):
    k = norm(description)
    k2 = norm2(description)
    e = lookup_n.get(k)
    e2 = lookup_p.get(k2)
    base = e if e is not None else e2
    return base is not None and base[0] is not None


# Recolectar descripciones sin cobertura y referencia (descripciones con código válido)
sin_cobertura = {}   # norm -> {"desc": str, "norm2": str}
referencia = defaultdict(lambda: defaultdict(int))  # norm -> {unspsc: count}

meta = {"por_anio": {}, "total_sin_cobertura": 0, "total_referencia": 0}

for anio in range(2018, 2027):
    sin_anio = con_anio = 0
    for it in leer(DATOS, anio):
        desc = it.get("description") or ""
        u = it.get("unspsc")
        if codigo_valido(u):
            k = norm(desc)
            if k:
                referencia[k][u] += 1
            con_anio += 1
        else:
            if not en_lookup(desc):
                k = norm(desc)
                if k and k not in sin_cobertura:
                    sin_cobertura[k] = {"desc": desc, "norm2": norm2(desc)}
            sin_anio += 1
    meta["por_anio"][anio] = {"sin_codigo": sin_anio, "con_codigo": con_anio}
    print(f"{anio}: {sin_anio:,} sin código, {con_anio:,} con código", flush=True)

# Calcular código dominante por descripción de referencia
def codigo_dominante(cnt):
    total = sum(cnt.values())
    # nivel 8 primero, luego 6, 4, 2
    for nivel in (8, 6, 4, 2):
        agg = Counter()
        for u, n in cnt.items():
            agg[u[:nivel]] += n
        pref, x = agg.most_common(1)[0]
        if x / total >= 0.7:  # umbral más laxo para referencia
            return pref.ljust(8, "0"), nivel, total
    return None, 0, total

# Escribir referencia
ref_path = os.path.join(SALIDA, "referencia.jsonl")
ref_count = 0
with open(ref_path, "w", encoding="utf-8") as f:
    for k, cnt in sorted(referencia.items()):
        codigo, nivel, n = codigo_dominante(cnt)
        if codigo:
            f.write(json.dumps({"norm": k, "unspsc": codigo, "nivel": nivel, "n": n},
                               ensure_ascii=False) + "\n")
            ref_count += 1
meta["total_referencia"] = ref_count

# Escribir descripciones sin cobertura
sc_path = os.path.join(SALIDA, "descripciones_sin_cobertura.jsonl")
with open(sc_path, "w", encoding="utf-8") as f:
    for k, v in sorted(sin_cobertura.items()):
        f.write(json.dumps({"desc": v["desc"], "norm": k, "norm2": v["norm2"]},
                           ensure_ascii=False) + "\n")
meta["total_sin_cobertura"] = len(sin_cobertura)

meta_path = os.path.join(SALIDA, "descripciones_sin_cobertura.meta.json")
with open(meta_path, "w", encoding="utf-8") as f:
    json.dump(meta, f, ensure_ascii=False, indent=2)

print(f"\nSin cobertura únicas: {len(sin_cobertura):,}")
print(f"Referencia única:     {ref_count:,}")
print(f"Escritos en {SALIDA}")
