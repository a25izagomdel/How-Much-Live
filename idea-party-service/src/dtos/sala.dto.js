const { z } = require("zod");

// D-07: valors per defecte i rangs tancats. .strict() impedeix que el client
// injecti mode, posicio, simbol, token ni cap camp desconegut en l'alta.
const CrearSalaDTO = z.object({
    nom: z.string().trim().min(1).max(40),
    id_categoria: z.number().int().positive().nullable().optional().default(null),
    longitud_taulell: z.number().int().min(2).max(100).default(20),
    num_torns: z.number().int().min(1).max(100).default(10)
}).strict();

const CodiSalaDTO = z.object({
    codi_partida: z.string().regex(/^[A-Za-z0-9]{4}$/)
}).strict();

// Missatges client → servidor: formats plans, sense embolcall {type,payload}.
const JoinRoomDTO = z.object({
    type: z.literal("JOIN_ROOM"),
    codi_partida: z.string().regex(/^[A-Za-z0-9]{4}$/),
    nom: z.string().trim().min(1).max(40).optional(),
    id_participant: z.number().int().positive().optional(),
    token: z.string().min(1).max(64).optional()
}).strict();

const ReadyDTO = z.object({
    type: z.literal("ready"),
    ready: z.boolean()
}).strict();

const StartGameDTO = z.object({
    type: z.literal("START_GAME")
}).strict();

// Fase 3. El client envia SEMPRE una cadena decimal: un number ja hauria
// perdut precisió per sobre de 2^53. El rang BIGINT es valida al servei amb
// aBigInt() (→ INVALID_ANSWER); aquí només es valida la forma. .strict()
// rebutja distancia, posicio, tirades, resposta_correcta o camps calculats.
const SUBMIT_ANSWER_DTO = z.object({
    type: z.literal("SUBMIT_ANSWER"),
    valor_estimat: z.string()
        .regex(/^-?\d{1,19}$/, "valor_estimat ha de ser una cadena decimal entera")
}).strict();

const END_TURN_DTO = z.object({
    type: z.literal("END_TURN")
}).strict();

// Fase 4: ROLL_DICE és només una petició. .strict() rebutja qualsevol intent
// del client d'imposar valor del dau, posició, punts, mode o token.
const ROLL_DICE_DTO = z.object({
    type: z.literal("ROLL_DICE")
}).strict();

const SubmitAnswerDTO = SUBMIT_ANSWER_DTO;
const EndTurnDTO = END_TURN_DTO;
const RollDiceDTO = ROLL_DICE_DTO;

const MISSATGES_SUPORTATS = new Set([
    "JOIN_ROOM", "ready", "START_GAME", "SUBMIT_ANSWER", "END_TURN", "ROLL_DICE"
]);

// Aquests tipus continuen fora de l'abast: s'han de respondre amb
// MESSAGE_TYPE_ERROR, no pas ignorar-los ni reinterpretar-los.
const MISSATGES_NO_IMPLEMENTATS = new Set([
    "NEW_GAME", "SET_MODE"
]);

function parseMissatge(missatge) {
    if (!missatge || typeof missatge !== "object" || Array.isArray(missatge)) {
        return null;
    }
    if (typeof missatge.type !== "string" || !MISSATGES_SUPORTATS.has(missatge.type)) {
        return null;
    }

    switch (missatge.type) {
        case "JOIN_ROOM": return JoinRoomDTO.safeParse(missatge);
        case "ready": return ReadyDTO.safeParse(missatge);
        case "START_GAME": return StartGameDTO.safeParse(missatge);
        case "SUBMIT_ANSWER": return SUBMIT_ANSWER_DTO.safeParse(missatge);
        case "END_TURN": return END_TURN_DTO.safeParse(missatge);
        case "ROLL_DICE": return ROLL_DICE_DTO.safeParse(missatge);
        default: return null;
    }
}

// El token només viatja en el snapshot privat `joined`; cap altra resposta
// pública pot incloure'l. Aquest DTO és la barrera explícita.
function RespostaSalaDTO(sala) {
    return {
        codi_partida: sala.codi_partida,
        estat: sala.estat,
        count: sala.count,
        hostId: sala.hostId,
        configuracio: sala.configuracio,
        mode: "idea-party"
    };
}

module.exports = {
    CrearSalaDTO,
    CodiSalaDTO,
    JoinRoomDTO,
    ReadyDTO,
    StartGameDTO,
    SubmitAnswerDTO,
    EndTurnDTO,
    RollDiceDTO,
    MISSATGES_SUPORTATS,
    MISSATGES_NO_IMPLEMENTATS,
    parseMissatge,
    RespostaSalaDTO
};
