
-- ============================================
-- BASE DE DATOS HOWMUCH
-- ============================================

CREATE DATABASE IF NOT EXISTS HowMuch
CHARACTER SET utf8mb4
COLLATE utf8mb4_unicode_ci;

USE HowMuch;

-- ============================================
-- 1. CATEGORIA
-- ============================================

CREATE TABLE CATEGORIA (
    id_categoria INT AUTO_INCREMENT PRIMARY KEY,
    nom_categoria VARCHAR(100) NOT NULL
);

-- ============================================
-- 2. PARTIDA
-- ============================================

CREATE TABLE PARTIDA (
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

CREATE TABLE PARTICIPANTS (
    id_participant INT AUTO_INCREMENT PRIMARY KEY,
    nom VARCHAR(100) NOT NULL,
    codi_partida VARCHAR(50) NOT NULL,

    UNIQUE (codi_partida, nom),

    FOREIGN KEY (codi_partida)
        REFERENCES PARTIDA(codi_partida)
);

-- ============================================
-- 4. PREGUNTA
-- ============================================

CREATE TABLE PREGUNTA (
    id_pregunta INT AUTO_INCREMENT PRIMARY KEY,
    enunciat VARCHAR(1000) NOT NULL,
    resposta_correcta INT NOT NULL,
    unitat VARCHAR(50),
    minimo INT,
    maximo INT,
    id_categoria INT NOT NULL,

    FOREIGN KEY (id_categoria)
        REFERENCES CATEGORIA(id_categoria)
);

-- ============================================
-- 5. RONDA
-- ============================================

CREATE TABLE RONDA (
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

CREATE TABLE RESPUESTA (
    id_resposta INT AUTO_INCREMENT PRIMARY KEY,
    id_participant INT NOT NULL,
    id_ronda INT NOT NULL,
    valor_estimat INT  NOT NULL,
    posicio INT NOT NULL,
    punts INT NOT NULL,

     UNIQUE (id_participant, id_ronda),

    FOREIGN KEY (id_participant)
        REFERENCES PARTICIPANTS(id_participant),

    FOREIGN KEY (id_ronda)
        REFERENCES RONDA(id_ronda)
);

-- ============================================
-- COMPROBACION
-- ============================================

SHOW TABLES;
