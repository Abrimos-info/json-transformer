// Normalización de descripciones de ítems. Réplica en Node de
// herramientas/guatecompras_unspsc/comun.py (implementación de referencia en Python).
// Las diferencias de motor de expresiones regulares se cubren así:
//   - \s de Python (str.isspace) se escribe explícito en ESPACIO
//   - \d y \w de Python son Unicode: se usan \p{Nd} y [\p{L}\p{N}_] con la bandera u
//   - \b de Python es Unicode: se emula con lookbehind y lookahead sobre [\p{L}\p{N}_]
// test/normalizar.test.js compara contra casos generados desde Python.

const ESPACIO = '[\\t\\n\\v\\f\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const PALABRA = '[\\p{L}\\p{N}_]';
const B_ANTES = `(?<!${PALABRA})`;
const B_DESPUES = `(?!${PALABRA})`;

const RE_ESPACIOS = new RegExp(`${ESPACIO}+`, 'gu');
const RE_MARCAS = /\p{M}/gu;

const PREFIJO = new RegExp(
    '^((COD(IGO)?\\.?\\s*(IGSS|PPR)?\\s*:?\\s*\\p{Nd}+\\s*[,\\-:]?\\s*)+|\\p{Nd}+\\s*[-)]\\s*)', 'u');
const SUFIJO = new RegExp(
    '(\\s*[-,]?\\s*(COD(IGO)?\\.?\\s*IGSS\\s*:?\\s*\\p{Nd}+\\s*-?|AMPARO\\s+[\\p{Nd}-]+.*|' +
    `MARCA\\s+${PALABRA}+\\s+PARA DAR CUMPLIMIENTO.*))$`, 'u');

const FORMA = new RegExp(B_ANTES + '(TABLETAS?|COMPRIMIDOS?|CAPSULAS?|GRAGEAS?|INYECTABLE|AMPOLLAS?|JARABE|' +
    'SUSPENSION ORAL|SOLUCION ORAL|POLVO PARA (SOLUCION|SUSPENSION|USO)|USO PARENTERAL|' +
    'SOLUCION (MASIVA )?PARENTERAL|SOLUCION OFTALMICA|GEL OFTALMICO|UNGUENTO OFTALMICO|OVULOS?|' +
    'SUPOSITORIOS?|UNGUENTO|LOCION|PARA INHALACION|ENVASE CALENDARIO|LIBERACION (MODIFICADA|RETARDADA|PROLONGADA)|' +
    'SUSPENSION NASAL|SOLUCION NASAL|PARA INFUSION|PARA PERFUSION|LIOFILIZADO)' + B_DESPUES, 'u');
const DOSIS = new RegExp('\\p{Nd}[\\p{Nd}.,]*\\s?(MG|MCG|µG|UI|MEQ|%|G/|MG/|U' + B_DESPUES + '|MILLONES)', 'u');

const EXTREMOS = ' .,;:-';

function recortar(s, caracteres) {
    let i = 0;
    let j = s.length;
    while (i < j && caracteres.includes(s[i])) i++;
    while (j > i && caracteres.includes(s[j - 1])) j--;
    return s.slice(i, j);
}

// Mayúsculas, sin tildes ni diacríticos, espacios colapsados, sin puntuación en los extremos.
function norm(s) {
    if (!s) return '';
    s = String(s).toUpperCase().normalize('NFKD').replace(RE_MARCAS, '');
    return recortar(s.replace(RE_ESPACIOS, ' '), EXTREMOS);
}

// norm sin prefijos ni sufijos de código.
function norm2(s) {
    const k = norm(s).replace(PREFIJO, '');
    return recortar(k.replace(SUFIJO, ''), EXTREMOS);
}

// k ya normalizado con norm2: forma farmacéutica explícita y dosis en el texto.
function senalFarma(k) {
    return FORMA.test(k) && DOSIS.test(k);
}

// valores: valores de atributos. True si alguno menciona la forma farmacéutica.
function tieneFormaFarmaceutica(valores) {
    return valores.some(v => typeof v === 'string' && norm(v).includes('FORMA FARMACEUTICA'));
}

module.exports = { norm, norm2, senalFarma, tieneFormaFarmaceutica };
