"""Genera los casos de prueba que comparan la implementación de Node con la de referencia en Python.

Escribe en test/fixtures/:
  - guatecompras_unspsc_normalizacion.json: descripciones reales con su norm, norm2 y señal de
    medicamento esperadas. Mezcla una muestra aleatoria con descripciones con caracteres no ASCII,
    prefijos de código y señales de medicamento, que es donde los motores de regex difieren.
  - guatecompras_unspsc_items.json: ítems OCDS reales (con y sin código) con la salida esperada de
    clasificar_item usando el lookup commiteado.

Uso: generar_casos.py <carpeta_items>   (correr desde la raíz del repo)
"""
import json
import os
import random
import sys

AQUI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, AQUI)
from comun import PREFIJO, clasificar_item, codigo_valido, leer, norm, norm2, senal_farma, tiene_ff, valores_atributos  # noqa: E402

DATOS = sys.argv[1]
RAIZ = os.path.abspath(os.path.join(AQUI, "..", ".."))
FIX = os.path.join(RAIZ, "test", "fixtures")
os.makedirs(FIX, exist_ok=True)
with open(os.path.join(RAIZ, "lookups", "guatecompras", "unspsc", "v1.json"), encoding="utf-8") as f:
    LOOKUP = json.load(f)

rnd = random.Random(51)
descs, no_ascii, prefijo, farma = set(), set(), set(), set()
sin_codigo, con_codigo, con_med, codigo_cero = [], [], [], []
for anio in range(2018, 2027):
    for it in leer(DATOS, anio):
        d = it["description"] or ""
        if rnd.random() < 0.003:
            descs.add(d)
        if any(ord(c) > 127 for c in d) and rnd.random() < 0.01:
            no_ascii.add(d)
        k = norm(d)
        if PREFIJO.match(k) and rnd.random() < 0.02:
            prefijo.add(d)
        if senal_farma(norm2(d)) and rnd.random() < 0.01:
            farma.add(d)
        if rnd.random() < 0.002:
            (con_codigo if codigo_valido(it["unspsc"]) else sin_codigo).append(it)
        elif it["unspsc"] == "0" and rnd.random() < 0.0005:
            codigo_cero.append(it)
        elif (it["unspsc"] or "").startswith("51") or (rnd.random() < 0.05 and tiene_ff(valores_atributos(it))):
            if rnd.random() < 0.002:
                con_med.append(it)


def muestra(conj, n):
    lista = sorted(conj)
    rnd.shuffle(lista)
    return lista[:n]


casos_norm = []
for d in muestra(descs, 1500) + muestra(no_ascii, 1000) + muestra(prefijo, 500) + muestra(farma, 500):
    k2 = norm2(d)
    casos_norm.append({"entrada": d, "norm": norm(d), "norm2": k2, "senal": senal_farma(k2)})
# casos artificiales en los bordes
for d in ["", "  ", "CONSTRUCTOR", "__proto__", "Á É Í Ó Ú Ñ ü", " Tableta 500 mg　", "COD. IGSS 174 DICLOFENACO",
          "x\x1cy", "ﬁltro", "Straße", "100)Ampolla dexametazona", "Clopidogrel tableta 75 mg-COD IGSS 185-",
          "Irbesartán tableta 150 mg, Marca Aprovel para dar cumplimiento al Amparo 01022-2020-00082",
          "Insulina 100 U/ml vial", "VITAMINA 5 µg", "٣ TABLETAS 5 MG"]:
    k2 = norm2(d)
    casos_norm.append({"entrada": d, "norm": norm(d), "norm2": k2, "senal": senal_farma(k2)})


def a_ocds(it):
    item = {"id": it.get("item_id"), "description": it["description"],
            "attributes": [{"name": n, "value": v} for n, v in (it.get("attributes") or {}).items()]}
    if it["unspsc"]:
        item["classification"] = {"scheme": "UNSPSC", "id": it["unspsc"]}
    return item


casos_items = []
for it in sin_codigo[:1500] + con_codigo[:500] + con_med[:500] + codigo_cero[:300]:
    item = a_ocds(it)
    casos_items.append({"item": item, "esperado": clasificar_item(item, LOOKUP)})
# un ítem ya transformado (código inferido) tiene que dar lo mismo que el original
for c in list(casos_items):
    if "classification" in c["esperado"]:
        item = dict(c["item"], classification=c["esperado"]["classification"],
                    classificationInferred=c["esperado"]["classificationInferred"])
        casos_items.append({"item": item, "esperado": c["esperado"], "retransformado": True})
        break

for nombre, casos in (("normalizacion", casos_norm), ("items", casos_items)):
    with open(os.path.join(FIX, f"guatecompras_unspsc_{nombre}.json"), "w", encoding="utf-8") as f:
        json.dump(casos, f, ensure_ascii=False, indent=0)
    print(nombre, len(casos))
print("ítems con código inferido:", sum(1 for c in casos_items if "classification" in c["esperado"]),
      "medicamento:", sum(1 for c in casos_items if "isMedicine" in c["esperado"]))
