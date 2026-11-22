using System.Collections.Generic;
using Newtonsoft.Json;

namespace HowMuch.Models
{
    // Models de sala i partida. Els noms de les propietats C# són descriptius i
    // cada camp porta el nom exacte del protocol a [JsonProperty].

    /// <summary>Fila de `GET /api/categoria`.</summary>
    public class CategoryDto
    {
        [JsonProperty("id_categoria")] public int IdCategoria { get; set; }
        [JsonProperty("nom_categoria")] public string NomCategoria { get; set; }
        [JsonProperty("num_preguntas")] public int? NumPreguntas { get; set; }
    }

    /// <summary>Cos de `POST /api/rooms`.</summary>
    public class CreateRoomRequest
    {
        [JsonProperty("nom")] public string Nom { get; set; }
        [JsonProperty("id_categoria")] public int IdCategoria { get; set; }
        [JsonProperty("num_rondas")] public int NumRondas { get; set; }
        [JsonProperty("num_participants")] public int NumParticipants { get; set; } = 5;
    }

    /// <summary>Resposta 201 de `POST /api/rooms`.</summary>
    public class CreateRoomResponse
    {
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("id_participant")] public int? IdParticipant { get; set; }
        [JsonProperty("token")] public string Token { get; set; }
        [JsonProperty("partida")] public PartidaDto Partida { get; set; }
    }

    public class PartidaDto
    {
        [JsonProperty("id_partida")] public int IdPartida { get; set; }
        [JsonProperty("estat")] public string Estat { get; set; }
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("data_inici")] public string DataInici { get; set; }
        [JsonProperty("id_categoria")] public int IdCategoria { get; set; }
        [JsonProperty("num_rondas")] public int NumRondas { get; set; }
        [JsonProperty("num_participants")] public int NumParticipants { get; set; }
        [JsonProperty("rondes")] public List<RondaDto> Rondes { get; set; }
    }

    public class RondaDto
    {
        [JsonProperty("id_ronda")] public int IdRonda { get; set; }
        [JsonProperty("nombre_ronda")] public int NombreRonda { get; set; }
        [JsonProperty("estat")] public string Estat { get; set; }
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("id_pregunta")] public int IdPregunta { get; set; }
    }

    /// <summary>`GET /api/rooms/:codi`.</summary>
    public class RoomInfoDto
    {
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("estat")] public string Estat { get; set; }
        [JsonProperty("count")] public int Count { get; set; }
        [JsonProperty("hostId")] public string HostId { get; set; }
    }

    /// <summary>`GET /api/health`.</summary>
    public class HealthDto
    {
        [JsonProperty("ok")] public bool Ok { get; set; }
        [JsonProperty("rooms")] public int Rooms { get; set; }
    }

    /// <summary>Payload del missatge WebSocket `ERROR`.</summary>
    public class ServerErrorDto
    {
        [JsonProperty("code")] public string Code { get; set; }
        [JsonProperty("message")] public string Message { get; set; }
    }

    /// <summary>Jugador dins de `ROOM_STATE`.</summary>
    public class PlayerDto
    {
        [JsonProperty("playerId")] public string PlayerId { get; set; }
        [JsonProperty("id_participant")] public int IdParticipant { get; set; }
        [JsonProperty("nom")] public string Nom { get; set; }
        [JsonProperty("role")] public string Role { get; set; }
        [JsonProperty("listo")] public bool Listo { get; set; }
        [JsonProperty("punts")] public int Punts { get; set; }
        // `ROOM_STATE.jugadors[].haRespost` (snapshot de qui ja ha votat).
        [JsonProperty("haRespost")] public bool HaRespost { get; set; }

        public bool EsHost => Role == "host";
    }

    /// <summary>
    /// Payload de `joined` (només al participant que acaba d'entrar).
    /// El token privat s'ha de desar per poder reentrar amb `JOIN_ROOM`.
    /// A més de la identitat, porta el snapshot per reconstruir la pantalla
    /// després d'un F5/reconnexió (estat, ronda, pregunta, resultats i classificació).
    /// </summary>
    public class JoinedPayload
    {
        [JsonProperty("playerId")] public string PlayerId { get; set; }
        [JsonProperty("id_participant")] public int? IdParticipant { get; set; }
        [JsonProperty("nom")] public string Nom { get; set; }
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("role")] public string Role { get; set; }
        [JsonProperty("punts")] public int Punts { get; set; }
        [JsonProperty("listo")] public bool Listo { get; set; }
        [JsonProperty("token")] public string Token { get; set; }

        // ----- Snapshot de reconnexió -----
        // `esperant` | `en curs` | `acabada` (enum de PARTIDA.estat).
        [JsonProperty("estat")] public string Estat { get; set; }
        [JsonProperty("ronda")] public int Ronda { get; set; }
        [JsonProperty("num_rondas")] public int NumRondas { get; set; }
        [JsonProperty("pregunta")] public QuestionDto Pregunta { get; set; }
        // Cert si aquest jugador ja ha enviat la resposta de la ronda oberta.
        [JsonProperty("jaHaRespost")] public bool JaHaRespost { get; set; }
        // Mateixa forma que `ROUND_RESULTS.payload`; només si la ronda és tancada.
        [JsonProperty("resultats")] public RoundResultsPayload Resultats { get; set; }
        [JsonProperty("classificacioFinal")] public List<ClassificationRowDto> ClassificacioFinal { get; set; }

        // ----- Temporitzadors additius -----
        // El servidor és l'única autoritat: deadlines absoluts en epoch-ms i
        // l'hora d'emissió (`ara_servidor_ms`) per descomptar el retard de xarxa.
        // Són null quan el snapshot no té ni pregunta oberta ni resultats.
        [JsonProperty("deadline_vot")] public long? DeadlineVot { get; set; }
        [JsonProperty("durada_vot_ms")] public long? DuradaVotMs { get; set; }
        [JsonProperty("deadline_resultats")] public long? DeadlineResultats { get; set; }
        [JsonProperty("durada_resultats_ms")] public long? DuradaResultatsMs { get; set; }
        [JsonProperty("ara_servidor_ms")] public long AraServidorMs { get; set; }
    }

    /// <summary>Payload de `ROOM_STATE`.</summary>
    public class RoomStatePayload
    {
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("count")] public int Count { get; set; }
        [JsonProperty("answered")] public int Answered { get; set; }
        [JsonProperty("jugadors")] public List<PlayerDto> Jugadors { get; set; } = new List<PlayerDto>();
    }

    /// <summary>
    /// Pregunta d'una ronda (`ROUND_STARTED.payload.question`).
    /// El backend no envia cap camp d'imatge: `imatge` no existeix al protocol
    /// real tot i que el Vue el consulta.
    /// </summary>
    public class QuestionDto
    {
        [JsonProperty("id_pregunta")] public int IdPregunta { get; set; }
        [JsonProperty("enunciat")] public string Enunciat { get; set; }
        // PREGUNTA.minimo/maximo són BIGINT a init.sql: long evita desbordaments.
        [JsonProperty("minimo")] public long Minimo { get; set; }
        [JsonProperty("maximo")] public long Maximo { get; set; }
        [JsonProperty("unitat")] public string Unitat { get; set; }
    }

    /// <summary>Payload de `ROUND_STARTED`.</summary>
    public class RoundStartedPayload
    {
        [JsonProperty("nombre_ronda")] public int NombreRonda { get; set; }
        [JsonProperty("num_rondas")] public int NumRondas { get; set; }
        [JsonProperty("question")] public QuestionDto Question { get; set; }
        [JsonProperty("deadline_vot")] public long? DeadlineVot { get; set; }
        [JsonProperty("durada_vot_ms")] public long? DuradaVotMs { get; set; }
        [JsonProperty("ara_servidor_ms")] public long AraServidorMs { get; set; }
    }

    /// <summary>Payload de `ANSWER_RECEIVED`.</summary>
    public class AnswerReceivedPayload
    {
        [JsonProperty("accepted")] public bool Accepted { get; set; }
    }

    /// <summary>Payload de `VOTE_PROGRESS` (sense els valors dels altres jugadors).</summary>
    public class VoteProgressPayload
    {
        [JsonProperty("answered")] public int Answered { get; set; }
        [JsonProperty("total")] public int Total { get; set; }
        [JsonProperty("deadline_vot")] public long? DeadlineVot { get; set; }
        [JsonProperty("durada_vot_ms")] public long? DuradaVotMs { get; set; }
        [JsonProperty("ara_servidor_ms")] public long AraServidorMs { get; set; }
    }

    /// <summary>
    /// Fila de `ROUND_RESULTS.payload.results`.
    /// `valor_estimat` i `posicio` són nuls quan el jugador no ha respost.
    /// El backend encara no envia `distancia`.
    /// </summary>
    public class RoundResultRowDto
    {
        [JsonProperty("playerId")] public string PlayerId { get; set; }
        [JsonProperty("id_participant")] public int IdParticipant { get; set; }
        [JsonProperty("nom")] public string Nom { get; set; }
        [JsonProperty("valor_estimat")] public long? ValorEstimat { get; set; }
        [JsonProperty("punts")] public int Punts { get; set; }
        [JsonProperty("posicio")] public int? Posicio { get; set; }
        [JsonProperty("total")] public int Total { get; set; }
    }

    /// <summary>Fila de classificació (`classificacio` a `ROUND_RESULTS` i `GAME_FINISH`).</summary>
    public class ClassificationRowDto
    {
        [JsonProperty("posicio")] public int Posicio { get; set; }
        [JsonProperty("playerId")] public string PlayerId { get; set; }
        [JsonProperty("id_participant")] public int IdParticipant { get; set; }
        [JsonProperty("nom")] public string Nom { get; set; }
        [JsonProperty("punts")] public int Punts { get; set; }
    }

    /// <summary>Payload de `ROUND_RESULTS`.</summary>
    public class RoundResultsPayload
    {
        [JsonProperty("id_ronda")] public int IdRonda { get; set; }
        [JsonProperty("nombre_ronda")] public int NombreRonda { get; set; }
        [JsonProperty("enunciat")] public string Enunciat { get; set; }
        [JsonProperty("resposta_correcta")] public long RespostaCorrecta { get; set; }
        [JsonProperty("unitat")] public string Unitat { get; set; }

        [JsonProperty("results")] public List<RoundResultRowDto> Results { get; set; } = new List<RoundResultRowDto>();

        [JsonProperty("classificacio")] public List<ClassificationRowDto> Classificacio { get; set; } =
            new List<ClassificationRowDto>();

        [JsonProperty("deadline_resultats")] public long? DeadlineResultats { get; set; }
        [JsonProperty("durada_resultats_ms")] public long? DuradaResultatsMs { get; set; }
        [JsonProperty("ara_servidor_ms")] public long AraServidorMs { get; set; }
    }

    /// <summary>Payload de `GAME_FINISH`.</summary>
    public class GameFinishPayload
    {
        [JsonProperty("classificacio")] public List<ClassificationRowDto> Classificacio { get; set; } =
            new List<ClassificationRowDto>();
    }

    /// <summary>
    /// Payload de `NEW_GAME`. El servidor l'envia a tota la sala antiga;
    /// `id_participant_host` només s'ha de fer servir si ets l'amfitrió.
    /// </summary>
    public class NewGamePayload
    {
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("id_participant_host")] public int? IdParticipantHost { get; set; }
        // Només arriba amb valor a l'amfitrió de la sala nova.
        [JsonProperty("token")] public string Token { get; set; }
    }
}
