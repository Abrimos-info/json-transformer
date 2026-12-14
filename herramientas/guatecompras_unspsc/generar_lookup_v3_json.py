"""Genera lookups/guatecompras/unspsc/v3.json fusionando v2 con los matches semánticos (embeddings).

Estrategia:
  - n (norm exacto): todas las entradas de v2n + entradas de v3-embeddings cuya clave NO está en v2n
  - p (norm2 sin prefijos): todas las entradas de v2p sin cambios (v3 no tiene norm2)
  - Versión: "unspsc-v3"
  - Entradas nuevas de v3: [codigo, nivel=8, confianza=0.92, soporte=1, medicamento=None]
    La confianza 0.92 refleja el umbral de similitud coseno usado al generar los embeddings.

Uso:
  generar_lookup_v3_json.py <v2.json> <v3_embeddings.json> <salida_dir>

  v2.json           : lookups/guatecompras/unspsc/v2.json
  v3_embeddings.json: /home/fernando/tmp/unspsc/v3.json  (norm -> code, generado por generar_lookup_v3.py)
  salida_dir        : lookups/guatecompras/unspsc/  (escribe v3.json + v3.meta.json)
"""
import json
import os
import sys
from datetime import datetime

ruta_v2, ruta_v3_emb, salida_dir = sys.argv[1], sys.argv[2], sys.argv[3]

print("Cargando v2...", flush=True)
with open(ruta_v2, encoding="utf-8") as f:
    v2 = json.load(f)
v2n = v2["n"]
v2p = v2["p"]
print(f"  v2n: {len(v2n):,}  v2p: {len(v2p):,}", flush=True)

print("Cargando v3 embeddings...", flush=True)
with open(ruta_v3_emb, encoding="utf-8") as f:
    v3_emb = json.load(f)
print(f"  v3_emb: {len(v3_emb):,}", flush=True)

# Construir n: copiar v2n y agregar/completar entradas de v3
# - claves nuevas (no en v2n): se agregan
# - claves que ya estaban en v2n con código null: se completan con el código de v3
v3n = dict(v2n)
nuevas = 0
completadas = 0
for norm_key, code in v3_emb.items():
    if norm_key not in v3n:
        v3n[norm_key] = [code, 8, 0.92, 1, None]
        nuevas += 1
    elif v3n[norm_key][0] is None:
        # v2 reconoció la descripción pero no alcanzó consenso; v3 asigna código
        entry = list(v3n[norm_key])  # mantiene nivel, confianza y medicamento de v2
        entry[0] = code
        entry[2] = min(entry[2], 0.92)  # confianza = mínimo entre v2 y umbral v3
        v3n[norm_key] = entry
        completadas += 1

print(f"  Entradas nuevas de v3 en n: {nuevas:,}", flush=True)
print(f"  Entradas completadas (v2 null + v3 code): {completadas:,}", flush=True)
print(f"  Total n: {len(v3n):,}", flush=True)

# p queda igual que v2p
v3p = dict(v2p)

resultado = {"version": "unspsc-v3", "n": v3n, "p": v3p}

os.makedirs(salida_dir, exist_ok=True)
ruta_salida = os.path.join(salida_dir, "v3.json")
print(f"Guardando {ruta_salida}...", flush=True)
with open(ruta_salida, "w", encoding="utf-8") as f:
    json.dump(resultado, f, ensure_ascii=False)

meta = {
    "version": "unspsc-v3",
    "generado": datetime.now().isoformat(),
    "v2n": len(v2n),
    "v2p": len(v2p),
    "v3_embeddings": len(v3_emb),
    "nuevas_en_n": nuevas,
    "total_n": len(v3n),
    "total_p": len(v3p),
    "umbral_similitud": 0.92,
    "modelo_embeddings": "baai/bge-m3",
}
ruta_meta = os.path.join(salida_dir, "v3.meta.json")
with open(ruta_meta, "w", encoding="utf-8") as f:
    json.dump(meta, f, ensure_ascii=False, indent=2)

print(f"Listo. {ruta_salida} ({os.path.getsize(ruta_salida) // 1024 // 1024} MB)", flush=True)
