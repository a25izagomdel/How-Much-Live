using System.Collections.Generic;
using Newtonsoft.Json;

namespace HowMuch.Models
{
    /// <summary>Jugador dins de `ROOM_STATE`.</summary>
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

    /// <summary>
    /// Payload de `joined` (només al participant que acaba d'entrar).
    /// Atenció: el backend NO hi envia `nom`; es conserva el que ha escrit l'usuari.
    /// </summary>
    public class JoinedPayload
    {
        [JsonProperty("playerId")] public string PlayerId { get; set; }
        [JsonProperty("id_participant")] public int? IdParticipant { get; set; }
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("role")] public string Role { get; set; }
        [JsonProperty("punts")] public int Punts { get; set; }
        [JsonProperty("listo")] public bool Listo { get; set; }
    }

    /// <summary>Payload de `ROOM_STATE`.</summary>
    public class RoomStatePayload
    {
        [JsonProperty("codi_partida")] public string CodiPartida { get; set; }
        [JsonProperty("count")] public int Count { get; set; }
        [JsonProperty("jugadors")] public List<PlayerDto> Jugadors { get; set; } = new List<PlayerDto>();
    }
}
