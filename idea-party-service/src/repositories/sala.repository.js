// Repositori IDEA PARTY: SQL parametritzat contra les quatre taules IDEA_* de
// Fase 2. Un únich pool (utils/pool.js) i una funció consulta injectable per a
// proves. Ordre de bloqueig fix: PARTIDA → TABLERO → CASILLA → JUGADOR.
const { consulta: consultaPool } = require("../utils/pool.js");

const COLUMNES_PARTIDA =
    "id_partida, codi_partida, estat, id_categoria, longitud_taulell, num_torns, data_inici";
const COLUMNES_JUGADOR =
    "id_jugador, codi_partida, nom, simbol, posicio, rejoin_token, role";

// GET_LOCK és LONGLONG a MySQL 8 ('1' amb bigNumberStrings) i LONG a MariaDB
// (1 numèric). Totes dues formes signifiquen lock obtingut; 0/NULL, no.
function esLockObtingut(valor) {
    return valor === 1 || valor === '1' || valor === true ||
        (typeof valor === 'bigint' && valor === 1n);
}

class SalaRepository {
    constructor({ consulta = consultaPool } = {}) {
        this.consulta = consulta;
    }

    // ---- IDEA_PARTIDA ----------------------------------------------------

    findPartida(codi_partida, conn = null) {
        return this.consulta(
            `SELECT ${COLUMNES_PARTIDA} FROM IDEA_PARTIDA WHERE codi_partida = ?`,
            [codi_partida],
            conn
        ).then((files) => files[0] || null);
    }

    bloquejarPartida(codi_partida, conn) {
        return this.consulta(
            `SELECT ${COLUMNES_PARTIDA} FROM IDEA_PARTIDA WHERE codi_partida = ? FOR UPDATE`,
            [codi_partida],
            conn
        ).then((files) => files[0] || null);
    }

    // Lock advisory compartit amb game-service: el nom inclou la BD i el codi,
    // i s'executa amb la connexió de la transacció que després insereix. Es
    // normalitza el valor perquè MySQL 8 el retorna com a '1' i MariaDB com a 1.
    reservarCodi(codi_partida, conn) {
        return this.consulta(
            "SELECT GET_LOCK(CONCAT(DATABASE(), ':codi:', ?), 2) AS obtingut",
            [codi_partida],
            conn
        ).then((files) => esLockObtingut(files[0]?.obtingut));
    }

    alliberarCodi(codi_partida, conn) {
        return this.consulta(
            "SELECT RELEASE_LOCK(CONCAT(DATABASE(), ':codi:', ?)) AS alliberat",
            [codi_partida],
            conn
        );
    }

    // Lectura a la taula de game-service amb la mateixa connexió. Un volum
    // antic sense la taula es tracta com a "codi lliure".
    async codiEnUsAltreServei(codi_partida, conn) {
        try {
            const files = await this.consulta(
                "SELECT 1 FROM PARTIDA WHERE codi_partida = ? LIMIT 1",
                [codi_partida],
                conn
            );
            return files.length > 0;
        } catch (error) {
            if (error?.code === "ER_NO_SUCH_TABLE") return false;
            throw error;
        }
    }

    insertPartida(dades, conn) {
        return this.consulta(
            `INSERT INTO IDEA_PARTIDA
             (codi_partida, estat, id_categoria, longitud_taulell, num_torns)
             VALUES (?, 'esperant', ?, ?, ?)`,
            [
                dades.codi_partida,
                dades.id_categoria ?? null,
                dades.longitud_taulell,
                dades.num_torns
            ],
            conn
        ).then((resultat) => resultat.insertId);
    }

    activarPartida(codi_partida, data_inici, conn) {
        return this.consulta(
            "UPDATE IDEA_PARTIDA SET estat = 'en curs', data_inici = ? WHERE codi_partida = ?",
            [data_inici, codi_partida],
            conn
        );
    }

    // ---- IDEA_TABLERO i IDEA_CASILLA -------------------------------------

    bloquejarTablero(codi_partida, conn) {
        return this.consulta(
            `SELECT t.id_tablero, t.longitud
             FROM IDEA_TABLERO t
             JOIN IDEA_PARTIDA p ON p.id_partida = t.id_partida
             WHERE p.codi_partida = ? FOR UPDATE`,
            [codi_partida],
            conn
        ).then((files) => files[0] || null);
    }

    findTablero(codi_partida, conn = null) {
        return this.consulta(
            `SELECT t.id_tablero, t.longitud
             FROM IDEA_TABLERO t
             JOIN IDEA_PARTIDA p ON p.id_partida = t.id_partida
             WHERE p.codi_partida = ?`,
            [codi_partida],
            conn
        ).then((files) => files[0] || null);
    }

