# Visió i abast

## 1. Objectiu

**HOW MUCH?! LIVE** és un joc multijugador en temps real en què tots els participants responen
alhora una pregunta amb resposta numèrica i guanyen punts segons com s'hi apropen. La diferència
respecte de *Cuánto Crees* és que no hi ha un únic torn: tothom juga simultàniament des del seu
dispositiu.

Dos clients comparteixen el mateix servidor i les mateixes dades:

- **Unity + UI Toolkit**: aplicació d'escriptori per participar.
- **Vue + Vuetify + Pinia, empaquetada amb Electron**: aplicació d'escriptori per participar i
  administrar partides.

## 2. MVP (abast obligatori)

Una partida completa ha de poder-se jugar de principi a fi amb participants connectats des de
les dues aplicacions.

| # | Funcionalitat | Inclòs a l'MVP |
|---|---|---|
| 1 | Crear sala amb codi curt i esdevenir amfitrió | Sí |
| 2 | Entrar a una sala amb nom i codi des dels dos clients | Sí |
| 3 | Llista de participants en directe (qui entra i qui surt) | Sí |
| 4 | Tria de categoria abans de començar | Sí |
| 5 | L'amfitrió inicia la partida i cada ronda | Sí |
| 6 | Pregunta simultània amb estimació numèrica | Sí |
| 7 | Una sola resposta per jugador i ronda | Sí |
| 8 | Progrés de votació en directe sense revelar respostes | Sí |
| 9 | Tancament de ronda automàtic en respondre tothom **i** manual per l'amfitrió | Sí |
| 10 | Revelació amb resposta correcta, estimacions, diferència i punts | Sí |
| 11 | Representació gràfica comparativa de les respostes | Sí |
| 12 | Classificació acumulada per ronda i final | Sí |
| 13 | Nova partida des dels resultats | Sí |
| 14 | Reconeixió després de perdre la connexió (token) | ✅ Token privat obligatori amb `id_participant`, snapshot al `joined` i restauració de sessió als dos clients |
| 15 | Desplegament amb Docker Compose + Nginx | Sí |
| 16 | Gestor de microserveis amb password, start/stop, logs i alertes | Sí |

Fora de l'MVP (no és obligatori): mode impostor, comodins, avatars, estadístiques històriques,
mode espectador.

## 3. Decisions de mecànica

- **Crear sala.** `POST /api/rooms` genera un codi de 4 caràcters, crea `PARTIDA` + files `RONDA`
  + `PARTICIPANT` amfitrió en una transacció i retorna el codi, l'`id_participant` i el `token`
  privat de l'amfitrió.
- **Entrar.** El client envia `JOIN_ROOM` amb `codi_partida` i `nom`. Si porta un `id_participant`
  que pertany a la sala, ha d'enviar també el `token` privat i reprèn aquell participant; si no,
  crea un jugador nou, i només s'accepta mentre la partida és `esperant`. Si el nom ja existeix
  sense token, es rebutja amb `NAME_IN_USE`.
- **Categoria.** Es tria en crear la sala (`id_categoria`). La categoria 8 (*General*) és un
  comodí: qualsevol pregunta és vàlida. Si la categoria té menys preguntes que rondes
  demanades, la creació falla amb HTTP 400.
- **Inici i final de ronda.** L'amfitrió obre la ronda (`START_ROUND`). La ronda es tanca:
  1) automàticament quan tots els jugadors **connectats** han respost; 2) quan l'amfitrió envia
     `CLOSE_ROUND` (només host i ronda activa); 3) en esgotar-se el temps límit de votació
     (`VOTE_TIMEOUT_MS`, 60 s per defecte; ampliació escollida). Les tres vies passen per la mateixa
     transacció de tancament i el timer viu en memòria al servidor.
- **Revelació.** Les respostes no surten del servidor fins que la ronda passa a `tancada`. En
  aquell moment s'envia un únic `ROUND_RESULTS` a tots els jugadors de la sala.
