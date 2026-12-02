// Compara clasificarItem de Node con clasificar_item de Python sobre ítems reales
// (casos generados por herramientas/guatecompras_unspsc/generar_casos.py).
const test = require('node:test');
const assert = require('node:assert');
const { clasificarItem } = require('../lib/unspsc');
const casos = require('./fixtures/guatecompras_unspsc_items.json');

test('clasificarItem coincide con Python', () => {
    const fallas = [];
    for (const c of casos) {
        const obtenido = clasificarItem(c.item);
        try { assert.deepStrictEqual(obtenido, c.esperado); }
        catch (e) { fallas.push({ descripcion: c.item.description, esperado: c.esperado, obtenido }); }
    }
    assert.deepStrictEqual(fallas.slice(0, 3), [], `${fallas.length} de ${casos.length} ítems difieren`);
});

test('no modifica el ítem de entrada', () => {
    const item = JSON.parse(JSON.stringify(casos[0].item));
    const copia = JSON.parse(JSON.stringify(item));
    clasificarItem(item);
    assert.deepStrictEqual(item, copia);
});

test('nunca reemplaza un código oficial', () => {
    const item = { description: 'PARACETAMOL TABLETA 500 MG', classification: { scheme: 'UNSPSC', id: '12345678' }, attributes: [] };
    const r = clasificarItem(item);
    assert.strictEqual(r.classification, undefined);
    assert.strictEqual(r.classificationInferred, undefined);
});

test('código oficial del segmento 51 es medicamento', () => {
    const r = clasificarItem({ description: 'X', classification: { scheme: 'UNSPSC', id: '51101500' } });
    assert.deepStrictEqual(r.isMedicine.methods, ['unspsc51']);
});

test('atributo de forma farmacéutica con código de otro segmento es medicamento', () => {
    const r = clasificarItem({
        description: 'PEMBROLIZUMAB', classification: { scheme: 'UNSPSC', id: '12352203' },
        attributes: [{ name: 'Forma farmacéutica', value: 'Forma farmacéutica: Solución inyectable' }]
    });
    assert.deepStrictEqual(r.isMedicine, { value: true, methods: ['dosageForm'], version: 'unspsc-v1' });
});

test('descripción que coincide con una propiedad de Object no rompe', () => {
    for (const d of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
        const r = clasificarItem({ description: d });
        assert.strictEqual(r.isMedicine, undefined);
        assert.strictEqual(r.classification, undefined);
    }
});

test('un ítem que no es medicamento no lleva isMedicine', () => {
    const r = clasificarItem({ description: 'TUBO PVC DE 3 PULGADAS', classification: { scheme: 'UNSPSC', id: '40142008' } });
    assert.ok(!('isMedicine' in r));
});

test('tipos estables para el mapping dinámico', () => {
    for (const c of casos) {
        const r = clasificarItem(c.item);
        if (r.classificationInferred) {
            for (const campo of ['level', 'confidence', 'support'])
                assert.strictEqual(typeof r.classificationInferred[campo], 'number');
        }
        if (r.isMedicine) {
            assert.strictEqual(r.isMedicine.value, true);
            assert.ok(Array.isArray(r.isMedicine.methods) && r.isMedicine.methods.length > 0);
        }
    }
});

test('código "0" no cuenta como oficial: se infiere y se guarda el original', () => {
    const r = clasificarItem({ description: 'Cemento', classification: { scheme: 'UNSPSC', id: '0' } });
    assert.strictEqual(r.classification.id, '30111601');
    assert.strictEqual(r.classificationInferred.originalId, '0');
});

test('ítem ya transformado conserva el código original registrado', () => {
    const item = { description: 'Cemento', classification: { scheme: 'UNSPSC', id: '0' } };
    const r1 = clasificarItem(item);
    const r2 = clasificarItem({ ...item, classification: r1.classification, classificationInferred: r1.classificationInferred });
    assert.deepStrictEqual(r2, r1);
});

test('ítem sin código no lleva originalId', () => {
    const r = clasificarItem({ description: 'Cemento' });
    assert.strictEqual(r.classification.id, '30111601');
    assert.ok(!('originalId' in r.classificationInferred));
});
