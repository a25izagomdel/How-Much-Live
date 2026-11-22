using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using HowMuch.Models;
using HowMuch.Network;
using UnityEngine;

namespace HowMuch.Services
{
    /// <summary>
    /// Accés a l'API REST del game-service. Només fa servir els endpoints que
    /// existeixen al backend; no hi ha cap operació inventada.
    ///
    ///   GET    /api/categoria
    ///   POST   /api/rooms
    ///   GET    /api/rooms/:codi
    ///   DELETE /api/participants/:id (amb `x-rejoin-token`)
    ///   GET    /api/health
    /// </summary>
    public sealed class GameApiService
    {
        /// <summary>Capçalera privada que autoritza PATCH/DELETE de participants.</summary>
        private const string CapcaleraToken = "x-rejoin-token";

        private readonly HttpClient _http;
        private readonly string _baseUrl;

        public GameApiService(HttpClient http, NetworkConfig config)
        {
            _http = http ?? throw new ArgumentNullException(nameof(http));
            if (config == null) throw new ArgumentNullException(nameof(config));
            _baseUrl = config.HttpBase;
        }

        public async Task<List<CategoryDto>> GetCategoriesAsync(CancellationToken ct = default)
        {
            string text = await _http.GetAsync(Url("categoria"), ct);
            return ApiJson.Deserialize<List<CategoryDto>>(text) ?? new List<CategoryDto>();
        }

        public async Task<CreateRoomResponse> CreateRoomAsync(CreateRoomRequest peticio, CancellationToken ct = default)
        {
            string cos = await _http.PostAsync(Url("rooms"), ApiJson.Serialize(peticio), ct);
            CreateRoomResponse resposta = ApiJson.Deserialize<CreateRoomResponse>(cos);

            if (resposta == null || string.IsNullOrWhiteSpace(resposta.CodiPartida))
                throw new ApiException(0, "El servidor no ha retornat el codi de la sala.");

            return resposta;
        }

        public async Task<RoomInfoDto> GetRoomAsync(string codiPartida, CancellationToken ct = default)
        {
            string text = await _http.GetAsync(Url($"rooms/{Uri.EscapeDataString(codiPartida)}"), ct);
            return ApiJson.Deserialize<RoomInfoDto>(text);
        }

        public async Task<HealthDto> GetHealthAsync(CancellationToken ct = default)
        {
            string text = await _http.GetAsync(Url("health"), ct);
            return ApiJson.Deserialize<HealthDto>(text);
        }

        /// <summary>
        /// Baixa el participant amb la capçalera privada `x-rejoin-token` que
        /// exigeix el backend (el mateix token rebut a `joined` / `POST /api/rooms`).
        /// El backend respon 409 si el participant ja ha respost alguna ronda
        /// (FK `RESPUESTA.id_participant` és RESTRICT): es considera que pot sortir.
        ///
        /// Si no hi ha token (p. ex. una sessió antiga sense token en sortir), no
        /// fem la petició: el servidor la rebutjaria i el client només ha de
        /// tancar el socket i netejar l'estat local. El WebSocket ja ha fet
        /// servir el token per identificar el participant durant la partida.
        /// </summary>
        public async Task DeleteParticipantAsync(int idParticipant, string token, CancellationToken ct = default)
        {
            if (string.IsNullOrWhiteSpace(token)) return;

            await _http.DeleteAsync(Url($"participants/{idParticipant}"), CapcaleraToken, token, ct);
        }

        private string Url(string ruta)
        {
            if (string.IsNullOrWhiteSpace(_baseUrl))
                throw new InvalidOperationException(
                    "La URL de l'API és buida. Revisa el NetworkConfig assignat al GameManager.");

            return $"{_baseUrl}/{ruta}";
        }
    }
}
