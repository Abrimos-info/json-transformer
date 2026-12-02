# Clasificación UNSPSC de Guatecompras

Genera `lookups/guatecompras/unspsc/<version>.json`, que `lib/unspsc.js` usa para:

1. **Asignar código UNSPSC a ítems que no lo traen** (sobre todo 2020 a 2024, antes de que la
   cobertura llegara al 100 %). Nunca reemplaza un código oficial.
2. **Marcar medicamentos** (`isMedicine`) en todos los ítems.

## Cómo clasifica

- **Código.** Para cada descripción normalizada se toma el código más frecuente entre los ítems con
  código de 2018, 2019 y 2024 a 2026. Si el código de 8 dígitos no llega a 80 % de consenso, se prueba
  la clase (6), la familia (4) y el segmento (2), completando con ceros. Se guardan nivel, confianza
  (proporción de consenso) y soporte (cuántos ítems etiquetados tiene la descripción). Si la descripción
  no está, se prueba sin prefijos de código ("COD. IGSS 174", "690 - ").
- **Medicamento**, definición amplia: código del segmento 51 o atributo "forma farmacéutica" con
  cualquier código. El catálogo de Guatecompras pone muchos medicamentos fuera del 51 (biológicos en
  12352203, vitaminas en 1216xxxx, etc.). Para ítems sin código se usa además el diccionario y, si no
  decide, la combinación de forma farmacéutica y dosis en el texto.

## Campos que agrega

`guatecompras_ocds`, en cada `tender.items[]`:
- `classification` `{scheme: "UNSPSC", id}`: solo si el ítem no traía código válido.
- `classificationInferred` `{version, level, confidence, support, method, originalId?}`: solo si el
  código es inferido. `originalId` guarda el código no válido que traía el ítem, si traía uno.

Código válido = 8 dígitos. Guatecompras usa `"0"` como código en unos 488 mil ítems (79 % de los de
2018 y 2019, unos 25 mil en 2020 y pocos después). Esos ítems se tratan como sin código: si el
lookup los cubre, `classification` pasa a tener el código inferido y el `"0"` queda en
`classificationInferred.originalId`. Si no los cubre, se dejan como vienen.
- `isMedicine` `{value: true, methods, version}`: solo en los ítems que son medicamento. `methods`
  entre `unspsc51`, `dosageForm`, `dictionary` y `text`.

y en todos los procesos, `tender.hasMedicines` (boolean) y `tender.medicinesVersion` (p. ej.
`unspsc-v1`). Estos dos campos indican que el proceso se evaluó y con qué versión: un ítem sin
`isMedicine` en un proceso con `medicinesVersion` no es medicamento.

`guatecompras_items`: `classification` vale `UNSPSC` (código oficial válido), `UNSPSC_inferred` o `-`
(sin código válido ni inferencia, incluidos los `"0"` no cubiertos), `id` toma el código inferido si
no hay oficial válido, y se agregan `classificationInferred` (si es inferido) e `isMedicine` (si
es medicamento). Acá no hay campo de proceso: la ausencia de `isMedicine` significa que no es
medicamento, porque el índice se regenera completo en cada corrida.

## Calidad (v1)

Validación a ciegas con el 10 % de los procesos de 2019, 2024 y 2025 dejados fuera del entrenamiento.
Detalle en `lookups/guatecompras/unspsc/v1.validacion.txt`.

| Prueba | Ítems clasificados | Acierto al nivel asignado | Medicamento por proceso (recall / precisión) |
|---|---|---|---|
| 2019 | 82.8 % | 96.3 % | 98.7 % / 99.4 % |
| 2024 | 71.9 % | 95.4 % | 99.5 % / 99.8 % |
| 2025 | 74.3 % | 96.2 % | 99.6 % / 99.8 % |

"Acierto" es coincidir con el código que puso Guatecompras. En 2020 a 2023 se clasifica entre 60 % y
68 % de los ítems sin código. El resto es texto libre que nunca aparece igual en un ítem con código.

## Regenerar

```
# 1. exportar ítems (solo lectura, ~1 h)
OPENSEARCH_URI=... python3 herramientas/guatecompras_unspsc/exportar_items.py <datos>
# 2. validar y generar (desde la raíz del repo)
python3 herramientas/guatecompras_unspsc/generar_lookup.py <datos> lookups/guatecompras/unspsc --validar > lookups/guatecompras/unspsc/vN.validacion.txt
python3 herramientas/guatecompras_unspsc/generar_lookup.py <datos> lookups/guatecompras/unspsc --version vN
# 3. regenerar casos de prueba y correr las pruebas
python3 herramientas/guatecompras_unspsc/generar_casos.py <datos>
npm test
```

`comun.py` es la implementación de referencia: `lib/normalizar.js` y `lib/unspsc.js` la replican, y
las pruebas comparan las dos. Un cambio en uno obliga a cambiar el otro.