- **Qui no respon.** Queda sense punts en aquella ronda, però conserva els acumulats i pot
  continuar. No bloqueja la partida si hi ha tancament manual o temps límit.
- **Puntuació.** S'ordena per distància absoluta a `resposta_correcta`. 3/2/1 punts per a les
  posicions 1a/2a/3a; +2 si l'encert és exacte. Els empats comparteixen posició i punts, i la
  posició següent es calcula pel nombre de distàncies estrictament menors.
- **Final.** En acabar l'última ronda s'envia `GAME_FINISH` amb la classificació final.
  L'amfitrió pot crear una partida nova (`NEW_GAME`) i tothom hi és redirigit amb el codi nou.

## 4. Ampliació escollida

**Mode contrarellotge** (temps límit per ronda controlat pel servidor). **Implementat el 18/11**:
`programarTancamentVot()` a `game-service/src/websockets.js` programa el tancament amb
`VOTE_TIMEOUT_MS` (60 000 ms per defecte, configurable amb variable d'entorn). Quan la sala queda
buida s'atura el `setTimeout`, però el termini absolut (`deadlineVot`) segueix avançant: en
reconnectar es reprèn només el temps restant (si ja ha vencut, la ronda es tanca de seguida). En
obrir ronda s'inicia un termini nou; si la BD falla en tancar, es reprograma. El temps límit
**no és una columna de BD**: no hi ha `RONDA.temps_limit` ni
`RESPUESTA.created_at`, la rapidesa no puntua i el timer és en memòria (es perd si el procés es
reinicia). Els resultats segueixen avançant sols al cap de 8 s (`TEMPS_RESULTATS`).

A més, des del 23/11 el contrarellotge és un **mode seleccionable** (`contrarellotge`) al costat de
`clasic` i `impostor`: es pot triar en crear la sala o al lobby amb `SET_MODE`, i `NEW_GAME` el
conserva. En aquest mode el termini de cada pregunta és `CONTRARELLOTGE_TIMEOUT_MS` (8 000 ms per
defecte) en lloc de `VOTE_TIMEOUT_MS` (60 000 ms); el valor es congela en obrir la ronda i el client
el rep amb el camp existent `durada_vot_ms`. El servidor segueix sent l'únic que tanca la ronda. No
és combinable amb `impostor` i no afegeix cap columna ni missatge nou.

Motius:

- És l'ampliació que més valor aporta al joc, perquè elimina el bloqueig quan algú no respon.
- Conviu amb el temporitzador de resultats (`TEMPS_RESULTATS`) i amb el tancament manual
  `CLOSE_ROUND`.
- No cal cap columna nova: el flux de tancament ja és transaccional a `RondaService.tancar()`.

**Reconnexió** també figura a l'enunciat com a ampliació i es va considerar imprescindible perquè
un F5 no expulsés ningú de la partida. Està **implementada des del 17/11**: el participant rep un
token privat, `JOIN_ROOM` l'exigeix per reprendre'l i `router.beforeEach` restaura la sessió de
`sessionStorage` i torna a la vista correcta. Les sales buides esperen 60 s abans d'esborrar-se.
El traspàs d'amfitrió també està implementat: si l'host no torna en 60 s, el rol passa al primer
jugador connectat, i si torna abans conserva el rol.

## 5. Criteris d'acceptació de l'MVP

1. Dues instàncies (una Unity, una Electron) entren a la mateixa sala i es veuen al lobby.
2. L'amfitrió inicia la ronda i totes dues reben la mateixa pregunta alhora.
3. En respondre un, l'altre veu el progrés actualitzat sense veure el valor.
4. En tancar-se la ronda, totes dues veuen la mateixa revelació, la diferència i els punts.
5. La classificació coincideix a totes dues pantalles al final de cada ronda.
6. Es pot aturar `game-service` des del gestor i els clients mostren un error controlat; en
   tornar-lo a arrencar, els clients es poden reconnectar.
