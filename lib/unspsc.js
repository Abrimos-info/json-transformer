// Clasificación UNSPSC y marca de medicamento para ítems OCDS de Guatecompras.
// Réplica de clasificar_item en herramientas/guatecompras_unspsc/comun.py.
//
// - Ítems con código oficial: el código no se toca. Son medicamento si el código es del
//   segmento 51 o si traen el atributo "forma farmacéutica". No se carga el lookup.
// - Ítems sin código: se busca la descripción en el lookup (normalizada y, si no está, sin
//   prefijos de código). Si hay consenso se asigna el código inferido, con nivel, confianza y
//   soporte. Son medicamento si traen el atributo, si el lookup los marca como medicamento o, cuando
//   el lookup no decide, si el texto trae forma farmacéutica y dosis.

const { cargarLookup, buscar } = require('./lookups');
const { norm, norm2, senalFarma, tieneFormaFarmaceutica } = require('./normalizar');

const LOOKUP = 'guatecompras/unspsc';
const VERSION = 'v1';
const ETIQUETA_VERSION = `unspsc-${VERSION}`;
const ORDEN_METODOS = ['unspsc51', 'dosageForm', 'dictionary', 'text'];

let lookup = null;
function obtenerLookup() {
    if (!lookup) {
        lookup = cargarLookup(LOOKUP, VERSION);
        if (lookup.version !== ETIQUETA_VERSION)
            throw new Error(`lookup ${LOOKUP}/${VERSION} trae versión ${lookup.version}`);
    }
    return lookup;
}

// Un código UNSPSC válido tiene 8 dígitos. Guatecompras usa "0" en cientos de miles de ítems
// (sobre todo 2018 a 2020) para decir que no hay código.
function codigoValido(codigo) {
    return codigo !== null && codigo !== undefined && /^\d{8}$/.test(String(codigo));
}

// Código válido que trae el ítem desde Guatecompras. null si no trae, si no es válido (p. ej. "0")
// o si el que tiene es inferido.
function codigoOficial(item) {
    const cl = item.classification;
    if (!cl || item.classificationInferred || !codigoValido(cl.id)) return null;
    return String(cl.id);
}

// Código no válido que traía el ítem (p. ej. "0") y que la inferencia reemplaza. Si el ítem ya fue
// transformado, se conserva el que quedó registrado. null si no traía código.
function idOriginal(item) {
    if (item.classificationInferred) return item.classificationInferred.originalId ?? null;
    const cl = item.classification;
    if (cl && cl.id !== null && cl.id !== undefined && String(cl.id) !== '') return String(cl.id);
    return null;
}

// Devuelve { isMedicine?, classification?, classificationInferred? } sin modificar el ítem.
// isMedicine solo aparece si el ítem es medicamento.
function clasificarItem(item) {
    const valores = (item.attributes || []).map(a => a && a.value);
    const ff = tieneFormaFarmaceutica(valores);
    const metodos = new Set();
    const res = {};
    const oficial = codigoOficial(item);

    if (oficial !== null) {
        if (oficial.startsWith('51')) metodos.add('unspsc51');
        if (ff) metodos.add('dosageForm');
    }
    else {
        const lk = obtenerLookup();
        const desc = item.description || '';
        const k = norm(desc);
        const k2 = norm2(desc);
        const e = buscar(lk.n, k);
        const e2 = buscar(lk.p, k2);
        const base = e !== undefined ? e : e2;
        if (base !== undefined && base[0]) {
            res.classification = { scheme: 'UNSPSC', id: base[0] };
            res.classificationInferred = {
                version: ETIQUETA_VERSION, level: base[1], confidence: base[2], support: base[3], method: 'dictionary'
            };
            const original = idOriginal(item);
            if (original !== null) res.classificationInferred.originalId = original;
        }
        let med = null;
        if (e !== undefined && e[4] !== null) med = e[4];
        else if (e2 !== undefined) med = e2[4];
        if (ff) metodos.add('dosageForm');
        if (med === true) metodos.add('dictionary');
        else if (med === null && senalFarma(k2)) metodos.add('text');
    }

    if (metodos.size > 0) {
        res.isMedicine = {
            value: true,
            methods: ORDEN_METODOS.filter(m => metodos.has(m)),
            version: ETIQUETA_VERSION
        };
    }
    return res;
}

module.exports = { clasificarItem, codigoOficial, codigoValido, ETIQUETA_VERSION };
