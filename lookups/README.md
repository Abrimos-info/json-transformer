# Lookups

Tablas precalculadas offline que las transformaciones consultan en tiempo de ejecución.

## Convención

```
lookups/<fuente>/<nombre>/
  <version>.json             los datos, sin comprimir (git muestra las diferencias entre versiones)
  <version>.meta.json        de dónde salió: fecha, datos de entrada, parámetros
  <version>.validacion.txt   métricas de validación, si aplica
```

- El generador vive en `herramientas/<fuente>_<nombre>/` y se commitea junto con el lookup.
- Una versión publicada no se modifica: los cambios van en una versión nueva (`v2.json`) y el código
  que la usa sube la constante de versión. Así cada documento indexado dice con qué versión se clasificó.
- Se carga con `cargarLookup('<fuente>/<nombre>', '<version>')` de `lib/lookups.js`, que lo lee una
  sola vez por proceso. Para buscar claves usar `buscar(tabla, clave)`, que no confunde una clave con
  propiedades heredadas de Object.
- NiFi invoca json-transformer una vez por archivo: conviene que el lookup pese pocos MB y que la
  transformación lo cargue solo cuando lo necesita.

## Lookups actuales

| Lookup | Usado por | Generador |
|---|---|---|
| `guatecompras/unspsc` | `lib/unspsc.js`, transformaciones `guatecompras` y `guatecompras_ocds_items` | `herramientas/guatecompras_unspsc/` |
