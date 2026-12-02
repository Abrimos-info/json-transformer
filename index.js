#!/usr/bin/env node
const JSONStream = require('JSONStream');
const es = require('event-stream');
const commandLineArgs = require('command-line-args');
const countries = require('iso-3166-1-alpha-2');
const { transliterate, slugify } = require('transliteration');
const { clasificarItem, codigoOficial, ETIQUETA_VERSION: UNSPSC_VERSION } = require('./lib/unspsc');

const optionDefinitions = [
    { name: 'transform', alias: 't', type: String },
    { name: 'data', alias: 'd', type: String },
    { name: 'fieldDelimiter', alias: 'f', type: String, defaultValue: '|' },
    { name: 'valueDelimiter', alias: 'v', type: String, defaultValue: ':' },
    { name: 'noOutput', alias: 'n', type: Boolean, defaultValue: false }
];
const args = commandLineArgs(optionDefinitions);
if(args.fieldDelimiter === args.valueDelimiter) {
    console.error("ERROR: Both delimiters cannot be the same.");
    process.exit(1);
}

let extraData = {};
if(args.data) {
    let extraFields = args.data.split(args.fieldDelimiter);
    extraFields.map( f => {
        let [key, value] = f.split(args.valueDelimiter);
        extraData[key] = parseValueString(value);
    } );
}

process.stdin.setEncoding('utf8');

try {
    process.stdin
    .pipe(JSONStream.parse())
    .pipe(es.mapSync(function (obj) {
        let transformed;
        switch(args.transform) {
            case 'guatecompras':
                transformed = guatecomprasTransform(obj);
                break;
            case 'guatecompras_npg':
                transformed = guatecomprasNPGTransform(obj);
                break;

            case 'guatecompras_proveedores':
                transformed = guatecomprasProveedoresTransform(obj);
                break;

            case 'guatecompras_historico_contracts':
                transformed = guatecomprasHistoricoContractsTransform(obj);
                break;
            case 'guatecompras_historico_buyers':
                transformed = guatecomprasHistoricoBuyersTransform(obj);
                break;
            case 'guatecompras_historico_suppliers':
                transformed = guatecomprasHistoricoSuppliersTransform(obj);
                break;

            case 'guatecompras_npg_contracts':
                transformed = guatecomprasNPGContractsTransform(obj);
                break;
            case 'guatecompras_npg_buyers':
                transformed = guatecomprasNPGBuyersTransform(obj);
                break;
            case 'guatecompras_npg_suppliers':
                transformed = guatecomprasNPGSuppliersTransform(obj);
                break;

            case 'guatecompras_ocds_contracts':
                transformed = guatecomprasOCDSContractsTransform(obj);
                break;
            case 'guatecompras_ocds_buyers':
                transformed = guatecomprasOCDSBuyersTransform(obj);
                break;
            case 'guatecompras_ocds_suppliers':
                transformed = guatecomprasOCDSSuppliersTransform(obj);
                break;
            
            case 'guatecompras_ocds_items':
                transformed = guatecomprasOCDSItemsTransform(obj);
                break;

            case 'pnt':
                return pntTransform(obj);
            case 'pnt_minimal':
                return pntMinimalTransform(obj);
            case 'sipot':
                return sipotTransform(obj);

            case 'proact_contracts':
                return proactContractsTransform(obj);
            case 'proact_buyers':
                return proactBuyersTransform(obj);
            case 'proact_suppliers':
                return proactSuppliersTransform(obj);

            case 'opentender_contracts':
                transformed = openTenderContractsTransform(obj);
                break;
            case 'opentender_buyers':
                transformed = openTenderBuyersTransform(obj);
                break;
            case 'opentender_suppliers':
                transformed = openTenderSuppliersTransform(obj);
                break;
            
            case 'ecuador_ocds_contracts':
                transformed = ecuadorOCDSContractsTransform(obj);
                break;
            case 'ecuador_ocds_buyers':
                transformed = ecuadorOCDSBuyersTransform(obj);
                break;
            case 'ecuador_ocds_suppliers':
                transformed = ecuadorOCDSSuppliersTransform(obj);
                break;
            
            case 'uruguay_historico_contracts':
                transformed = uruguayOCDSContractsTransform(obj, 'uruguay_historico');
                break;
            case 'uruguay_historico_buyers':
                transformed = uruguayOCDSBuyersTransform(obj, 'uruguay_historico');
                break;
            case 'uruguay_historico_suppliers':
                transformed = uruguayOCDSSuppliersTransform(obj, 'uruguay_historico');
                break;

            case 'uruguay_api_contracts':
                transformed = uruguayOCDSContractsTransform(obj, 'uruguay_api');
                break;
            case 'uruguay_api_buyers':
                transformed = uruguayOCDSBuyersTransform(obj, 'uruguay_api');
                break;
            case 'uruguay_api_suppliers':
                transformed = uruguayOCDSSuppliersTransform(obj, 'uruguay_api');
                break;
            
            case 'brasil_ocds_contracts':
                transformed = brasilOCDSContractsTransform(obj);
                break;
            case 'brasil_ocds_buyers':
                transformed = brasilOCDSBuyersTransform(obj);
                break;
            case 'brasil_ocds_suppliers':
                transformed = brasilOCDSSuppliersTransform(obj);
                break;
            
            case 'cemefi_oportunidades':
                transformed = cemefiOportunidadesTransform(obj);
                break;
            case 'cemefi_usuarios':
                transformed = cemefiUsuariosTransform(obj);
                break;
            case 'cemefi_inscripciones':
                transformed = cemefiInscripcionesTransform(obj);
                break;

            default:
                return obj;
        }

        if(transformed.length > 0) {
            transformed.map(c => {
                if(!args.noOutput) process.stdout.write( JSON.stringify(c) + '\n' );
            })
        }
        else if(transformed.length == 0) return;
        else return obj;
    }))
    .pipe(JSONStream.stringify(false))
    .pipe(process.stdout);
}
catch(e) { console.error(e) }

process.stdin.on('end', () => {
  process.stdout.write('\n');
});



function guatecomprasTransform(obj) {
    if(obj.hasOwnProperty('contracts')) {
	obj.contracts.map( c => {
	    if(c.hasOwnProperty('dateSigned')) {
		    c.dateSigned = c.dateSigned.replace(' ', '');
	    }
	} );
    }

    // Clasificación UNSPSC inferida para ítems sin código y marca de medicamento (lib/unspsc.js).
    // El código oficial nunca se sobrescribe. isMedicine solo va en los ítems que son medicamento.
    // hasMedicines y medicinesVersion van en todos los procesos: indican que se evaluó y con qué versión.
    if(obj.tender?.items?.length > 0) {
        let hasMedicines = false;
        obj.tender.items.map( item => {
            const r = clasificarItem(item);
            if(r.classification) {
                item.classification = r.classification;
                item.classificationInferred = r.classificationInferred;
            }
            if(r.isMedicine) {
                item.isMedicine = r.isMedicine;
                hasMedicines = true;
            }
            else delete item.isMedicine;
        } );
        obj.tender.hasMedicines = hasMedicines;
        obj.tender.medicinesVersion = UNSPSC_VERSION;
    }
    return obj;
}

function guatecomprasNPGTransform(obj) {
    if(obj.hasOwnProperty('id') && obj.id == 0) return [];
    if(!obj['Monto'] && !obj.monto) return [];
    let newObj = {}

    Object.keys(obj).map( k => {
        switch(k) {
            case 'Código Concurso':
            case 'codigoConcurso':
                newObj.codigoConcurso = obj[k];
                break;
            case 'Año Publicación':
            case 'añoDePublicación':
                newObj.anio = obj[k].toString();
                break;
            case 'Mes':
            case 'mes':
                newObj.mes = obj[k].toString();
                break;
            case 'Nombre Mes':
            case 'nombreMes':
                newObj.nombreMes = obj[k];
                break;
            case 'Nombre Entidad Compradora':
            case 'entidadCompradora':
                newObj.entidadCompradora = obj[k];
                break;
            case 'Nombre Unidad Compradora':
            case 'unidadCompradora':
                newObj.unidadCompradora = obj[k];
                break;
            case 'Descripción Concurso':
            case 'descripciónConcurso':
                newObj.descripcionConcurso = obj[k];
                break;
            case 'Fecha Publicación':
            case 'fechaDePublicación':
                newObj.fechaPublicacion = getValidDate(obj[k]);
                break;
            case 'Modalidad':
            case 'modalidad':
                newObj.modalidad = obj[k];
                break;
            case 'Sub Modalidad':
            case 'subModalidad':
                newObj.submodalidad = obj[k];
                break;
            case 'Estatus Concurso':
            case 'estatusDelConcurso':
                newObj.estatusConcurso = obj[k];
                break;
            case 'NIT o País Proveedor':
            case 'nitPaisProveedor':
                if(obj[k]) newObj.nit = obj[k].toString();
                break;
            case 'Nombre Proveedor':
            case 'nombreProveedor':
                newObj.nombre = obj[k];
                break;
            case 'Monto':
            case 'monto':
                newObj.monto = parseFloat(obj[k]);
                break;
        }
    } );

    return [newObj];
}

function parseRazonSocial(str) {
    str = str.trim();
    if(str.match(/.*,.*,.*,.*,.*/) && !str.match(/SOCIEDAD|COPROPIEDAD/)) {
        let [ apellido1, apellido2, apellido3, nombre1, nombre2 ] = str.split(',');
        return nombre1 + (nombre2? ' ' + nombre2 : '') + ' ' + apellido1 + (apellido2? ' ' + apellido2 : '') + (apellido3? ' ' + apellido3 : '')
    }
    return str;
}

function parseRazonSocialNPG(str) {
    str = str.trim();
    if(str.match(/.*,.*,.*,.*,.*/) && !str.match(/SOCIEDAD|COPROPIEDAD|CONSULADO|EMBAJADA|COOPERATIVA/)) {
        let [ apellido1, apellido2, apellido3, nombre1, nombre2 ] = str.split(',');
        return nombre1 + (nombre2? ' ' + nombre2 : '') + ' ' + apellido1 + (apellido2? ' ' + apellido2 : '') + (apellido3? ' ' + apellido3 : '')
    }
    else if(str.match(/^.*,.*,.*,.*$/) && !str.match(/SOCIEDAD|COPROPIEDAD|CONSULADO|EMBAJADA|COOPERATIVA|,\s/)) {
        let [ apellido1, apellido2, nombre1, nombre2 ] = str.split(',');
        return nombre1 + (nombre2? ' ' + nombre2 : '') + ' ' + apellido1 + (apellido2? ' ' + apellido2 : '')
    }
    else if(str.match(/\w* \w*  \w* \w*/)){
        let [ apellido1, apellido2, nombre1, nombre2 ] = str.split(/\s{1,2}/);
        return nombre1 + ' ' + nombre2 + ' ' + apellido1 + ' ' + apellido2;
    }
    return str;
}

function parseFecha(str) {
    if(str == '[--NO ESPECIFICADO--]') return null;
    let [ day, month, year ] = str.split('/');
    return new Date( year + '-' + month + '-' + day );
}

function parseFechaSat(str) {
    // 14.feb..2020 07:17:24
    let [ date, time ] = str.split(' ');
    let [ day, month, year ] = date.split(/\.{1,2}/);
    if(year < 2000) return null;
    return new Date( year + '-' + getMonthNum(month) + '-' + day + 'T' + time + '-06:00' );
}

