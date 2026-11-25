const { test } = require("node:test");
const assert = require("node:assert/strict");
const { ambServidor } = require("./helpers.js");

const TOTES = [
    { name: "IDEA_PARTIDA" },
    { name: "IDEA_JUGADOR" },
    { name: "IDEA_TABLERO" },
    { name: "IDEA_CASILLA" },
    { name: "IDEA_TURNO" },
    { name: "IDEA_PREGUNTA" },
    { name: "IDEA_RESPUESTA" }
];

function consultaQueRegistra(filesPerSql, registre) {
    return async (sql, params) => {
        registre.push({ sql, params });
        if (String(sql).includes("information_schema")) {
            return filesPerSql();
        }
        return [{ ok: 1 }];
    };
}

test("health/db: SELECT 1 + 7 taules IDEA_* presents respon 200", async () => {
    const registre = [];
    await ambServidor({
        consultaDb: consultaQueRegistra(() => TOTES, registre)
    }, async (port) => {
        const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/health/db`);
        assert.equal(resposta.status, 200);
        assert.deepEqual(await resposta.json(), { ok: true });
    });
    assert.equal(registre.length, 2);
    assert.match(registre[1].sql, /information_schema/);
    assert.deepEqual(registre[1].params, [
        "HowMuch", "IDEA_PARTIDA", "IDEA_JUGADOR", "IDEA_TABLERO", "IDEA_CASILLA",
        "IDEA_TURNO", "IDEA_PREGUNTA", "IDEA_RESPUESTA"
    ]);
});

test("health/db: si falta una taula respon 503 sense filtrar SQL", async () => {
    const incomplet = TOTES.filter((fila) => fila.name !== "IDEA_CASILLA");
    await ambServidor({
        consultaDb: consultaQueRegistra(() => incomplet, [])
    }, async (port) => {
        const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/health/db`);
        assert.equal(resposta.status, 503);
        assert.deepEqual(await resposta.json(), {
            error: "La base de dades no està disponible"
        });
    });
});

test("health/db: si falla SELECT 1 respon 503 amb missatge segur", async () => {
    const consultaKo = async (sql) => {
        if (String(sql).includes("information_schema")) return TOTES;
        throw new Error("SELECT * FROM secret WHERE password='fuga'");
    };
    await ambServidor({ consultaDb: consultaKo }, async (port) => {
        const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/health/db`);
        assert.equal(resposta.status, 503);
        const cos = await resposta.text();
        assert.equal(cos.includes("secret"), false);
        assert.equal(cos.includes("password"), false);
    });
});

test("health/db: respecta DB_NAME de l'entorn", async () => {
    const registre = [];
    const valorAnterior = process.env.DB_NAME;
    process.env.DB_NAME = "HowMuchTest";
    try {
        await ambServidor({
            consultaDb: consultaQueRegistra(() => TOTES, registre)
        }, async (port) => {
            const resposta = await fetch(`http://127.0.0.1:${port}/idea-party/api/health/db`);
            assert.equal(resposta.status, 200);
        });
    } finally {
        if (valorAnterior === undefined) delete process.env.DB_NAME;
        else process.env.DB_NAME = valorAnterior;
    }
    assert.equal(registre[1].params[0], "HowMuchTest");
});
