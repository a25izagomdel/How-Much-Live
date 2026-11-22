// Proves de la capa de dades (RAD-2/RAD-3/RAD-5).
// Per defecte només s'executen les proves unitàries, sense BD ni stack.
// Amb DADES_INTEGRATION=1 s'afegeixen les proves REST contra l'API configurada.
const assert = require('node:assert/strict');
const { stringify } = require('csv-stringify/sync');

const { validarPregunta, normalitzarPregunta, CrearPreguntaDTO } = require('../src/dtos/pregunta.dto.js');
const { aBigInt } = require('../src/utils/bigint.js');
const { statusPerError } = require('../src/utils/http-error.js');
const sequelize = require('../src/config/sequelize.js');
const PreguntaModel = require('../src/models/pregunta.model.js');
const CategoriaModel = require('../src/models/category.model.js');
const PartidaService = require('../src/services/partida.service.js');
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

        async function pujar(ruta, nom, contingut, tipus) {
            const cos = new FormData();
            cos.append('fitxer', new Blob([contingut], { type: tipus }), nom);
            const res = await fetch(`${API}${ruta}`, { method: 'POST', body: cos });
            return { status: res.status, body: await res.json() };
        }

        await prova('REST: importació JSON documentada amb categoria nova', async () => {
            const res = await pujar('/api/preguntas/importar', 'preguntes.json', JSON.stringify({
                categories: [{ nom_categoria: `Prova ${sufix}` }],
                preguntes: [
                    { enunciat: `Prova JSON ${sufix}`, resposta_correcta: 7, minimo: 1, maximo: 10, id_categoria: 8 },
                    { enunciat: `Invalida ${sufix}`, resposta_correcta: 'abc', id_categoria: 8 }
                ]
            }), 'application/json');
            assert.equal(res.status, 200, JSON.stringify(res.body));
            assert.equal(res.body.importades, 1);
            assert.equal(res.body.descartades.length, 1);
            assert.equal(res.body.categoriesCreades.length, 1);
        });

        await prova('REST: importació CSV i exportacions', async () => {
            const csv = `enunciat,resposta_correcta,minimo,maximo,id_categoria\nProva CSV ${sufix},42,1,100,8\n`;
            const res = await pujar('/api/preguntas/importar-csv', 'preguntes.csv', csv, 'text/csv');
            assert.equal(res.status, 200, JSON.stringify(res.body));
            assert.equal(res.body.importades, 1);

            const exportacio = await fetch(`${API}/api/preguntas/exportar`);
            assert.equal(exportacio.status, 200);
            const dades = await exportacio.json();
            assert.ok(Array.isArray(dades.categories) && Array.isArray(dades.preguntes));

            const csvBanc = await fetch(`${API}/api/preguntas/exportar-csv`);
            assert.equal(csvBanc.status, 200);
            assert.match(await csvBanc.text(), /imagen_keyword/);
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