    bloquejarCaselles(id_tablero, conn) {
        return this.consulta(
            `SELECT id_casilla, id_tablero, numero, tipus, codi_efecte
             FROM IDEA_CASILLA WHERE id_tablero = ? ORDER BY numero FOR UPDATE`,
            [id_tablero],
            conn
        );
    }

    findCaselles(id_tablero, conn = null) {
        return this.consulta(
            `SELECT id_casilla, id_tablero, numero, tipus, codi_efecte
             FROM IDEA_CASILLA WHERE id_tablero = ? ORDER BY numero`,
            [id_tablero],
            conn
        );
    }

    insertTablero(id_partida, longitud, conn) {
        return this.consulta(
            "INSERT INTO IDEA_TABLERO (id_partida, longitud) VALUES (?, ?)",
            [id_partida, longitud],
            conn
        ).then((resultat) => resultat.insertId);
    }

    // Insereix caselles ja calculades. Cada casella porta numero, tipus i
    // codi_efecte (null excepte les especials). El càlcul es fa al servei per
    // poder injectar randomInt i mantenir el repositori sense lògica de joc.
    // Accepta també (id_tablero, longitud, conn) per compatibilitat amb tests.
    async insertCaselles(id_tablero, casellesOlongitud, conn) {
        const llista = Array.isArray(casellesOlongitud)
            ? casellesOlongitud
            : Array.from({ length: casellesOlongitud }, (_, i) => {
                const numero = i + 1;
                let tipus = "normal";
                if (numero === 1) tipus = "inici";
                if (numero === casellesOlongitud) tipus = "final";
                return { numero, tipus, codi_efecte: null };
            });
        for (const casella of llista) {
            await this.consulta(
                `INSERT INTO IDEA_CASILLA (id_tablero, numero, tipus, codi_efecte)
                 VALUES (?, ?, ?, ?)`,
                [id_tablero, casella.numero, casella.tipus, casella.codi_efecte ?? null],
                conn
            );
        }
    }

    // ---- IDEA_JUGADOR -----------------------------------------------------

    findJugadorById(id_jugador, conn = null) {
        return this.consulta(
            `SELECT ${COLUMNES_JUGADOR} FROM IDEA_JUGADOR WHERE id_jugador = ?`,
            [id_jugador],
            conn
        ).then((files) => files[0] || null);
    }

    findJugadorByNom(codi_partida, nom, conn) {
        return this.consulta(
            `SELECT ${COLUMNES_JUGADOR} FROM IDEA_JUGADOR
             WHERE codi_partida = ? AND nom = ?`,
            [codi_partida, nom],
            conn
        ).then((files) => files[0] || null);
    }

    findJugadors(codi_partida, conn = null) {
        return this.consulta(
            `SELECT ${COLUMNES_JUGADOR} FROM IDEA_JUGADOR
             WHERE codi_partida = ? ORDER BY id_jugador`,
            [codi_partida],
            conn
        );
    }

    findHost(codi_partida, conn = null) {
        return this.consulta(
            `SELECT ${COLUMNES_JUGADOR} FROM IDEA_JUGADOR
             WHERE codi_partida = ? AND role = 'host' LIMIT 1`,
            [codi_partida],
            conn
        ).then((files) => files[0] || null);
    }

    comptarJugadors(codi_partida, conn = null) {
        return this.consulta(
            "SELECT COUNT(*) AS total FROM IDEA_JUGADOR WHERE codi_partida = ?",
            [codi_partida],
            conn
        ).then((files) => Number(files[0]?.total ?? 0));
    }

    bloquejarJugadors(codi_partida, conn) {
        return this.consulta(
            `SELECT ${COLUMNES_JUGADOR} FROM IDEA_JUGADOR
             WHERE codi_partida = ? ORDER BY id_jugador FOR UPDATE`,
            [codi_partida],
            conn
        );
    }

    insertJugador(dades, conn) {
        return this.consulta(
            `INSERT INTO IDEA_JUGADOR
             (codi_partida, nom, simbol, posicio, rejoin_token, role)
             VALUES (?, ?, NULL, 1, ?, ?)`,
            [dades.codi_partida, dades.nom, dades.token, dades.role],
            conn
        ).then((resultat) => resultat.insertId);
    }

    desarSimbol(id_jugador, simbol, conn) {
        return this.consulta(
            "UPDATE IDEA_JUGADOR SET simbol = ?, posicio = 1 WHERE id_jugador = ?",
            [simbol, id_jugador],
            conn
        );
    }

    transferirHost(codi_partida, id_nou_host, conn) {
        return this.consulta(
            `UPDATE IDEA_JUGADOR
             SET role = CASE WHEN id_jugador = ? THEN 'host' ELSE 'jugador' END
             WHERE codi_partida = ?`,
            [id_nou_host, codi_partida],
            conn
        );
    }
}

module.exports = SalaRepository;
