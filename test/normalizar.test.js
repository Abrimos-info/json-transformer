// Compara la normalización de Node con la de referencia en Python
// (casos generados por herramientas/guatecompras_unspsc/generar_casos.py).
const test = require('node:test');
const assert = require('node:assert');
const { norm, norm2, senalFarma } = require('../lib/normalizar');
const casos = require('./fixtures/guatecompras_unspsc_normalizacion.json');

test('norm, norm2 y señal de medicamento coinciden con Python', () => {
    const fallas = [];
    for (const c of casos) {
        const k = norm(c.entrada);
        const k2 = norm2(c.entrada);
        const s = senalFarma(k2);
        if (k !== c.norm || k2 !== c.norm2 || s !== c.senal)
            fallas.push({ entrada: c.entrada, esperado: [c.norm, c.norm2, c.senal], obtenido: [k, k2, s] });
    }
    assert.deepStrictEqual(fallas.slice(0, 5), [], `${fallas.length} de ${casos.length} casos difieren`);
});
