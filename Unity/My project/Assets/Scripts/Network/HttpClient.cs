using System;
using System.Collections.Generic;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.Networking;

namespace HowMuch.Network
{
    /// <summary>
    /// Client HTTP basat en <see cref="UnityWebRequest"/>.
    ///
    /// - Asíncron: les peticions no bloquegen el fil principal.
    /// - Gestiona JSON, capçaleres, codis d'estat, respostes buides i timeouts.
    /// - Tradueix el format d'error del backend (`{ error }` o `{ errors: [...] }`)
    ///   a un missatge llegible a <see cref="ApiException"/>.
    /// </summary>
    public sealed class HttpClient
    {
        private const int LongitudMaximaDetall = 200;

        private readonly int _timeoutSegons;

        public HttpClient(int timeoutSegons = 10)
        {
            _timeoutSegons = Mathf.Max(1, timeoutSegons);
        }

        public Task<string> GetAsync(string url, CancellationToken ct = default)
        {
            return EnviarAsync(UnityWebRequest.kHttpVerbGET, url, null, null, null, ct);
        }

        public Task<string> PostAsync(string url, string cosJson, CancellationToken ct = default)
        {
            return EnviarAsync(UnityWebRequest.kHttpVerbPOST, url, cosJson, null, null, ct);
        }

        public Task<string> PatchAsync(string url, string cosJson, CancellationToken ct = default)
        {
            return EnviarAsync("PATCH", url, cosJson, null, null, ct);
        }

        /// <summary>Variant amb una capçalera extra (p. ex. `x-rejoin-token`).</summary>
        public Task<string> PatchAsync(string url, string cosJson, string nomCapcalera, string valorCapcalera,
            CancellationToken ct = default)
        {
            return EnviarAsync("PATCH", url, cosJson, nomCapcalera, valorCapcalera, ct);
        }

        public Task<string> DeleteAsync(string url, CancellationToken ct = default)
        {
            return EnviarAsync(UnityWebRequest.kHttpVerbDELETE, url, null, null, null, ct);
        }

        /// <summary>Variant amb una capçalera extra (p. ex. `x-rejoin-token`).</summary>
        public Task<string> DeleteAsync(string url, string nomCapcalera, string valorCapcalera,
            CancellationToken ct = default)
        {
            return EnviarAsync(UnityWebRequest.kHttpVerbDELETE, url, null, nomCapcalera, valorCapcalera, ct);
        }

        private async Task<string> EnviarAsync(string metode, string url, string cosJson,
            string nomCapcalera, string valorCapcalera, CancellationToken ct)
        {
            if (string.IsNullOrWhiteSpace(url))
                throw new ArgumentException("Cal indicar una URL", nameof(url));

            ct.ThrowIfCancellationRequested();

            using (UnityWebRequest peticio = new UnityWebRequest(url, metode))
            {
                peticio.downloadHandler = new DownloadHandlerBuffer();
                peticio.timeout = _timeoutSegons;
                peticio.SetRequestHeader("Accept", "application/json");

                // Capçalera privada del contracte REST (x-rejoin-token). No es loga.
                if (!string.IsNullOrWhiteSpace(nomCapcalera) && valorCapcalera != null)
                    peticio.SetRequestHeader(nomCapcalera, valorCapcalera);

                if (!string.IsNullOrEmpty(cosJson))
                {
                    peticio.uploadHandler = new UploadHandlerRaw(Encoding.UTF8.GetBytes(cosJson));
                    peticio.SetRequestHeader("Content-Type", "application/json; charset=utf-8");
                }

                UnityWebRequestAsyncOperation operacio = peticio.SendWebRequest();

                // Cancel·lació: s'avorta la petició i es tradueix a OperationCanceledException.
                using (ct.Register(() =>
                {
                    if (!operacio.isDone) peticio.Abort();
                }))
                {
                    await EsperarOperacio(operacio);
                }

                if (ct.IsCancellationRequested)
                    throw new OperationCanceledException(ct);

                if (peticio.result != UnityWebRequest.Result.Success)
                    throw CrearExcepcio(peticio);

                return peticio.downloadHandler != null ? peticio.downloadHandler.text : string.Empty;
            }
        }

        /// <summary>
        /// Converteix una AsyncOperation en Task sense dependre de cap awaiter
        /// específic d'UnityWebRequest.
        /// </summary>
        private static Task EsperarOperacio(AsyncOperation operacio)
        {
            if (operacio.isDone) return Task.CompletedTask;

            TaskCompletionSource<bool> tcs = new TaskCompletionSource<bool>(
                TaskCreationOptions.RunContinuationsAsynchronously);

            operacio.completed += _ => tcs.TrySetResult(true);
            return tcs.Task;
        }

        private static ApiException CrearExcepcio(UnityWebRequest peticio)
        {
            long codi = peticio.responseCode;
            string cos = peticio.downloadHandler != null ? peticio.downloadHandler.text : string.Empty;

            if (peticio.result == UnityWebRequest.Result.ConnectionError || codi == 0)
            {
                string detall = Retallar(peticio.error);
                return new ApiException(0, $"No s'ha pogut connectar amb el servidor ({detall})", cos);
            }

            return new ApiException(codi, DescrivirError(codi, cos), cos);
        }

        /// <summary>
        /// El backend respon `{ error: "..." }` per als AppError i MySQL,
        /// i `{ errors: [{ path, message }] }` per als errors de zod.
        /// </summary>
        private static string DescrivirError(long codi, string cos)
        {
            if (string.IsNullOrWhiteSpace(cos))
                return $"Error HTTP {codi}";

            try
            {
                JObject objecte = JObject.Parse(cos);

                JToken error = objecte["error"];
                if (error != null && error.Type == JTokenType.String)
                    return error.Value<string>();

                if (objecte["errors"] is JArray errors && errors.Count > 0)
                {
                    List<string> missatges = new List<string>();
                    foreach (JToken item in errors)
                    {
                        string missatge = item["message"] != null ? item.Value<string>("message") : item.ToString();
                        if (!string.IsNullOrWhiteSpace(missatge)) missatges.Add(missatge);
                    }

                    if (missatges.Count > 0)
                        return string.Join(" · ", missatges);
                }
            }
            catch (JsonException)
            {
                // Resposta no JSON: es mostra un resum del text.
            }

            return $"Error HTTP {codi}: {Retallar(cos)}";
        }

        private static string Retallar(string text)
        {
            if (string.IsNullOrWhiteSpace(text)) return "sense detall";
            string net = text.Replace('\n', ' ').Replace('\r', ' ').Trim();
            return net.Length <= LongitudMaximaDetall ? net : net.Substring(0, LongitudMaximaDetall) + "…";
        }
    }

    /// <summary>Error HTTP o de xarxa retornat per HttpClient.</summary>
    public class ApiException : Exception
    {
        public long StatusCode { get; }
        public string CosResposta { get; }

        public bool EsErrorDeXarxa => StatusCode == 0;

        public ApiException(long statusCode, string missatge, string cosResposta = null)
            : base(missatge)
        {
            StatusCode = statusCode;
            CosResposta = cosResposta;
        }
    }
}
