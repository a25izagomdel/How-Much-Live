// Proves de la capa de dades (RAD-2/RAD-3/RAD-5).
// Per defecte només s'executen les proves unitàries, sense BD ni stack.
// Amb DADES_INTEGRATION=1 s'afegeixen les proves REST contra l'API configurada.
const assert = require('node:assert/strict');
const { stringify } = require('csv-stringify/sync');

const {
    validarPregunta, normalitzarPregunta, CrearPreguntaDTO,
    PreguntaResponseDTO, PreguntaPublicDTO
} = require('../src/dtos/pregunta.dto.js');
const {
    CrearRespostaDTO, ActualitzarRespostaDTO, RespostaResponseDTO, valorEstimatPublic
} = require('../src/dtos/resposta.dto.js');
const { calcularPunts, distanciaBigInt } = require('../src/utils/puntuacio.js');
const { aBigInt } = require('../src/utils/bigint.js');
const { statusPerError } = require('../src/utils/http-error.js');
const sequelize = require('../src/config/sequelize.js');
const PreguntaModel = require('../src/models/pregunta.model.js');
const CategoriaModel = require('../src/models/category.model.js');
const PartidaService = require('../src/services/partida.service.js');
const PartidaRepository = require('../src/repositories/partida.repository.js');
const { crearSala, sincronitzarCodiSala } = require('../src/routes.js');
const preguntaService = require('../src/services/pregunta.service.js');

const resultats = [];
async function prova(nom, fn) {
    try {
        await fn();
        resultats.push({ nom, ok: true });
        console.log(`PASS ${nom}`);
    } catch (error) {
        resultats.push({ nom, ok: false, error });
        console.error(`FAIL ${nom}: ${error.message}`);
    }
}

// Doble de la capa de dades per provar la reserva del codi de sala sense BD.
function serveiCodiFals({
    codis = ['AAAA'],
    enIdea = () => false,
    enPropi = () => null,
    errorInsert = null,
    errorAlliberament = false
} = {}) {
    const crides = [];
    const esdeveniments = [];
    const conn = {
        async beginTransaction() { esdeveniments.push('begin'); },
        async commit() { esdeveniments.push('commit'); },
        async rollback() { esdeveniments.push('rollback'); },
        release() { esdeveniments.push('release'); }
    };
    let seguent = 0;

    const repository = {
        async reservarCodi(codi, connexio) {
            crides.push(['GET_LOCK', codi, connexio === conn]);
            return true;
        },
        async findByCodiPartida(codi, connexio) {
            crides.push(['OWN', codi, connexio === conn]);
            return enPropi(codi) ? { codi_partida: codi } : null;
        },
        async codiEnUsAltreServei(codi, connexio) {
            crides.push(['IDEA_PARTIDA', codi, connexio === conn]);
            return enIdea(codi);
        },
        async create(dades, connexio) {
            crides.push(['INSERT', dades.codi_partida, connexio === conn]);
            if (errorInsert) throw errorInsert;
            return { id_partida: 7, estat: dades.estat, ...dades };
        },
        async alliberarCodi(codi, connexio) {
            crides.push(['RELEASE', codi, connexio === conn]);
            if (errorAlliberament) throw new Error('fallada en alliberar');
        }
    };
    const rondaRepository = {
        async findPreguntaIds() { return [11, 12]; },
        async create(dades) { return { id_ronda: dades.nombre_ronda, ...dades }; }
    };
    const participantRepository = {
        async create(dades) {
            return { id_participant: 42, rejoin_token: 'token-private', ...dades };
        }
    };

    const servei = new PartidaService({
        repository,
        rondaRepository,
        participantRepository,
        obtenirConnexio: async () => conn,
        alliberarConnexio: () => conn.release(),
        generarCodi: () => codis[seguent++]
    });
    return { servei, crides, esdeveniments, conn };
}

