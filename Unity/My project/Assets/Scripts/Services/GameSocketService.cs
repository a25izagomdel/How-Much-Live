using System;
using System.Threading.Tasks;
using HowMuch.Models;
using HowMuch.Network;
using NativeWebSocket;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;

namespace HowMuch.Services
{
    /// <summary>
    /// Capa de protocol sobre <see cref="WebSocketClient"/>: tradueix el JSON del
    /// backend a esdeveniments tipats i exposa un mètode per a cada missatge que
    /// accepta el servidor.
    ///
    /// Protocol real (game-service/src/websockets.js):
    ///   client → JOIN_ROOM, ready, START_ROUND, SUBMIT_ANSWER, CLOSE_ROUND, NEW_GAME
    ///   servidor → joined, ROOM_STATE, ROUND_STARTED, ANSWER_RECEIVED,
    ///              VOTE_PROGRESS, ROUND_RESULTS, GAME_FINISH, NEW_GAME, ERROR
    /// </summary>
    public sealed class GameSocketService : IDisposable
    {
        private static readonly TimeSpan TempsUnio = TimeSpan.FromSeconds(15);

        private readonly WebSocketClient _client;
        private readonly string _url;

        private TaskCompletionSource<bool> _unio;
        private string _unioError;
        private string _unioCodi;

        public event Action<JoinedPayload> Joined;
        public event Action<RoomStatePayload> RoomState;
        public event Action<RoundStartedPayload> RoundStarted;
        public event Action<AnswerReceivedPayload> AnswerReceived;
        public event Action<VoteProgressPayload> VoteProgress;
        public event Action<RoundResultsPayload> RoundResults;
        public event Action<GameFinishPayload> GameFinished;
        public event Action<NewGamePayload> NewGame;
        public event Action<ServerErrorDto> ServerError;
        public event Action<bool> ConnectionChanged;
        public event Action<WebSocketCloseCode> Disconnected;

        public GameSocketService(WebSocketClient client, string url)
        {
            _client = client != null ? client : throw new ArgumentNullException(nameof(client));
            _url = url;

            _client.OnConnected += HandleConnected;
            _client.OnDisconnected += HandleDisconnected;
            _client.OnError += HandleTransportError;
            _client.OnMessageReceived += HandleRawMessage;
        }

        public bool IsOpen => _client.IsOpen;

        /// <summary>Cert si el tancament actual l'ha demanat el client.</summary>
        public bool IsClosing => _client.IsClosing;

        /// <summary>
        /// Connecta el socket (si cal) i fa el handshake `JOIN_ROOM`.
        /// Retorna quan el servidor confirma amb `joined`.
        /// </summary>
        public async Task UnirSeAsync(string codiPartida, string nom, int? idParticipant, string token = null)
        {
            if (string.IsNullOrWhiteSpace(codiPartida))
                throw new ArgumentException("Cal indicar el codi de la sala", nameof(codiPartida));

            _unio = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            _unioError = null;
            _unioCodi = null;

            await _client.ConnectAsync(_url);

            // El token és privat: només s'envia quan es reprèn un participant
            // existent. El servidor el rebutja si falta o no coincideix.
            object missatge = string.IsNullOrEmpty(token)
                ? (object)new
                {
                    type = "JOIN_ROOM",
                    codi_partida = codiPartida.Trim().ToUpperInvariant(),
                    nom,
                    id_participant = idParticipant,
                }
                : new
                {
                    type = "JOIN_ROOM",
                    codi_partida = codiPartida.Trim().ToUpperInvariant(),
                    nom,
                    id_participant = idParticipant,
                    token,
                };

            await _client.SendAsync(ApiJson.Serialize(missatge));
            Registre("→", "JOIN_ROOM", codiPartida);

            Task<bool> unio = _unio.Task;
            Task completat = await Task.WhenAny(unio, Task.Delay(TempsUnio));

            if (completat != unio)
                throw new SocketJoinException("TIMEOUT", "El servidor no ha confirmat l'entrada a la sala.");

            if (!await unio)
            {
                // El socket queda connectat però fora de cap sala: es tanca per
                // no deixar connexions òrfenes i poder reintentar net.
                await _client.CloseAsync();
                throw new SocketJoinException(_unioCodi, _unioError ?? "No s'ha pogut entrar a la sala.");
            }
        }

        public Task EnviarPreparatAsync(bool preparat)
        {
            return EnviarAsync(new { type = "ready", ready = preparat }, "ready");
        }

        public Task EnviarIniciarRondaAsync()
        {
            return EnviarAsync(new { type = "START_ROUND" }, "START_ROUND");
        }

        public Task EnviarRespostaAsync(int valorEstimat)
        {
            return EnviarAsync(new { type = "SUBMIT_ANSWER", valor_estimat = valorEstimat }, "SUBMIT_ANSWER");
        }

        /// <summary>
        /// Tanca la ronda oberta abans que tothom hagi respost (només amfitrió).
        /// Sense payload: el servidor valida el rol i l'estat i pot respondre
        /// `NOT_HOST` / `ROUND_NOT_ACTIVE` amb un `ERROR`.
        /// </summary>
        public Task EnviarTancarRondaAsync()
        {
            return EnviarAsync(new { type = "CLOSE_ROUND" }, "CLOSE_ROUND");
        }

        public Task EnviarNovaPartidaAsync(string codiPartida)
        {
            return EnviarAsync(new { type = "NEW_GAME", codi_partida = codiPartida }, "NEW_GAME");
        }

        public Task TancarAsync()
        {
            return _client.CloseAsync();
        }

