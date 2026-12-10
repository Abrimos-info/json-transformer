"""Genera el lookup de clasificación UNSPSC de Guatecompras, o lo valida a ciegas.

Entrena con los ítems que traen código UNSPSC de 8 dígitos (años ENTRENA). Por cada descripción
normalizada (norm, y aparte norm2, sin prefijos de código) calcula:
  - código: el prefijo más frecuente que alcanza UMBRAL de consenso, probando niveles 8, 6, 4 y 2
    dígitos, completado con ceros (clase 421316 -> 42131600). Guarda nivel, confianza y soporte.
  - medicamento: True si >= UMBRAL de sus ítems son medicamento, False si >= UMBRAL no lo son,
    None si no hay consenso. Medicamento = código del segmento 51 o atributo "forma farmacéutica".

Modo --validar: entrena sin la porción de prueba (md5(ocid) % 10 == 0) de los años PRUEBA y mide
contra ella. No escribe nada.
Modo normal: entrena con todo y escribe <salida>/<version>.json y <version>.meta.json, restringido a
las llaves que aparecen en ítems sin código válido (las únicas que se consultan). Código válido = 8
dígitos: Guatecompras usa "0" en cientos de miles de ítems para decir que no hay código.

Entrada: <carpeta_items> con items_<año>.jsonl.gz de exportar_items.py.
Uso: generar_lookup.py <carpeta_items> <salida> [--version v1] [--validar]
"""
import argparse
import datetime
import json
import os
import sys
from collections import Counter, defaultdict

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comun import codigo_valido, es_prueba, leer, norm, norm2, senal_farma, tiene_ff, valores_atributos  # noqa: E402

ENTRENA = (2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026)
PRUEBA = (2019, 2022, 2024, 2025)
TODOS = tuple(range(2017, 2027))
UMBRAL = 0.8
NIVELES = (8, 6, 4, 2)

ap = argparse.ArgumentParser()
ap.add_argument("datos")
ap.add_argument("salida")
ap.add_argument("--version", default="v1")
ap.add_argument("--validar", action="store_true")
args = ap.parse_args()


def es_med(it):
    return it["unspsc"].startswith("51") or tiene_ff(valores_atributos(it))


cod = {"n": defaultdict(Counter), "p": defaultdict(Counter)}
med = {"n": defaultdict(lambda: [0, 0]), "p": defaultdict(lambda: [0, 0])}
for anio in ENTRENA:
    for it in leer(args.datos, anio):
        u = it["unspsc"]
        if not codigo_valido(u):
            continue
        if args.validar and anio in PRUEBA and es_prueba(it["ocid"]):
            continue
        k = norm(it["description"])
        if not k:
            continue
        m = es_med(it)
        for tabla, clave in (("n", k), ("p", norm2(it["description"]))):
            cod[tabla][clave][u] += 1
            med[tabla][clave][0 if m else 1] += 1
print(f"llaves: norm {len(cod['n'])}, norm2 {len(cod['p'])}", flush=True)


def decidir_codigo(cnt):
    n = sum(cnt.values())
    for nivel in NIVELES:
        agg = Counter()
        for u, x in cnt.items():
            agg[u[:nivel]] += x
        pref, x = agg.most_common(1)[0]
        if x / n >= UMBRAL:
            return pref.ljust(8, "0"), nivel, round(x / n, 4), n
    return None, 0, 0.0, n


def decidir_med(si_no):
    a, b = si_no
    if a / (a + b) >= UMBRAL:
        return True
    if b / (a + b) >= UMBRAL:
        return False
    return None


def entrada(tabla, clave):
    c, nivel, conf, sop = decidir_codigo(cod[tabla][clave])
    return [c, nivel, conf, sop, decidir_med(med[tabla][clave])]


