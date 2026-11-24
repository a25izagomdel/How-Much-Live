using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.Networking;

// NOTA DE COMPATIBILITAT
// La classe conserva el nom `WebSocketClient` i el fitxer `WebSocketClient.cs` perquè
// `Assets/Scenes/SampleScene.unity` referencia el MonoScript pel GUID del seu `.meta`
// (d3327faa04b09f04e9ff289920c078c7) i Unity exigeix que el nom de la classe coincideixi
// amb el nom del fitxer per poder-lo adjuntar. La semàntica, però, ja no és WebSocket:
// ara és un client HTTP del `service-manager` basat en `UnityWebRequest`.
// No s'obre cap connexió WebSocket ni s'envia cap ordre al servidor WS de la demo.

/// <summary>
/// Client HTTP únic del `service-manager`. Tota la comunicació REST passa per aquí:
/// `GET /services`, `GET /services/:name`, `POST /services/:name/:action`,
/// `GET /services/:name/logs` i `GET /services/:name/alerts`.
///
/// La URL base ve de <see cref="ServiceManagerConfig"/>. La contrasenya s'injecta en temps
/// d'execució amb <see cref="SetPassword"/> i s'envia a la capçalera `x-manager-password`.
/// Mai s'escriuen payloads, URLs amb credencials ni la pròpia contrasenya als logs.
///
/// Les rutes de control/logs/alertes formen part del contracte previst per al gestor M9
/// (vegeu docs 00 i 03): el `service-manager` actual només té registre + health i encara
/// no les implementa. Aquest client no afegeix cap servidor ni cap protocol nou.
/// </summary>
public class WebSocketClient : MonoBehaviour
{
    private const int TimeoutSegons = 10;
    private const int TailPerDefecte = 200;
    private const int TailMaxim = 1000;
    private const string NomCapcaleraPassword = "x-manager-password";

    // Aliases del client antic (iniciar/parar/reiniciar) cap a les accions REST previstes.
    private static readonly Dictionary<string, string> Accions = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
    {
        { "start", "start" },
        { "iniciar", "start" },
        { "stop", "stop" },
        { "parar", "stop" },
        { "restart", "restart" },
        { "reiniciar", "restart" }
    };

    private ServiceManagerConfig _config;
    private CancellationTokenSource _cancelacio;
    private string _password = string.Empty;

    /// <summary>URL base activa, sense barra final. No conté secrets.</summary>
    public string HttpBase
    {
        get
        {
            ServiceManagerConfig config = AssegurarConfig();
            return config != null ? config.HttpBase : string.Empty;
        }
    }

    /// <summary>Nom de l'entorn actiu, per mostrar-lo a la interfície.</summary>
    public string EntornNom
    {
        get
        {
            ServiceManagerConfig config = AssegurarConfig();
            return config != null ? config.EntornActiu.ToString() : "desconegut";
        }
    }

    private CancellationToken Token => _cancelacio != null ? _cancelacio.Token : CancellationToken.None;

    private void Awake()
    {
        AssegurarInicialitzat();
    }

    /// <summary>La contrasenya només es desa en memòria; passar null o buit la esborra.</summary>
    public void SetPassword(string password)
    {
        _password = string.IsNullOrWhiteSpace(password) ? string.Empty : password.Trim();
    }

    public void ClearPassword()
    {
        SetPassword(null);
    }

    /// <summary>GET /services. Admet tant un array arrel com `{ services: [...] }`.</summary>
    public async Task<ManagerServiceInfo[]> GetServicesAsync(CancellationToken ct = default)
    {
        AssegurarInicialitzat();
        using (CancellationTokenSource unit = CancellationTokenSource.CreateLinkedTokenSource(Token, ct))
        {
            string cos = await EnviarAsync(UnityWebRequest.kHttpVerbGET, "/services", null, unit.Token);
            return ParsejarServeis(cos);
        }
    }

    /// <summary>GET /services/:name.</summary>
    public async Task<ManagerServiceInfo> GetServiceAsync(string name, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new ArgumentException("Cal indicar el nom del servei.", nameof(name));

        AssegurarInicialitzat();
        using (CancellationTokenSource unit = CancellationTokenSource.CreateLinkedTokenSource(Token, ct))
        {
            string cos = await EnviarAsync(UnityWebRequest.kHttpVerbGET,
                "/services/" + Escapar(name), null, unit.Token);

            ManagerServiceInfo servei;
            try
            {
                servei = JsonUtility.FromJson<ManagerServiceInfo>(cos);
            }
            catch (ArgumentException)
            {
                throw new ServiceManagerApiException(0, "La resposta del gestor de serveis no té el format esperat.");
            }

            if (servei == null || string.IsNullOrWhiteSpace(servei.name))
                throw new ServiceManagerApiException(0, "El gestor no ha retornat cap servei.");

            return servei;
        }
    }