function getMonthNum(str) {
    switch(str) {
        case 'ene': return '01';
        case 'feb': return '02';
        case 'mar': return '03';
        case 'abr': return '04';
        case 'may': return '05';
        case 'jun': return '06';
        case 'jul': return '07';
        case 'ago': return '08';
        case 'sep': return '09';
        case 'oct': return '10';
        case 'nov': return '11';
        case 'dic': return '12';
        default:
            console.log('invalid month', str);
            process.exit(1);
    }
}



/* * * * * * * * * * * * * * * * * * * * * */
/* Guatecompras Histórico/NPG/Proveedores  */
/* * * * * * * * * * * * * * * * * * * * * */

function guatecomprasProveedoresTransform(obj) {
    if(!obj['Nombre o razón social'] || obj['Nombre o razón social'].match(/^\W*$/)) return [];
    let entities = [];
    let representantes = [];

    let newObj = {
        id: '',
        name: '',
        identifier: '',
        country: 'GT',
        address: {
            country: 'GT'
        },
        source: 'guatecompras_proveedores'
    }

    Object.keys(obj).map( k => {
        switch(k) {
            case 'gcid':
                newObj.url = 'https://www.guatecompras.gt/proveedores/consultaDetProvee.aspx?rqp=9&lprv=' + obj[k].toString();
                break;
            case 'Fecha SAT':
                newObj.updated_date = parseFechaSat(obj[k]);
                break;
            case 'Nombre o razón social':
                newObj.name = parseRazonSocial(obj[k]);
                newObj.id = generateEntityID(newObj.name, 'GT', 'GT');
                break;
            case 'Tipo de organización':
                if(obj[k] != '[--NO ESPECIFICADO--]')
                    newObj.classification = obj[k];
                break;
            case 'Número de Identificación Tributaria (NIT)':
                newObj.identifier = obj[k].toString();
                break;
            case 'Nombre comercial 1':
            case 'Nombre comercial 2':
            case 'Nombre comercial 3':
            case 'Nombre comercial 4':
            case 'Nombre comercial 5':
            case 'Nombre comercial 5':
                if(!newObj.hasOwnProperty('other_names')) newObj['other_names'] = [];
                if(obj[k] != newObj?.name)
                    newObj['other_names'].push(obj[k]);
                break;
            case 'Existen otros nombres comerciales':
                newObj['other_names'].push(...obj[k]);
                break;
            case 'Estado del proveedor (Obtenido desde RGAE)':
                if(obj[k] != '[--NO ESPECIFICADO--]')
                    newObj.status = obj[k];
                break;
            case 'Adjudicado o No adjudicado':
                newObj.has_awards = (obj[k] == 'ADJUDICADO')? true : false;
                break;
            case 'Participa o no en Contrato Abierto':
                newObj.has_contracts = (obj[k] == 'NO PARTICIPA (no tiene productos en el catálogo)')? false : true;
                break;
            case 'Con o Sin contraseña':
                newObj.has_password = (obj[k] == 'CON CONTRASEÑA')? true : false;
                break;
            case 'CUI':
                newObj.additional_identifier = obj[k].toString();
                break;
            case 'Número de escritura de constitución':
                if(obj[k] != '[--NO ESPECIFICADO--]')
                    newObj.creation_document_number = obj[k];
                break;
            case 'Fecha de constitución':
                newObj.creation_date = parseFecha(obj[k]);
                break;
            case 'Inscripción PROVISIONAL en el Registro Mercantil':
                newObj.temporary_registration_date = parseFecha(obj[k]);
                break;
            case 'Inscripción DEFINITIVA en el Registro Mercantil':
                newObj.official_registration_date = parseFecha(obj[k]);
                break;
            case 'Inscripción en la SAT':
                newObj.tax_registration_date = parseFecha(obj[k]);
                break;
            case 'Actividad Económica':
                if(obj[k] != '[--NO ESPECIFICADO--]')
                    newObj.economic_activities = [obj[k]];
                break;

            case 'Notario':
                if(typeof obj[k] !== "string") {
                    newObj.notary = {}
                    
                    if(obj[k].hasOwnProperty('Nombre')) {
                        let notary_name = parseRazonSocial(obj[k]['Nombre']);
                        newObj.notary.id = generateEntityID(notary_name, 'GT', 'GT');
                        newObj.notary.name = notary_name;
                    }
                    if(obj[k].hasOwnProperty('NIT')) newObj.notary.identifier = obj[k]['NIT'].toString();
                }
                break;

            case 'Estatus del NIT en SAT':
                if(obj[k] != '[--NO ESPECIFICADO--]')
                    newObj.tax_status = obj[k];
                break;
            case 'Motivo del Estatus':
                if(obj[k] != '[--NO ESPECIFICADO--]')
                    newObj.tax_status_reason = obj[k];
                break;
            case 'Departamento':
                if(!newObj.address) newObj.address = {}
                newObj.address.region = obj[k];
                break;
            case 'Municipio':
                if(!newObj.address) newObj.address = {}
                newObj.address.locality = obj[k];
                break;
            case 'Dirección':
                if(!newObj.address) newObj.address = {}
                newObj.address.street = obj[k];
                break;
            case 'Teléfonos':
                if(!newObj.contactPoint) newObj.contactPoint = {}
                if(obj[k] != '[--NO ESPECIFICADO--]')
                    newObj.contactPoint.telephone = obj[k];
                break;
            case 'Números de fax':
                if(!newObj.contactPoint) newObj.contactPoint = {}
                if(obj[k] != '[--NO ESPECIFICADO--]')
                    newObj.contactPoint.faxNumber = obj[k];
                break;

            case 'Representantes Legales':
                if(obj[k].length > 0) {
                    newObj.representatives = [];
                    obj[k].map( r => {
                        let rl = {}
                        // if(r.hasOwnProperty('gcid')) rl['gcid'] = r['gcid'].toString();
                        if(r.hasOwnProperty('NIT')) rl.identifier = r['NIT'].toString();
                        if(r.hasOwnProperty('Nombre')) {
                            rl.name = parseRazonSocial(r['Nombre']);
                            rl.id = generateEntityID(rl.name, 'GT', 'GT');
                        }
                        if(r.hasOwnProperty('Plazo de Nombramiento') && r['Plazo de Nombramiento'] != '[--NO ESPECIFICADO--]') rl.representation_date = parseFecha(r['Plazo de Nombramiento']);
                        if(r.hasOwnProperty('Otras Representaciones')) rl.has_other_representations = r['Otras Representaciones'];
                        newObj.representatives.push(rl);
                        let tempRep = {
                            id: rl.id,
                            name: rl.name,
                            identifier: rl.identifier,
                            country: 'GT',
                            source: 'guatecompras_proveedores',
                            updated_date: newObj.updated_date
                        };
                        if(newObj.hasOwnProperty('profile_updated') && newObj.profile_updated) tempRep.profile_updated = true;
                        entities.push(tempRep)
                    } )
                }
                break;

            case 'profile_updated':
                newObj.profile_updated = obj[k];
                break;
        }
    } );

    if(newObj.hasOwnProperty('other_names')) {
        let unique_names = new Set([...newObj['other_names']]);
        newObj['other_names'] = [...unique_names];
    }
    entities.push(newObj);

    return entities;
}

function guatecomprasHistoricoContractsTransform(obj) {
    let country = 'GT';
    let contract = {
        id: getContractID(country, obj.nog_concurso),
        country: country,
        title: obj.descripcion,
        description: '',
        publish_date: obj.fecha_publicacion,
        award_date: obj.fecha_adjudicacion,
        buyer: {
            id: generateEntityID(obj.entidad_compradora, country, 'GT'),
            name: obj.entidad_compradora,
            country: country
        },
        procuring_entity: {
            id: generateEntityID(obj.unidad_compradora + ' UC', country, 'GT'),
            name: obj.unidad_compradora,
            country: country
        },
        method: obj.modalidad,
        method_details: obj.submodalidad,
        categories: obj.categorias,
        status: obj.estatus_concurso,
        url: 'https://www.guatecompras.gt/concursos/consultaConcurso.aspx?o=4&nog=' + obj.nog_concurso,
        source: 'guatecompras_historico'
    }

    if(contract.buyer.name == "OFICINA DE SERVICIOS PARA PROYECTOS DE LAS NACIONES UNIDAS -UNOPS-") {
        let temp_procuring_entity = JSON.parse(JSON.stringify(contract.procuring_entity));
        let temp_buyer = JSON.parse(JSON.stringify(contract.buyer));
        contract.buyer.name = fixUnopsBuyer(temp_procuring_entity.name);
        contract.buyer.id = generateEntityID(contract.buyer.name, country, 'GT');
        contract.procuring_entity = temp_buyer;
        contract.procuring_entity.id = generateEntityID(getUnopsBuyerInitials(contract.buyer.name) + ' ' + contract.procuring_entity.name + ' UC', country, 'GT')
    }

    if(obj.nit && obj.nombre) {
        contract.supplier = {
            id: generateEntityID(parseRazonSocial(obj.nombre), country, 'GT'),
            name: parseRazonSocial(obj.nombre),
            country: country
        }
    }

    if(obj.monto) {
        contract.amount = parseFloat(obj.monto);
        contract.currency = 'GTQ';
    }

    return [contract];
}

function fixUnopsBuyer(str) {
    switch(str) {
        case 'INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL SOCIAL - IGSS-':
        case 'INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL - IGSS':
        case 'AMEDIGSS':
            return 'INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-';        
        case 'SUPERINTENDENCIA DE ADMINISTRACIÓN TRIBUTARIA-SAT-':
            return 'SUPERINTENDENCIA DE ADMINISTRACION TRIBUTARIA -SAT-';
        case 'INSTITUTO DE FOMENTO MUNICIPAL - INFOM -':
            return 'INSTITUTO DE FOMENTO MUNICIPAL -INFOM-';
        
        default:
            return str;
    }
}

function getUnopsBuyerInitials(str) {
    switch(str) {
        case 'INSTITUTO GUATEMALTECO DE SEGURIDAD SOCIAL -IGSS-':
            return 'IGSS';
        case 'SUPERINTENDENCIA DE ADMINISTRACION TRIBUTARIA -SAT-':
            return 'SAT';
        case 'INSTITUTO DE FOMENTO MUNICIPAL -INFOM-':
            return 'INFOM';
        case 'MINISTERIO DE CULTURA Y DEPORTES':
            return 'MCD';
        case 'UNIDAD DE CONSTRUCCIÓN DE EDIFICIOS DEL ESTADO':
            return 'UCEE';
        case 'ORGANISMO JUDICIAL':
            return 'OJ';
        default:
            return str;
    }
}

