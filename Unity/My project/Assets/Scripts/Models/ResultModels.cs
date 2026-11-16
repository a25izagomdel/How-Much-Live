using System.Collections.Generic;
using Newtonsoft.Json;

namespace HowMuch.Models
{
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
        [JsonProperty("valor_estimat")] public int? ValorEstimat { get; set; }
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
        [JsonProperty("resposta_correcta")] public int RespostaCorrecta { get; set; }
        [JsonProperty("unitat")] public string Unitat { get; set; }

        [JsonProperty("results")] public List<RoundResultRowDto> Results { get; set; } = new List<RoundResultRowDto>();

        [JsonProperty("classificacio")] public List<ClassificationRowDto> Classificacio { get; set; } =
            new List<ClassificationRowDto>();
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
    }
}
