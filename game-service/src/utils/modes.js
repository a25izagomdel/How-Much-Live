// Modes de joc disponibles. Els valors són part del protocol WebSocket i del
// cos de POST /api/rooms: no canviar-los sense actualitzar el client Vue.
const MODES = Object.freeze({
  CLASIC: "clasic",
  IMPOSTOR: "impostor",
  CONTRARELLOTGE: "contrarellotge",
});

const MODE_PER_DEFECTE = MODES.CLASIC;

const esModeValid = (mode) => Object.values(MODES).includes(mode);

module.exports = { MODES, MODE_PER_DEFECTE, esModeValid };
