-- ============================================================
-- INIT DE PROVA DE LA BASE DE DADES HOWMUCH
-- ============================================================
-- Aquest fitxer crea:
--   1. La base de dades HowMuch
--   2. L'usuari node_user (node_pass) amb privilegis
--   3. L'esquema complet (13 taules: 6 del joc i 7 d'IDEA PARTY)
--   4. Dades de prova: categories i preguntes
--
-- NOTA: la imatge tomsik68/xampp no executa automàticament els
-- scripts de /docker-entrypoint-initdb.d. Per inicialitzar-la:
--
--   docker exec -i xampp_container2 /opt/lampp/bin/mysql -u root < database/init.sql
-- ============================================================

SET NAMES utf8mb4;

-- ============================================
-- BASE DE DADES
-- ============================================

CREATE DATABASE IF NOT EXISTS HowMuch
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE HowMuch;

-- ============================================
-- USUARI I PRIVILEGIS
-- ============================================

CREATE USER IF NOT EXISTS 'node_user'@'%' IDENTIFIED BY 'node_pass';
CREATE USER IF NOT EXISTS 'node_user'@'localhost' IDENTIFIED BY 'node_pass';

ALTER USER 'node_user'@'%' IDENTIFIED BY 'node_pass';
ALTER USER 'node_user'@'localhost' IDENTIFIED BY 'node_pass';

GRANT ALL PRIVILEGES ON HowMuch.* TO 'node_user'@'%';
GRANT ALL PRIVILEGES ON HowMuch.* TO 'node_user'@'localhost';

FLUSH PRIVILEGES;

-- ============================================
-- 1. CATEGORIA
-- ============================================

CREATE TABLE IF NOT EXISTS CATEGORIA (
    id_categoria INT AUTO_INCREMENT PRIMARY KEY,
    nom_categoria VARCHAR(100) NOT NULL
);

-- ============================================
-- 2. PARTIDA
-- ============================================

CREATE TABLE IF NOT EXISTS PARTIDA (
    id_partida INT AUTO_INCREMENT PRIMARY KEY,
    estat ENUM('esperant', 'en curs', 'acabada')
        NOT NULL DEFAULT 'esperant',
    codi_partida VARCHAR(50) NOT NULL UNIQUE,
    data_inici DATE,
    id_categoria INT NOT NULL,
    num_rondas INT NOT NULL,
    num_participants INT NOT NULL,

    FOREIGN KEY (id_categoria)
        REFERENCES CATEGORIA(id_categoria)
);

-- ============================================
-- 3. PARTICIPANTS
-- ============================================

CREATE TABLE IF NOT EXISTS PARTICIPANTS (
    id_participant INT AUTO_INCREMENT PRIMARY KEY,
    nom VARCHAR(100) NOT NULL,
    codi_partida VARCHAR(50) NOT NULL,
    -- Token privat per poder reconnectar-se a la partida sense suplantar ningú.
    rejoin_token VARCHAR(64) NOT NULL,

    UNIQUE (codi_partida, nom),
    UNIQUE (rejoin_token),

    FOREIGN KEY (codi_partida)
        REFERENCES PARTIDA(codi_partida)
);

-- ============================================
-- 4. PREGUNTA
-- ============================================

CREATE TABLE IF NOT EXISTS PREGUNTA (
    id_pregunta INT AUTO_INCREMENT PRIMARY KEY,
    enunciat VARCHAR(1000) NOT NULL,
    resposta_correcta BIGINT NOT NULL,
    unitat VARCHAR(50),
    minimo BIGINT,
    maximo BIGINT,
    id_categoria INT NOT NULL,
    imagen_url VARCHAR(500) NULL,
    imagen_keyword VARCHAR(150) NULL,
    imagen_alt VARCHAR(255) NULL,

    -- Unicat per enunciat dins d'una categoria. El prefix de 190 caràcters
    -- és vàlid per a VARCHAR(1000) utf8mb4: 190 × 4 + 4 bytes d'id_categoria
    -- = 764 bytes, dins del límit clàssic de 767 bytes d'InnoDB.
    UNIQUE KEY uq_pregunta_enunciat_categoria (enunciat(190), id_categoria),

    FOREIGN KEY (id_categoria)
        REFERENCES CATEGORIA(id_categoria)
);