        private async Task EnviarAsync(object missatge, string tipus)
        {
            if (!_client.IsOpen)
                throw new InvalidOperationException("No hi ha connexió amb el servidor");

            await _client.SendAsync(ApiJson.Serialize(missatge));
            Registre("→", tipus, null);
        }

        private void HandleConnected()
        {
            Registre("←", "connexió oberta", null);
            ConnectionChanged?.Invoke(true);
        }

        private void HandleDisconnected(WebSocketCloseCode codi)
        {
            Registre("←", $"connexió tancada ({codi})", null);
            ConnectionChanged?.Invoke(false);

            if (_unio != null && !_unio.Task.IsCompleted)
            {
                _unioCodi = "DISCONNECTED";
                _unioError = "S'ha tancat la connexió abans de confirmar l'entrada.";
                _unio.TrySetResult(false);
            }

            Disconnected?.Invoke(codi);
        }

        private void HandleTransportError(string missatge)
        {
            // El text d'error del transport no conté dades de sessió.
            Debug.LogWarning($"[WS] error de transport: {missatge}");
        }

        private void HandleRawMessage(string json)
        {
            JObject sobre;
            try
            {
                sobre = JObject.Parse(json);
            }
            catch (JsonException e)
            {
                Debug.LogWarning($"[WS] missatge no és JSON vàlid: {e.Message}");
                return;
            }

            string tipus = sobre.Value<string>("type");
            if (string.IsNullOrEmpty(tipus))
            {
                Debug.LogWarning("[WS] missatge sense 'type'");
                return;
            }

            JToken payload = sobre["payload"];

            try
            {
                switch (tipus)
                {
                    case "joined":
                        JoinedPayload joined = Llegir<JoinedPayload>(payload);
                        if (joined == null) return;
                        Registre("←", tipus, joined.CodiPartida);
                        _unio?.TrySetResult(true);
                        Joined?.Invoke(joined);
                        break;

                    case "ROOM_STATE":
                        Registre("←", tipus, null);
                        Invocar(RoomState, Llegir<RoomStatePayload>(payload));
                        break;

                    case "ROUND_STARTED":
                        Registre("←", tipus, null);
                        Invocar(RoundStarted, Llegir<RoundStartedPayload>(payload));
                        break;

                    case "ANSWER_RECEIVED":
                        Invocar(AnswerReceived, Llegir<AnswerReceivedPayload>(payload));
                        break;

                    case "VOTE_PROGRESS":
                        Invocar(VoteProgress, Llegir<VoteProgressPayload>(payload));
                        break;

                    case "ROUND_RESULTS":
                        Registre("←", tipus, null);
                        Invocar(RoundResults, Llegir<RoundResultsPayload>(payload));
                        break;

                    case "GAME_FINISH":
                        Registre("←", tipus, null);
                        Invocar(GameFinished, Llegir<GameFinishPayload>(payload));
                        break;

                    case "NEW_GAME":
                        Registre("←", tipus, null);
                        Invocar(NewGame, Llegir<NewGamePayload>(payload));
                        break;

                    case "ERROR":
                        HandleError(Llegir<ServerErrorDto>(payload));
                        break;

                    default:
                        Debug.LogWarning($"[WS] tipus de missatge desconegut: {tipus}");
                        break;
                }
            }
            catch (Exception e)
            {
                Debug.LogError($"[WS] no s'ha pogut processar '{tipus}': {e.Message}");
            }
        }

        private void HandleError(ServerErrorDto error)
        {
            if (error == null) return;
            Registre("←", $"ERROR {error.Code}", null);

            // Si hi ha un JOIN_ROOM pendent, l'error és de l'entrada a la sala:
            // es propaga al mètode que va cridar UnirSeAsync.
            if (_unio != null && !_unio.Task.IsCompleted)
            {
                _unioCodi = error.Code;
                _unioError = error.Message;
                _unio.TrySetResult(false);
                return;
            }

            ServerError?.Invoke(error);
        }

        private static T Llegir<T>(JToken payload) where T : class
        {
            return payload == null ? null : payload.ToObject<T>();
        }

        private static void Invocar<T>(Action<T> esdeveniment, T payload) where T : class
        {
            if (payload != null) esdeveniment?.Invoke(payload);
        }

        /// <summary>
        /// Log mínim: només direcció, tipus i codi de sala. Mai el payload,
        /// perquè `JOIN_ROOM` conté l'`id_participant` i el token de reconnexió.
        /// </summary>
        private static void Registre(string sentit, string tipus, string codiPartida)
        {
            if (string.IsNullOrEmpty(codiPartida))
                Debug.Log($"[WS] {sentit} {tipus}");
            else
                Debug.Log($"[WS] {sentit} {tipus} [{codiPartida}]");
        }

        public void Dispose()
        {
            _client.OnConnected -= HandleConnected;
            _client.OnDisconnected -= HandleDisconnected;
            _client.OnError -= HandleTransportError;
            _client.OnMessageReceived -= HandleRawMessage;
        }
    }

    /// <summary>
    /// Error rebut en `ERROR` quan el servidor rebutja l'entrada a una sala
    /// (`join_room`) o l'acció solicitada.
    /// </summary>
    public class SocketJoinException : Exception
    {
        public string Codi { get; }

        public SocketJoinException(string codi, string missatge) : base(missatge)
        {
            Codi = codi;
        }

        public bool EsDefinitiu =>
            Codi == "ROOM_NOT_FOUND" ||
            Codi == "GAME_FINISHED" ||
            Codi == "PARTICIPANT_MISMATCH" ||
            Codi == "PARTICIPANT_NOT_FOUND" ||
            Codi == "TOKEN_REQUIRED" ||
            Codi == "INVALID_TOKEN";
    }
}