function guatecomprasHistoricoBuyersTransform(obj) {
    let country = 'GT';
    let entities = [];

    if(obj.entidad_compradora && obj.entidad_compradora == "OFICINA DE SERVICIOS PARA PROYECTOS DE LAS NACIONES UNIDAS -UNOPS-") {
        let temp_entidad = obj.unidad_compradora;
        let temp_unidad = obj.entidad_compradora;
        obj.unidad_compradora = temp_unidad;
        obj.entidad_compradora = fixUnopsBuyer(temp_entidad);
    }

    if(obj.entidad_compradora) {
        entities.push( {
            id: generateEntityID(obj.entidad_compradora, country, 'GT'),
            name: obj.entidad_compradora,
            classification: 'government_institution',
            country: country,
            source: 'guatecompras_historico',
            updated_date: obj.fecha_publicacion
        } );
    }
    if(obj.unidad_compradora) {
        let uc = {
            id: generateEntityID(obj.unidad_compradora + ' UC', country, 'GT'),
            name: obj.unidad_compradora,
            classification: 'buyer_unit',
            member_of: {
                id: generateEntityID(obj.entidad_compradora, country, 'GT'),
                name: obj.entidad_compradora,
                country: country
            },
            country: country,
            source: 'guatecompras_historico',
            updated_date: obj.fecha_publicacion
        }
        if(obj.unidad_compradora == "OFICINA DE SERVICIOS PARA PROYECTOS DE LAS NACIONES UNIDAS -UNOPS-")
            uc.id = generateEntityID(getUnopsBuyerInitials(obj.entidad_compradora) + ' ' + obj.unidad_compradora + ' UC', country, 'GT')
        entities.push(uc);
    }

    return entities;
}

function guatecomprasHistoricoSuppliersTransform(obj) {
    if(obj.nombre) {
        let country = 'GT';
        let supplier = {
            id: generateEntityID(parseRazonSocial(obj.nombre), country, 'GT'),
            name: parseRazonSocial(obj.nombre),
            identifier: obj.nit,
            country: country,
            source: 'guatecompras_historico',
            updated_date: obj.fecha_publicacion
        }
        
        return [supplier];
    }
    else return [];
}


function guatecomprasNPGContractsTransform(obj) {
    let country = 'GT';
    let contract = {
        id: getContractID(country, obj.codigoConcurso),
        country: country,
        title: obj.descripcionConcurso,
        description: '',
        publish_date: obj.fechaPublicacion,
        award_date: obj.fechaPublicacion,
        buyer: {
            id: generateEntityID(obj.entidadCompradora, country, 'GT'),
            name: obj.entidadCompradora,
            country: country
        },
        procuring_entity: {
            id: generateEntityID(obj.unidadCompradora + ' UC', country, 'GT'),
            name: obj.unidadCompradora,
            country: country
        },
        method: obj.modalidad,
        method_details: obj.submodalidad,
        status: obj.estatusConcurso,
        url: 'https://www.guatecompras.gt/PubSinConcurso/ConsultaAnexosPubSinConcurso.aspx?op=2&n=' + obj.codigoConcurso,
        source: 'guatecompras_npg'
    }

    if(obj.nit && obj.nombre) {
        contract.supplier = {
            id: generateEntityID(parseRazonSocialNPG(obj.nombre), country, 'GT'),
            name: parseRazonSocialNPG(obj.nombre),
            country: country
        }
    }

    if(obj.monto) {
        contract.amount = parseFloat(obj.monto);
        contract.currency = 'GTQ';
    }

    return [contract];
}

function guatecomprasNPGBuyersTransform(obj) {
    let country = 'GT';
    let entities = [];
    if(obj.entidadCompradora) {
        entities.push( {
            id: generateEntityID(obj.entidadCompradora, country, 'GT'),
            name: obj.entidadCompradora,
            classification: 'government_institution',
            country: country,
            source: 'guatecompras_npg',
            updated_date: obj.fechaPublicacion
        } );
    }
    if(obj.unidadCompradora) {
        entities.push( {
            id: generateEntityID(obj.unidadCompradora + ' UC', country, 'GT'),
            name: obj.unidadCompradora,
            classification: 'buyer_unit',
            member_of: {
                id: generateEntityID(obj.entidadCompradora, country, 'GT'),
                name: obj.entidadCompradora,
                country: country
            },
            country: country,
            source: 'guatecompras_npg',
            updated_date: obj.fechaPublicacion
        } );
    }

    return entities;
}

function guatecomprasNPGSuppliersTransform(obj) {
    if(obj.nombre) {
        let country = 'GT';
        let supplier = {
            id: generateEntityID(parseRazonSocialNPG(obj.nombre), country, 'GT'),
            name: parseRazonSocialNPG(obj.nombre),
            identifier: obj.nit,
            country: country,
            source: 'guatecompras_npg',
            updated_date: obj.fechaPublicacion
        }
        
        return [supplier];
    }
    else return [];
}



/* * * * * * * * * * * */
/*  Guatecompras OCDS  */
/* * * * * * * * * * * */

function guatecomprasOCDSContractsTransform(obj) {
    let flatContracts = [];
    let release = obj;
    let country = 'GT';
    
    if(obj.hasOwnProperty('compiledRelease'))
        release = obj.compiledRelease;

    if(release?.tender?.status == "complete") {
        if(release.awards && release.awards.length > 0) {
            // if(release.awards.length > 1) console.log(release.ocid, release.awards.length);
            release.awards.map( award => {
                if(award.status == "active") {
                    let flat = {
                        id: getContractID(country, release.ocid),
                        country: country,
                        title: release.tender.title,
                        description: getTenderDescriptionFromItems(release.tender),
                        publish_date: release.tender.datePublished,
                        award_date: award.date,
                        amount: parseFloat(award.value?.amount),
                        currency: award.value?.currency,
                        method: release.tender.procurementMethod,
                        method_details: release.tender.procurementMethodDetails,
                        categories: [ release.tender.mainProcurementCategory ],
                        status: release.tender.statusDetails,
                        url: 'https://www.guatecompras.gt/concursos/consultaConcurso.aspx?o=4&nog=' + release.ocid.replace('ocds-xqjsxa-', ''),
                        source: 'guatecompras_ocds'
                    }
                    
                    let buyer = getGuatecomprasOCDSBuyer(release.parties);
                    if(!buyer) buyer = release.buyer;
                    flat.buyer = {
                        id: generateEntityID(buyer.name, country, 'GT'),
                        name: buyer.name,
                        country: country
                    }
                    
                    let uc = getGuatecomprasOCDSBuyer(release.parties, true);
                    if(uc) {
                        flat.procuring_entity = {
                            id: generateEntityID(uc.name + ' UC', country, 'GT'),
                            name: uc.name,
                            country: country
                        }
                    }

                    let suppliers = [];
                    if(release.parties.supplier?.length > 0) {
                        release.parties.supplier.map( s => {
                            award.suppliers.map( a => {
                                if(a.id == s.id) suppliers.push(s);
                            } )
                        } )
                    }
                    else
                        suppliers = award.suppliers;
                    
                    if(suppliers.length > 0) {
                        let supplier_country = getGuatecomprasOCDSCountry(release.parties, suppliers[0].name, 'GT');
                        flat.supplier = {
                            id: generateEntityID(parseRazonSocial(suppliers[0].name), supplier_country, 'GT'),
                            name: parseRazonSocial(suppliers[0].name),
                            country: supplier_country
                        }
                    }
                    
                    let contract = findContract(release, award);
                    if(contract) {
                        if(contract.dateSigned) flat.contract_date = contract.dateSigned;
                        else if(contract.period?.startDate) flat.contract_date = contract.period.startDate;
                    }

                    flatContracts.push(flat);
                }
            } );
        }
    }

    return flatContracts;
}

function getGuatecomprasOCDSCountry(parties, name, default_country) {
    let country = default_country;
    if(parties.length > 0) {
        parties.map( party => {
            if(party.name == name) {
                if(party.identifier?.scheme == 'GT-GCID') {
                    country = party.identifier.id.substring(0,2);
                }
            }
        } );
    }

    if(!country.match(/[A-Za-z]{2}/)) country = default_country;

    return country;
}

function findContract(release, award) {
    let contract = null;
    if(release.hasOwnProperty('contracts') && release.contracts.length > 0) {
        release.contracts.map( c => {
            if(c.awardID == award.id) contract = c;
        } );
    }
    return contract;
}

function getTenderDescriptionFromItems(tender) {
    let item_descriptions = [];

    if(tender.items && tender.items.length > 0) {
        tender.items.map( item => {
            if(item.description) item_descriptions.push(item.description);
        } )
    }

    return item_descriptions.join(' ');
}

function getGuatecomprasOCDSBuyer(parties, uc=false) {
    let buyer = null;

    if(parties.length > 0) {
        parties.map( party => {
            if(party.roles.indexOf('buyer') > -1) {
                if(uc && party.memberOf) buyer = party;
                else if(!uc && !party.memberOf) buyer = party;
            }
        } )
    }

    return buyer;
}

function guatecomprasOCDSBuyersTransform(obj) {
    let release = obj;
    let country = 'GT';
    let entities = [];
    
    if(obj.hasOwnProperty('compiledRelease'))
        release = obj.compiledRelease;

    if(release.parties) {
        let buyer = getGuatecomprasOCDSBuyer(release.parties);
        if(buyer) {
            entities.push( {
                id: generateEntityID(buyer.name, country, 'GT'),
                name: buyer.name,
                classification: 'government_institution',
                type: buyer.details?.level?.description,
                identifier: buyer.identifier?.id,
                address: {
                    street: buyer.address?.streetAddress,
                    locality: buyer.address?.locality,
                    region: buyer.address?.region,
                    country: country
                },
                contactPoint: buyer.contactPoint,
                country: country,
                source: 'guatecompras_ocds',
                updated_date: release.tender.datePublished
            } );
        }
        else if(release.buyer) {
            entities.push( {
                id: generateEntityID(release.buyer.name, country, 'GT'),
                name: release.buyer.name,
                classification: 'government_institution',
                identifier: release.buyer.id.replace(/^\w{2}-\w{2,4}-/, ''),
                address: {
                    country: country
                },
                country: country,
                source: 'guatecompras_ocds',
                updated_date: release.tender.datePublished
            } );
        }

        let uc = getGuatecomprasOCDSBuyer(release.parties, true);
        if(uc) {
            entities.push( {
                id: generateEntityID(uc.name + ' UC', country, 'GT'),
                name: uc.name,
                classification: 'buyer_unit',
                identifier: uc.identifier?.id,
                member_of: {
                    id: generateEntityID(uc.memberOf[0].name, country, 'GT'),
                    name: uc.memberOf[0].name,
                    country: country
                },
                address: {
                    street: uc.address?.streetAddress,
                    locality: uc.address?.locality,
                    region: uc.address?.region,
                    country: country
                },
                contactPoint: uc.contactPoint,
                country: country,
                source: 'guatecompras_ocds',
                updated_date: release.tender.datePublished
            } );
        }
    }
   
    return entities;
}

function guatecomprasOCDSSuppliersTransform(obj) {
    let release = obj;
    let country = 'GT';
    let entities = [];
    
    if(obj.hasOwnProperty('compiledRelease'))
        release = obj.compiledRelease;

    if(release.parties) {
        release.parties.map( party => {
            if(party.roles.indexOf('supplier') >= 0) {
                let fixedName = parseRazonSocial(party.name);
                let supplier_country = getGuatecomprasOCDSCountry(release.parties, party.name, 'GT');
                entities.push({
                    id: generateEntityID(fixedName, supplier_country, 'GT'),
                    name: fixedName,
                    identifier: getOCDSSupplierID(party),
                    classification: party.details?.legalEntityTypeDetail?.description,
                    country: supplier_country,
                    address: {
                        street: party.address?.streetAddress,
                        locality: party.address?.locality,
                        region: party.address?.region,
                        country: supplier_country
                    },
                    contactPoint: party.contactPoint,
                    source: 'guatecompras_ocds',
                    updated_date: release.tender.datePublished
                })
            }
        } );
    }

    return entities;
}

