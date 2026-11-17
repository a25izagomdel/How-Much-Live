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
}
