using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using HowMuch.Controllers;
using HowMuch.Models;
using HowMuch.Network;
using HowMuch.UI;
using NativeWebSocket;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;
using UnityEngine;
using UnityEngine.UIElements;

namespace HowMuch.Managers
{
    /// <summary>
    /// Orquestrador central del client (equivalent a `stores/game.js` del Vue):
    /// inicialitza API + WebSocket, interpreta els missatges del servidor,
    /// actualitza <see cref="GameState"/> i decideix el canvi de pantalla.
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class GameManager : MonoBehaviour
    {
        private static readonly TimeSpan TempsUnio = TimeSpan.FromSeconds(15);

        [Header("Interfície (UI Toolkit)")]
        [SerializeField] private UIDocument document;
        [SerializeField] private VisualTreeAsset accessScreen;
        [SerializeField] private VisualTreeAsset lobbyScreen;
        [SerializeField] private VisualTreeAsset questionScreen;
        [SerializeField] private VisualTreeAsset resultsScreen;

        [Header("Plantilles de components")]
        [SerializeField] private VisualTreeAsset playerCardTemplate;
        [SerializeField] private VisualTreeAsset playerCardHostTemplate;
        [SerializeField] private VisualTreeAsset leaderboardRowTemplate;
        [SerializeField] private VisualTreeAsset resultRowTemplate;

        [Header("Xarxa")]
        [SerializeField] private NetworkConfig networkConfig;
        [SerializeField] private WebSocketClient socketClient;
        [SerializeField] private int httpTimeoutSegons = 10;

        [Header("Comportament")]
        [SerializeField] private bool comprovarApiEnArrencar = true;

        private ApiClient _api;
        private ScreenManager _screens;
        private ScreenController _actiu;
        private AccessController _access;
        private LobbyController _lobby;
        private QuestionController _question;
        private ResultsController _results;

        private CancellationTokenSource _sessioCts = new CancellationTokenSource();
        private TaskCompletionSource<bool> _unioTcs;
        private string _unioError;
        private bool _canviDeSala;
        private bool _creantNovaPartida;
        private bool _destruit;

        public GameState State { get; } = new GameState();
        public UiTemplates Templates { get; private set; }

        public event Action<string> ErrorSollicitat;

        private void Start()
        {
            if (!Inicialitzar()) return;

            Navegar(GameScreen.Access);

            if (comprovarApiEnArrencar)
                UiHelpers.FireAndForget(ComprovarApiAsync());
        }

        private bool Inicialitzar()
        {
            if (document == null || accessScreen == null || lobbyScreen == null ||
                questionScreen == null || resultsScreen == null ||
                playerCardTemplate == null || playerCardHostTemplate == null ||
                leaderboardRowTemplate == null || resultRowTemplate == null)
            {
                Debug.LogError("[Game] Falten referències d'UI Toolkit a l'Inspector del GameManager.");
                enabled = false;
                return false;
            }

            Templates = new UiTemplates
            {
                PlayerCard = playerCardTemplate,
                PlayerCardHost = playerCardHostTemplate,
                LeaderboardRow = leaderboardRowTemplate,
                ResultRow = resultRowTemplate,
            };

            if (networkConfig == null)
                networkConfig = NetworkConfig.CrearPerDefecte();

            if (socketClient == null) socketClient = GetComponent<WebSocketClient>();
            if (socketClient == null) socketClient = gameObject.AddComponent<WebSocketClient>();

            _api = new ApiClient(networkConfig, httpTimeoutSegons);
            _screens = new ScreenManager(document, accessScreen, lobbyScreen, questionScreen, resultsScreen);

            socketClient.OnConnectionStateChanged += OnConnectionStateChanged;
            socketClient.OnMessageReceived += OnWsMessageReceived;
            socketClient.OnError += OnWsTransportError;
            socketClient.OnDisconnected += OnWsDisconnected;

            _access = new AccessController(this);
            _lobby = new LobbyController(this);
            _question = new QuestionController(this);
            _results = new ResultsController(this);

            return true;
        }

        private void OnDestroy()
        {
            _destruit = true;
            _actiu?.Unbind();

            if (socketClient != null)
            {
                socketClient.OnConnectionStateChanged -= OnConnectionStateChanged;
                socketClient.OnMessageReceived -= OnWsMessageReceived;
                socketClient.OnError -= OnWsTransportError;
                socketClient.OnDisconnected -= OnWsDisconnected;
            }

            _sessioCts.Cancel();
            _sessioCts.Dispose();
        }

        // ------------------------------------------------------------------
        // Accions cridades pels controladors
        // ------------------------------------------------------------------

        public Task<List<CategoryDto>> CarregarCategoriesAsync()
        {
            return _api.GetCategoriesAsync(CancellationToken.None);
        }

        public async Task<bool> CrearPartidaAsync(string nom, int idCategoria, int numRondas)
        {
            ReiniciarCancellacio();
            State.EstablirNom(nom);
            State.ConfigurarSessio(idCategoria, numRondas);

            try
            {
                CreateRoomResponse sala = await _api.CreateRoomAsync(
                    new CreateRoomRequest
                    {
                        Nom = nom,
                        IdCategoria = idCategoria,
                        NumRondas = numRondas,
                        NumParticipants = 5,
                    },
                    _sessioCts.Token);

                if (_destruit) return false;

                if (!sala.IdParticipant.HasValue)
                {
                    MostrarError("El servidor no ha retornat l'identificador del participant.");
                    return false;
                }

                return await ConnectarIEntrarAsync(sala.CodiPartida, nom, sala.IdParticipant);
            }
            catch (OperationCanceledException)
            {
                return false;
            }
            catch (Exception e)
            {
                if (!_destruit) MostrarError(e.Message);
                return false;
            }
        }

        public Task<bool> UnirSeSalaAsync(string nom, string codiPartida)
        {
            ReiniciarCancellacio();
            State.EstablirNom(nom);
            return ConnectarIEntrarAsync(codiPartida, nom, null);
        }

        public async Task<bool> CanviarPreparatAsync(bool preparat)
        {
            return await EnviarWsAsync(new { type = "ready", ready = preparat }, "ready", "enviar l'estat");
        }

        public Task<bool> IniciarPartidaAsync()
        {
            if (!State.EsHost)
            {
                MostrarError("Només l'amfitrió pot iniciar la partida.");
                return Task.FromResult(false);
            }

            return EnviarWsAsync(new { type = "START_ROUND" }, "START_ROUND", "iniciar la partida");
        }

        public async Task<bool> EnviarRespostaAsync(int valorEstimat)
        {
            if (!ComprovarConnexio()) return false;

            if (State.RespostaBloquejada)
            {
                MostrarAvis("Ja has respost aquesta ronda.");
                return false;
            }

            State.MarcarEnviament(valorEstimat);

            bool enviat = await EnviarWsAsync(
                new { type = "SUBMIT_ANSWER", valor_estimat = valorEstimat },
                "SUBMIT_ANSWER",
                "enviar la resposta");

            if (!enviat) State.CancelarRespostaPendent();
            return enviat;
        }

        public Task SortirSalaAsync()
        {
            return TancarSessioAsync(eliminarParticipant: true);
        }

        public async Task TornarASalaAsync()
        {
            if (!State.EsHost || _creantNovaPartida || !ComprovarConnexio()) return;

            _creantNovaPartida = true;
            try
            {
                CreateRoomResponse nova = await _api.CreateRoomAsync(
                    new CreateRoomRequest
                    {
                        Nom = State.Nom,
                        IdCategoria = State.IdCategoria,
                        NumRondas = State.NumRondas,
                        NumParticipants = 5,
                    },
                    _sessioCts.Token);

                if (_destruit || !ComprovarConnexio()) return;

                await EnviarWsAsync(
                    new { type = "NEW_GAME", codi_partida = nova.CodiPartida },
                    "NEW_GAME",
                    "iniciar una nova partida");
                if (!_destruit) MostrarAvis("S'està preparant la nova sala…");
            }
            catch (OperationCanceledException)
            {
            }
            catch (Exception e)
            {
                if (!_destruit) MostrarError($"No s'ha pogut crear la nova partida: {e.Message}");
            }
            finally
            {
                _creantNovaPartida = false;
            }
        }

        // ------------------------------------------------------------------
        // Connexió WebSocket i processament de missatges
        // ------------------------------------------------------------------

        private async Task<bool> ConnectarIEntrarAsync(string codiPartida, string nom, int? idParticipant)
        {
            if (string.IsNullOrWhiteSpace(codiPartida))
            {
                MostrarError("Escriu el codi de la sala.");
                return false;
            }

            _unioTcs = new TaskCompletionSource<bool>(TaskCreationOptions.RunContinuationsAsynchronously);
            _unioError = null;

            try
            {
                await socketClient.ConnectAsync(networkConfig.WsUrl);
                if (_destruit) return false;

                string codi = codiPartida.Trim().ToUpperInvariant();
                await socketClient.SendJsonAsync(new
                {
                    type = "JOIN_ROOM",
                    codi_partida = codi,
                    nom,
                    id_participant = idParticipant,
                });
                Debug.Log($"[WS] → JOIN_ROOM [{codi}]");

                Task completat = await Task.WhenAny(_unioTcs.Task, Task.Delay(TempsUnio));
                if (completat != _unioTcs.Task)
                {
                    await socketClient.CloseAsync();
                    MostrarError("El servidor no ha confirmat l'entrada a la sala.");
                    return false;
                }

                if (!await _unioTcs.Task)
                {
                    await socketClient.CloseAsync();
                    MostrarError(_unioError ?? "No s'ha pogut entrar a la sala.");
                    return false;
                }

                return true;
            }
            catch (Exception e)
            {
                if (!_destruit) MostrarError($"No s'ha pogut connectar amb la sala: {e.Message}");
                return false;
            }
        }

        private async Task<bool> EnviarWsAsync(object missatge, string tipus, string accio)
        {
            if (!ComprovarConnexio()) return false;

            try
            {
                await socketClient.SendJsonAsync(missatge);
                Debug.Log($"[WS] → {tipus}");
                return true;
            }
            catch (Exception e)
            {
                if (!_destruit) MostrarError($"No s'ha pogut {accio}: {e.Message}");
                return false;
            }
        }

        private void OnWsMessageReceived(string json)
        {
            JObject sobre;
            try
            {
                sobre = JObject.Parse(json);
            }
            catch (JsonException e)
            {
                Debug.LogWarning($"[WS] JSON invàlid: {e.Message}");
                return;
            }

            string tipus = sobre.Value<string>("type");
            JToken payload = sobre["payload"];
            if (string.IsNullOrEmpty(tipus)) return;

            switch (tipus)
            {
                case "joined":
                    JoinedPayload joined = Llegir<JoinedPayload>(payload);
                    if (joined == null) return;
                    Debug.Log($"[WS] ← joined [{joined.CodiPartida}]");
                    State.AplicarJoined(joined, State.Nom);
                    _canviDeSala = false;
                    _unioTcs?.TrySetResult(true);
                    Navegar(GameScreen.Lobby);
                    break;

                case "ROOM_STATE":
                    Debug.Log("[WS] ← ROOM_STATE");
                    State.AplicarRoomState(Llegir<RoomStatePayload>(payload));
                    break;

                case "ROUND_STARTED":
                    if (!TeSessio) return;
                    Debug.Log("[WS] ← ROUND_STARTED");
                    State.IniciarRonda(Llegir<RoundStartedPayload>(payload));
                    Navegar(GameScreen.Question);
                    break;

                case "ANSWER_RECEIVED":
                    AnswerReceivedPayload ack = Llegir<AnswerReceivedPayload>(payload);
                    if (ack != null && ack.Accepted) State.ConfirmarResposta();
                    else State.CancelarRespostaPendent();
                    break;

                case "VOTE_PROGRESS":
                    State.AplicarProgres(Llegir<VoteProgressPayload>(payload));
                    break;

                case "ROUND_RESULTS":
                    Debug.Log("[WS] ← ROUND_RESULTS");
                    State.AplicarResultats(Llegir<RoundResultsPayload>(payload));
                    Navegar(GameScreen.Results);
                    break;

                case "GAME_FINISH":
                    Debug.Log("[WS] ← GAME_FINISH");
                    State.FinalitzarPartida(Llegir<GameFinishPayload>(payload));
                    Navegar(GameScreen.Results);
                    break;

                case "NEW_GAME":
                    NewGamePayload nova = Llegir<NewGamePayload>(payload);
                    if (nova == null || string.IsNullOrWhiteSpace(nova.CodiPartida)) return;
                    Debug.Log($"[WS] ← NEW_GAME [{nova.CodiPartida}]");
                    _canviDeSala = true;
                    int? idHost = State.EsHost ? nova.IdParticipantHost : null;
                    UiHelpers.FireAndForget(CanviDeSalaAsync(nova.CodiPartida, State.Nom, idHost));
                    break;

                case "ERROR":
                    HandleServerError(Llegir<ServerErrorDto>(payload));
                    break;
            }
        }

        private void HandleServerError(ServerErrorDto error)
        {
            if (error == null) return;
            Debug.Log($"[WS] ← ERROR {error.Code}");

            if (_unioTcs != null && !_unioTcs.Task.IsCompleted)
            {
                _unioError = error.Message;
                _unioTcs.TrySetResult(false);
                return;
            }

            switch (error.Code)
            {
                case "MUST_ROOM":
                case "NOT_IN_ROOM":
                    MostrarError(error.Message);
                    UiHelpers.FireAndForget(TancarSessioAsync(eliminarParticipant: false));
                    break;

                case "ALREADY_ANSWERED":
                    State.ConfirmarResposta();
                    MostrarError(error.Message);
                    break;

                case "MIN_MAX":
                case "TYPE_NUM":
                case "ANSWER_ERROR":
                case "ROUND_NOT_ACTIVE":
                    State.CancelarRespostaPendent();
                    MostrarError(error.Message);
                    break;

                default:
                    MostrarError(error.Message);
                    break;
            }
        }

        private void OnConnectionStateChanged(bool connectat)
        {
            State.MarcarConnectat(connectat);
            ActualitzarXip();
        }

        private void OnWsTransportError(string missatge)
        {
            Debug.LogWarning($"[WS] error de transport: {missatge}");
        }

        private void OnWsDisconnected(WebSocketCloseCode _)
        {
            State.MarcarConnectat(false);
            ActualitzarXip();

            if (_unioTcs != null && !_unioTcs.Task.IsCompleted)
            {
                _unioError = "S'ha tancat la connexió abans de confirmar l'entrada.";
                _unioTcs.TrySetResult(false);
            }

            if (!socketClient.IsClosing && !_canviDeSala && TeSessio)
                MostrarError("S'ha perdut la connexió amb el servidor.");
        }

        private async Task CanviDeSalaAsync(string codiPartida, string nom, int? idParticipant)
        {
            State.PrepararNovaPartida(codiPartida);
            await socketClient.CloseAsync();
            if (_destruit) return;

            bool ok = await ConnectarIEntrarAsync(codiPartida, nom, idParticipant);
            if (!_destruit && !ok)
            {
                _canviDeSala = false;
                await TancarSessioAsync(eliminarParticipant: false);
            }
        }

        private async Task TancarSessioAsync(bool eliminarParticipant)
        {
            _canviDeSala = false;
            _sessioCts.Cancel();

            if (eliminarParticipant && State.IdParticipant.HasValue)
            {
                try
                {
                    await _api.DeleteParticipantAsync(State.IdParticipant.Value, CancellationToken.None);
                }
                catch (ApiException e) when (e.StatusCode == 409 || e.StatusCode == 404)
                {
                    // El participant ja té respostes (FK RESTRICT) o ja no existeix.
                }
                catch (Exception e)
                {
                    Debug.LogWarning($"[API] no s'ha pogut esborrar el participant: {e.Message}");
                }
            }

            await socketClient.CloseAsync();
            if (_destruit) return;

            State.Reiniciar();
            ActualitzarXip();
            Navegar(GameScreen.Access);
        }

        // ------------------------------------------------------------------
        // Utilitats internes
        // ------------------------------------------------------------------

        private bool TeSessio => !string.IsNullOrEmpty(State.CodiPartida);

        private bool ComprovarConnexio()
        {
            if (State.Connectat && socketClient.IsOpen) return true;
            MostrarError("No hi ha connexió amb el servidor.");
            return false;
        }

        private void ActualitzarXip()
        {
            if (_screens == null) return;
            EstatConnexio estat = !TeSessio
                ? EstatConnexio.SenseSessio
                : (State.Connectat ? EstatConnexio.Connectat : EstatConnexio.Desconnectat);
            _screens.ActualitzarConnexio(estat, State.CodiPartida);
        }

        private void Navegar(GameScreen pantalla)
        {
            if (_screens == null) return;
            VisualElement arrel = _screens.Mostrar(pantalla);
            if (arrel == null) return;

            _actiu?.Unbind();
            _actiu = pantalla switch
            {
                GameScreen.Lobby => _lobby,
                GameScreen.Question => _question,
                GameScreen.Results => _results,
                _ => _access,
            };
            _actiu.Bind(arrel);
            ActualitzarXip();
        }

        private void ReiniciarCancellacio()
        {
            if (!_sessioCts.IsCancellationRequested) return;
            _sessioCts.Dispose();
            _sessioCts = new CancellationTokenSource();
        }

        private static T Llegir<T>(JToken payload) where T : class
        {
            return payload == null ? null : payload.ToObject<T>();
        }

        public void MostrarError(string missatge)
        {
            if (string.IsNullOrWhiteSpace(missatge)) return;
            ErrorSollicitat?.Invoke(missatge);

            if (_screens != null && _screens.Actual != GameScreen.Access)
                _screens.MostrarToast(missatge, error: true);
        }

        public void MostrarAvis(string missatge)
        {
            if (!string.IsNullOrWhiteSpace(missatge))
                _screens?.MostrarToast(missatge, error: false);
        }

        private async Task ComprovarApiAsync()
        {
            try
            {
                HealthDto salut = await _api.GetHealthAsync(_sessioCts.Token);
                if (!_destruit && (salut == null || !salut.Ok))
                    MostrarError("L'API no ha confirmat l'estat correcte.");
            }
            catch (OperationCanceledException)
            {
            }
            catch (Exception e)
            {
                if (!_destruit) MostrarError($"No s'ha pogut contactar amb l'API: {e.Message}");
            }
        }
    }
}
