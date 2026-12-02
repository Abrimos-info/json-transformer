// Carga de lookups versionados de lookups/<nombre>/<version>.json.
// Cada lookup se lee la primera vez que se pide y queda en memoria para el resto del proceso.
// Convención de carpetas en lookups/README.md.

const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..', 'lookups');
const cache = new Map();

function cargarLookup(nombre, version) {
    const clave = `${nombre}@${version}`;
    if (!cache.has(clave)) {
        const ruta = path.join(RAIZ, nombre, `${version}.json`);
        cache.set(clave, JSON.parse(fs.readFileSync(ruta, 'utf8')));
    }
    return cache.get(clave);
}

// Busca una clave sin caer en propiedades heredadas de Object (p. ej. "CONSTRUCTOR").
function buscar(tabla, clave) {
    return Object.prototype.hasOwnProperty.call(tabla, clave) ? tabla[clave] : undefined;
}

module.exports = { cargarLookup, buscar };
