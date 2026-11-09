USE howmuch;

-- ============================================
-- 1. INSERTS PER A CATEGORIA
-- ============================================
INSERT INTO CATEGORIA (nom_categoria) VALUES 
('Geografia'),
('Història'),
('Ciència'),
('Entreteniment');

-- ============================================
-- 2. INSERTS PER A PREGUNTA
-- ============================================
INSERT INTO PREGUNTA (enunciat, resposta_correcta, unitat, minimo, maximo, id_categoria) VALUES 
('Quants quilòmetres mesura la línia de l''Equador?', 40075, 'km', 30000, 50000, 1),
('En quin any va arribar el ser humà a la Lluna?', 1969, 'any', 1950, 2000, 2),
('Quants elements té la taula periòdica actualment?', 118, 'elements', 100, 150, 3),
('Quants minuts dura la pel·lícula Titanic?', 194, 'minuts', 120, 240, 4);

-- ============================================
-- 3. INSERTS PER A PARTIDA
-- ============================================
INSERT INTO PARTIDA (estat, codi_partida, data_inici, num_ronda_total, id_categoria) VALUES 
('en curs', 1001, '2026-11-06', 3, 1),
('esperant', 1002, NULL, 5, 2);

-- ============================================
-- 4. INSERTS PER A PARTICIPANTS
-- ============================================
INSERT INTO PARTICIPANTS (nom, codi_partida) VALUES 
('Anna', 1001),
('Marc', 1001),
('Laia', 1001),
('Jordi', 1002);

-- ============================================
-- 5. INSERTS PER A RONDA
-- ============================================
INSERT INTO RONDA (num_ronda, estat, codi_partida, id_pregunta) VALUES 
(1, 'tancada', 1001, 1),
(2, 'oberta', 1001, 2);

-- ============================================
-- 6. INSERTS PER A RESPUESTA
-- ============================================
-- Suposant que Anna té l'id_participant 1 i Marc el 2, i la ronda és la 1 (id_ronda 1)
INSERT INTO RESPUESTA (id_participant, id_ronda, valor_estimat, posicio, punts) VALUES 
(1, 1, 42000, 1, 10), -- Anna s'apropa més a 40075
(2, 1, 35000, 2, 5);  -- Marc es queda més lluny
