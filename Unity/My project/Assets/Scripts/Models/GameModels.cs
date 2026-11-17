using System.Collections.Generic;
using Newtonsoft.Json;

namespace HowMuch.Models
{
    // Models JSON del protocol HTTP i WebSocket de HOW MUCH?! LIVE.

    // ----- HTTP REST -----

    public class CategoryDto
    {
        [JsonProperty("id_categoria")] public int IdCategoria { get; set; }
        [JsonProperty("nom_categoria")] public string NomCategoria { get; set; }
        [JsonProperty("num_preguntas")] public int? NumPreguntas { get; set; }
    }

    public class CreateRoomRequest
    {
        [JsonProperty("nom")] public string Nom { get; set; }
        [JsonProperty("id_categoria")] public int IdCategoria { get; set; }
        [JsonProperty("num_rondas")] public int NumRondas { get; set; }
        [JsonProperty("num_participants")] public int NumParticipants { get; set; } = 5;
    }

    public class CreateRoomResponse
    {
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("id_participant")] public int? IdParticipant { get; set; }
    }

    public class HealthDto
    {
        [JsonProperty("ok")] public bool Ok { get; set; }
        [JsonProperty("rooms")] public int Rooms { get; set; }
    }

    // ----- WebSocket: Sala i Jugadors -----

    public class PlayerDto
    {
        [JsonProperty("playerId")] public string PlayerId { get; set; }
        [JsonProperty("id_participant")] public int IdParticipant { get; set; }
        [JsonProperty("nom")] public string Nom { get; set; }
        [JsonProperty("role")] public string Role { get; set; }
        [JsonProperty("listo")] public bool Listo { get; set; }
        [JsonProperty("punts")] public int Punts { get; set; }

        public bool EsHost => Role == "host";
    }

    public class JoinedPayload
    {
        [JsonProperty("playerId")] public string PlayerId { get; set; }
        [JsonProperty("id_participant")] public int? IdParticipant { get; set; }
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("role")] public string Role { get; set; }
        [JsonProperty("punts")] public int Punts { get; set; }
        [JsonProperty("listo")] public bool Listo { get; set; }
    }

    public class RoomStatePayload
    {
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("count")] public int Count { get; set; }
        [JsonProperty("jugadors")] public List<PlayerDto> Jugadors { get; set; } = new List<PlayerDto>();
    }

    // ----- WebSocket: Pregunta i Votació -----

    public class QuestionDto
    {
        [JsonProperty("id_pregunta")] public int IdPregunta { get; set; }
        [JsonProperty("enunciat")] public string Enunciat { get; set; }
        [JsonProperty("minimo")] public int Minimo { get; set; }
        [JsonProperty("maximo")] public int Maximo { get; set; }
        [JsonProperty("unitat")] public string Unitat { get; set; }
    }

    public class RoundStartedPayload
    {
        [JsonProperty("nombre_ronda")] public int NombreRonda { get; set; }
        [JsonProperty("num_rondas")] public int NumRondas { get; set; }
        [JsonProperty("question")] public QuestionDto Question { get; set; }
    }

    public class AnswerReceivedPayload
    {
        [JsonProperty("accepted")] public bool Accepted { get; set; }
    }

    public class VoteProgressPayload
    {
        [JsonProperty("answered")] public int Answered { get; set; }
        [JsonProperty("total")] public int Total { get; set; }
    }

    // ----- WebSocket: Resultats, Classificació i Errors -----

    public class RoundResultRowDto
    {
        [JsonProperty("playerId")] public string PlayerId { get; set; }
        [JsonProperty("id_participant")] public int IdParticipant { get; set; }
        [JsonProperty("nom")] public string Nom { get; set; }
        [JsonProperty("valor_estimat")] public int? ValorEstimat { get; set; }
        [JsonProperty("punts")] public int Punts { get; set; }
        [JsonProperty("posicio")] public int? Posicio { get; set; }
        [JsonProperty("total")] public int Total { get; set; }
    }

    public class ClassificationRowDto
    {
        [JsonProperty("posicio")] public int Posicio { get; set; }
        [JsonProperty("playerId")] public string PlayerId { get; set; }
        [JsonProperty("id_participant")] public int IdParticipant { get; set; }
        [JsonProperty("nom")] public string Nom { get; set; }
        [JsonProperty("punts")] public int Punts { get; set; }
    }

    public class RoundResultsPayload
    {
        [JsonProperty("id_ronda")] public int IdRonda { get; set; }
        [JsonProperty("nombre_ronda")] public int NombreRonda { get; set; }
        [JsonProperty("enunciat")] public string Enunciat { get; set; }
        [JsonProperty("resposta_correcta")] public int RespostaCorrecta { get; set; }
        [JsonProperty("unitat")] public string Unitat { get; set; }
        [JsonProperty("results")] public List<RoundResultRowDto> Results { get; set; } = new List<RoundResultRowDto>();
        [JsonProperty("classificacio")] public List<ClassificationRowDto> Classificacio { get; set; } = new List<ClassificationRowDto>();
    }

    public class GameFinishPayload
    {
        [JsonProperty("classificacio")] public List<ClassificationRowDto> Classificacio { get; set; } = new List<ClassificationRowDto>();
    }

    public class NewGamePayload
    {
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("id_participant_host")] public int? IdParticipantHost { get; set; }
    }

    public class ServerErrorDto
    {
        [JsonProperty("code")] public string Code { get; set; }
        [JsonProperty("message")] public string Message { get; set; }
    }
}
