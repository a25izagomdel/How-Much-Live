
-- ============================================================
-- HOWMUCH - PREGUNTES ADDICIONALS
-- ============================================================
-- 70 preguntes noves:
--   10 Geografia
--   10 Historia
--   10 Ciencia
--   10 Naturalesa
--   10 Entreteniment
--   10 Esports
--   10 Art
--
-- No inclou la categoria General.
-- Requereix haver executat init.sql prèviament.
-- IDs: 16 - 85
-- ============================================================

USE HowMuch;

INSERT IGNORE INTO PREGUNTA
(id_pregunta, enunciat, resposta_correcta, unitat, minimo, maximo, id_categoria)
VALUES

-- GEOGRAFIA (1)
(16, 'Quants continents hi ha al món?', 7, 'continents', 5, 8, 1),
(17, 'Quants països hi ha a Àfrica?', 54, 'països', 40, 60, 1),
(18, 'Quina alçada té el Kilimanjaro?', 5895, 'metres', 4000, 7000, 1),
(19, 'Quina profunditat té aproximadament la fossa de les Mariannes?', 11000, 'metres', 9000, 12000, 1),
(20, 'Quina és la superfície aproximada d''Espanya?', 506000, 'km²', 400000, 600000, 1),
(21, 'Quina és la longitud aproximada del riu Nil?', 6650, 'km', 5000, 7500, 1),
(22, 'Quina distància mitjana hi ha entre la Terra i la Lluna?', 384400, 'km', 300000, 450000, 1),
(23, 'Quants quilòmetres quadrats té aproximadament Groenlàndia?', 2166000, 'km²', 1500000, 2500000, 1),
(24, 'Quina és la circumferència aproximada de la Lluna?', 10921, 'km', 9000, 12000, 1),
(25, 'Quants estats formen els Estats Units?', 50, 'estats', 40, 55, 1),

-- HISTÒRIA (2)
(26, 'En quin any va començar la Revolució Francesa?', 1789, 'any', 1700, 1800, 2),
(27, 'En quin any es va declarar la independència dels Estats Units?', 1776, 'any', 1700, 1800, 2),
(28, 'En quin any va acabar la Segona Guerra Mundial?', 1945, 'any', 1900, 2000, 2),
(29, 'En quin any va caure l''Imperi Romà d''Occident?', 476, 'any', 400, 600, 2),
(30, 'Al voltant de quin any es va inventar la impremta de Gutenberg?', 1450, 'any', 1300, 1500, 2),
(31, 'En quin any va arribar Cristòfor Colom a Amèrica?', 1492, 'any', 1400, 1600, 2),
(32, 'En quin any es va signar la Carta Magna anglesa?', 1215, 'any', 1100, 1300, 2),
(33, 'En quin any es van celebrar els primers Jocs Olímpics moderns?', 1896, 'any', 1800, 1900, 2),
(34, 'En quin any es va començar a construir el Mur de Berlín?', 1961, 'any', 1900, 2000, 2),
(35, 'En quin any es va enfonsar el Titanic?', 1912, 'any', 1900, 2000, 2),

-- CIÈNCIA (3)
(36, 'A quina temperatura bull l''aigua al nivell del mar?', 100, '°C', 80, 120, 3),
(37, 'A quina temperatura es congela l''aigua?', 0, '°C', -20, 20, 3),
(38, 'Quantes cadenes formen una molècula d''ADN?', 2, 'cadenes', 1, 4, 3),
(39, 'Quants planetes hi ha al sistema solar?', 8, 'planetes', 5, 12, 3),
(40, 'Quants cromosomes té una cèl·lula humana normal?', 46, 'cromosomes', 30, 60, 3),
(41, 'A quina velocitat viatja aproximadament el so a l''aire a 20 °C?', 343, 'm/s', 250, 450, 3),
(42, 'Quin valor té el pH d''una substància neutra?', 7, 'pH', 5, 9, 3),
(43, 'Quina temperatura corporal humana es considera normal aproximadament?', 37, '°C', 35, 40, 3),
(44, 'Quants elements químics hi ha actualment a la taula periòdica?', 118, 'elements', 100, 130, 3),
(45, 'Quants satèl·lits naturals té Mart?', 2, 'satèl·lits', 0, 5, 3),

-- NATURALESA (4)
(46, 'Quantes potes tenen els insectes?', 6, 'potes', 4, 8, 4),
(47, 'Quants metres pot arribar a mesurar aproximadament una balena blava?', 30, 'metres', 20, 35, 4),
(48, 'Quants metres d''alçada té aproximadament l''arbre més alt conegut?', 116, 'metres', 90, 130, 4),
(49, 'Quants anys pot arribar a viure aproximadament una tortuga gegant?', 150, 'anys', 80, 200, 4),
(50, 'Quantes ales tenen les abelles?', 4, 'ales', 2, 6, 4),
(51, 'Quantes vèrtebres cervicals té una girafa?', 7, 'vèrtebres', 5, 10, 4),
(52, 'Quantes espècies de pingüins hi ha aproximadament?', 18, 'espècies', 10, 25, 4),
(53, 'Quants centímetres pot créixer el bambú en un dia en condicions ideals?', 91, 'cm', 50, 120, 4),
(54, 'Quants dies dura aproximadament la incubació d''un ou d''estruç?', 42, 'dies', 30, 50, 4),
(55, 'Quants anys pot viure aproximadament un roure?', 500, 'anys', 200, 800, 4),

