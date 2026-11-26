const fs = require('node:fs');

// El cliente solo conoce el nombre lógico; el contenedor y el host los decide el servidor.
const MAPA_POR_DEFECTO = {
    game: { container: 'game_service', host: 'local' },
    'idea-party': { container: 'idea-party-service', host: 'local' },
    frontend: { container: 'vue_frontend', host: 'local' },
    xampp: { container: 'xampp_container2', host: 'local' },
    manager: { container: 'service_manager', host: 'local' }
};

const NOMBRE_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const CONTENEDOR_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,127}$/;

function gestorPorDefecto() {
    return Object.fromEntries(
        Object.entries(MAPA_POR_DEFECTO).map(([nombre, entrada]) => [
            nombre,
            { container: entrada.container, host: 'local' }
        ])
    );
}

function normalizarEntrada(valor) {
    if (typeof valor === 'string') {
        return { container: valor, host: 'local' };
    }
    if (!valor || typeof valor !== 'object') return null;

    return {
        container: valor.container,
        host: valor.host ?? 'local'
    };
}

function configuracion() {
    const json = process.env.MANAGED_SERVICES_JSON;
    const fichero = process.env.MANAGED_SERVICES_FILE;

    if (json) {
        try {
            return JSON.parse(json);
        } catch {
            console.error('MANAGED_SERVICES_JSON no es JSON válido; se usa el mapa por defecto');
            return gestorPorDefecto();
        }
    }

    if (fichero) {
        try {
            return JSON.parse(fs.readFileSync(fichero, 'utf8'));
        } catch {
            console.error('MANAGED_SERVICES_FILE no se pudo leer; se usa el mapa por defecto');
            return gestorPorDefecto();
        }
    }

    return gestorPorDefecto();
}

// Solo se aceptan contenedores locales. Cualquier host remoto (por ejemplo ssh://)
// se descarta: el gestor nunca abre una conexión fuera del daemon local de Docker.
function entradasValidas() {
    const bruto = configuracion();
    if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
        return gestorPorDefecto();
    }

    const resultado = {};
    for (const [nombre, valor] of Object.entries(bruto)) {
        const entrada = normalizarEntrada(valor);
        if (!NOMBRE_RE.test(nombre) || !entrada) continue;
        if (typeof entrada.container !== 'string' || !CONTENEDOR_RE.test(entrada.container)) continue;
        if (String(entrada.host) !== 'local') continue;
        resultado[nombre] = { container: entrada.container, host: 'local' };
    }
    return resultado;
}

function resolve(name) {
    if (typeof name !== 'string') return null;
    return entradasValidas()[name] || null;
}

function list() {
    const entradas = entradasValidas();
    return Object.entries(entradas).map(([name, entrada]) => ({
        name,
        container: entrada.container,
        host: 'local'
    }));
}

module.exports = {
    resolve,
    list
};
