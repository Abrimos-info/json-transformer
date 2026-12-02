"""Exporta los ítems de guatecompras_ocds a JSONL.gz, un archivo por año, solo lectura.

Una línea por ítem: ocid, fecha, comprador, item_id, descripción, código UNSPSC (si hay), unidad,
cantidad y atributos (nombre: valor). Pagina con search_after sobre ocid.keyword dentro de cada año.
Reanudable: si el archivo del año ya existe completo (marcado con .ok), lo salta.

Uso: OPENSEARCH_URI=... exportar_items.py <carpeta_salida> [años...]   (default 2018..2026)
"""
import gzip
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from os_ import q  # noqa: E402

SALIDA = sys.argv[1]
ANIOS = [int(a) for a in sys.argv[2:]] or list(range(2018, 2027))
LOTE = 2000
FUENTE = ["ocid", "date", "buyer.name", "buyer.id", "tender.items"]
os.makedirs(SALIDA, exist_ok=True)

for anio in ANIOS:
    destino = os.path.join(SALIDA, f"items_{anio}.jsonl.gz")
    if os.path.exists(destino + ".ok"):
        print(anio, "ya exportado, salto", flush=True)
        continue
    rango = {"range": {"date": {"gte": f"{anio}-01-01", "lt": f"{anio + 1}-01-01"}}}
    total = q("POST", "/guatecompras_ocds/_count", {"query": rango})["count"]
    procesos = items = 0
    despues = None
    t0 = time.time()
    with gzip.open(destino + ".parcial", "wt", encoding="utf-8") as f:
        while True:
            cuerpo = {"size": LOTE, "_source": FUENTE, "query": rango,
                      "sort": [{"ocid.keyword": "asc"}], "track_total_hits": False}
            if despues:
                cuerpo["search_after"] = despues
            for intento in range(5):
                r = q("POST", "/guatecompras_ocds/_search", cuerpo, timeout=600)
                if "_error" not in r:
                    break
                print(anio, "reintento", intento, r["_error"], flush=True)
                time.sleep(10 * (intento + 1))
            else:
                sys.exit(f"{anio}: falló tras 5 intentos")
            hits = r["hits"]["hits"]
            if not hits:
                break
            for h in hits:
                s = h["_source"]
                procesos += 1
                for it in (s.get("tender") or {}).get("items") or []:
                    cl = it.get("classification") or {}
                    f.write(json.dumps({
                        "ocid": s.get("ocid"), "date": s.get("date"),
                        "buyer_id": (s.get("buyer") or {}).get("id"),
                        "buyer": (s.get("buyer") or {}).get("name"),
                        "item_id": it.get("id"), "description": it.get("description"),
                        "unspsc": cl.get("id") if cl.get("scheme") == "UNSPSC" else None,
                        "unit": (it.get("unit") or {}).get("name"), "quantity": it.get("quantity"),
                        "attributes": {a.get("name"): a.get("value") for a in it.get("attributes") or []},
                    }, ensure_ascii=False) + "\n")
                    items += 1
            despues = hits[-1]["sort"]
            if procesos % 50000 < LOTE:
                print(f"{anio}: {procesos}/{total} procesos, {items} ítems, {time.time() - t0:.0f}s", flush=True)
    if procesos != total:
        sys.exit(f"{anio}: exporté {procesos} procesos y el _count dice {total}")
    os.rename(destino + ".parcial", destino)
    with open(destino + ".ok", "w") as ok:
        json.dump({"anio": anio, "procesos": procesos, "items": items, "count_servidor": total,
                   "exportado": time.strftime("%Y-%m-%dT%H:%M:%S")}, ok)
    print(f"{anio} LISTO: {procesos} procesos, {items} ítems, {time.time() - t0:.0f}s", flush=True)
