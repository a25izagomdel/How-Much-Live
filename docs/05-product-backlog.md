# Product Backlog

Format: *Com a [rol], vull [acció] per a [objectiu].*
Prioritat: **P0** imprescindible per a l'MVP · **P1** ampliació o millora · **P2** opcional.

## 1. Backlog prioritzat

| ID | Història d'usuari | Àmbit | Prio. | Depèn de | Estat |
|---|---|---|---|---|---|
| US-01 | Com a jugador, vull entrar en una sala amb un codi per participar en una partida. | Servidor, DI, Unity | P0 | — | ✅ |
| US-02 | Com a amfitrió, vull crear una sala amb un codi únic per convidar la resta. | Servidor, DI | P0 | — | ✅ |
| US-03 | Com a jugador, vull veure en temps real qui és a la sala i qui entra o surt. | Servidor, DI, Unity | P0 | US-01, US-02 | ✅ |
| US-04 | Com a amfitrió, vull triar la categoria abans de començar per adaptar les preguntes. | DI, Accés a dades | P0 | US-02 | ✅ |
| US-05 | Com a jugador, vull marcar-me com a *listo* perquè l'amfitrió sàpiga quan pot començar. | DI, Servidor | P0 | US-03 | ✅ |
| US-06 | Com a amfitrió, vull iniciar la partida perquè tots els jugadors rebin la mateixa pregunta alhora. | Servidor | P0 | US-04, US-05 | ✅ |
| US-07 | Com a jugador, vull enviar una estimació numèrica i que només compti una vegada. | Servidor, DI, Unity | P0 | US-06 | ✅ |
| US-08 | Com a jugador, vull veure quants participants han respost, sense veure els valors. | Servidor, DI, Unity | P0 | US-07 | 🟡 (servidor ✅ amb `answered`/`VOTE_PROGRESS`; el tauler d'IDEA PARTY retira la barra «han respost» per decisió D-17 del 26/11, el client clàssic i Unity la conserven) |
| US-09 | Com a amfitrió, vull tancar la ronda quan algun jugador no respon per no bloquejar la partida. | Servidor, DI, Unity | P0 | US-08 | ✅ (`CLOSE_ROUND`, 18/11) |
| US-10 | Com a jugador, vull que la ronda es tanqui sola en esgotar-se el temps perquè ningú no es quedi esperant. | Servidor, DI, Unity | P0 | US-09 | ✅ (`VOTE_TIMEOUT_MS`, timer en memòria) |
| US-11 | Com a jugador, vull veure la resposta correcta, la meva estimació i la diferència en acabar la ronda. | Servidor, DI, Unity | P0 | US-07 | 🟡 (web ✅ amb `distancia` i barres; Unity no pinta la distància) |
| US-12 | Com a jugador, vull una representació gràfica comparativa de les estimacions. | DI, Unity | P0 | US-11 | 🟡 (web ✅ amb `FinalPointsChart` i podio; Unity pendent) |
| US-13 | Com a jugador, vull veure la classificació actualitzada després de cada ronda. | Servidor, DI, Unity | P0 | US-11 | ✅ |
| US-14 | Com a jugador, vull veure la classificació final en acabar la partida. | Servidor, DI, Unity | P0 | US-13 | ✅ |
| US-15 | Com a amfitrió, vull crear una partida nova des dels resultats per continuar jugant. | Servidor, DI | P0 | US-14 | ✅ |
| US-16 | Com a jugador, vull recuperar la partida després d'un F5 sense perdre els punts. | Servidor, DI | P0 | US-07 | ✅ (token privat + `router.beforeEach`, 17/11) |
| US-17 | Com a jugador, vull que les respostes no es revelin abans de tancar la ronda. | Servidor | P0 | US-07 | ✅ |
| US-18 | Com a administrador, vull consultar la classificació d'una partida acabada per SQL. | Accés a dades | P0 | US-13 | ❌ |
| US-19 | Com a administrador, vull importar preguntes des d'un JSON validat per ampliar el banc. | Accés a dades | P0 | RAD-2 | ❌ |
| US-20 | Com a administrador, vull exportar una partida acabada a CSV per analitzar-la. | Accés a dades | P0 | US-18 | ❌ |
| US-21 | Com a administrador, vull gestionar categories i preguntes amb Sequelize, sense poder esborrar una categoria amb preguntes. | Accés a dades | P0 | RAD-1 | ❌ |
| US-22 | Com a operador, vull arrencar i aturar microserveis des del gestor i que els clients segueixin funcionant parcialment. | M9, Servidor | P0 | — | 🟡 (`start`/`stop`/`restart`/`status` amb allowlist; pendent de validar en producció i des d'Unity Play) |
| US-23 | Com a operador, vull veure els logs d'un microservei i rebre avís si falla. | M9 | P0 | US-22 | 🟡 (`logs?tail=N` i `alerts` en memòria; pendent de validació) |
| US-24 | Com a operador, vull protegir el gestor amb password. | M9 | P0 | US-22 | 🟡 (`x-manager-password`, fail-closed en producció; cal configurar `MANAGER_PASSWORD`) |
| US-25 | Com a jugador, vull participar des d'una aplicació d'escriptori Electron amb la mateixa experiència que el web. | DI | P0 | US-01..US-15 | 🟡 (client a `electron/`, obre la SPA per HTTP; pendents icona i validar instal·lador en producció) |
| US-26 | Com a jugador, vull participar des d'una aplicació Unity amb UI Toolkit. | Unity | P0 | US-01..US-15 | 🟡 (codi i escena fets; pendent de Play) |
| US-27 | Com a jugador, vull avatars i colors per identificar-me a la partida. | DI, Unity | P1 | US-03 | ❌ |
| US-28 | Com a jugador, vull comodins (pista, interval, doblar punts) per tenir avantatges limitats. | Servidor, DI, Unity | P1 | US-07 | ❌ |
| US-29 | Com a jugador, vull un mode espectador per projectar la partida en una pantalla gran. | DI | P1 | US-02 | ❌ |
| US-30 | Com a jugador, vull consultar el meu historial i estadístiques entre partides. | Servidor, Accés a dades | P1 | US-14 | ❌ |
| US-31 | Com a jugador, vull que la sala continuï si l'amfitrió es desconnecta (traspàs d'amfitrió). | Servidor, DI | P0 | US-03 | ✅ |

Llegenda: ✅ fet · 🟡 parcial · ❌ pendent.

## 2. Dependències crítiques

```text
US-01/02 ─> US-03 ─> US-05 ─> US-06 ─> US-07 ─> US-08 ─> US-09/10 ─> US-11 ─> US-12 ─> US-13 ─> US-14 ─> US-15
                                                 │
                                                 └─> US-16, US-17

RAD-1 ─> US-21 ─> US-19
US-13 ─> US-18 ─> US-20
US-22 ─> US-23, US-24
US-01..US-15 ─> US-25, US-26
```

- **US-09/10** ja no bloquegen la demo: el 18/11 es van implementar `CLOSE_ROUND` (només host i
  ronda activa) i el timeout de votació amb `VOTE_TIMEOUT_MS` (60 s per defecte). El timer és en
  memòria al servidor: s'atura amb la sala buida, en reconnectar reprèn el temps restant del termini
  original i es perd si el procés reinicia. Les tres formes de tancament comparteixen la mateixa
  transacció amb `FOR UPDATE`.
  Comprovades el 18/11 amb la suite local: 38/38 OK; el CI les tornarà a executar quan corri.
- **US-31** també s'ha recuperat el 17/11: si l'host no reentra en 60 s (`TEMPS_GRACIA`), el rol
  passa al primer jugador connectat. El retard evita que un F5 li arrabassi el rol a l'host original.
  Hi ha prova automatitzada del F5 dins del marge; el traspàs als 60 s es verifica manualment.
- **US-21 (Sequelize)** bloqueja l'eina d'administració de preguntes que necessita la vista Vue.
- **US-25/26** no poden començar fins que el contracte WS estigui congelat (ja ho està) i el
  backend estable.

## 3. Assignació per àmbits

| Àmbit | Històries |
|---|---|
| DI (Vue/Electron) | US-01, US-02, US-04, US-05, US-08, US-11, US-12, US-13, US-15, US-16, US-25, US-27, US-29, US-31 |
| Servidor | US-02, US-06, US-07, US-09, US-10, US-13, US-15, US-16, US-17, US-22, US-23, US-24, US-31 |
| Unity | US-01, US-03, US-07, US-08, US-09, US-10, US-11, US-12, US-13, US-14, US-26 |
| Accés a dades | US-04, US-18, US-19, US-20, US-21 |

Les històries marcades amb més d'un àmbit necessiten coordinació: el contracte de missatges i el
format de les dades s'han de tancar abans d'implementar-les.

## 4. Sprints

| Sprint | Contingut | Resultat esperat |
|---|---|---|
| **Sprint 1** | US-09, US-10, US-16, US-31, US-18, US-21, US-19, US-20 + `CHECK` i neteja (RAD-1) | Backend compleix RAD-1..6; cap ronda es penja |
| **Sprint 2** | US-11, US-12, US-22, US-23, US-24 + vista d'administració | Resultats complets i gestor operable |
| **Sprint 3** | US-25, US-26 | Dues aplicacions d'escriptori connectades |
| **Sprint 4** | US-27..US-30, documentació final, proves i desplegament | Ampliacions i entrega |

## 5. Riscos

| Risc | Impacte | Mitigació |
|---|---|---|
| Unity no es pot compilar ni provar en aquest entorn | Alt | Crear l'estructura i validar a Unity Hub; prioritzar el contracte WS |
| Només hi ha un microservei de negoci | Mitjà | Extreure `questions-service` o `results-service` al bloc C |
| El gestor necessita el socket de Docker | Alt | Muntar `/var/run/docker.sock` només al gestor i validar-ho en local |
| Sales en memòria es perden en reiniciar | Mitjà | Acceptat a l'MVP; documentat a `AGENTS.md` i `docs/03` |
| Temps de la setmana 3 | Alt | Congelar abast: P0 abans que cap P1 |

## 6. Backlog d'IDEA PARTY (proposta, no implementada)

Aquestes històries són **additives** al backlog del joc tradicional i encara no compten com a fetes.
La font de veritat del pla és [`IDEA_PARTY.md`](IDEA_PARTY.md) §§8–10; l'estat viu a
[`IDEA_PARTY_PROGRESS.md`](IDEA_PARTY_PROGRESS.md).

| ID | Història d'usuari | Àmbit | Prio. | Depèn de | Estat |
|---|---|---|---|---|---|
| IP-01 | Com a jugador, vull triar IDEA PARTY a l'inici abans de crear sala. | DI | P0 | Fase 1 | [ ] |
| IP-02 | Com a jugador, vull triar IDEA PARTY des del lobby existent sense crear un lobby nou. | DI | P0 | IP-01 | [ ] |
| IP-03 | Com a amfitrió, vull crear una sala IDEA PARTY i rebre el meu token privat. | Servei, DI | P0 | Fase 1 | [ ] |
| IP-04 | Com a jugador, vull unir-me amb codi i veure tothom al lobby. | Servei, DI | P0 | IP-03 | [ ] |
| IP-05 | Com a amfitrió, vull configurar la longitud del taulell i els torns abans de començar. | DI, Servei | P0 | IP-04, D-07 | [ ] |
| IP-06 | Com a amfitrió, vull iniciar la partida i que tothom arribi al taulell. | Servei, DI | P0 | IP-05 | [ ] |
| IP-07 | Com a jugador, vull respondre la pregunta comuna del torn una sola vegada. | Servei, DI | P0 | IP-06 | [ ] |
| IP-08 | Com a jugador, vull veure la distància de tothom i qui té dret a tirada. | Servei, DI | P0 | IP-07, D-02 | [ ] |
| IP-09 | Com a jugador, vull que el servidor generi el dau i animi el meu moviment. | Servei, DI | P0 | IP-08 | [ ] |
| IP-10 | Com a jugador, vull veure les caselles especials i els seus efectes sincronitzats. | Servei, DI | P0 | IP-09 | [ ] |
| IP-11 | Com a jugador, vull un símbol únic i estable que em representi al taulell. | Servei, DI | P0 | IP-06, D-10 | [ ] |
| IP-12 | Com a jugador, vull recuperar la partida després d'un F5 amb la meva posició. | Servei, DI | P0 | IP-04 | [ ] |
| IP-13 | Com a jugador, vull saber qui ha guanyat en arribar a la darrera casella. | Servei, DI | P0 | IP-10, D-06 | [ ] |
| IP-14 | Com a amfitrió, vull tornar al lobby amb una partida nova del mateix mode. | Servei, DI | P1 | IP-13 | [ ] |
| IP-15 | Com a operador, vull registrar i supervisar `idea-party-service` al gestor M9. | M9, Servei | P0 | Fase 6 | [ ] |
| IP-16 | Com a jugador, vull que el mode tradicional segueixi funcionant igual. | Servei, DI | P0 | Fase 7 | [ ] |
| IP-17 | Com a jugador, vull que IDEA PARTY funcioni amb `game-service` aturat. | Servei, M9 | P0 | Fase 7 | [ ] |

Llegenda específica: `[ ]` pendent · `[x]` fet i verificat · `[~]` en curs · `[!]` bloquejat.

Aquestes històries no s'han d'assignar als sprints de §4 fins que es tanqui la decisió d'abast i
s'aprovi la Fase 1. Les decisions D-01…D-15 de `IDEA_PARTY.md` condicionen IP-02, IP-05, IP-07,
IP-09, IP-10, IP-11, IP-13, IP-15 i IP-17. La incoherència preexistent de US-18…US-21 es manté
fora d'aquesta ampliació.