function getOCDSSupplierID(party) {
    if(party?.identifier?.id) return party.identifier.id;
    let str = party.id;
    let parts = str.split('-');
    return parts[parts.length - 1];
}

function getItemAttributeFieldName(str) {
    return str.toLowerCase()
            .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
            .replace(/\s/g, '_');
}

function guatecomprasOCDSItemsTransform(obj) {
    let items = [];
    let release = obj;
    let country = 'GT';

    if(release.tender && release.tender.items && release.tender.items.length > 0) {
        let date = release.tender.datePublished;
        release.tender.items.map( (item, index) => {
            // Clasificación UNSPSC inferida y marca de medicamento (lib/unspsc.js)
            const oficial = codigoOficial(item);
            const clasif = clasificarItem(item);
            let itemObj = {
                item_key: release.ocid + '-' + (item.id ?? index),
                id: (oficial !== null)? item.classification.id : (clasif.classification?.id ?? item.id),
                description: item.description,
                quantity: item.quantity,
                unit: item.unit.name,
                date: date,
                ocid: release.ocid,
                attributes: null,
                buyer: null,
                procuring_entity: null,
                award: null,
                awardUnitPrice: null,
                bids: null,
                maxBid: null,
                maxBidUnitPrice: null,
                minBid: null,
                minBidUnitPrice: null,
                supplier: null
            }
            if(oficial !== null) itemObj.classification = 'UNSPSC';
            else if(clasif.classification) {
                itemObj.classification = 'UNSPSC_inferred';
                itemObj.classificationInferred = clasif.classificationInferred;
            }
            else itemObj.classification = '-';
            if(clasif.isMedicine) itemObj.isMedicine = clasif.isMedicine;

            if(item.attributes && item.attributes.length > 0) {
                itemObj.attributes = {}
                item.attributes.map( attr => {
                    let attrName = getItemAttributeFieldName(attr.name);
                    if(!itemObj.attributes.hasOwnProperty(attrName))
                        itemObj.attributes[attrName] = [];
                    itemObj.attributes[attrName].push(attr.value);
                } );
            }

            // Agregar el buyer
            if(release.parties) {
                let buyer = getGuatecomprasOCDSBuyer(release.parties);
                if(!buyer) buyer = release.buyer;
                itemObj.buyer = {
                    id: generateEntityID(buyer.name, country, 'GT'),
                    name: buyer.name
                }
                
                let uc = getGuatecomprasOCDSBuyer(release.parties, true);
                if(uc) {
                    itemObj.procuring_entity = {
                        id: generateEntityID(uc.name + ' UC', country, 'GT'),
                        name: uc.name
                    }
                }
            }

            // Si solo hay un item, calcular precio unitario del award
            if(release.tender.items.length == 1 && release.awards?.length == 1) { 
                itemObj.award = release.awards[0].value.amount;
                itemObj.awardUnitPrice = release.awards[0].value.amount / itemObj.quantity;

                // Calcular los máximos y mínimos según los bids
                if(release.bids && release.bids.details?.length > 0) {
                    let max = 0;
                    let min = -1;
                    release.bids.details.map( bid => {
                        max = Math.max(max, bid.value.amount);
                        if(min >= 0) min = Math.min(min, bid.value.amount);
                        else min = max;
                    } )
                    itemObj.bids = release.bids.details.length;
                    itemObj.maxBid = max;
                    itemObj.maxBidUnitPrice = max / itemObj.quantity;
                    itemObj.minBid = min;
                    itemObj.minBidUnitPrice = min / itemObj.quantity;
                }

                // Agregar el supplier
                if(release.parties) {
                    let suppliers = [];
                    if(release.parties.supplier?.length > 0) {
                        release.parties.supplier.map( s => {
                            release.awards[0].suppliers.map( a => {
                                if(a.id == s.id) suppliers.push(s);
                            } )
                        } )
                    }
                    else
                        suppliers = release.awards[0].suppliers;
                    
                    if(suppliers.length > 0) {
                        let supplier_country = getGuatecomprasOCDSCountry(release.parties, suppliers[0].name, 'GT');
                        itemObj.supplier = {
                            id: generateEntityID(parseRazonSocial(suppliers[0].name), supplier_country, 'GT'),
                            name: parseRazonSocial(suppliers[0].name)
                        }
                    }
                }
            }

            items.push(itemObj);
        } )
    }

    return items;
}



/* * * * * */
/*  SIPOT  */
/* * * * * */

function sipotTransform(obj) {
    if(obj.fechaInicio)
        obj.fechaInicio = parsePntFecha(obj.fechaInicio);

    if(obj.informacion.length > 0) {
        let infoTemp = obj.informacion;
        obj.informacion = {};
        infoTemp.map( item => {
            if(item.length > 0) {
                switch(item[0]) {
                    case 10:
                        obj.informacion[generateProperKey(item[1])] = parseNestedSipotArray(item[2]);
                        break;
                    default:
                        let itemKey = generateProperKey(item[1]);
                        obj.informacion[itemKey] = detectMapping(item[2], itemKey);
                        break;
                }
            }
        } );
    }

    return obj;
}

function parseNestedSipotArray(arr) {
    let newArr = [];

    if(arr.length > 0) {
        arr.map( a => {
            let tempObj = {}
            if(a.length > 0) {
                a.map( prop => {
                    let itemKey = generateProperKey(prop[1]);
                    tempObj[itemKey] = detectMapping(prop[2], itemKey)
                } )
            }
            newArr.push(tempObj);
        } )
    }

    return newArr;
}

function generateProperKey(str) {
    return normalizeString(str)
        .replace(/\(.{1,2}\)/g, '')
        .replace(/[^a-z\sñ]/gi, ' ')
        .trim()
        .replace(/\s+/g, '_');
}

function normalizeString(str) {
    str = str.toLowerCase();
    str = str.replace(/ñ/g, 'n');
    str = str.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return str;
}

function detectMapping(str, key) {
    if(str === "") return null;
    if(str.match(/^\d{2}\/\d{2}\/\d{4}$/)) {
        let date = parsePntFecha(str);
        if(!isISOString(date)) {
            str = reversePntFecha(str);
            date = parsePntFecha(str);
        }
        return date;
    }
    if(str.match(/^\$-?[0-9.,]+$/)) return parsePntMonto(str);
    if(key.match(/fecha/)) return null;
    return str;
}



/* * * * * * * * * */
/*  PNT Temáticos  */
/* * * * * * * * * */

function pntTransform(obj) {
    if(!obj.periodoreporta && !obj.periodoinforma) return null;
    if(obj.periodoinforma)
        obj.date = getPntFechaFromRange(obj['periodoinforma']);
    else if(obj.periodoreporta)
        obj.date = getPntFechaFromRange(obj['periodoreporta']);

    if(extraData) {
        switch(extraData.folder) {
            case 'Contratos':
                return pntContratosTransform(obj);
            
            case 'Directorio':
            case 'Servidores_sancionados':
            case 'Servicios':
            case 'Tramites':
                return pntDefaultTransform(obj);
            
            case 'Sueldos':
                return pntSueldosTransform(obj);
            
            case 'Ejercicio presupuestos':
                return pntEjercicioPresupuestosTransform(obj);
            
            case 'Padrón de beneficiarios':
                return pntBeneficiariosTransform(obj);
            
            case 'Presupueso_anual':
                return pntPresupuestoAnualTransform(obj);
            
            case 'Resoluciones':
                return pntResolucionesTransform(obj);

            default:
                return pntMinimalTransform(obj);
        }
    }
}

function pntBeneficiariosTransform(obj) {
    if(obj.informacionPrincipal?.fechaaltabeneficiaria)
        obj.informacionPrincipal.fechaaltabeneficiaria = parsePntFecha(obj.informacionPrincipal.fechaaltabeneficiaria);

    if(obj.montorecibido)
        obj.montorecibido = parsePntMonto(obj.montorecibido);
    else obj.montorecibido = 0;

    if(obj.informacionPrincipal?.montopesos)
        obj.informacionPrincipal.montopesos = parsePntMonto(obj.informacionPrincipal.montopesos);
    else obj.informacionPrincipal.montopesos = 0;

    if(obj.complementoPrincipal?.fechaFinPeriodo)
        obj.complementoPrincipal.fechaFinPeriodo = parsePntFecha(obj.complementoPrincipal.fechaFinPeriodo);

    if(obj.complementoPrincipal?.fechaInicioPeriodo)
        obj.complementoPrincipal.fechaInicioPeriodo = parsePntFecha(obj.complementoPrincipal.fechaInicioPeriodo);

    if(extraData) Object.assign(obj, extraData);

    return obj;
}

function pntContratosTransform(obj) {
    if(obj.montocontrato)
        obj.montocontrato = parsePntMonto(obj.montocontrato);
    else obj.montocontrato = 0;
    
    if(obj.informacionPrincipal?.fechacontrato)
        obj.informacionPrincipal.fechacontrato = parsePntFecha(obj.informacionPrincipal.fechacontrato);
    
    if(obj.informacionPrincipal?.montosinimpuestos)
        obj.informacionPrincipal.montosinimpuestos = parsePntMonto(obj.informacionPrincipal.montosinimpuestos);
    else obj.informacionPrincipal.montosinimpuestos = 0;
    
    if(obj.informacionPrincipal?.montoconimpuestos)
        obj.informacionPrincipal.montoconimpuestos = parsePntMonto(obj.informacionPrincipal.montoconimpuestos);
    else obj.informacionPrincipal.montoconimpuestos = 0;

    if(obj.informacionPrincipal?.montominimo)
        obj.informacionPrincipal.montominimo = parsePntMonto(obj.informacionPrincipal.montominimo);
    else obj.informacionPrincipal.montominimo = 0;
    
    if(obj.informacionPrincipal?.montomaximo)
        obj.informacionPrincipal.montomaximo = parsePntMonto(obj.informacionPrincipal.montomaximo);
    else obj.informacionPrincipal.montomaximo = 0;
    
    if(obj.informacionPrincipal?.fechainicioejecucion)
        obj.informacionPrincipal.fechainicioejecucion = parsePntFecha(obj.informacionPrincipal.fechainicioejecucion);
    
    if(obj.informacionPrincipal?.fechafinejecucion)
        obj.informacionPrincipal.fechafinejecucion = parsePntFecha(obj.informacionPrincipal.fechafinejecucion);

    if(obj.complementoPrincipal?.fechaFinPeriodo)
        obj.complementoPrincipal.fechaFinPeriodo = parsePntFecha(obj.complementoPrincipal.fechaFinPeriodo);

    if(obj.complementoPrincipal?.fechaInicioPeriodo)
        obj.complementoPrincipal.fechaInicioPeriodo = parsePntFecha(obj.complementoPrincipal.fechaInicioPeriodo);

    if(extraData) Object.assign(obj, extraData);

    return obj;
}

function pntDefaultTransform(obj) {
    if(obj.informacionPrincipal?.fecharesolucion)
        obj.informacionPrincipal.fecharesolucion = parsePntFecha(obj.informacionPrincipal.fecharesolucion);

    if(obj.complementoPrincipal?.fechaFinPeriodo)
        obj.complementoPrincipal.fechaFinPeriodo = parsePntFecha(obj.complementoPrincipal.fechaFinPeriodo);

    if(obj.complementoPrincipal?.fechaInicioPeriodo)
        obj.complementoPrincipal.fechaInicioPeriodo = parsePntFecha(obj.complementoPrincipal.fechaInicioPeriodo);

    if(extraData) Object.assign(obj, extraData);

    return obj;
}

