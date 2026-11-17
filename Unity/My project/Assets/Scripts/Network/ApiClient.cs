using System;
using System.Collections.Generic;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using HowMuch.Models;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;

namespace HowMuch.Network
{
    /// <summary>Error d'una petició HTTP amb el codi d'estat del servidor.</summary>
    public class ApiException : Exception
    {
        public long StatusCode { get; }

        public ApiException(long statusCode, string missatge) : base(missatge)
        {
            StatusCode = statusCode;
        }
    }

    /// <summary>
    /// Client HTTP REST basat en <see cref="UnityWebRequest"/> i Newtonsoft.Json.
    /// Reuneix en una sola classe les crides REST reals del game-service:
    ///   GET    /api/health
    ///   GET    /api/categoria
    ///   POST   /api/rooms
    ///   DELETE /api/participants/:id
    /// </summary>
    public sealed class ApiClient
    {
        private readonly NetworkConfig _config;
        private readonly int _timeoutSegons;

        public ApiClient(NetworkConfig config, int timeoutSegons = 10)
        {
            _config = config ?? throw new ArgumentNullException(nameof(config));
            _timeoutSegons = Mathf.Max(1, timeoutSegons);
        }

        public async Task<HealthDto> GetHealthAsync(CancellationToken ct = default)
        {
            string json = await EnviarAsync(UnityWebRequest.kHttpVerbGET, Url("health"), null, ct);
            return Deserialitzar<HealthDto>(json);
        }

        public async Task<List<CategoryDto>> GetCategoriesAsync(CancellationToken ct = default)
        {
            string json = await EnviarAsync(UnityWebRequest.kHttpVerbGET, Url("categoria"), null, ct);
            return Deserialitzar<List<CategoryDto>>(json) ?? new List<CategoryDto>();
        }

        public async Task<CreateRoomResponse> CreateRoomAsync(CreateRoomRequest peticio, CancellationToken ct = default)
        {
            string body = JsonConvert.SerializeObject(peticio);
            string json = await EnviarAsync(UnityWebRequest.kHttpVerbPOST, Url("rooms"), body, ct);
            CreateRoomResponse resposta = Deserialitzar<CreateRoomResponse>(json);

            if (resposta == null || string.IsNullOrWhiteSpace(resposta.CodiPartida))
                throw new ApiException(0, "El servidor no ha retornat el codi de la sala.");

            return resposta;
        }

        public Task DeleteParticipantAsync(int idParticipant, CancellationToken ct = default)
        {
            return EnviarAsync(UnityWebRequest.kHttpVerbDELETE, Url($"participants/{idParticipant}"), null, ct);
        }

        private string Url(string ruta)
        {
            string baseUrl = _config.HttpBase;
            if (string.IsNullOrWhiteSpace(baseUrl))
                throw new InvalidOperationException("La URL de l'API és buida. Revisa el NetworkConfig.");

            return $"{baseUrl}/{ruta}";
        }

        private async Task<string> EnviarAsync(string metode, string url, string cosJson, CancellationToken ct)
        {
            ct.ThrowIfCancellationRequested();

            using (UnityWebRequest peticio = new UnityWebRequest(url, metode))
            {
                peticio.downloadHandler = new DownloadHandlerBuffer();
                peticio.timeout = _timeoutSegons;
                peticio.SetRequestHeader("Accept", "application/json");

                if (!string.IsNullOrEmpty(cosJson))
                {
                    peticio.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(cosJson));
                    peticio.SetRequestHeader("Content-Type", "application/json; charset=utf-8");
                }

                UnityWebRequestAsyncOperation op = peticio.SendWebRequest();

                using (ct.Register(() =>
                {
                    if (!op.isDone) peticio.Abort();
                }))
                {
                    await EsperarAsync(op);
                }

                if (ct.IsCancellationRequested)
                    throw new OperationCanceledException(ct);

                if (peticio.result != UnityWebRequest.Result.Success)
                    throw CrearExcepcio(peticio);

                return peticio.downloadHandler != null ? peticio.downloadHandler.text : string.Empty;
            }
        }

        private static Task EsperarAsync(AsyncOperation op)
        {
            if (op.isDone) return Task.CompletedTask;

            TaskCompletionSource<bool> tcs = new TaskCompletionSource<bool>(
                TaskCreationOptions.RunContinuationsAsynchronously);
            op.completed += _ => tcs.TrySetResult(true);
            return tcs.Task;
        }

        private static T Deserialitzar<T>(string json) where T : class
        {
            return string.IsNullOrWhiteSpace(json) ? null : JsonConvert.DeserializeObject<T>(json);
        }

        private static ApiException CrearExcepcio(UnityWebRequest peticio)
        {
            long codi = peticio.responseCode;
            string cos = peticio.downloadHandler != null ? peticio.downloadHandler.text : string.Empty;

            if (peticio.result == UnityWebRequest.Result.ConnectionError || codi == 0)
                return new ApiException(0, $"No s'ha pogut connectar amb el servidor ({peticio.error})");

            return new ApiException(codi, LlegirMissatgeError(codi, cos));
        }

        private static string LlegirMissatgeError(long codi, string cos)
        {
            if (string.IsNullOrWhiteSpace(cos)) return $"Error HTTP {codi}";

            try
            {
                JObject obj = JObject.Parse(cos);
                JToken error = obj["error"];
                if (error != null && error.Type == JTokenType.String)
                    return error.Value<string>();

                if (obj["errors"] is JArray errors && errors.Count > 0)
                {
                    List<string> missatges = new List<string>();
                    foreach (JToken item in errors)
                    {
                        string msg = item["message"]?.Value<string>();
                        if (!string.IsNullOrWhiteSpace(msg)) missatges.Add(msg);
                    }

                    if (missatges.Count > 0) return string.Join(" · ", missatges);
                }
            }
            catch (JsonException)
            {
                // Resposta no JSON: retornem el codi HTTP.
            }

            return $"Error HTTP {codi}";
        }
    }
}
