const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");

const MODUL = require.resolve("../src/register.js");
const CLAUS = [
    "SERVICE_MANAGER_URL",
    "SERVICE_MANAGER_PASSWORD",
    "SERVICE_NAME",
    "SERVICE_URL",
    "SERVICE_HEALTH",
    "HEARTBEAT_MS",
    "REGISTER_TIMEOUT_MS"
];

function netejar() {
    for (const clau of CLAUS) {
        delete process.env[clau];
    }
    delete require.cache[MODUL];
}

after(netejar);

function carregarRegister() {
    delete require.cache[MODUL];
    return require(MODUL);
}

async function ambManager(fn) {
    const peticions = [];
    const manager = http.createServer((req, res) => {
        const trossos = [];
        req.on("data", (tros) => trossos.push(tros));
        req.on("end", () => {
            peticions.push({
                method: req.method,
                url: req.url,
                password: req.headers["x-manager-password"],
                body: trossos.length ? JSON.parse(Buffer.concat(trossos).toString()) : null
            });
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end("{}");
        });
    });

    await new Promise((resolve) => manager.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${manager.address().port}`;

    try {
        await fn(base, peticions);
    } finally {
        await new Promise((resolve) => manager.close(resolve));
    }
}

test("registre i baixa amb la capçalera privada i la URL DNS interna", async () => {
    await ambManager(async (base, peticions) => {
        process.env.SERVICE_MANAGER_URL = base;
        process.env.SERVICE_MANAGER_PASSWORD = "test-secret";
        process.env.SERVICE_NAME = "idea-party";
        process.env.SERVICE_URL = "http://idea-party-service:3100";
        process.env.SERVICE_HEALTH = "/health";
        process.env.HEARTBEAT_MS = "60000";
        process.env.REGISTER_TIMEOUT_MS = "1000";

        const register = carregarRegister();

        assert.equal(await register.registerService(), true);
        await register.deregisterService();
        register.stopHeartbeat();

        assert.equal(peticions.length, 2);

        assert.equal(peticions[0].method, "POST");
        assert.equal(peticions[0].url, "/services/register");
        assert.equal(peticions[0].password, "test-secret");
        assert.deepEqual(peticions[0].body, {
            name: "idea-party",
            url: "http://idea-party-service:3100",
            health: "/health"
        });

        assert.equal(peticions[1].method, "DELETE");
        assert.equal(peticions[1].url, "/services/idea-party");
        assert.equal(peticions[1].password, "test-secret");
    });
});

test("sense SERVICE_MANAGER_URL el registre queda desactivat sense obrir xarxa", async () => {
    netejar();
    const register = carregarRegister();
    assert.equal(await register.registerService(), false);
    register.stopHeartbeat();
});