function pntEjercicioPresupuestosTransform(obj) {
    if(obj.montoneto)
        obj.montoneto = parsePntMonto(obj.montoneto);
    else obj.montoneto = 0;

    if(obj.informacionPrincipal?.informacionSecundarios && obj.informacionPrincipal.informacionSecundarios.length > 0) {
        obj.informacionPrincipal.informacionSecundarios.map( x => {
            if(x.presupuesto) x.presupuesto = parsePntMonto(x.presupuesto); else x.presupuesto = 0;
            if(x.ampliacion) x.ampliacion = parsePntMonto(x.ampliacion); else x.ampliacion = 0;
            if(x.modificado) x.modificado = parsePntMonto(x.modificado); else x.modificado = 0;
            if(x.devengado) x.devengado = parsePntMonto(x.devengado); else x.devengado = 0;
            if(x.pagado) x.pagado = parsePntMonto(x.pagado); else x.pagado = 0;
            if(x.subejercicio) x.subejercicio = parsePntMonto(x.subejercicio); else x.subejercicio = 0;
        } )
    }
    
    if(obj.complementoPrincipal?.fechaFinPeriodo)
        obj.complementoPrincipal.fechaFinPeriodo = parsePntFecha(obj.complementoPrincipal.fechaFinPeriodo);

    if(obj.complementoPrincipal?.fechaInicioPeriodo)
        obj.complementoPrincipal.fechaInicioPeriodo = parsePntFecha(obj.complementoPrincipal.fechaInicioPeriodo);

    if(extraData) Object.assign(obj, extraData);

    return obj;
}

function pntMinimalTransform(obj) {
    let newObj = {
        id: obj.id,
        sujeto: obj.sujetoobligado,
        date: getPntFechaFromRange(obj.periodoreporta),
        size: JSON.stringify(obj).length
    }

    if(extraData) Object.assign(newObj, extraData);

    return newObj;
}

function pntPresupuestoAnualTransform(obj) {
    if(obj.presupuestoasignado)
        obj.presupuestoasignado = parsePntMonto(obj.presupuestoasignado);
    else obj.presupuestoasignado = 0;

    if(obj.informacionPrincipal?.informacionSecundarios && obj.informacionPrincipal.informacionSecundarios.length > 0) {
        obj.informacionPrincipal.informacionSecundarios.map( x => {
            if(x.presupuesto) x.presupuesto = parsePntMonto(x.presupuesto); else x.presupuesto = 0;
        } )
    }
    
    if(obj.complementoPrincipal?.fechaFinPeriodo)
        obj.complementoPrincipal.fechaFinPeriodo = parsePntFecha(obj.complementoPrincipal.fechaFinPeriodo);

    if(obj.complementoPrincipal?.fechaInicioPeriodo)
        obj.complementoPrincipal.fechaInicioPeriodo = parsePntFecha(obj.complementoPrincipal.fechaInicioPeriodo);

    if(extraData) Object.assign(obj, extraData);

    return obj;
}

function pntResolucionesTransform(obj) {
    if(obj.fecharesolucion)
        obj.fecharesolucion = parsePntFecha(obj.fecharesolucion);
    
    if(obj.informacionPrincipal?.fecharesolucion)
        obj.informacionPrincipal.fecharesolucion = parsePntFecha(obj.informacionPrincipal.fecharesolucion);
    
    if(obj.informacionPrincipal?.fechanotificacion)
        obj.informacionPrincipal.fechanotificacion = parsePntFecha(obj.informacionPrincipal.fechanotificacion);

    if(obj.informacionPrincipal?.fechacumplimiento)
        obj.informacionPrincipal.fechacumplimiento = parsePntFecha(obj.informacionPrincipal.fechacumplimiento);

    if(obj.complementoPrincipal?.fechaFinPeriodo)
        obj.complementoPrincipal.fechaFinPeriodo = parsePntFecha(obj.complementoPrincipal.fechaFinPeriodo);

    if(obj.complementoPrincipal?.fechaInicioPeriodo)
        obj.complementoPrincipal.fechaInicioPeriodo = parsePntFecha(obj.complementoPrincipal.fechaInicioPeriodo);

    if(extraData) Object.assign(obj, extraData);

    return obj;
}

function pntSueldosTransform(obj) {
    if(obj.montoneto)
        obj.montoneto = parsePntMonto(obj.montoneto);
    else obj.montoneto = 0;

    if(obj.informacionPrincipal?.informacionSecundarios && obj.informacionPrincipal.informacionSecundarios.length > 0) {
        obj.informacionPrincipal.informacionSecundarios.map( x => {

            let key = Object.keys(x)[0];
            if(x[key] && x[key].length > 0) {
                x[key].map( y => {
                    if(y.montobruto) y.montobruto = parsePntMonto(y.montobruto); else y.montobruto = 0;
                    if(y.montoneto) y.montoneto = parsePntMonto(y.montoneto); else y.montoneto = 0;
                } );
            }

        } )
    }
    
    if(obj.complementoPrincipal?.fechaFinPeriodo)
        obj.complementoPrincipal.fechaFinPeriodo = parsePntFecha(obj.complementoPrincipal.fechaFinPeriodo);

    if(obj.complementoPrincipal?.fechaInicioPeriodo)
        obj.complementoPrincipal.fechaInicioPeriodo = parsePntFecha(obj.complementoPrincipal.fechaInicioPeriodo);

    if(extraData) Object.assign(obj, extraData);

    return obj;
}

function parsePntMonto(str) {
    return parseFloat( str.replace(/\$|,/g, '') );
}

function getPntFechaFromRange(str) {
    if(!str) return null;
    let dates = str.split(' - ');
    return parsePntFecha(dates[0]);
}

function parsePntFecha(str) {
    if(!str.match(/^\d{2}\/\d{2}\/\d{4}$/)) return null;
    let parts = str.split('/');
    return parts[2] + '-' + parts[1] + '-' + parts[0] + 'T00:00:00.000-06:00';
}

function reversePntFecha(str) {
    let parts = str.split('/');
    return parts[1] + '/' + parts[0] + '/' + parts[2];
}



/* * * * * * */
/*  ProACT   */
/* * * * * * */

function proactContractsTransform(obj) {
    // console.log(obj);
    let newObj = {
        id: getContractID(obj.tender_country, obj.tender_id),
        country: obj.tender_country,
        title: obj.lot_title,
        publish_date: getValidDate(obj.tender_publications_firstcallfortenderdate),
        award_date: obj.tender_publications_firstdcontractawarddate ? getValidDate(obj.tender_publications_firstdcontractawarddate) : getValidDate(obj.tender_awarddecisiondate),
        contract_date: getValidDate(obj.tender_contractsignaturedate),
        buyer: {
            id: generateEntityID(obj.buyer_name, obj.buyer_country, obj.tender_country),
            name: obj.buyer_name
        },
        supplier: {
            id: generateEntityID(obj.bidder_name, obj.bidder_country, obj.tender_country),
            name: obj.bidder_name
        },
        amount: parseFloat(obj.bid_price),
        currency: obj.bid_pricecurrency,
        method: obj.tender_proceduretype,
        category: obj.tender_supplytype,
        url: obj.notice_url,
        source: 'proact'
    }

    if(!newObj.amount) delete newObj.amount;
    
    return newObj;
}

function proactBuyersTransform(obj) {
    if(obj.buyer_name.length < 2) return;
    let newObj = {
        id: generateEntityID(obj.buyer_name, obj.buyer_country, obj.tender_country),
        name: obj.buyer_name,
        identifier: obj.buyer_id,
        country: obj.buyer_country ? obj.buyer_country : obj.tender_country,
        address: {
            city: obj.buyer_city,
            postal_code: obj.buyer_postcode,
        },
        classification: obj.buyer_buyertype,
        source: 'proact'
    }

    let sane_name = transliterate(obj.buyer_name);
    if(sane_name != obj.buyer_name)
        newObj.other_names = [ transliterate(obj.buyer_name) ];

    return newObj;
}

function proactSuppliersTransform(obj) {
    if(obj.bidder_name.length < 2) return;    
    let newObj = {
        id: generateEntityID(obj.bidder_name, obj.bidder_country, obj.tender_country),
        name: obj.bidder_name,
        identifier: obj.bidder_id,
        country: obj.bidder_country ? obj.bidder_country : obj.tender_country,
        source: 'proact'
    }

    let sane_name = transliterate(obj.bidder_name);
    if(sane_name != obj.bidder_name)
        newObj.other_names = [ transliterate(obj.bidder_name) ];

    return newObj;
}



/* * * * * * * * */
/*  OpenTender   */
/* * * * * * * * */

function openTenderContractsTransform(obj) {
    let contracts = []
    if(!obj.releases || !obj.releases[0].awards) return contracts;

    obj.releases.map( release => {
        let country = '';
        if(extraData?.country && extraData.country != 'ted') country = extraData?.country.toUpperCase();
        else country = getOpenTenderCountry(release, 'buyer', release.buyer.name);

        release.awards.map( award => {
            if(award.suppliers && award.value?.amount) {
                let contract = {
                    id: getContractID(country, release.ocid + '-' + award.id),
                    country: country,
                    title: release.tender.title ? transliterate(release.tender.title) : '',
                    description: release.tender.description ? transliterate(release.tender.description) : '',
                    publish_date: getValidDate(release.date),
                    award_date: getValidDate(award.date),
                    contract_date: getValidDate(getContractForAward(release.contracts, award.id)),
                    buyer: {
                        id: generateEntityID(release.buyer.name, country, 'EU'),
                        name: release.buyer.name,
                        country: country
                    },
                    supplier: {},
                    amount: parseFloat(award.value?.amount),
                    currency: award.value?.currency,
                    method: release.tender?.procurementMethod,
                    method_details: release.tender?.procurementMethodDetails,
                    categories: [ release.tender?.mainProcurementCategory ],
                    url: getAwardNotice(award.documents), // Puede ser tenderNotice o awardNotice, usamos el segundo
                    source: 'opentender'
                }
                
                let allBuyers = getAllOpenTenderBuyers(release.parties, release.buyer.name);
                if(allBuyers.length > 0) {
                    contract.other_buyers = []
                    allBuyers.map(b => {
                        if(b.name) {
                            let buyer_country = getOpenTenderCountry(release, 'buyer', b.name);
                            contract.other_buyers.push({
                                id: generateEntityID(b.name, buyer_country, 'EU'),
                                name: b.name,
                                country: buyer_country
                            });
                        }
                    });
                }

                // Add supplier data
                if(award.suppliers?.length > 0 && award.suppliers[0].name) {
                    let supplier_country = getOpenTenderCountry(release, 'supplier', award.suppliers[0].name);
                    contract.supplier = {
                        id: generateEntityID(award.suppliers[0].name, supplier_country, country),
                        name: award.suppliers[0].name,
                        country: supplier_country
                    }
                }

                if(!contract.publish_date) {
                    if(contract.award_date) contract.publish_date = contract.award_date;
                    else if(contract.contract_date) contract.publish_date = contract.contract_date;
                    else delete contract.publish_date;
                }

                contracts.push(contract);
            }
        } );
    } );

    return contracts;
}

