"""Combina una referencia existente con nuevas entradas para expandir el conjunto de vecinos.

Uso:
  combinar_referencia.py \\
    --base-jsonl  referencia.jsonl \\
    --base-npy    referencia.npy \\
    --nueva-jsonl nuevas_referencias.jsonl \\
    --nueva-npy   nuevas_referencias.npy \\
    --salida-jsonl referencia_v5.jsonl \\
    --salida-npy   referencia_v5.npy

El script verifica que el orden del JSONL y el NPY sean consistentes
(mismo número de filas) antes de concatenar.
"""
import argparse
import json
from pathlib import Path
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("--base-jsonl",   required=True)
ap.add_argument("--base-npy",     required=True)
ap.add_argument("--nueva-jsonl",  required=True)
ap.add_argument("--nueva-npy",    required=True)
ap.add_argument("--salida-jsonl", required=True)
ap.add_argument("--salida-npy",   required=True)
args = ap.parse_args()

def contar_lineas(path):
    with open(path, encoding="utf-8") as f:
        return sum(1 for _ in f)

# Verificar consistencia
n_base_jsonl  = contar_lineas(args.base_jsonl)
n_nueva_jsonl = contar_lineas(args.nueva_jsonl)

base_npy  = np.load(args.base_npy,  mmap_mode="r")
nueva_npy = np.load(args.nueva_npy, mmap_mode="r")

assert n_base_jsonl == base_npy.shape[0], \
    f"Inconsistencia base: {n_base_jsonl} líneas JSONL vs {base_npy.shape[0]} filas NPY"
assert n_nueva_jsonl == nueva_npy.shape[0], \
    f"Inconsistencia nueva: {n_nueva_jsonl} líneas JSONL vs {nueva_npy.shape[0]} filas NPY"
assert base_npy.shape[1] == nueva_npy.shape[1], \
    f"Dimensiones distintas: {base_npy.shape[1]} vs {nueva_npy.shape[1]}"

print(f"Base:  {n_base_jsonl:,} entradas  dim={base_npy.shape[1]}")
print(f"Nueva: {n_nueva_jsonl:,} entradas")

# Detectar duplicados por norm_key
print("Detectando duplicados...", flush=True)
base_keys = set()
with open(args.base_jsonl, encoding="utf-8") as f:
    for line in f:
        base_keys.add(json.loads(line)["norm"])

nueva_lineas = []
nueva_indices = []  # índices en nueva_npy que no son duplicados
with open(args.nueva_jsonl, encoding="utf-8") as f:
    for i, line in enumerate(f):
        obj = json.loads(line)
        if obj["norm"] not in base_keys:
            nueva_lineas.append(line)
            nueva_indices.append(i)

n_uniq = len(nueva_indices)
n_dup  = n_nueva_jsonl - n_uniq
print(f"  Duplicados descartados: {n_dup:,}")
print(f"  Nuevas únicas a agregar: {n_uniq:,}")

# Concatenar NPY
print("Concatenando embeddings...", flush=True)
nueva_subset = nueva_npy[np.array(nueva_indices)] if nueva_indices else nueva_npy[:0]
combinado = np.concatenate([base_npy[:], nueva_subset], axis=0)
np.save(args.salida_npy, combinado)
print(f"  Guardado: {args.salida_npy}  shape={combinado.shape}")

# Concatenar JSONL
import shutil
shutil.copy(args.base_jsonl, args.salida_jsonl)
with open(args.salida_jsonl, "a", encoding="utf-8") as fout:
    for line in nueva_lineas:
        fout.write(line)
print(f"  Guardado: {args.salida_jsonl}  ({n_base_jsonl + n_uniq:,} líneas)")

print(f"\nReferencia combinada: {n_base_jsonl:,} + {n_uniq:,} = {n_base_jsonl + n_uniq:,} entradas")