-- ============================================
-- 5. RONDA
-- ============================================

CREATE TABLE IF NOT EXISTS RONDA (
    id_ronda INT AUTO_INCREMENT PRIMARY KEY,
    nombre_ronda INT NOT NULL,
    estat ENUM('en espera', 'oberta', 'tancada')
        NOT NULL DEFAULT 'en espera',
    codi_partida VARCHAR(50) NOT NULL,
    id_pregunta INT NOT NULL,

    FOREIGN KEY (codi_partida)
        REFERENCES PARTIDA(codi_partida),

    FOREIGN KEY (id_pregunta)
        REFERENCES PREGUNTA(id_pregunta)
);

-- ============================================
-- 6. RESPUESTA
-- ============================================

CREATE TABLE IF NOT EXISTS RESPUESTA (
    id_resposta INT AUTO_INCREMENT PRIMARY KEY,
    id_participant INT NOT NULL,
    id_ronda INT NOT NULL,
    valor_estimat BIGINT NOT NULL,
    posicio INT NOT NULL,
    punts INT NOT NULL,

    UNIQUE (id_participant, id_ronda),

    FOREIGN KEY (id_participant)
        REFERENCES PARTICIPANTS(id_participant),

    FOREIGN KEY (id_ronda)
        REFERENCES RONDA(id_ronda)
);

-- ============================================
-- 7. IDEA_PARTIDA (IDEA PARTY, Fase 2)
-- ============================================
-- Taules noves del joc IDEA PARTY. No modifiquen les sis taules
-- anteriors ni afegeixen relacions amb PREGUNTA o CATEGORIA.

