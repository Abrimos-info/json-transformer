"""Genera lookup v3: descripcion normalizada -> codigo UNSPSC por k-NN en embeddings.

Para cada descripcion sin cobertura busca el vecino mas cercano en la referencia
por similitud coseno. Si sim >= UMBRAL agrega la entrada al lookup de salida.

Uso:
  generar_lookup_v3.py \\
    --ref-jsonl  /ruta/referencia.jsonl \\
    --ref-npy    /ruta/referencia.npy \\
    --query-jsonl /ruta/descripciones_sin_cobertura.jsonl \\
    --query-npy  /ruta/sin_cobertura.npy \\
    --salida     /ruta/v3.json \\
    [--umbral 0.92] [--batch 500]
"""
import argparse
import json
import sys
import time

import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("--ref-jsonl",   required=True)
ap.add_argument("--ref-npy",     required=True)
ap.add_argument("--query-jsonl", required=True)
ap.add_argument("--query-npy",   required=True)
ap.add_argument("--salida",      required=True)
ap.add_argument("--umbral", type=float, default=0.92)
ap.add_argument("--batch",  type=int,   default=500)
args = ap.parse_args()

print("Cargando referencia JSONL...", flush=True)
ref_norms  = []
ref_unspsc = []
with open(args.ref_jsonl, encoding="utf-8") as f:
    for line in f:
        obj = json.loads(line)
        ref_norms.append(obj["norm"])
        ref_unspsc.append(obj.get("unspsc") or obj.get("cod"))

print(f"  {len(ref_norms):,} entradas de referencia", flush=True)

print("Cargando query JSONL...", flush=True)
query_norms = []
with open(args.query_jsonl, encoding="utf-8") as f:
    for line in f:
        obj = json.loads(line)
        query_norms.append(obj["norm"])

print(f"  {len(query_norms):,} queries", flush=True)

print("Cargando matrices de embeddings...", flush=True)
ref_mat   = np.load(args.ref_npy).astype(np.float32)    # (356036, 1024)
query_mat = np.load(args.query_npy).astype(np.float32)  # (604688, 1024)
print(f"  ref: {ref_mat.shape}  query: {query_mat.shape}", flush=True)

# Validar que el JSONL y el .npy esten sincronizados
if ref_mat.shape[0] != len(ref_norms):
    sys.exit(f"ERROR: referencia.npy tiene {ref_mat.shape[0]} filas pero JSONL tiene {len(ref_norms)}")
if query_mat.shape[0] != len(query_norms):
    sys.exit(f"ERROR: sin_cobertura.npy tiene {query_mat.shape[0]} filas pero JSONL tiene {len(query_norms)}")

print("Normalizando vectores (L2)...", flush=True)
ref_norms_l2 = np.linalg.norm(ref_mat, axis=1, keepdims=True)
ref_norms_l2[ref_norms_l2 == 0] = 1.0
ref_mat /= ref_norms_l2

query_norms_l2 = np.linalg.norm(query_mat, axis=1, keepdims=True)
query_norms_l2[query_norms_l2 == 0] = 1.0
query_mat /= query_norms_l2

n_query    = query_mat.shape[0]
n_ref      = ref_mat.shape[0]
umbral     = args.umbral
batch_size = args.batch
lookup     = {}
n_match    = 0
t0         = time.time()

print(f"Buscando vecinos (umbral={umbral}, batch={batch_size})...", flush=True)

for i in range(0, n_query, batch_size):
    q_batch = query_mat[i : i + batch_size]           # (B, 1024)
    sims    = q_batch @ ref_mat.T                      # (B, N_ref) — cosine similarity
    best_idx = np.argmax(sims, axis=1)                 # (B,)
    best_sim = sims[np.arange(len(q_batch)), best_idx] # (B,)

    for j, (idx, sim) in enumerate(zip(best_idx, best_sim)):
        if float(sim) >= umbral:
            norm  = query_norms[i + j]
            code  = ref_unspsc[int(idx)]
            lookup[norm] = code
            n_match += 1

    end = min(i + batch_size, n_query)
    if end % (batch_size * 20) == 0 or end >= n_query:
        elapsed = time.time() - t0
        rate    = end / elapsed if elapsed > 0 else 0
        eta     = (n_query - end) / rate if rate > 0 else 0
        pct     = end / n_query * 100
        print(
            f"  {end:,}/{n_query:,} ({pct:.1f}%) — {rate:.0f} q/s — "
            f"ETA {eta/60:.0f} min — matches: {n_match:,}",
            flush=True,
        )

print(f"\nTerminado: {n_match:,} matches de {n_query:,} queries ({n_match/n_query*100:.1f}%)", flush=True)
print(f"Guardando en {args.salida}...", flush=True)

with open(args.salida, "w", encoding="utf-8") as f:
    json.dump(lookup, f, ensure_ascii=False)

print("Listo.", flush=True)