def resolver(desc, cache={}):
    """Misma resolución que comun.clasificar_item, sobre las tablas en memoria."""
    k, k2 = norm(desc), norm2(desc)
    e = cache.get(("n", k)) if ("n", k) in cache else cache.setdefault(("n", k), entrada("n", k) if k in cod["n"] else None)
    e2 = cache.get(("p", k2)) if ("p", k2) in cache else cache.setdefault(("p", k2), entrada("p", k2) if k2 in cod["p"] else None)
    base = e if e is not None else e2
    m = e[4] if e is not None and e[4] is not None else (e2[4] if e2 is not None else None)
    return base, m, k2


if args.validar:
    print(f"\n== validación a ciegas, umbral {UMBRAL}")
    for anio in PRUEBA:
        tot = cub = ok = ok_seg = 0
        niv = Counter()
        ok_niv = Counter()
        proc = defaultdict(lambda: [False, False])
        for it in leer(args.datos, anio):
            u = it["unspsc"]
            if not codigo_valido(u) or not es_prueba(it["ocid"]):
                continue
            tot += 1
            base, m, k2 = resolver(it["description"])
            if base is not None and base[0]:
                cub += 1
                nv = base[1]
                niv[nv] += 1
                bien = u[:nv] == base[0][:nv]
                ok += bien
                ok_niv[nv] += bien
                ok_seg += u[:2] == base[0][:2]
            pred = tiene_ff(valores_atributos(it)) or m is True or (m is None and senal_farma(k2))
            p = proc[it["ocid"]]
            p[0] |= pred
            p[1] |= es_med(it)
        print(f"\n prueba {anio}: {tot} ítems, cobertura {cub / tot:.1%}, acierto al nivel asignado "
              f"{ok / max(1, cub):.2%}, acierto de segmento {ok_seg / max(1, cub):.2%}")
        for nv in NIVELES:
            if niv[nv]:
                print(f"   nivel {nv}: {niv[nv] / tot:.1%} de los ítems, acierto {ok_niv[nv] / niv[nv]:.2%}")
        tp = sum(1 for a, b in proc.values() if a and b)
        fp = sum(1 for a, b in proc.values() if a and not b)
        fn = sum(1 for a, b in proc.values() if not a and b)
        print(f"   medicamento por proceso, sin mirar el código: recall {tp / max(1, tp + fn):.2%}, "
              f"precisión {tp / max(1, tp + fp):.2%} (tp={tp} fp={fp} fn={fn})")
    sys.exit(0)

usadas = {"n": set(), "p": set()}
sin_codigo = 0
for anio in TODOS:
    for it in leer(args.datos, anio):
        if codigo_valido(it["unspsc"]):
            continue
        sin_codigo += 1
        usadas["n"].add(norm(it["description"]))
        usadas["p"].add(norm2(it["description"]))
lookup = {"version": f"unspsc-{args.version}", "n": {}, "p": {}}
for tabla in ("n", "p"):
    for clave in sorted(usadas[tabla]):
        if clave in cod[tabla]:
            e = entrada(tabla, clave)
            if e[0] is not None or e[4] is not None:
                lookup[tabla][clave] = e
os.makedirs(args.salida, exist_ok=True)
with open(os.path.join(args.salida, f"{args.version}.json"), "w", encoding="utf-8") as f:
    json.dump(lookup, f, ensure_ascii=False, separators=(",", ":"))
meta = {
    "version": lookup["version"],
    "generado": datetime.date.today().isoformat(),
    "fuente": "guatecompras_ocds, tender.items, exportado con exportar_items.py",
    "anios_entrenamiento": list(ENTRENA),
    "umbral_consenso": UMBRAL,
    "niveles": list(NIVELES),
    "definicion_medicamento": "código UNSPSC del segmento 51 o atributo 'forma farmacéutica'",
    "llaves": {"n": len(lookup["n"]), "p": len(lookup["p"])},
    "items_sin_codigo_valido_considerados": sin_codigo,
    "validacion": "ver validacion.txt (generar_lookup.py --validar)",
}
with open(os.path.join(args.salida, f"{args.version}.meta.json"), "w", encoding="utf-8") as f:
    json.dump(meta, f, ensure_ascii=False, indent=2)
print(f"escrito {lookup['version']}: {len(lookup['n'])} llaves norm, {len(lookup['p'])} llaves norm2")