CREATE TABLE IF NOT EXISTS IDEA_PARTIDA (
    id_partida INT AUTO_INCREMENT PRIMARY KEY,
    codi_partida VARCHAR(4) NOT NULL,
    estat ENUM('esperant','en curs','acabada') NOT NULL DEFAULT 'esperant',
    id_categoria INT NULL,
    longitud_taulell INT NOT NULL,
    num_torns INT NOT NULL,
    data_inici DATE NULL,

    CONSTRAINT uq_idea_partida_codi_partida UNIQUE (codi_partida)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 8. IDEA_JUGADOR
-- ============================================

CREATE TABLE IF NOT EXISTS IDEA_JUGADOR (
    id_jugador INT AUTO_INCREMENT PRIMARY KEY,
    codi_partida VARCHAR(4) NOT NULL,
    nom VARCHAR(100) NOT NULL,
    simbol VARCHAR(16) CHARACTER SET utf8mb4 COLLATE utf8mb4_bin NULL,
    posicio INT NOT NULL DEFAULT 1,
    rejoin_token VARCHAR(64) NOT NULL,
    role ENUM('host','jugador') NOT NULL DEFAULT 'jugador',

    CONSTRAINT uq_idea_jugador_rejoin_token UNIQUE (rejoin_token),
    CONSTRAINT uq_idea_jugador_codi_partida_nom UNIQUE (codi_partida, nom),
    CONSTRAINT uq_idea_jugador_codi_partida_simbol UNIQUE (codi_partida, simbol),
    CONSTRAINT fk_idea_jugador_codi_partida
        FOREIGN KEY (codi_partida) REFERENCES IDEA_PARTIDA (codi_partida)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 9. IDEA_TABLERO
-- ============================================

CREATE TABLE IF NOT EXISTS IDEA_TABLERO (
    id_tablero INT AUTO_INCREMENT PRIMARY KEY,
    id_partida INT NOT NULL,
    longitud INT NOT NULL,

    CONSTRAINT uq_idea_tablero_id_partida UNIQUE (id_partida),
    CONSTRAINT fk_idea_tablero_id_partida
        FOREIGN KEY (id_partida) REFERENCES IDEA_PARTIDA (id_partida)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 10. IDEA_CASILLA
-- ============================================

CREATE TABLE IF NOT EXISTS IDEA_CASILLA (
    id_casilla INT AUTO_INCREMENT PRIMARY KEY,
    id_tablero INT NOT NULL,
    numero INT NOT NULL,
    tipus ENUM('normal','especial','inici','final') NOT NULL,
    codi_efecte VARCHAR(64) NULL,

    CONSTRAINT uq_idea_casilla_id_tablero_numero UNIQUE (id_tablero, numero),
    CONSTRAINT fk_idea_casilla_id_tablero
        FOREIGN KEY (id_tablero) REFERENCES IDEA_TABLERO (id_tablero)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 11. IDEA_TURNO (IDEA PARTY, Fase 3)
-- ============================================
-- Torn de preguntes d'una partida IDEA PARTY. id_pregunta és un
-- identificador lògic del catàleg; no hi ha relació amb el banc
-- ni amb les categories. Els rangs es validen als DTO del servei.

CREATE TABLE IF NOT EXISTS IDEA_TURNO (
    id_turno INT AUTO_INCREMENT PRIMARY KEY,
    id_partida INT NOT NULL,
    numero INT NOT NULL,
    estat ENUM('en espera','obert','tancat') NOT NULL DEFAULT 'en espera',
    id_pregunta INT NULL,
    modalitat VARCHAR(64) NULL,
    deadline_vot DATETIME NULL,

    CONSTRAINT uq_idea_turno_id_partida_numero UNIQUE (id_partida, numero),
    CONSTRAINT fk_idea_turno_id_partida
        FOREIGN KEY (id_partida) REFERENCES IDEA_PARTIDA (id_partida)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 12. IDEA_PREGUNTA (IDEA PARTY, Fase 3)
-- ============================================
-- Còpia de la pregunta assignada al torn. Guarda la resposta
-- correcta per calcular distàncies al servidor, sense cap
-- relació amb el banc de preguntes ni amb les categories.

CREATE TABLE IF NOT EXISTS IDEA_PREGUNTA (
    id_pregunta_idea INT AUTO_INCREMENT PRIMARY KEY,
    id_turno INT NOT NULL,
    id_pregunta INT NOT NULL,
    enunciat VARCHAR(1000) NOT NULL,
    resposta_correcta BIGINT NOT NULL,
    unitat VARCHAR(50) NULL,
    minimo BIGINT NULL,
    maximo BIGINT NULL,

    CONSTRAINT uq_idea_pregunta_id_turno UNIQUE (id_turno),
    CONSTRAINT fk_idea_pregunta_id_turno
        FOREIGN KEY (id_turno) REFERENCES IDEA_TURNO (id_turno)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- 13. IDEA_RESPUESTA (IDEA PARTY, Fase 3)
-- ============================================
-- Una resposta per jugador i torn. La distància la calcula el
-- servidor amb BigInt i es desa com a BIGINT.

CREATE TABLE IF NOT EXISTS IDEA_RESPUESTA (
    id_respuesta INT AUTO_INCREMENT PRIMARY KEY,
    id_turno INT NOT NULL,
    id_jugador INT NOT NULL,
    valor_estimat BIGINT NOT NULL,
    distancia BIGINT NOT NULL,

    CONSTRAINT uq_idea_respuesta_id_turno_id_jugador UNIQUE (id_turno, id_jugador),
    CONSTRAINT fk_idea_respuesta_id_turno
        FOREIGN KEY (id_turno) REFERENCES IDEA_TURNO (id_turno),
    CONSTRAINT fk_idea_respuesta_id_jugador
        FOREIGN KEY (id_jugador) REFERENCES IDEA_JUGADOR (id_jugador)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ============================================
-- DADES DE PROVA: CATEGORIES
-- ============================================

-- La categoria 8 (General) és un comodí: quan s'escull, la ronda pot
-- rebre una pregunta aleatòria de qualsevol categoria.
INSERT IGNORE INTO CATEGORIA (id_categoria, nom_categoria) VALUES
    (1, 'Geografia'),
    (2, 'Història'),
    (3, 'Ciència'),
    (4, 'Naturalesa'),
    (5, 'Entreteniment'),
    (6, 'Esports'),
    (7, 'Art'),
    (8, 'General');

-- ============================================
-- DADES DE PROVA: PREGUNTES
-- Les 5 primeres venen de game-service/src/data/questions.json
-- ============================================

INSERT IGNORE INTO PREGUNTA
    (id_pregunta, enunciat, resposta_correcta, unitat, minimo, maximo, id_categoria, imagen_keyword, imagen_alt)
VALUES
    -- 1-5: game-service/src/data/questions.json
    (1, 'Quants quilòmetres mesura aproximadament l''equador terrestre?', 40075, 'km', 35000, 45000, 3, 'earth space equator', 'Planeta Terra vist des de l''espai'),
    (2, 'Quants ossos té aproximadament un ésser humà adult?', 206, 'ossos', 150, 300, 4, 'human skeleton anatomy', 'Anatomia de l''esquelet humà'),
    (3, 'Quants metres mesura aproximadament l''Everest?', 8849, 'metres', 7000, 10000, 1, 'mount everest himalaya', 'Muntanya Everest'),
    (4, 'A quina velocitat aproximada viatja la llum en el buit?', 299792, 'km/s', 200000, 400000, 3, 'speed of light laser space', 'Feix de llum a l''espai'),
    (5, 'En quin any va arribar l''ésser humà a la Lluna?', 1969, 'any', 1900, 2025, 2, 'moon astronaut space landing', 'Arribada a la Lluna'),

    -- 6-15: preguntes addicionals d'exemple
    (6, 'Quants països formen part de la Unió Europea?', 27, 'països', 20, 40, 1, 'european union flag brussels', 'Bandera de la Unió Europea'),
    (7, 'En quin any va caure el Mur de Berlín?', 1989, 'any', 1900, 2000, 2, 'berlin wall germany history', 'Mur de Berlín'),
    (8, 'Quants litres de sang té aproximadament un adult?', 5, 'litres', 3, 8, 3, 'blood cells medical science', 'Ciència mèdica i sang'),
    (9, 'Quantes potes té una aranya?', 8, 'potes', 4, 12, 4, 'spider web nature macro', 'Aranya a la natura'),
    (10, 'Quants jugadors té un equip de futbol al camp?', 11, 'jugadors', 5, 15, 6, 'football soccer stadium', 'Partit de futbol'),
    (11, 'En quin any va pintar Picasso el Guernica?', 1937, 'any', 1900, 2000, 7, 'painting art museum canvas', 'Art i pintura en museu'),
    (12, 'Quina és la superfície aproximada d''Austràlia en km²?', 7692024, 'km²', 5000000, 10000000, 1, 'australia landscape outback', 'Paisatge d''Austràlia'),
    (13, 'Quants dies tarda la Terra a fer una òrbita completa al Sol?', 365, 'dies', 300, 400, 3, 'earth sun solar system orbit', 'La Terra orbitant el Sol'),
    (14, 'Quants llibres té la saga Harry Potter?', 7, 'llibres', 1, 10, 5, 'old magic books library', 'Llibres antics en una biblioteca'),
    (15, 'En quin any va començar la Primera Guerra Mundial?', 1914, 'any', 1900, 1920, 2, 'vintage history museum', 'Història del segle XX');

-- ============================================
-- COMPROVACIÓ
-- ============================================

SHOW TABLES;
SELECT COUNT(*) AS total_categories FROM CATEGORIA;
SELECT COUNT(*) AS total_preguntes FROM PREGUNTA;
SELECT TABLE_NAME
FROM information_schema.TABLES
WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME LIKE 'IDEA%'
ORDER BY TABLE_NAME;
