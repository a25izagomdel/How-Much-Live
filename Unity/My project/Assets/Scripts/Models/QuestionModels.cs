using Newtonsoft.Json;

namespace HowMuch.Models
{
    /// <summary>
    /// Pregunta d'una ronda (`ROUND_STARTED.payload.question`).
    /// El backend no envia cap camp d'imatge: `imatge` no existeix al protocol
    /// real tot i que el Vue el consulta.
    /// </summary>
    public class QuestionDto
    {
        [JsonProperty("id_pregunta")] public int IdPregunta { get; set; }
        [JsonProperty("enunciat")] public string Enunciat { get; set; }
        [JsonProperty("minimo")] public int Minimo { get; set; }
        [JsonProperty("maximo")] public int Maximo { get; set; }
        [JsonProperty("unitat")] public string Unitat { get; set; }
    }

    /// <summary>Payload de `ROUND_STARTED`.</summary>
    public class RoundStartedPayload
    {
        [JsonProperty("nombre_ronda")] public int NombreRonda { get; set; }
        [JsonProperty("num_rondas")] public int NumRondas { get; set; }
        [JsonProperty("question")] public QuestionDto Question { get; set; }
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
    }
}