    /// <summary>
    /// GET /services/:name/status. Retorna l'estat real del contenidor (`running`, `exited`, …).
    /// El registre `/services/:name` només ofereix l'estat de salut (`online`/`offline`).
    /// </summary>
    public async Task<string> GetServiceStatusAsync(string name, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new ArgumentException("Cal indicar el nom del servei.", nameof(name));

        AssegurarInicialitzat();
        using (CancellationTokenSource unit = CancellationTokenSource.CreateLinkedTokenSource(Token, ct))
        {
            string cos = await EnviarAsync(UnityWebRequest.kHttpVerbGET,
                "/services/" + Escapar(name) + "/status", null, unit.Token);

            try
            {
                RespostaEstat resposta = JsonUtility.FromJson<RespostaEstat>(cos);
                string estat = resposta != null
                    ? PrimerNoBuit(resposta.status, resposta.output, resposta.container_status)
                    : null;
                return estat ?? "desconegut";
            }
            catch (ArgumentException)
            {
                throw new ServiceManagerApiException(0, "La resposta d'estat no té el format esperat.");
            }
        }
    }

    /// <summary>
    /// POST /services/:name/start | /stop | /restart.
    /// Accepta també les accions històriques `iniciar`, `parar` i `reiniciar`.
    /// </summary>
    public async Task ControlAsync(string name, string action, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new ArgumentException("Cal indicar el nom del servei.", nameof(name));

        string accio;
        if (action == null || !Accions.TryGetValue(action.Trim(), out accio))
            throw new ArgumentException("Acció no permesa. Les accions vàlides són start, stop i restart.", nameof(action));

        AssegurarInicialitzat();
        using (CancellationTokenSource unit = CancellationTokenSource.CreateLinkedTokenSource(Token, ct))
        {
            await EnviarAsync(UnityWebRequest.kHttpVerbPOST,
                "/services/" + Escapar(name) + "/" + accio, null, unit.Token);
        }
    }

    /// <summary>GET /services/:name/logs?tail=N. Retorna el text de logs normalitzat.</summary>
    public async Task<string> GetLogsAsync(string name, int tail = TailPerDefecte, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new ArgumentException("Cal indicar el nom del servei.", nameof(name));

        int truncatedTail = Mathf.Clamp(tail, 1, TailMaxim);
        AssegurarInicialitzat();
        using (CancellationTokenSource unit = CancellationTokenSource.CreateLinkedTokenSource(Token, ct))
        {
            string cos = await EnviarAsync(UnityWebRequest.kHttpVerbGET,
                "/services/" + Escapar(name) + "/logs?tail=" + truncatedTail, null, unit.Token);
            return ParsejarLogs(cos);
        }
    }

    /// <summary>GET /services/:name/alerts. Retorna zero o més missatges d'alerta.</summary>
    public async Task<string[]> GetAlertsAsync(string name, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(name)) throw new ArgumentException("Cal indicar el nom del servei.", nameof(name));

