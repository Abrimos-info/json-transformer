"""Construye un lookup CODIGO_IGSS → UNSPSC a partir de los catálogos extraídos del IGSS.

Para cada código IGSS con descripción:
1. Normaliza la descripción
2. Busca en el lookup v3 (n y p)
3. Si hay match, guarda codigo_igss → [unspsc_code, level, conf, support, isMed]

La salida se usa junto al transformer para resolver descripciones tipo
"METFORMINA ... CODIGO IGSS 354" directamente desde el catálogo oficial.

Uso:
  generar_lookup_igss.py <igss_json1> [igss_json2 ...] <v3.json> <salida.json>

Ejemplo:
  generar_lookup_igss.py \\
    /home/fernando/tmp/igss_catalogo/igss_codigos.json \\
    /home/fernando/tmp/igss_catalogo/laboratorio_codigos.json \\
    lookups/guatecompras/unspsc/v3.json \\
    lookups/guatecompras/unspsc/igss_a_unspsc.json
"""
import json
import re
import sys
import unicodedata

# --- argumentos: últimos dos son v3.json y salida.json ---
if len(sys.argv) < 4:
    sys.exit("Uso: generar_lookup_igss.py <igss_json1> [...] <v3.json> <salida.json>")

ruta_salida = sys.argv[-1]
ruta_v3     = sys.argv[-2]
rutas_igss  = sys.argv[1:-2]

# --- normalización ---
PREFIJO = re.compile(r"^((COD(IGO)?\.?\s*(IGSS|PPR)?\s*:?\s*\d+\s*[,\-:]?\s*)+|\d+\s*[-)]\s*)")
SUFIJO  = re.compile(r"(\s*[-,]?\s*(COD(IGO)?\.?\s*IGSS\s*:?\s*\d+\s*-?|AMPARO\s+[\d-]+.*|MARCA\s+\w+\s+PARA DAR CUMPLIMIENTO.*))$")

def norm(s):
    if not s: return ""
    s = unicodedata.normalize("NFKD", str(s).upper())
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", s).strip(" .,;:-")

def norm2(s):
    k = PREFIJO.sub("", norm(s))
    return SUFIJO.sub("", k).strip(" .,;:-")

# --- cargar v3 ---
print(f"Cargando {ruta_v3}...", flush=True)
with open(ruta_v3, encoding="utf-8") as f:
    v3 = json.load(f)
v3n = v3["n"]
v3p = v3.get("p", {})
print(f"  v3n: {len(v3n):,}  v3p: {len(v3p):,}", flush=True)

# --- cargar catálogos IGSS ---
igss_total = {}
for ruta in rutas_igss:
    with open(ruta, encoding="utf-8") as f:
        catalogo = json.load(f)
    # formato: {"CODIGO": {"desc": "...", ...}} o {"CODIGO": {"desc": "...", "pagina": N}}
    for cod_str, datos in catalogo.items():
        desc = datos.get("desc") or ""
        if desc.strip():
            igss_total[cod_str] = desc
    print(f"  {ruta}: {len(catalogo):,} entradas", flush=True)

print(f"Total IGSS: {len(igss_total):,} códigos con descripción", flush=True)

# --- resolver cada código IGSS contra v3 ---
resultado = {}
sin_match = []

for cod_igss, desc in igss_total.items():
    k, k2 = norm(desc), norm2(desc)
    entry = v3n.get(k)
    if entry is None:
        entry = v3p.get(k2)
    if entry is not None and entry[0]:
        resultado[cod_igss] = {
            "desc_igss": desc,
            "unspsc": entry[0],
            "level": entry[1],
            "conf": entry[2],
            "support": entry[3],
        }
    else:
        sin_match.append((cod_igss, desc[:60]))

print(f"\nMatcheados: {len(resultado):,} / {len(igss_total):,}")
print(f"Sin match en v3: {len(sin_match):,}")
if sin_match[:5]:
    print("  Primeros sin match:")
    for c, d in sin_match[:5]:
        print(f"    IGSS {c}: {d}")

with open(ruta_salida, "w", encoding="utf-8") as f:
    json.dump(resultado, f, ensure_ascii=False, indent=2)
print(f"\nGuardado: {ruta_salida}")