function openTenderBuyersTransform(obj) {
    if(!obj.releases || !obj.releases[0].awards) return [];
    return openTenderPartyObjects(obj, 'buyer');
}

function openTenderSuppliersTransform(obj) {
    if(!obj.releases || !obj.releases[0].awards) return [];
    return openTenderPartyObjects(obj, 'supplier');
}

function openTenderPartyObjects(obj, role) {
    if(!obj.releases || !obj.releases[0].parties?.length > 0) return [];
    
    let parties = [];
    obj.releases.map( release => {
        release.parties.map( party => {
            if(party.roles.indexOf(role) >= 0 && party.name) {
                let country = '';
                if(role == 'buyer') {
                    if(extraData?.country && extraData.country != 'ted') country = extraData?.country.toUpperCase();
                    else if(extraData?.country && extraData.country == 'ted') country = getOpenTenderCountry(release, role, party.name);
                }
                else country = getOpenTenderCountry(release, role, party.name);
                
                let partyObj = {
                    id: generateEntityID(party.name, country, 'EU'),
                    name: party.name,
                    identifier: getTaxId(party.additionalIdentifiers),
                    country: country,
                    source: 'opentender',
                    updated_date: getValidDate(release.date)
                }
                if(role == 'buyer' && party.name.match(/\(\w*\)$/)) {
                    partyObj.name = party.name.replace(/\(\w*\)$/, '').trim();
                    partyObj.initials = party.name.match(/\(\w*\)$/)[0].replace(/\(|\)/g, '');
                }

                let sane_name = transliterate(party.name);
                if(sane_name != party.name)
                    partyObj.other_names = [ sane_name ];

                if(party.additionalIdentifiers)
                    partyObj.identifier = getTaxId(party.additionalIdentifiers);
                
                if(party.address) {
                    partyObj.address = {}
                    if(party.address.street) partyObj.address.street = party.address.street;
                    if(party.address.region) partyObj.address.region = party.address.region;
                    if(party.address.postalCode) partyObj.address.postal_code = party.address.postalCode;
                    if(party.address.countryName) partyObj.address.country = getOpenTenderCountryCode(party.address.countryName);
                }

                if(party.contactPoint) {
                    partyObj.contactPoint = {}
                    if(party.contactPoint.name) partyObj.contactPoint.name = party.contactPoint.name;
                    if(party.contactPoint.email) partyObj.contactPoint.email = party.contactPoint.email;
                    if(party.contactPoint.telephone) partyObj.contactPoint.telephone = party.contactPoint.telephone;
                    if(party.contactPoint.url) partyObj.contactPoint.url = party.contactPoint.url;
                }

                parties.push(partyObj);
            }
        } );

        if(role == 'buyer') { // Check if buyer object contains buyer not in parties
            let found = false;
            parties.map(p => {
                if(p.name == release.buyer.name) found = true;
            })

            if(!found) {
                country = '';
                if(role == 'buyer' && extraData?.country && extraData.country != 'ted') country = extraData?.country.toUpperCase();
                else if(role == 'buyer' && extraData?.country && extraData.country == 'ted') country = getOpenTenderCountry(release, role, release.buyer.name);
                else country = getOpenTenderCountry(release, role, party.name);

                let finalBuyer = {
                    id: generateEntityID(release.buyer.name, country, 'EU'),
                    name: release.buyer.name,
                    country: country,
                    source: 'opentender',
                    updated_date: getValidDate(release.date)
                }
                if(release.buyer.name.match(/\(\w*\)$/)) {
                    finalBuyer.name = release.buyer.name.replace(/\(\w*\)$/, '').trim();
                    finalBuyer.initials = release.buyer.name.match(/\(\w*\)$/)[0].replace(/\(|\)/g, '');
                }
                parties.push(finalBuyer);
            }
        }        
    } );

    return parties;
}

function getOpenTenderCountry(release, role, name='') {
    let country = '';
    if(release.parties?.length > 0) {
        let found = false;
        release.parties.map(party => {
            if(!found && party.roles.indexOf(role) >= 0) {
                if(party.address?.countryName) {
                    country = party.address?.countryName;
                    if(party.contactPoint?.email && party.contactPoint.email.match(/europa\.eu/)) country = 'EU';
                    found = true;
                }
                if(name && name != party.name) {
                    country = '';
                    found = false;
                }
            }
        })
    }

    if(!country || country == 'none' || country == '–' || country == '-' || country.match(/\d/)) {
        let buyer = release.buyer;
        if(buyer?.id.match(/^\w{2}_/)) country = buyer.id.substring(0, 2);
        if(buyer?.id.match(/^\w{3}_/)) country = 'SK';
        if(buyer?.id.match(/^hash/)) country = buyer.id.substring(12, 14);
    }

    if(country == 'VE' || country == 'VU') country = 'BG'; // Fix for source errors in specific contracts

    if(country.length != 2) {
        country = getOpenTenderCountryCode(country);
    }

    return country;
}

function getOpenTenderCountryCode(str) {
    switch(str) {
        case 'Andorra':
            return 'AD';

        case 'Ujed.Arap.emir':
            return 'AE';
        
        case 'Afghanistan':
            return 'AF';

        case 'Antigua and Barbuda':
            return 'AG';
        
        case 'Anguilla':
            return 'AI';
        
        case 'Albania':
        case 'Albanija':
            return 'AL';
        
        case 'Arménie':
            return 'AM';

        case 'Angola':
            return 'AO';
        
        case 'Antarctica':
            return 'AQ';

        case 'Argentina':
        case 'Аргентина':
            return 'AR';

        case 'Austria':
        case 'Ausztria':
        case 'Austrija':
        case 'Autriche':
        case 'Avstrija':
        case 'Östereich':
        case 'Öстерреицх':
            return 'AT';
        
        case 'Australia':
            return 'AU';
        
        case 'Bosna i Herceg.':
        case 'Bosna in Hercegovina':
        case 'Босниа анд Херзеговина':
            return 'BA';
        
        case 'Belgium':
        case 'Belgija':
        case 'Belgique':
        case 'Белгиqуе/Белгиë':
            return 'BE';
        
        case 'Bolgarija':
        case 'Bulgária':
        case 'Bulgaria':
        case 'Bugarska':
        case 'Булгарија':
            return 'BG';
        
        case 'Belarus':
            return 'BY';
        
        case 'Canada':
        case 'Kanada':
            return 'CA';

        case 'Svájc':
        case 'Švicarska':
        case 'Suisse':
        case 'Švica':
        case 'Switzerland':
        case 'Сwитзерланд':
            return 'CH';

        case 'Congo':
            return 'CG';

        case 'China':
        case 'Chine':
        case 'Kína':
        case 'Kina':
        case 'Kitajska':
            return 'CN';
        
        case 'Cipar':
        case 'Ciper':
        case 'Cyprus':
            return 'CY';

        case 'Csehország':
        case 'Češka':
        case 'Češka republika':
        case 'Czech Republic':
        case 'Czechia':
        case 'Tchèque, République':
        case 'Ческо':
            return 'CZ';
        
        case 'Allemagne':
        case 'Allemagne.':
        case 'Germany':
        case 'Nemčija':
        case 'Németország':
        case 'Njemačka':
        case 'Деутсцхланд':
            return 'DE';

        case 'Danska':
        case 'Dánia':
        case 'Denmark':
        case 'Данмарк':
            return 'DK';
        
        case 'Algeria':
            return 'DZ';

        case 'Észtország':
            return 'EE';

        case 'Espagne':
        case 'Španija':
        case 'Spanyolország':
        case 'Španjolska':
        case 'Spain':
            return 'ES';
        
        case 'Егyпт':
            return 'EG';
        
        case 'Finnország':
        case 'Finska':
        case 'Finland':
            return 'FI';

        case 'Franciaország':
        case 'Francuska':
        case 'France':
        case 'Francija':
        case 'Франце':
            return 'FR';
        
        case 'Gabon':
            return 'GA';
        
        case 'Guyane Française':
            return 'GF';
        
        case 'Guadeloupe':
            return 'GP';

        case 'Grčka':
        case 'Greece':
        case 'Grčija':
        case 'Грееце':
            return 'GR';
        
        case 'Hongkong':
        case 'Hong Kong':
            return 'HK';

        case 'Croatia':
        case 'Horvátország':
        case 'Hrvatska':
        case 'Hrvaška':
        case 'Хрватска':
            return 'HR';
        
        case '+36 36 516 430':
        case '001. rész; 002. rész: Magyarország':
        case 'Budapest':
        case 'Franciaország ; Magyarország':
        case 'HUN':
        case 'Hungary':
        case 'Liechtenstein, Magyarország':
        case 'Mađarska':
        case 'Madžarska':
        case 'magyar':
        case 'Magyar':
        case 'Magyaro.':
        case 'magyarország':
        case 'Magyarország':
        case 'Magyarorzság':
        case 'Magyarrország':
        case 'Magyyarország':
        case 'MAGYARORSZÁG':
        case 'Magyarország ; Magyarország':
        case 'Nyíregyháza':
        case 'Магyарорсзáг':
            return 'HU';
        
        case 'Irska':
        case 'Irlande':
        case 'Ireland':
            return 'IE';
        
        case 'Israel':
        case 'Israël':
        case 'Israël.':
        case 'Izrael':
            return 'IL';
        
        case 'Isle of Man':
            return 'IM';

        case 'India':
        case 'Indija':
            return 'IN';
        
        case 'British Indian Ocean Territory':
            return 'IO';

        case 'Italija':
        case 'Italie':
        case 'Italy':
        case 'Olaszország':
        case 'Италиа':
            return 'IT';
        
        case 'Japan':
        case 'Japonska':
        case 'Јапан':
            return 'JP';

        case 'Korea (South)':
        case 'Koreja, republika':
            return 'KR';
        
        case 'Kazakhstan':
            return 'KZ';
        
        case 'Liechtenstein':
            return 'LI';

        case 'Litvánia':
        case 'Lithuania':
        case 'Litva':
            return 'LT';
        
        case 'Luksemburg':
        case 'Luxembourg':
            return 'LU';
        
        case "1":
        case 'Lettország':
        case 'Latvia':
            return 'LV';
        
        case 'Moldova':
            return 'MD';
        
        case 'Crna Gora':
        case 'Монтенегро':
            return 'ME';
        
        case 'Nekdanja jug. republika Makedonija':
        case 'Мацедониа (тхе формер Yугослав Републиц оф)':
            return 'MK';
        
        case 'Martinique':
            return 'MQ';

        case 'Malta':
            return 'MT';
        
        case 'Maurice':
            return 'MU';
        
        case 'Malezija':
            return 'MY';

        case 'Hollandia':
        case 'Nizozemska':
        case 'Netherlands':
        case 'Недерланд':
        case 'Pays Bas':
            return 'NL';
        
        case 'Norveška':
        case 'Norway':
        case 'Норwаy':
            return 'NO';

        case 'Lengyelország':
        case 'Poland':
        case 'Poljska':
        case 'Polska':
        case 'Pologne':
        case 'Полска':
            return 'PL';
        
        case 'Portugal':
            return 'PT';
        
        case 'Réunion':
            return 'RE';

        case 'Románia':
        case 'Romania':
        case 'Romunija':
        case 'Rumunjska':
            return 'RO';

        case 'Serbia':
        case 'Srbija':
        case 'Szerbia':
        case 'Србија':
            return 'RS';
        
        case 'Ruska federaci.':
        case 'Russian Federation':
        case 'Oroszország':
        case 'Руссиан Федератион':
            return 'RU';
        
        case 'Suède':
        case 'Svédország':
        case 'Švedska':
        case 'Sweden':
        case 'Свериге':
            return 'SE';
        
        case 'Singapour':
        case 'Singapur':
            return 'SG';

        case 'Slovenia':
        case 'Slovenija':
        case 'Szlovénia':
        case 'Словенско':
        case 'Словенија':
            return 'SI';
        
        case 'Slovačka':
        case 'Slovakia':
        case 'Slovaška':
        case 'Szlovákia':
            return 'SK';
        
        case 'Swaziland':
            return 'SZ';
        
        case 'Togo':
            return 'TG';
        
        case 'Turska':
        case "Törökország":
        case 'Turkey':
        case 'Türkiye':
        case 'Turčija':
        case 'Туркеy':
            return 'TR';

        case 'Taiwan':
            return 'TW';

        case 'Ukraine':
        case 'Ukrajina':
            return 'UA';

        case 'Egyesült Királyság':
        case 'Royaume Uni':
        case 'Velika Britania':
        case 'Velika Britanija':
        case 'United Kingdom':
        case 'Združeno kraljestvo':
        case 'Унитед Кингдом оф Греат Бритаин анд Нортхерн Иреланд':
            return 'UK';
        
        case 'United States Minor Outlying Islands':
            return 'UM';
        
        case 'Amerikai Egyesült Államok':
        case 'États Unis':
        case 'USA':
        case 'United States':
        case 'Združene države Amerike':
        case 'Унитед Статес оф Америца':
            return 'US';
        
        case 'Amer.Djev.Otoci':
            return 'VI';
        
        case 'Brit.Djev.Otoci':
        case 'Britanski Djevičanski otoci':
            return 'VG';
        
        case 'Mayotte':
            return 'YT';

        case 'South Africa':
            return 'ZA';
        
        default:
            return str;
    }
}