-- ENTRETENIMENT (5)
(56, 'Quants episodis té la primera temporada de la sèrie Friends?', 24, 'episodis', 15, 30, 5),
(57, 'En quin any va aparèixer Mickey Mouse per primera vegada al cinema?', 1928, 'any', 1900, 1950, 5),
(58, 'Quantes pel·lícules formen la trilogia original de Star Wars?', 3, 'pel·lícules', 1, 5, 5),
(59, 'En quin any es va estrenar la pel·lícula Toy Story?', 1995, 'any', 1980, 2000, 5),
(60, 'Quants membres formen el grup musical BTS?', 7, 'membres', 4, 10, 5),
(61, 'Quantes temporades té la sèrie Game of Thrones?', 8, 'temporades', 5, 12, 5),
(62, 'Quants premis Oscar va guanyar la pel·lícula Titanic?', 11, 'premis', 5, 15, 5),
(63, 'Quants volums formen l''obra El Senyor dels Anells?', 3, 'volums', 1, 5, 5),
(64, 'En quin any es va estrenar la primera pel·lícula de James Bond, Dr. No?', 1962, 'any', 1950, 1970, 5),
(65, 'Quantes notes diferents té una escala musical diatònica?', 7, 'notes', 5, 10, 5),

-- ESPORTS (6)
(66, 'Quants jugadors té un equip de bàsquet a la pista?', 5, 'jugadors', 3, 7, 6),
(67, 'Quants jugadors té un equip de voleibol a la pista?', 6, 'jugadors', 4, 8, 6),
(68, 'Quants anells té el símbol dels Jocs Olímpics?', 5, 'anells', 3, 7, 6),
(69, 'Quants metres té una marató?', 42195, 'metres', 40000, 43000, 6),
(70, 'Quants jugadors té un equip de rugbi a quinze?', 15, 'jugadors', 10, 20, 6),
(71, 'Quina longitud té una piscina olímpica?', 50, 'metres', 40, 60, 6),
(72, 'Quants forats té un recorregut estàndard de golf?', 18, 'forats', 9, 27, 6),
(73, 'Quants minuts dura un partit de futbol reglamentari sense descompte ni pròrroga?', 90, 'minuts', 80, 100, 6),
(74, 'En quin any es va celebrar la primera edició del Tour de França?', 1903, 'any', 1890, 1920, 6),
(75, 'Quants jugadors d''un equip de beisbol juguen al camp?', 9, 'jugadors', 6, 12, 6),

-- ART (7)
(76, 'En quin any es va pintar La nit estelada de Van Gogh?', 1889, 'any', 1800, 1900, 7),
(77, 'En quin any es va acabar de pintar el sostre de la Capella Sixtina?', 1512, 'any', 1400, 1600, 7),
(78, 'Quantes muses hi havia en la mitologia grega?', 9, 'muses', 5, 12, 7),
(79, 'En quin any es va inaugurar la Torre Eiffel?', 1889, 'any', 1800, 1900, 7),
(80, 'Quants centímetres d''alçada té aproximadament l''escultura David de Miquel Àngel?', 517, 'cm', 400, 600, 7),
(81, 'En quin any es va obrir el Museu del Louvre com a museu públic?', 1793, 'any', 1700, 1800, 7),
(82, 'En quin any va néixer Pablo Picasso?', 1881, 'any', 1800, 1900, 7),
(83, 'En quin any va pintar Velázquez Las Meninas?', 1656, 'any', 1500, 1700, 7),
(84, 'En quin any va crear Edvard Munch la primera versió de El crit?', 1893, 'any', 1800, 1900, 7),
(85, 'Quants pilars exteriors té el Partenó d''Atenes?', 46, 'pilars', 30, 60, 7);

-- ============================================================
-- COMPROVACIO
-- ============================================================

SELECT
    C.nom_categoria,
    COUNT(P.id_pregunta) AS total_preguntes
FROM PREGUNTA P
INNER JOIN CATEGORIA C
    ON P.id_categoria = C.id_categoria
WHERE P.id_pregunta BETWEEN 16 AND 85
GROUP BY C.id_categoria, C.nom_categoria
ORDER BY C.id_categoria;

SELECT COUNT(*) AS total_preguntes_noves
FROM PREGUNTA
WHERE id_pregunta BETWEEN 16 AND 85;
