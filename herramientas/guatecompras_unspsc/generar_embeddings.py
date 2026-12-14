"""Genera embeddings para descripciones UNSPSC usando OpenRouter (baai/bge-m3).

Lee un JSONL con {"norm": "...", ...} y escribe los vectores en un archivo .npy (numpy float32).
Reanudable: si ya existe un .npy parcial del mismo nombre, retoma desde donde quedó.

Uso:
  OPENROUTER_API_KEY=... generar_embeddings.py <entrada.jsonl> <salida.npy> [--batch 64]

La entrada puede ser descripciones_sin_cobertura.jsonl o referencia.jsonl.
El campo que se embeddea es "norm" (descripción normalizada, igual a como la busca el lookup).
"""
import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request

import numpy as np

MODEL = "baai/bge-m3"
DIM = 1024
API_URL = "https://openrouter.ai/api/v1/embeddings"

ap = argparse.ArgumentParser()
ap.add_argument("entrada")
ap.add_argument("salida")
ap.add_argument("--batch", type=int, default=64)
args = ap.parse_args()

key = os.environ.get("OPENROUTER_API_KEY")
if not key:
    env_path = os.path.expanduser("~/.openrouter.env")
    if os.path.exists(env_path):
        for line in open(env_path):
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, _, v = line.partition("=")
                os.environ[k.strip()] = v.strip()
        key = os.environ.get("OPENROUTER_API_KEY")
if not key:
    sys.exit("OPENROUTER_API_KEY no encontrada (variable de entorno o ~/.openrouter.env)")

# Leer todos los textos a embedear
textos = []
with open(args.entrada, encoding="utf-8") as f:
    for line in f:
        obj = json.loads(line)
        textos.append(obj["norm"])

n_total = len(textos)
print(f"{n_total:,} descripciones a embedear", flush=True)

# Ver si hay progreso guardado
salida_parcial = args.salida + ".parcial.npy"
if os.path.exists(salida_parcial):
    existente = np.load(salida_parcial)
    n_ya = int(existente.shape[0])
    print(f"Retomando desde {n_ya:,}", flush=True)
    result = list(existente)
else:
    n_ya = 0
    result = []

PAUSA_BASE = 3.0  # segundos entre batches para no saturar el rate limit

def embed_batch(batch, reintentos=15):
    body = json.dumps({"model": MODEL, "input": batch}).encode()
    req = urllib.request.Request(
        API_URL,
        data=body,
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json"},
        method="POST",
    )
    for intento in range(reintentos):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                data = json.load(r)
            vecs = sorted(data["data"], key=lambda x: x["index"])
            return [v["embedding"] for v in vecs]
        except urllib.error.HTTPError as e:
            if e.code == 429:
                espera = min(60 * (intento + 1), 300)  # 60s, 120s, ..., cap 300s
                print(f"  rate limit, esperando {espera}s...", flush=True)
                time.sleep(espera)
            else:
                raise
        except Exception as e:
            if intento < reintentos - 1:
                time.sleep(10 * (intento + 1))
            else:
                raise
    raise RuntimeError(f"batch falló tras {reintentos} intentos")

t0 = time.time()
i = n_ya
while i < n_total:
    batch = textos[i:i + args.batch]
    vecs = embed_batch(batch)
    result.extend(vecs)
    i += len(batch)
    time.sleep(PAUSA_BASE)
    if i % (args.batch * 20) == 0 or i >= n_total:
        np.save(salida_parcial, np.array(result, dtype=np.float32))
        pct = i / n_total * 100
        elapsed = time.time() - t0
        rate = (i - n_ya) / elapsed if elapsed > 0 else 0
        eta = (n_total - i) / rate if rate > 0 else 0
        print(f"{i:,}/{n_total:,} ({pct:.1f}%) — {rate:.0f} desc/s — ETA {eta/60:.0f} min", flush=True)

arr = np.array(result, dtype=np.float32)
np.save(args.salida, arr)
if os.path.exists(salida_parcial):
    os.remove(salida_parcial)
print(f"Listo: {arr.shape} guardado en {args.salida}")