function getTaxId(list) {
    let taxID = '';

    if(list?.length > 0) {
        list.map( item => {
            if(item.scheme == 'TAX_ID') taxID = item.id;
        } )
    }

    return taxID;
}

function getContractForAward(contracts, awardID) {
    let date = null;
    if(contracts?.length > 0) {
        contracts.map(c => {
            if(c.awardID == awardID) date = c.dateSigned;
        })
    }
    return date;
}

function getAwardNotice(documents) {
    let url = '';
    if(documents?.length > 0) {
        documents.map(doc => {
            if(doc.documentType == 'awardNotice')
                url = doc.url;
        })
    }
    return url;
}

function getAllOpenTenderBuyers(parties, exclude_buyer='') {
    let buyers = [];
    let buyer_names = [];
    
    if(parties.length > 0) {
        parties.map(party => {
            if(party.name != exclude_buyer && party.roles.indexOf('buyer') >= 0) {
                if(buyer_names.indexOf(party.name) < 0) {
                    buyers.push(party);
                    buyer_names.push(party.name);
                }
            }
        });
    }
    
    return buyers;
}

/* * * * * * * * * */
/*  Ecuador OCDS   */
/* * * * * * * * * */

function ecuadorOCDSContractsTransform(release) {
    let country = 'EC';
    let contracts = []
    if(!release.awards) return contracts;
    
    if(release.awards.length > 0) {
        release.awards.map( award => {
            let contract = {
                id: getContractID(country, release.ocid + '-' + award.id),
                country: country,
                title: (release.tender.description? release.tender.description : release.tender.title),
                description: release.tender.title,
                publish_date: getValidDate(release.date),
                award_date: getValidDate(award.date),
                contract_date: getValidDate(getContractForAward(release.contracts, award.id)),
                buyer: {
                    id: generateEntityID(release.buyer.name.toString(), country, 'EC'),
                    name: release.buyer.name.toString(),
                    country: country
                },
                supplier: {},
                amount: parseFloat(award.value?.amount),
                currency: award.value?.currency,
                method: release.tender?.procurementMethod,
                method_details: release.tender?.procurementMethodDetails,
                status: release.tender?.status,
                url: 'https://datosabiertos.compraspublicas.gob.ec/PLATAFORMA/ocds/' + release.ocid,
                source: 'ecuador_ocds'
            }

            if(release.tender?.mainProcurementCategory) contract.categories = [ release.tender?.mainProcurementCategory ];

            if(award.suppliers?.length > 0 && award.suppliers[0].name) {
                let supplier_country = getEcuadorCountry(release, 'supplier', award.suppliers[0].name);
                contract.supplier = {
                    id: generateEntityID(award.suppliers[0].name.toString(), supplier_country, country),
                    name: award.suppliers[0].name.toString(),
                    country: supplier_country
                }
            }

            contracts.push(contract);
        } );
    }

    return contracts;
}

function getEcuadorCountry(release, role, name='') {
    let country = 'EC';
    if(release.parties?.length > 0) {
        let found = false;
        release.parties.map(party => {
            if(!found && party.roles.indexOf(role) >= 0) {
                if(party.address?.countryName) {
                    country = getEcuadorCountryCode(party.address?.countryName);
                    found = true;
                }
                if(name && name != party.name) {
                    country = '';
                    found = false;
                }
            }
        })
    }

    return country;
}

function getEcuadorCountryCode(str) {
    switch(str) {
        case 'ANTILLAS HOLANDESAS':
            return 'AN';
        case 'ARGENTINA':
            return 'AR';
        case 'BELGICA':
            return 'BE';
        case 'BRASIL':
            return 'BR';
        case 'CANADA':
            return 'CA';
        case 'CHILE':
            return 'CL';
        case 'CHINA':
            return 'CN';
        case 'COLOMBIA':
            return 'CO';
        case 'ECUADOR':
            return 'EC';
        case 'ESPAÑA':
            return 'ES';
        case 'ESTADOS UNIDOS':
            return 'US';
        case 'FRANCIA':
            return 'FR';
        case 'HONDURAS':
            return 'HN';
        case 'INGLATERRA':
            return 'UK';
        case 'ITALIA':
            return 'IT';
        case 'JAPON':
            return 'JP';
        case 'MEXICO':
            return 'MX';
        case 'PAÍSES BAJOS':
            return 'NL';
        case 'PERU':
            return 'PE';
        case 'PUERTO RICO':
            return 'PR';
        case 'RUSIA':
            return 'RU';
        case 'URUGUAY':
            return 'UY';
        case 'VENEZUELA':
            return 'VE';
        default:
            return 'EC';
    }
}

function ecuadorOCDSBuyersTransform(obj) {
    let release = obj;
    let country = 'EC';
    let entities = [];
    
    if(release.parties) {
        let buyers = getOCDSPartiesByRole(release.parties, 'buyer');
        if(buyers.length > 0) {
            buyers.map( buyer => {
                entities.push( {
                    id: generateEntityID(buyer.name.toString(), country, 'EC'),
                    name: buyer.name.toString(),
                    identifier: (buyer.identifier?.id)? buyer.identifier?.id : buyer.id,
                    address: {
                        street: buyer.address?.streetAddress,
                        locality: buyer.address?.locality,
                        region: buyer.address?.region,
                        country: (buyer.address?.countryName)? getEcuadorCountryCode(buyer.address.countryName) : country
                    },
                    contactPoint: buyer.contactPoint,
                    country: country,
                    source: 'ecuador_ocds',
                    updated_date: getValidDate(release.date)
                } );
            } );
        }
        else if(release.buyer) {
            entities.push( {
                id: generateEntityID(release.buyer.name.toString(), country, 'EC'),
                name: release.buyer.name.toString(),
                identifier: release.buyer.id,
                address: {
                    country: country
                },
                country: country,
                source: 'ecuador_ocds',
                updated_date: getValidDate(release.date)
            } );
        }
    }
   
    return entities;
}

function ecuadorOCDSSuppliersTransform(obj) {
    let release = obj;
    let entities = [];
    
    if(release.parties) {
        release.parties.map( party => {
            if(party.roles.indexOf('supplier') >= 0) {
                let supplier_country = getEcuadorCountry(release, 'supplier', party.name);
                entities.push({
                    id: generateEntityID(party.name.toString(), supplier_country, 'EC'),
                    name: party.name.toString(),
                    identifier: (party.identifier?.id)? party.identifier?.id : party.id,
                    country: supplier_country,
                    address: {
                        street: party.address?.streetAddress,
                        locality: party.address?.locality,
                        region: party.address?.region,
                        country: supplier_country
                    },
                    contactPoint: party.contactPoint,
                    source: 'ecuador_ocds',
                    updated_date: getValidDate(release.date)
                })
            }
        } );
    }

    return entities;
}

/* * * * * * * * * * * * * */
/*  Uruguay Histórico/API  */
/* * * * * * * * * * * * * */

function uruguayOCDSContractsTransform(release, source) {
    let country = 'UY';
    let default_currency = 'UYU';
    let contracts = []
    if(!release.awards) return contracts;

    if(release.awards.length > 0 && release.buyer) {
        release.awards.map( award => {
            let details = getUruguayAwardDetails(award);
            if(award.status && award.status != 'unsuccessful' && award.suppliers && details.amount > 0) {
                let contract = {
                    id: getContractID(country, release.ocid + '-' + award.id),
                    country: country,
                    title: (release.tender?.description ? release.tender.description : details.description),
                    description: (release.tender?.title ? release.tender.title : award.title),
                    publish_date: getValidDate(release.date),
                    award_date: getValidDate(award.date),
                    buyer: {
                        id: generateEntityID(release.buyer.name.toString(), country, 'UY'),
                        name: release.buyer.name.toString(),
                        country: country
                    },
                    supplier: {},
                    amount: details.amount,
                    currency: (details.currency? details.currency : default_currency),
                    method: release.tender?.procurementMethod,
                    method_details: release.tender?.procurementMethodDetails,
                    source: source
                }

                if(award.suppliers?.length > 0 && award.suppliers[0].name) {
                    let clean_name = award.suppliers[0].name.toString().replace(/\s{2,}/g, ' ');
                    contract.supplier = {
                        id: generateEntityID(clean_name, country, 'UY'),
                        name: clean_name,
                        country: country
                    }
                }

                contracts.push(contract);
            }
        } );
    }

    return contracts;
}

function getUruguayAwardDetails(award) {
    let currency = null;
    let sum = 0;
    let descriptions = [];
    if(award.value?.amount) return parseFloat(award.value.amount);
    else {
        if(award.items && award.items.length > 0) {
            award.items.map( item => {
                if(item.unit?.value?.amount) sum += parseFloat(item.unit.value.amount) * item.quantity;
                if(item.unit.value?.currency) currency = item.unit.value.currency;
                if(item.classification?.description && descriptions.indexOf(item.classification.description) < 0)
                    descriptions.push(item.classification.description);
            } );
        }
    }

    return { amount: sum, currency: currency, description: descriptions.join(', ') }
}

