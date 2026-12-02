"""Definiciones compartidas del clasificador UNSPSC de Guatecompras.

Es la implementación de referencia: lib/normalizar.js y lib/unspsc.js la replican en Node, y
test/ comprueba con casos generados desde aquí (generar_casos.py) que las dos dan lo mismo.
Cualquier cambio en este archivo obliga a regenerar el lookup y los casos de prueba.
"""
import gzip
import hashlib
import json
import os
import re
import unicodedata

# --- normalización de descripciones


def norm(s):
    """Mayúsculas, sin tildes ni diacríticos, espacios colapsados, sin puntuación en los extremos."""
    if not s:
        return ""
    s = unicodedata.normalize("NFKD", str(s).upper())
    s = "".join(c for c in s if not unicodedata.combining(c))
    s = re.sub(r"\s+", " ", s).strip(" .,;:-")
    return s


# prefijos de código que rompen la coincidencia exacta: "COD. IGSS 174 ", "CODIGO IGSS: 703 - ",
# "CODIGO 425 ", "690 - ", "100)", "CODIGO IGSS 270, CODIGO PPR 522 "
PREFIJO = re.compile(r"^((COD(IGO)?\.?\s*(IGSS|PPR)?\s*:?\s*\d+\s*[,\-:]?\s*)+|\d+\s*[-)]\s*)")
# sufijos de código, amparo o marca al final
SUFIJO = re.compile(r"(\s*[-,]?\s*(COD(IGO)?\.?\s*IGSS\s*:?\s*\d+\s*-?|AMPARO\s+[\d-]+.*|"
                    r"MARCA\s+\w+\s+PARA DAR CUMPLIMIENTO.*))$")


def norm2(s):
    """norm sin prefijos ni sufijos de código."""
    k = PREFIJO.sub("", norm(s))
    return SUFIJO.sub("", k).strip(" .,;:-")


# --- señales de medicamento

FORMA = re.compile(
    r"\b(TABLETAS?|COMPRIMIDOS?|CAPSULAS?|GRAGEAS?|INYECTABLE|AMPOLLAS?|JARABE|"
    r"SUSPENSION ORAL|SOLUCION ORAL|POLVO PARA (SOLUCION|SUSPENSION|USO)|USO PARENTERAL|"
    r"SOLUCION (MASIVA )?PARENTERAL|SOLUCION OFTALMICA|GEL OFTALMICO|UNGUENTO OFTALMICO|OVULOS?|"
    r"SUPOSITORIOS?|UNGUENTO|LOCION|PARA INHALACION|ENVASE CALENDARIO|LIBERACION (MODIFICADA|RETARDADA|PROLONGADA)|"
    r"SUSPENSION NASAL|SOLUCION NASAL|PARA INFUSION|PARA PERFUSION|LIOFILIZADO)\b")
DOSIS = re.compile(r"\d[\d.,]*\s?(MG|MCG|µG|UI|MEQ|%|G/|MG/|U\b|MILLONES)")


def senal_farma(k):
    """k ya normalizado (norm2). Forma farmacéutica explícita y dosis en el texto."""
    return bool(FORMA.search(k) and DOSIS.search(k))


def tiene_ff(valores):
    """valores: iterable de valores de atributos. True si alguno menciona la forma farmacéutica."""
    return any("FORMA FARMACEUTICA" in norm(v) for v in valores if isinstance(v, str))


def es_prueba(ocid):
    """Porción de prueba fija: 10 % de los procesos."""
    return int(hashlib.md5(ocid.encode()).hexdigest(), 16) % 10 == 0


# --- lectura de los ítems exportados por exportar_items.py


def leer(datos, anio):
    ruta = os.path.join(datos, f"items_{anio}.jsonl.gz")
    if not os.path.exists(ruta):
        return
    with gzip.open(ruta, "rt", encoding="utf-8") as f:
        for linea in f:
            yield json.loads(linea)


def valores_atributos(it):
    """Valores de atributos de un ítem exportado (dict nombre -> valor)."""
    return list((it.get("attributes") or {}).values())


# --- clasificación de un ítem OCDS con el lookup (lo mismo que hace lib/unspsc.js)

ORDEN_METODOS = ("unspsc51", "dosageForm", "dictionary", "text")


CODIGO_VALIDO = re.compile(r"^\d{8}$")


def codigo_valido(codigo):
    """Un código UNSPSC válido tiene 8 dígitos. Guatecompras usa "0" en cientos de miles de ítems
    (sobre todo 2018 a 2020) para decir que no hay código."""
    return codigo is not None and bool(CODIGO_VALIDO.match(str(codigo)))


def codigo_oficial(item):
    """Código válido que trae el ítem desde Guatecompras. None si no trae, si no es válido (p. ej.
    "0") o si el que tiene es inferido."""
    cl = item.get("classification")
    if not cl or item.get("classificationInferred") or not codigo_valido(cl.get("id")):
        return None
    return str(cl["id"])


def id_original(item):
    """Código no válido que traía el ítem (p. ej. "0") y que la inferencia reemplaza. Si el ítem ya
    fue transformado, se conserva el que quedó registrado. None si no traía código."""
    inferida = item.get("classificationInferred")
    if inferida:
        return inferida.get("originalId")
    cl = item.get("classification")
    if cl and cl.get("id") is not None and str(cl.get("id")) != "":
        return str(cl["id"])
    return None


def clasificar_item(item, lookup):
    """item: ítem OCDS (description, classification, attributes [{name, value}]).
    lookup: dict con "version", "n" (llave norm) y "p" (llave norm2), valores
    [codigo|None, nivel, confianza, soporte, medicamento True|False|None].
    Devuelve dict con "isMedicine" solo si es medicamento y, si se infirió código, "classification" y
    "classificationInferred". Un ítem que no es medicamento no lleva "isMedicine"."""
    version = lookup["version"]
    valores = [a.get("value") for a in item.get("attributes") or []]
    ff = tiene_ff(valores)
    metodos = set()
    res = {}
    oficial = codigo_oficial(item)
    if oficial is not None:
        if oficial.startswith("51"):
            metodos.add("unspsc51")
        if ff:
            metodos.add("dosageForm")
    else:
        desc = item.get("description") or ""
        k, k2 = norm(desc), norm2(desc)
        e, e2 = lookup["n"].get(k), lookup["p"].get(k2)
        base = e if e is not None else e2
        if base is not None and base[0]:
            res["classification"] = {"scheme": "UNSPSC", "id": base[0]}
            res["classificationInferred"] = {"version": version, "level": base[1], "confidence": base[2],
                                             "support": base[3], "method": "dictionary"}
            original = id_original(item)
            if original is not None:
                res["classificationInferred"]["originalId"] = original
        med = e[4] if e is not None and e[4] is not None else (e2[4] if e2 is not None else None)
        if ff:
            metodos.add("dosageForm")
        if med is True:
            metodos.add("dictionary")
        elif med is None and senal_farma(k2):
            metodos.add("text")
    if metodos:
        res["isMedicine"] = {"value": True, "methods": [m for m in ORDEN_METODOS if m in metodos],
                             "version": version}
    return res