        AssegurarInicialitzat();
        using (CancellationTokenSource unit = CancellationTokenSource.CreateLinkedTokenSource(Token, ct))
        {
            string cos = await EnviarAsync(UnityWebRequest.kHttpVerbGET,
                "/services/" + Escapar(name) + "/alerts", null, unit.Token);
            return ParsejarAlertes(cos);
        }
    }

    private async Task<string> EnviarAsync(string metode, string ruta, string cosJson, CancellationToken ct)
    {
        string baseUrl = HttpBase;
        if (string.IsNullOrWhiteSpace(baseUrl))
            throw new InvalidOperationException("No hi ha cap URL base configurada per al gestor de serveis.");

        ct.ThrowIfCancellationRequested();

        string url = baseUrl + "/" + ruta.TrimStart('/');
        using (UnityWebRequest peticio = new UnityWebRequest(url, metode))
        {
            peticio.downloadHandler = new DownloadHandlerBuffer();
            peticio.timeout = TimeoutSegons;
            peticio.SetRequestHeader("Accept", "application/json");

            // Capçalera privada del gestor. No es loga en cap cas.
            if (!string.IsNullOrWhiteSpace(_password))
                peticio.SetRequestHeader(NomCapcaleraPassword, _password);

            if (!string.IsNullOrEmpty(cosJson))
            {
                peticio.uploadHandler = new UploadHandlerRaw(System.Text.Encoding.UTF8.GetBytes(cosJson));
                peticio.SetRequestHeader("Content-Type", "application/json; charset=utf-8");
            }

            UnityWebRequestAsyncOperation operacio = peticio.SendWebRequest();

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

            string cos = peticio.downloadHandler != null ? peticio.downloadHandler.text : string.Empty;
            ComprovarErrorEnCos(cos, peticio.responseCode);
            return cos;
        }
    }

    /// <summary>Converteix l'AsyncOperation en Task amb el patró TaskCompletionSource.</summary>
    private static Task EsperarOperacio(AsyncOperation operacio)
    {
        if (operacio.isDone) return Task.CompletedTask;

        TaskCompletionSource<bool> tcs = new TaskCompletionSource<bool>(
            TaskCreationOptions.RunContinuationsAsynchronously);

        operacio.completed += _ => tcs.TrySetResult(true);
        return tcs.Task;
    }

    private static ServiceManagerApiException CrearExcepcio(UnityWebRequest peticio)
    {
        long codi = peticio.responseCode;

        if (peticio.result == UnityWebRequest.Result.ConnectionError || codi == 0)
            return new ServiceManagerApiException(0,
                "No s'ha pogut connectar amb el gestor de serveis. Comprova l'entorn i la URL base.");

        string missatge = ExtreureError(peticio.downloadHandler != null ? peticio.downloadHandler.text : null);
        return new ServiceManagerApiException(codi,
            missatge ?? ("Error HTTP " + codi + " del gestor de serveis."));
    }

    /// <summary>Llegeix només el camp `error` del JSON; no retorna ni loga el payload complet.</summary>
    private static string ExtreureError(string cos)
    {
        if (string.IsNullOrWhiteSpace(cos) || !cos.TrimStart().StartsWith("{")) return null;

        try
        {
            RespostaError resposta = JsonUtility.FromJson<RespostaError>(cos);
            if (resposta != null && !string.IsNullOrWhiteSpace(resposta.error))
                return resposta.error.Trim();
        }
        catch (ArgumentException)
        {
            // Cos no JSON: es retorna un missatge genèric sense exponer la resposta.
        }

        return null;
    }

    private static void ComprovarErrorEnCos(string cos, long codi)
    {
        string missatge = ExtreureError(cos);
        if (missatge != null)
            throw new ServiceManagerApiException(codi, missatge);
    }

    private static ManagerServiceInfo[] ParsejarServeis(string cos)
    {
        string net = cos == null ? string.Empty : cos.Trim();
        if (net.Length == 0) return Array.Empty<ManagerServiceInfo>();

        try
        {
            if (net[0] == '[')
            {
                LlistaServeis llista = JsonUtility.FromJson<LlistaServeis>("{\"services\":" + net + "}");
                return llista != null && llista.services != null
                    ? llista.services
                    : Array.Empty<ManagerServiceInfo>();
            }

            if (net[0] == '{')
            {
                LlistaServeis llista = JsonUtility.FromJson<LlistaServeis>(net);
                if (llista != null && llista.services != null) return llista.services;

                ManagerServiceInfo individual = JsonUtility.FromJson<ManagerServiceInfo>(net);
                if (individual != null && !string.IsNullOrWhiteSpace(individual.name))
                    return new[] { individual };
            }
        }
        catch (ArgumentException)
        {
            throw new ServiceManagerApiException(0, "La resposta del gestor de serveis no té el format esperat.");
        }

        return Array.Empty<ManagerServiceInfo>();
    }

    private static string ParsejarLogs(string cos)
    {
        try
        {
            RespostaLogs resposta = JsonUtility.FromJson<RespostaLogs>(cos);
            if (resposta != null)
            {
                string directe = PrimerNoBuit(resposta.logs, resposta.output, resposta.sortida, resposta.text);
                if (directe != null) return directe;

                string[] linies = PrimerArray(resposta.lines, resposta.linies);
                if (linies != null) return string.Join("\n", linies);
            }
        }
        catch (ArgumentException)
        {
            // Format no reconegut: missatge visible sense retornar el payload.
        }

        return "La resposta de logs no té el format esperat.";
    }

    private static string[] ParsejarAlertes(string cos)
    {
        try
        {
            // El gestor retorna alerts com a objectes { service, from, to, at }.
            RespostaAlertes resposta = JsonUtility.FromJson<RespostaAlertes>(cos);
            if (resposta != null && resposta.alerts != null)
            {
                if (resposta.alerts.Length == 0) return Array.Empty<string>();

                List<string> linies = new List<string>();
                foreach (AlertaInfo alerta in resposta.alerts)
                {
                    if (alerta == null) continue;
                    string text = PrimerNoBuit(alerta.missatge, alerta.message);
                    if (text == null)
                    {
                        text = alerta.service + ": " + alerta.from + " → " + alerta.to
                               + (string.IsNullOrWhiteSpace(alerta.at) ? string.Empty : " · " + alerta.at);
                    }
                    linies.Add(text);
                }
                if (linies.Count > 0) return linies.ToArray();
            }

            // Compatibilitat amb respostes que retornen alerts com a array de cadenes.
            RespostaAlertesText respostaText = JsonUtility.FromJson<RespostaAlertesText>(cos);
            if (respostaText != null)
            {
                string[] alertes = PrimerArray(respostaText.alerts, respostaText.alertes, respostaText.lines);
                if (alertes != null) return alertes;

                string directe = PrimerNoBuit(respostaText.logs, respostaText.output, respostaText.text);
                if (directe != null) return directe.Split('\n');
            }
        }
        catch (ArgumentException)
        {
            // Format no reconegut: missatge visible sense retornar el payload.
        }

        return new[] { "La resposta d'alertes no té el format esperat." };
    }

    private static string PrimerNoBuit(params string[] valors)
    {
        if (valors == null) return null;
        foreach (string valor in valors)
        {
            if (!string.IsNullOrWhiteSpace(valor)) return valor;
        }
        return null;
    }

    private static string[] PrimerArray(params string[][] arrays)
    {
        if (arrays == null) return null;
        foreach (string[] array in arrays)
        {
            if (array == null) continue;
            foreach (string valor in array)
            {
                if (!string.IsNullOrWhiteSpace(valor)) return array;
            }
        }
        return null;
    }

    private static string Escapar(string valor)
    {
        return UnityWebRequest.EscapeURL(valor ?? string.Empty);
    }

    private ServiceManagerConfig AssegurarConfig()
    {
        if (_config == null) _config = ServiceManagerConfig.Cargar();
        return _config;
    }

    private void AssegurarInicialitzat()
    {
        AssegurarConfig();
        if (_cancelacio == null) _cancelacio = new CancellationTokenSource();
    }

    private void OnDestroy()
    {
        if (_cancelacio == null) return;
        _cancelacio.Cancel();
        _cancelacio.Dispose();
        _cancelacio = null;
    }

    // ---------- DTO ----------

    /// <summary>Dades d'un servei retornades pel registre del gestor.</summary>
    [Serializable]
    public class ManagerServiceInfo
    {
        public string name;
        public string url;
        public string health;
        public string status;
        public string container_status;
        public string lastSeen;
        public string registeredAt;
        public string lastCheck;
    }

    [Serializable]
    private class LlistaServeis
    {
        public ManagerServiceInfo[] services;
    }

    [Serializable]
    private class RespostaError
    {
        public string error;
    }

    [Serializable]
    private class RespostaLogs
    {
        public string logs;
        public string output;
        public string sortida;
        public string text;
        public string[] lines;
        public string[] linies;
    }

    [Serializable]
    private class RespostaEstat
    {
        public string service;
        public string status;
        public string output;
        public string container_status;
    }

    /// <summary>Esquema real de `/services/:name/alerts` al gestor M9.</summary>
    [Serializable]
    private class RespostaAlertes
    {
        public AlertaInfo[] alerts;
    }

    [Serializable]
    private class AlertaInfo
    {
        public string service;
        public string from;
        public string to;
        public string at;
        public string missatge;
        public string message;
    }

    /// <summary>Variant tolerant amb alertes com a cadenes o com a text pla.</summary>
    [Serializable]
    private class RespostaAlertesText
    {
        public string[] alerts;
        public string[] alertes;
        public string[] lines;
        public string logs;
        public string output;
        public string text;
    }
}

/// <summary>Error HTTP o de xarxa retornat pel client del gestor.</summary>
public class ServiceManagerApiException : Exception
{
    public long StatusCode { get; }

    public bool EsErrorDeXarxa => StatusCode == 0;

    public ServiceManagerApiException(long statusCode, string missatge) : base(missatge)
    {
        StatusCode = statusCode;
    }
}