async function main() {
    await prova('validarPregunta accepta el format documentat', () => {
        const { valid, errors } = validarPregunta({
            enunciat: 'Quants quilòmetres mesura l\'equador?',
            resposta_correcta: 40075,
            unitat: 'km',
            minimo: 35000,
            maximo: 45000,
            id_categoria: 3
        });
        assert.deepEqual(errors, []);
        assert.equal(valid, true);
    });

    await prova('validarPregunta rebutja dades invàlides', () => {
        const casos = [
            { enunciat: '   ', resposta_correcta: 1, id_categoria: 1 },
            { enunciat: 'Prova', resposta_correcta: 'molts', id_categoria: 1 },
            { enunciat: 'Prova', resposta_correcta: 5, minimo: 10, maximo: 20, id_categoria: 1 },
            { enunciat: 'Prova', resposta_correcta: 50, minimo: 10, maximo: 20, id_categoria: 1 },
            { enunciat: 'Prova', resposta_correcta: 5, id_categoria: 0 }
        ];
        casos.forEach((cas) => assert.equal(validarPregunta(cas).valid, false));
    });

    await prova('BIGINT fora de l\'abast de Number es conserva com a cadena', () => {
        const gran = '11000000000000000';
        const { valid, errors } = validarPregunta({
            enunciat: 'Nombre molt gran',
            resposta_correcta: gran,
            minimo: '8000000000000000',
            maximo: gran,
            id_categoria: 1
        });
        assert.deepEqual(errors, []);
        assert.equal(valid, true);
        assert.equal(normalitzarPregunta({
            enunciat: 'Nombre molt gran', resposta_correcta: gran, id_categoria: 1
        }).resposta_correcta, gran);
        assert.equal(String(aBigInt(gran)), gran);
        assert.equal(aBigInt('9223372036854775808'), null);
    });

    await prova('PreguntaPublicDTO amaga la resposta correcta', () => {
        const pregunta = {
            id_pregunta: 1, enunciat: 'Prova', resposta_correcta: 40075,
            unitat: 'km', minimo: 1, maximo: 100, id_categoria: 3,
            categoria: { nom_categoria: 'Ciència' }
        };
        const publica = PreguntaPublicDTO(pregunta);
        assert.equal('resposta_correcta' in publica, false);
        assert.equal(publica.enunciat, 'Prova');
        assert.equal(publica.id_pregunta, 1);
        assert.equal(publica.nom_categoria, 'Ciència');
        assert.equal(PreguntaResponseDTO(pregunta).resposta_correcta, 40075);
    });

    await prova('resposta BIGINT: cadena decimal acceptada i número insegur rebutjat', () => {
        const gran = '11000000000000000';
        const valid = ActualitzarRespostaDTO.safeParse({ valor_estimat: gran });
        assert.equal(valid.success, true);
        assert.equal(valid.data.valor_estimat, gran);
        assert.equal(CrearRespostaDTO.safeParse({
            id_participant: 1, id_ronda: 1, valor_estimat: gran
        }).success, true);

        const invalids = [
            Number.MAX_SAFE_INTEGER + 1, 1.5, -1.5, '1.5', 'abc', '', null,
            Infinity, NaN, '9223372036854775808'
        ];
        invalids.forEach((valor) => {
            assert.equal(
                ActualitzarRespostaDTO.safeParse({ valor_estimat: valor }).success,
                false,
                `no hauria de passar: ${String(valor)}`
            );
        });

        assert.equal(valorEstimatPublic(gran), gran);
        assert.equal(valorEstimatPublic('40075'), 40075);
        assert.equal(valorEstimatPublic(40075), 40075);
        assert.equal(RespostaResponseDTO({
            id_resposta: 1, id_participant: 2, id_ronda: 3,
            valor_estimat: gran, posicio: 1, punts: 3
        }).valor_estimat, gran);
    });

    await prova('distància BIGINT exacta i puntuació amb empats', () => {
        const correcta = '11000000000000000';
        assert.equal(distanciaBigInt('11000000000000001', correcta), 1n);
        assert.equal(distanciaBigInt('10999999999999999', correcta), 1n);
        assert.equal(distanciaBigInt(correcta, correcta), 0n);
        assert.equal(valorEstimatPublic(distanciaBigInt('11000000000000001', correcta)), 1);

        const respostes = [
            { id_resposta: 1, valor_estimat: '11000000000000001' },
            { id_resposta: 2, valor_estimat: correcta },
            { id_resposta: 3, valor_estimat: '10999999999999999' }
        ];
        const calcul = calcularPunts(respostes, correcta);
        assert.deepEqual(calcul.map((r) => r.posicio), [2, 1, 2]);
        assert.deepEqual(calcul.map((r) => r.punts), [2, 5, 2]);
    });

    await prova('CrearPreguntaDTO aplica les invariants de rang', () => {
        const resultat = CrearPreguntaDTO.safeParse({
            enunciat: 'Prova', resposta_correcta: 1, minimo: 10, maximo: 5, id_categoria: 1
        });
        assert.equal(resultat.success, false);
    });

    await prova('statusPerError entén errors de Sequelize i de multer', () => {
        assert.equal(statusPerError({ name: 'SequelizeValidationError' }), 400);
        assert.equal(statusPerError({ name: 'SequelizeUniqueConstraintError' }), 409);
        assert.equal(statusPerError({ name: 'SequelizeForeignKeyConstraintError' }), 400);
        assert.equal(statusPerError({ name: 'SequelizeDatabaseError', parent: { code: 'ER_DUP_ENTRY' } }), 409);
        assert.equal(statusPerError({ code: 'LIMIT_FILE_SIZE' }), 400);
    });

    await prova('models Sequelize sobre les taules existents, sense sync()', () => {
        assert.equal(PreguntaModel.getTableName(), 'PREGUNTA');
        assert.equal(CategoriaModel.getTableName(), 'CATEGORIA');
        assert.equal(PreguntaModel.rawAttributes.resposta_correcta.type.key, 'BIGINT');
        assert.equal(PreguntaModel.rawAttributes.minimo.type.key, 'BIGINT');
        assert.equal(PreguntaModel.rawAttributes.maximo.type.key, 'BIGINT');
        ['imagen_url', 'imagen_keyword', 'imagen_alt'].forEach((camp) => {
            assert.ok(PreguntaModel.rawAttributes[camp], `falta ${camp}`);
        });
        assert.ok(CategoriaModel.associations.preguntes);
        assert.ok(PreguntaModel.associations.categoria);
        assert.equal(sequelize.getDialect(), 'mysql');
    });

    await prova('exportació CSV de partida amb el format documentat (sense BD)', async () => {
        const servei = new PartidaService();
        servei.getById = async () => ({ codi_partida: 'A7K2', estat: 'acabada' });
        servei.repository.obtenirDadesExportacio = async () => [{
            codi_partida: 'A7K2', nom_participant: 'Adrià', ronda: 1,
            pregunta: 'Equador?', resposta_correcta: 40075, valor_estimat: 39000,
            distancia: 1075, posicio: 1, punts: 3, total: 3
        }];
        servei.repository.obtenirClassificacioFinal = async () => [];

        const { contingut } = await servei.exportarCSV(1);
        const capcalera = 'codi_partida,nom_participant,ronda,pregunta,resposta_correcta,valor_estimat,distancia,posicio,punts,total';
        assert.ok(contingut.startsWith(capcalera), `capçalera incorrecta: ${contingut.split('\n')[0]}`);
        assert.match(contingut, /A7K2,Adrià,1,Equador\?,40075,39000,1075,1,3,3/);
    });

    await prova('reserva de codi: descarta IDEA_PARTIDA i retorna el codi definitiu', async () => {
        const { servei, crides, esdeveniments } = serveiCodiFals({
            codis: ['AAAA', 'BBBB'],
            enIdea: (codi) => codi === 'AAAA'
        });
        const partida = await servei.create({
            estat: 'esperant', codi_partida: 'AAAA', data_inici: '2026-11-26',
            id_categoria: 8, num_rondas: 1, num_participants: 5
        }, 'Host', { reservarCodi: true });

        assert.equal(partida.codi_partida, 'BBBB');
        assert.equal(partida.host.id_participant, 42);
        assert.deepEqual(crides.filter((c) => c[0] === 'GET_LOCK').map((c) => c[1]), ['AAAA', 'BBBB']);
        assert.deepEqual(crides.filter((c) => c[0] === 'RELEASE').map((c) => c[1]), ['AAAA', 'BBBB']);
        assert.deepEqual(crides.filter((c) => c[0] === 'INSERT').map((c) => c[1]), ['BBBB']);
        assert.ok(crides.every((c) => c[2] === true), 'tot ha d\'anar amb la mateixa connexió');
        assert.deepEqual(esdeveniments, ['begin', 'rollback', 'release', 'begin', 'commit', 'release']);
    });

    await prova('reserva de codi: rollback i alliberament si falla la inserció', async () => {
        const original = new Error('fallada simulada');
        const { servei, crides, esdeveniments } = serveiCodiFals({
            errorInsert: original,
            // Un error en RELEASE_LOCK no pot amagar l'error de la INSERT.
            errorAlliberament: true
        });
        await assert.rejects(() => servei.create({
            estat: 'esperant', codi_partida: 'AAAA', data_inici: '2026-11-26',
            id_categoria: 8, num_rondas: 1, num_participants: 5
        }, 'Host', { reservarCodi: true }), /fallada simulada/);

        assert.deepEqual(esdeveniments, ['begin', 'rollback', 'release']);
        assert.deepEqual(crides.filter((c) => c[0] === 'RELEASE').map((c) => c[1]), ['AAAA']);
    });

    await prova('reserva de codi: com a màxim 20 candidats i error 503', async () => {
        const { servei, crides, esdeveniments } = serveiCodiFals({
            codis: Array(20).fill('AAAA'),
            enIdea: () => true
        });
        await assert.rejects(() => servei.create({
            estat: 'esperant', codi_partida: 'AAAA', data_inici: '2026-11-26',
            id_categoria: 8, num_rondas: 1, num_participants: 5
        }, 'Host', { reservarCodi: true }), (error) =>
            error.status === 503 && /No s'ha pogut generar un codi de sala únic/.test(error.message));

        assert.equal(crides.filter((c) => c[0] === 'GET_LOCK').length, 20);
        assert.equal(crides.filter((c) => c[0] === 'RELEASE').length, 20);
        assert.equal(crides.filter((c) => c[0] === 'INSERT').length, 0);
        assert.deepEqual(esdeveniments, Array(20).fill(['begin', 'rollback', 'release']).flat());
    });

    await prova('codi explícit d\'administració: sense reserva ni regeneració', async () => {
        const { servei, crides } = serveiCodiFals();
        const partida = await servei.create({
            estat: 'esperant', codi_partida: 'A7K2', data_inici: '2026-11-26',
            id_categoria: 8, num_rondas: 1, num_participants: 5
        }, 'Host');

        assert.equal(partida.codi_partida, 'A7K2');
        assert.equal(crides.some((c) => ['GET_LOCK', 'RELEASE', 'IDEA_PARTIDA'].includes(c[0])), false);
        assert.deepEqual(crides.filter((c) => c[0] === 'INSERT').map((c) => c[1]), ['A7K2']);
    });

    await prova('repositori: SQL de lock compartit i taula IDEA_PARTIDA tolerant', async () => {
        const repositori = new PartidaRepository();
        const sqls = [];
        const conn = {
            async execute(sql, params) {
                sqls.push({ sql, params });
                if (sql.includes('GET_LOCK')) return [[{ obtingut: 1 }]];
                if (sql.includes('RELEASE_LOCK')) return [[{ alliberat: 1 }]];
                if (sql.includes('IDEA_PARTIDA')) return params[0] === 'A7K2' ? [[{ 1: 1 }]] : [[]];
                return [[]];
            }
        };

        assert.equal(await repositori.reservarCodi('A7K2', conn), true);
        assert.equal(await repositori.codiEnUsAltreServei('A7K2', conn), true);
        assert.equal(await repositori.codiEnUsAltreServei('ZZZZ', conn), false);
        await repositori.alliberarCodi('A7K2', conn);

        assert.match(sqls[0].sql, /GET_LOCK\(CONCAT\(DATABASE\(\), ':codi:', \?\), 2\)/);
        assert.deepEqual(sqls[0].params, ['A7K2']);
        assert.match(sqls[1].sql, /SELECT 1 FROM IDEA_PARTIDA WHERE codi_partida = \? LIMIT 1/);
        assert.match(sqls[3].sql, /RELEASE_LOCK\(CONCAT\(DATABASE\(\), ':codi:', \?\)\)/);
        assert.deepEqual(sqls[3].params, ['A7K2']);

        const error = Object.assign(new Error('taula inexistent'), { code: 'ER_NO_SUCH_TABLE' });
        const connAntic = { async execute() { throw error; } };
        assert.equal(await repositori.codiEnUsAltreServei('A7K2', connAntic), false);
    });

    await prova('reservarCodi normalitza GET_LOCK de MySQL 8 i MariaDB', async () => {
        const repositori = new PartidaRepository();
        const valors = [
            [1, true], ['1', true], [1n, true], [true, true],
            [0, false], ['0', false], [null, false], [undefined, false]
        ];

        for (const [valor, esperat] of valors) {
            const conn = {
                async execute() { return [[{ obtingut: valor }]]; }
            };
            assert.equal(
                await repositori.reservarCodi('A7K2', conn),
                esperat,
                `GET_LOCK amb ${String(valor)}`
            );
        }
    });

    await prova('reserva de codi amb GET_LOCK com a cadena: crea i allibera', async () => {
        const alliberaments = [];
        const conn = {
            async beginTransaction() {},
            async commit() {},
            async rollback() {},
            release() {},
            async execute(sql, params = []) {
                if (sql.includes('GET_LOCK')) return [[{ obtingut: '1' }]];
                if (sql.includes('RELEASE_LOCK')) {
                    alliberaments.push(params[0]);
                    return [[{ alliberat: 1 }]];
                }
                if (sql.includes('FROM IDEA_PARTIDA')) return [[]];
                if (sql.includes('WHERE id_partida = ?')) {
                    return [[{
                        id_partida: 7, estat: 'esperant', codi_partida: 'A7K2',
                        id_categoria: 8, num_rondas: 1, num_participants: 5
                    }]];
                }
                if (sql.includes('INSERT INTO')) return [{ insertId: 7, affectedRows: 1 }];
                return [[]];
            }
        };
        const servei = new PartidaService({
            repository: new PartidaRepository(),
            rondaRepository: {
                async findPreguntaIds() { return [11]; },
                async create(dades) { return { id_ronda: 1, ...dades }; }
            },
            participantRepository: {
                async create(dades) {
                    return { id_participant: 42, rejoin_token: 'privat', ...dades };
                }
            },
            obtenirConnexio: async () => conn,
            alliberarConnexio: () => {},
            generarCodi: () => 'A7K2'
        });

        const partida = await servei.create({
            estat: 'esperant', codi_partida: 'A7K2', data_inici: '2026-11-27',
            id_categoria: 8, num_rondas: 1, num_participants: 5
        }, 'Host', { reservarCodi: true });

        assert.equal(partida.codi_partida, 'A7K2');
        assert.equal(partida.host.id_participant, 42);
        assert.deepEqual(alliberaments, ['A7K2']);
    });

    await prova('la clau del Map segueix el codi final de la sala', async () => {
        const rooms = new Map();
        const sala = crearSala(rooms);
        const codiInicial = sala.codi_partida;
        assert.match(codiInicial, /^[0-9A-Z]{4}$/);

        const codiFinal = codiInicial === 'ZZZZ' ? 'YYYY' : 'ZZZZ';
        sala.codi_partida = codiFinal;
        sincronitzarCodiSala(rooms, sala, codiInicial);

        assert.equal(rooms.has(codiInicial), false);
        assert.equal(rooms.get(codiFinal), sala);
    });

    await prova('exportació del banc amb columnes JSON/CSV (sense BD)', async () => {
        const repoPreguntes = require('../src/repositories/pregunta.repository.js');
        const repoCategories = require('../src/repositories/category.repository.js');
        const originalPreguntes = repoPreguntes.findAll;
        const originalCategories = repoCategories.findAll;
        repoPreguntes.findAll = async () => [{
            id_pregunta: 1, enunciat: 'Prova', resposta_correcta: '11000000000000000',
            unitat: null, minimo: null, maximo: null, id_categoria: 1,
            imagen_url: null, imagen_keyword: 'prova', imagen_alt: null, categoria: { nom_categoria: 'Ciència' }
        }];
        repoCategories.findAll = async () => [{ id_categoria: 1, nom_categoria: 'Ciència' }];
        try {
            const json = await preguntaService.exportarJSON();
            assert.equal(json.preguntes[0].resposta_correcta, '11000000000000000');
            assert.equal(json.preguntes[0].imagen_keyword, 'prova');
            const { contingut } = await preguntaService.exportarCSV();
            assert.match(contingut.split('\n')[0], /imagen_keyword/);
        } finally {
            repoPreguntes.findAll = originalPreguntes;
            repoCategories.findAll = originalCategories;
        }
    });

    await prova('la importació esborra el temporal fins i tot si falla la BD', async () => {
        const fsSync = require('node:fs');
        const os = require('node:os');
        const path = require('node:path');
        const repoCategories = require('../src/repositories/category.repository.js');
        const original = repoCategories.findAll;
        const fitxer = path.join(os.tmpdir(), 'howmuch-import-test.json');
        fsSync.writeFileSync(fitxer, '{}');

        const transaccioOriginal = sequelize.transaction;
        repoCategories.findAll = async () => { throw new Error('fall de BD simulat'); };
        sequelize.transaction = async (callback) => callback({ LOCK: { UPDATE: 'UPDATE' } });
        try {
            await assert.rejects(
                () => preguntaService._importar({ categories: [], preguntes: [], rutaFitxer: fitxer, format: 'json' }),
                /fall de BD simulat/
            );
            assert.equal(fsSync.existsSync(fitxer), false);
        } finally {
            repoCategories.findAll = original;
            sequelize.transaction = transaccioOriginal;
        }
    });

    if (process.env.DADES_INTEGRATION === '1') {
        const API = process.env.API_BASE_TEST || 'http://localhost:8080';
        const sufix = Date.now().toString(36);
        const ADMIN_HEADERS = {
            'x-admin-token': process.env.ADMIN_TOKEN || 'dev-admin-token'
        };

        async function pujar(ruta, nom, contingut, tipus) {
            const cos = new FormData();
            cos.append('fitxer', new Blob([contingut], { type: tipus }), nom);
            const res = await fetch(`${API}${ruta}`, {
                method: 'POST', headers: ADMIN_HEADERS, body: cos
            });
            return { status: res.status, body: await res.json() };
        }

        await prova('REST: GET públic sense resposta i escriptures amb token', async () => {
            const llista = await fetch(`${API}/api/preguntas`);
            assert.equal(llista.status, 200);
            const preguntes = await llista.json();
            assert.ok(Array.isArray(preguntes) && preguntes.length > 0);
            const id = preguntes[0].id_pregunta;

            for (const ruta of ['/api/preguntas', '/api/preguntes']) {
                const res = await fetch(`${API}${ruta}`);
                assert.equal(res.status, 200, ruta);
                const dades = await res.json();
                assert.ok(Array.isArray(dades) && dades.length > 0, ruta);
                assert.ok(
                    dades.every((p) => !('resposta_correcta' in p) && !('answer' in p)),
                    `${ruta} exposa la resposta correcta`
                );

                const detall = await fetch(`${API}${ruta}/${id}`);
                assert.equal(detall.status, 200, `${ruta}/${id}`);
                const pregunta = await detall.json();
                assert.equal(pregunta.resposta_correcta, undefined, ruta);
                assert.equal(pregunta.answer, undefined, ruta);
            }

            const exportar = await fetch(`${API}/api/preguntas/exportar`);
            assert.equal(exportar.status, 403);
            const crear = await fetch(`${API}/api/preguntas`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    enunciat: 'Prova sense token', resposta_correcta: 1, id_categoria: 8
                })
            });
            assert.equal(crear.status, 403);
        });

        await prova('REST: importació JSON documentada amb categoria nova', async () => {
            const res = await pujar('/api/preguntas/importar', 'preguntes.json', JSON.stringify({
                categories: [{ nom_categoria: `Prova ${sufix}` }],
                preguntes: [
                    // Categoria pròpia, no la comodí 8: així cap pregunta de
                    // prova pot sortir en una partida real si la neteja falla.
                    { enunciat: `Prova JSON ${sufix}`, resposta_correcta: 7, minimo: 1, maximo: 10, id_categoria: `Prova ${sufix}` },
                    { enunciat: `Invalida ${sufix}`, resposta_correcta: 'abc', id_categoria: `Prova ${sufix}` }
                ]
            }), 'application/json');
            assert.equal(res.status, 200, JSON.stringify(res.body));
            assert.equal(res.body.importades, 1);
            assert.equal(res.body.descartades.length, 1);
            assert.equal(res.body.categoriesCreades.length, 1);
        });

        await prova('REST: importació CSV i exportacions', async () => {
            const csv = `enunciat,resposta_correcta,minimo,maximo,id_categoria\nProva CSV ${sufix},42,1,100,Prova ${sufix}\n`;
            const res = await pujar('/api/preguntas/importar-csv', 'preguntes.csv', csv, 'text/csv');
            assert.equal(res.status, 200, JSON.stringify(res.body));
            assert.equal(res.body.importades, 1);

            const exportacio = await fetch(`${API}/api/preguntas/exportar`, {
                headers: ADMIN_HEADERS
            });
            assert.equal(exportacio.status, 200);
            const dades = await exportacio.json();
            assert.ok(Array.isArray(dades.categories) && Array.isArray(dades.preguntes));

            const csvBanc = await fetch(`${API}/api/preguntas/exportar-csv`, {
                headers: ADMIN_HEADERS
            });
            assert.equal(csvBanc.status, 200);
            assert.match(await csvBanc.text(), /imagen_keyword/);

            // Neteja d'aquesta execució: `dades` ja conté ids i enunciats.
            // Només es toquen les files del sufix d'aquesta prova; la categoria
            // s'esborra després de les preguntes per respectar la FK RESTRICT.
            const esProva = (enunciat) =>
                [`Prova JSON ${sufix}`, `Prova CSV ${sufix}`].includes(enunciat);
            for (const pregunta of dades.preguntes.filter((p) => esProva(p.enunciat))) {
                const esborrat = await fetch(`${API}/api/preguntas/${pregunta.id_pregunta}`, {
                    method: 'DELETE', headers: ADMIN_HEADERS
                });
                assert.ok(esborrat.ok || esborrat.status === 404,
                    `No s'ha pogut esborrar la pregunta ${pregunta.id_pregunta}: ${esborrat.status}`);
            }
            const idCategoriaProva = dades.categories.find(
                (c) => c.nom_categoria === `Prova ${sufix}`
            )?.id_categoria;
            if (idCategoriaProva !== undefined) {
                const esborrat = await fetch(`${API}/api/categories/${idCategoriaProva}`, {
                    method: 'DELETE'
                });
                assert.ok(esborrat.ok || esborrat.status === 404,
                    `No s'ha pogut esborrar la categoria ${idCategoriaProva}: ${esborrat.status}`);
            }
        });

        await prova('REST: classificació SQL i export d\'una partida no acabada', async () => {
            const sala = await fetch(`${API}/api/rooms`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ nom: `Host ${sufix}`, id_categoria: 8, num_rondas: 1, num_participants: 5 })
            });
            assert.equal(sala.status, 201);
            const { partida } = await sala.json();

            const classificacio = await fetch(`${API}/api/partidas/${partida.id_partida}/classificacio`);
            assert.equal(classificacio.status, 200);
            assert.ok(Array.isArray((await classificacio.json()).classificacio));

            const exportacio = await fetch(`${API}/api/partidas/${partida.id_partida}/export`);
            assert.equal(exportacio.status, 400);
        });
    }

    const fallades = resultats.filter((r) => !r.ok);
    console.log(`\n${resultats.length - fallades.length}/${resultats.length} proves OK`);
    if (fallades.length) process.exitCode = 1;
}

main().catch((error) => {
    console.error('ERROR FATAL', error);
    process.exitCode = 1;
});