function uruguayOCDSBuyersTransform(release, source) {
    let country = 'UY';
    let entities = [];
    
    if(release.parties) {
        let buyers = getOCDSPartiesByRole(release.parties, 'buyer');
        if(buyers.length > 0) {
            buyers.map( buyer => {
                entities.push( {
                    id: generateEntityID(buyer.name.toString(), country, 'UY'),
                    name: buyer.name.toString(),
                    identifier: buyer.id,
                    contactPoint: buyer.contactPoint,
                    country: country,
                    source: source,
                    updated_date: getValidDate(release.date)
                } );
            } );
        }
        else if(release.buyer) {
            entities.push( {
                id: generateEntityID(release.buyer.name.toString(), country, 'UY'),
                name: release.buyer.name.toString(),
                identifier: release.buyer.id,
                address: {
                    country: country
                },
                country: country,
                source: source,
                updated_date: getValidDate(release.date)
            } );
        }
    }
   
    return entities;    
}

function uruguayOCDSSuppliersTransform(release, source) {
    let entities = [];
    
    if(release.parties) {
        release.parties.map( party => {
            if(party.roles.indexOf('supplier') >= 0 && party.name) {
                let supplier_country = 'UY';
                entities.push({
                    id: generateEntityID(party.name.toString(), supplier_country, 'UY'),
                    name: party.name.toString(),
                    identifier: party.id,
                    country: supplier_country,
                    contactPoint: party.contactPoint,
                    source: source,
                    updated_date: getValidDate(release.date)
                })
            }
        } );
    }

    return entities;
}

/* * * * * * * * */
/*  Brasil OCDS  */
/* * * * * * * * */

function brasilOCDSContractsTransform(release) {
    let country = 'BR';
    let contracts = []
    if(!release.awards) return contracts;
    
    if(release.awards.length > 0) {
        release.awards.map( award => {
            let contract = {
                id: getContractID(country, release.ocid + '-' + award.id),
                country: country,
                title: (release.tender.description? release.tender.description : release.tender.title),
                description: release.tender.title,
                publish_date: getValidDate(release.date),
                award_date: getValidDate(award.date),
                buyer: {
                    id: generateEntityID(release.buyer.name.toString(), country, 'BR'),
                    name: release.buyer.name.toString(),
                    country: country
                },
                supplier: {},
                amount: parseFloat(award.value?.amount),
                currency: award.value?.currency,
                method: release.tender?.procurementMethod,
                method_details: release.tender?.procurementMethodDetails,
                source: 'brasil_ocds'
            }

            if(award.suppliers?.length > 0 && award.suppliers[0].name) {
                let supplier_country = getBrasilCountry(release, 'supplier', award.suppliers[0].name);
                contract.supplier = {
                    id: generateEntityID(award.suppliers[0].name.toString(), supplier_country, country),
                    name: award.suppliers[0].name.toString(),
                    country: supplier_country
                }
            }

            contracts.push(contract);
        } );
    }

    return contracts;
}

function getBrasilCountry(release, role, name='') {
    let country = 'BR';
    if(release.parties?.length > 0) {
        let found = false;
        release.parties.map(party => {
            if(!found && party.roles.indexOf(role) >= 0) {
                if(party.address?.countryName) {
                    country = getBrasilCountryCode(party.address?.countryName);
                }
                else { 
                    country = 'BR';
                }
                found = true;
                if(name && name != party.name) {
                    country = '';
                    found = false;
                }
            }
        })
    }

    return country;
}

function getBrasilCountryCode(name) {
    switch(name) {
        case 'BRA':
        default:
            return 'BR';
    }
}

function brasilOCDSBuyersTransform(obj) {
    let release = obj;
    let country = 'BR';
    let entities = [];
    
    if(release.parties) {
        let buyers = getOCDSPartiesByRole(release.parties, 'buyer');
        if(buyers.length > 0) {
            buyers.map( buyer => {
                let buyerObj = {
                    id: generateEntityID(buyer.name.toString(), country, 'BR'),
                    name: buyer.name.toString(),
                    other_names: [],
                    identifier: buyer.id,
                    address: {
                        locality: buyer.address?.locality,
                        region: buyer.address?.region,
                        country: (buyer.address?.countryName)? getBrasilCountryCode(buyer.address.countryName) : country
                    },
                    country: country,
                    source: 'brasil_ocds',
                    updated_date: getValidDate(release.date)
                }
                
                if(buyer.identifier?.legalName && buyer.identifier.legalName != buyer.name) 
                    buyerObj.other_names.push(buyer.identifier.legalName.toString());

                if(buyer.additionalIdentifiers?.length > 0) {
                    buyer.additionalIdentifiers.map( item => {
                        if(item.legalName) buyerObj.other_names.push(item.legalName.toString());
                    } );
                }

                if(buyer.details?.classifications?.length > 0) {
                    let type = [];
                    buyer.details.classifications.map( item => {
                        if(item.description != '') type.push(item.description.toString());
                    } );
                    if(type.length > 0) buyerObj.type = type.join(', ');
                }
                
                entities.push(buyerObj);
            } );
        }
        else if(release.buyer) {
            entities.push( {
                id: generateEntityID(release.buyer.name.toString(), country, 'BR'),
                name: release.buyer.name.toString(),
                identifier: release.buyer.id,
                address: {
                    country: country
                },
                country: country,
                source: 'brasil_ocds',
                updated_date: getValidDate(release.date)
            } );
        }
    }
   
    return entities;
}

function brasilOCDSSuppliersTransform(obj) {
    let release = obj;
    let entities = [];
    
    if(release.parties) {
        release.parties.map( party => {
            if(party.roles.indexOf('supplier') >= 0 && party.name) {
                let supplier_country = getBrasilCountry(release, 'supplier', party.name);
                let supplierObj = {
                    id: generateEntityID(party.name.toString(), supplier_country, 'BR'),
                    name: party.name.toString(),
                    identifier: party.id,
                    country: supplier_country,
                    source: 'brasil_ocds',
                    updated_date: getValidDate(release.date)
                }

                if(party.identifier?.legalName && party.identifier.legalName != party.name) {
                    supplierObj.other_names = [];
                    supplierObj.other_names.push(party.identifier.legalName.toString());
                }

                entities.push(supplierObj);
            }
        } );
    }

    return entities;
}


/* * * * * */
/*  CEMEFI */
/* * * * * */

function cemefiOportunidadesTransform(obj) {
    let lines = [];
    
    if(obj.hasOwnProperty('FechaInsercion')) obj['FechaInsercion'] = fixCemefiDate(obj['FechaInsercion']);
    if(obj.hasOwnProperty('FechaModificacion')) obj['FechaModificacion'] = fixCemefiDate(obj['FechaModificacion']);
    if(obj.hasOwnProperty('FechaReactivacion')) obj['FechaReactivacion'] = fixCemefiDate(obj['FechaReactivacion']);
    if(obj.hasOwnProperty('FechaLimiteInscripcion')) obj['FechaLimiteInscripcion'] = fixCemefiDate(obj['FechaLimiteInscripcion']);
    if(obj.hasOwnProperty('FechaFinActividad')) obj['FechaFinActividad'] = fixCemefiDate(obj['FechaFinActividad']);
    if(obj.hasOwnProperty('FechaBaja')) obj['FechaBaja'] = fixCemefiDate(obj['FechaBaja']);
    
    if(obj.hasOwnProperty('NumeroVacantes')) obj['NumeroVacantes'] = parseFloat(obj['NumeroVacantes']);
    if(obj.hasOwnProperty('NumVisitas')) obj['NumVisitas'] = parseFloat(obj['NumVisitas']);
    if(obj.hasOwnProperty('NumInscritos')) obj['NumInscritos'] = parseFloat(obj['NumInscritos']);
    if(obj.hasOwnProperty('NumeroMaximoIntereses')) obj['NumeroMaximoIntereses'] = parseFloat(obj['NumeroMaximoIntereses']);

    lines.push(obj);

    return lines;
}

function cemefiUsuariosTransform(obj) {
    let lines = [];
    
    if(obj.hasOwnProperty('FechaRegistro')) obj['FechaRegistro'] = fixCemefiDate(obj['FechaRegistro']);
    if(obj.hasOwnProperty('FechaUltActualizacionPerfil')) obj['FechaUltActualizacionPerfil'] = fixCemefiDate(obj['FechaUltActualizacionPerfil']);
    if(obj.hasOwnProperty('FechaUltimoAcceso')) obj['FechaUltimoAcceso'] = fixCemefiDate(obj['FechaUltimoAcceso']);
    if(obj.hasOwnProperty('FechaAportacionUltima')) obj['FechaAportacionUltima'] = fixCemefiDate(obj['FechaAportacionUltima']);
    
    if(obj.hasOwnProperty('NumeroAportaciones')) obj['NumeroAportaciones'] = parseFloat(obj['NumeroAportaciones']);


    lines.push(obj);

    return lines;
}

function cemefiInscripcionesTransform(obj) {
    let lines = [];
    
    if(obj.hasOwnProperty('FechaInscripcion')) obj['FechaInscripcion'] = fixCemefiDate(obj['FechaInscripcion']);
    if(obj.hasOwnProperty('FechaAltaOportunidad')) obj['FechaAltaOportunidad'] = fixCemefiDate(obj['FechaAltaOportunidad']);
    if(obj.hasOwnProperty('FechaRegistroUsuario')) obj['FechaRegistroUsuario'] = fixCemefiDate(obj['FechaRegistroUsuario']);
    if(obj.hasOwnProperty('UltimoAccesoUsuario')) obj['UltimoAccesoUsuario'] = fixCemefiDate(obj['UltimoAccesoUsuario']);
    
    if(obj.hasOwnProperty('PuntuacionTest')) obj['PuntuacionTest'] = parseFloat(obj['PuntuacionTest']);


    lines.push(obj);

    return lines;
}

function fixCemefiDate(str) {
    if(str == "NULL") return null;
    return str.replace(' ', 'T') + 'Z';
}


/*  HELPERS  */
function getContractID(country, id_str) {
    let id = transliterate(id_str);
    if(!id.match(country + '_')) id = country + '_' + id;
    id = id.replace(/[/:?&=#@+%;!]/g, '-');
    return id;
}

function getOCDSPartiesByRole(list, role) {
    let parties = [];

    if(list.length > 0) {
        list.map( item => {
            if(item.roles.indexOf(role) >= 0) parties.push(item);
        } );
    }

    return parties;
}

function parseValueString(str) {
    const trimmed = str.trim();
    
    // Check if it's an integer (positive or negative, no decimal point)
    if (/^-?\d+$/.test(trimmed)) {
        return parseInt(trimmed, 10);
    }
    
    // Check if it's a float (positive or negative, with decimal point)
    if (/^-?\d+\.\d+$/.test(trimmed)) {
        return parseFloat(trimmed);
    }
    
    // Return as string if it doesn't match number patterns
    return str;
}

function generateEntityID(str, entity_country, contract_country) {
    if(str.match(/\(\w*\)$/)) str = str.replace(/\(\w*\)$/, '');
    str = str.replace(/\./g, ' ').trim();
    if(str.length > 256) str = str.substring(0, 256);
    str = slugify(str + ' ' + (entity_country ? entity_country : contract_country));
    return str.replace(/-{2,}/g, '-');
}

function getValidDate(str) {
    if(!str) return null;
    if(str.match(/^\d{4}-\d{2}-\d{2}/)) return new Date(str).toISOString();
    return null;
}

const isISOString = (val) => {
    // Create a Date object from the input string
    const d = new Date(val);
    // Check if the date is valid (not NaN)
    return !Number.isNaN(d.valueOf());
};
