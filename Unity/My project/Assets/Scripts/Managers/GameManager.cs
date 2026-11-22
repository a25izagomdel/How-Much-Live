using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using HowMuch.Controllers;
using HowMuch.Models;
using HowMuch.Network;
using HowMuch.Services;
using HowMuch.UI;
using NativeWebSocket;
using UnityEngine;
using UnityEngine.UIElements;

namespace HowMuch.Managers
{
    /// <summary>
    /// Punt central del client: construeix la infraestructura de xarxa, manté
    /// l'estat compartit, decideix la navegació a partir dels esdeveniments del
    /// servidor i exposa les accions que criden els controladors.
    ///
    /// A l'escena hi ha d'haver un GameObject amb aquest component, el
    /// <see cref="UIDocument"/> i (opcionalment) un <see cref="WebSocketClient"/>.
    /// Si no s'assigna NetworkConfig, es fa servir el preset local.
    /// </summary>
    [DisallowMultipleComponent]
    public sealed class GameManager : MonoBehaviour
    {
        private static readonly int[] EsperesReconnexioMs = { 1000, 2000, 4000 };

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
        [SerializeField] private bool reconnectarAutomaticament = true;
        [SerializeField] private bool comprovarApiEnArrencar = true;

        private HttpClient _http;
        private GameApiService _api;
        private GameSocketService _socket;
        private ScreenManager _screens;
        private UiTemplates _templates;

        private AccessController _access;
        private LobbyController _lobby;
        private QuestionController _question;
        private ResultsController _results;
        private ScreenController _actiu;

        private CancellationTokenSource _sessioCts = new CancellationTokenSource();
        private bool _destruit;
        private bool _reconnectant;
        private bool _canviDeSala;
        private bool _creantNovaPartida;
        private int? _idHostNovaSala;

        public GameState State { get; } = new GameState();

        public UiTemplates Templates => _templates;

        /// <summary>Missatge destinat al controlador actiu (error inline a l'accés).</summary>
        public event Action<string> ErrorSollicitat;

        /// <summary>Missatge informatiu global.</summary>
        public event Action<string> AvisSollicitat;

        // ------------------------------------------------------------------
        // Cicle de vida
        // ------------------------------------------------------------------

        private void Start()
        {
            if (!Inicialitzar()) return;

            Navegar(GameScreen.Access);

            if (comprovarApiEnArrencar)
                AsyncUtil.FireAndForget(ComprovarApiAsync());
        }

        private bool Inicialitzar()
        {
            if (document == null)
            {
                Debug.LogError("[Game] Cal assignar el UIDocument al GameManager.");
                enabled = false;
                return false;
            }

            if (accessScreen == null || lobbyScreen == null || questionScreen == null || resultsScreen == null)
            {
                Debug.LogError("[Game] Falten pantalles UXML al GameManager (Access/Lobby/Question/Results).");
                enabled = false;
                return false;
            }

            if (playerCardTemplate == null || playerCardHostTemplate == null ||
                leaderboardRowTemplate == null || resultRowTemplate == null)
            {
                Debug.LogError("[Game] Falten les plantilles de components al GameManager.");
                enabled = false;
                return false;
            }

            _templates = new UiTemplates
            {
                PlayerCard = playerCardTemplate,
                PlayerCardHost = playerCardHostTemplate,
                LeaderboardRow = leaderboardRowTemplate,
                ResultRow = resultRowTemplate,
            };

            if (networkConfig == null)
            {
                networkConfig = NetworkConfig.CrearPerDefecte();
                Debug.LogWarning("[Game] Sense NetworkConfig assignat: es fa servir el preset local (http://localhost:5173/api · ws://localhost:5173/ws).");
            }

            if (socketClient == null) socketClient = GetComponent<WebSocketClient>();
            if (socketClient == null) socketClient = gameObject.AddComponent<WebSocketClient>();

            _http = new HttpClient(httpTimeoutSegons);
            _api = new GameApiService(_http, networkConfig);
            _socket = new GameSocketService(socketClient, networkConfig.WsUrl);

            _socket.Joined += OnJoined;
            _socket.RoomState += OnRoomState;
            _socket.RoundStarted += OnRoundStarted;
            _socket.AnswerReceived += OnAnswerReceived;
            _socket.VoteProgress += OnVoteProgress;
            _socket.RoundResults += OnRoundResults;
            _socket.GameFinished += OnGameFinished;
            _socket.NewGame += OnNewGame;
            _socket.ServerError += OnServerError;
            _socket.ConnectionChanged += OnConnectionChanged;
            _socket.Disconnected += OnDisconnected;

            AvisSollicitat += OnAvisGlobal;
            ErrorSollicitat += OnErrorGlobal;

            _screens = new ScreenManager(document, accessScreen, lobbyScreen, questionScreen, resultsScreen);

            _access = new AccessController(this);
            _lobby = new LobbyController(this);
            _question = new QuestionController(this);
            _results = new ResultsController(this);

            return true;
        }

        private void OnDestroy()
        {
            _destruit = true;
            AvisSollicitat -= OnAvisGlobal;
            ErrorSollicitat -= OnErrorGlobal;

            _actiu?.Unbind();

            if (_socket != null)
            {
                _socket.Joined -= OnJoined;
                _socket.RoomState -= OnRoomState;
                _socket.RoundStarted -= OnRoundStarted;
                _socket.AnswerReceived -= OnAnswerReceived;
                _socket.VoteProgress -= OnVoteProgress;
                _socket.RoundResults -= OnRoundResults;
                _socket.GameFinished -= OnGameFinished;
                _socket.NewGame -= OnNewGame;
                _socket.ServerError -= OnServerError;
                _socket.ConnectionChanged -= OnConnectionChanged;
                _socket.Disconnected -= OnDisconnected;
                _socket.Dispose();
            }

            _sessioCts.Cancel();
            _sessioCts.Dispose();
        }

        // ------------------------------------------------------------------
        // Accions públiques (les criden els controladors)
        // ------------------------------------------------------------------

        public Task<List<CategoryDto>> CarregarCategoriesAsync()
        {
            ReiniciarCancellacio();

            return _api.GetCategoriesAsync(_sessioCts.Token);
        }

        /// <summary>Crea la sala per HTTP i entra-hi pel WebSocket, com fa el Vue.</summary>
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

                if (!sala.IdParticipant.HasValue)
                {
                    MostrarError("El servidor no ha retornat l'identificador del participant.");
                    return false;
                }

                return await UnirSeAsync(sala.CodiPartida, nom, sala.IdParticipant, sala.Token);
            }
            catch (OperationCanceledException)
            {
                return false;
            }
            catch (ApiException e)
            {
                MostrarError(e.Message);
                return false;
            }
            catch (Exception e)
            {
                MostrarError($"No s'ha pogut crear la sala: {e.Message}");
                return false;
            }
        }

        /// <summary>Entra en una sala existent amb el codi indicat.</summary>
        public async Task<bool> UnirSeSalaAsync(string nom, string codiPartida)
        {
            ReiniciarCancellacio();
            State.EstablirNom(nom);
            return await UnirSeAsync(codiPartida, nom, null);
        }

        public async Task<bool> CanviarPreparatAsync(bool preparat)
        {
            if (!ComprovarConnexio()) return false;

            try
            {
                await _socket.EnviarPreparatAsync(preparat);
                return true;
            }
            catch (Exception e)
            {
                if (!_destruit) MostrarError($"No s'ha pogut enviar l'estat de preparació: {e.Message}");
                return false;
            }
        }

        public async Task IniciarPartidaAsync()
        {
            if (!State.EsHost)
            {
                MostrarError("Només l'amfitrió pot iniciar la partida.");
                return;
            }

            if (!ComprovarConnexio()) return;

            try
            {
                await _socket.EnviarIniciarRondaAsync();
            }
            catch (Exception e)
            {
                MostrarError($"No s'ha pogut iniciar la partida: {e.Message}");
            }
        }

        /// <summary>
        /// Tanca la ronda oberta abans que tothom hagi respost. Només l'amfitrió
        /// pot enviar `CLOSE_ROUND`; el servidor torna `NOT_HOST` / `ROUND_NOT_ACTIVE`
        /// si la validació falla i el `ERROR` es mostra a la pantalla.
        /// </summary>
        public async Task TancarRondaAsync()
        {
            if (!State.EsHost)
            {
                MostrarError("Només l'amfitrió pot tancar la ronda.");
                return;
            }

            if (!ComprovarConnexio()) return;

            try
            {
                await _socket.EnviarTancarRondaAsync();
            }
            catch (Exception e)
            {
                MostrarError($"No s'ha pogut tancar la ronda: {e.Message}");
            }
        }

        /// <summary>Envia la resposta de la ronda actual. Retorna cert si ha sortit.</summary>
        public async Task<bool> EnviarRespostaAsync(int valorEstimat)
        {
            if (!ComprovarConnexio()) return false;

            if (State.RespostaBloquejada)
            {
                MostrarAvis("Ja has respost aquesta ronda.");
                return false;
            }

            State.GuardarValorEnviament(valorEstimat);
            State.MarcarRespostaPendent();

            try
            {
                await _socket.EnviarRespostaAsync(valorEstimat);
                return true;
            }
            catch (Exception e)
            {
                State.CancelarRespostaPendent();
                MostrarError($"No s'ha pogut enviar la resposta: {e.Message}");
                return false;
            }
        }

        /// <summary>
        /// Surt de la sala: intenta esborrar el participant (com el Vue) i tanca
        /// la connexió. Si el DELETE falla (409 perquè ja ha respost), es continua.
        /// </summary>
        public Task SortirSalaAsync()
        {
            return TancarSessioAsync(eliminarParticipant: true);
        }

        /// <summary>
        /// `NEW_GAME`: només l'amfitrió crea la sala nova per HTTP i avisa la
        /// resta pel WebSocket. El servidor respon amb `NEW_GAME` a tothom.
        /// </summary>
        public async Task TornarASalaAsync()
        {
            if (!State.EsHost || _creantNovaPartida) return;
            if (!ComprovarConnexio()) return;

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

                if (_destruit) return;

                _idHostNovaSala = nova.IdParticipant;

                if (!ComprovarConnexio()) return;

                await _socket.EnviarNovaPartidaAsync(nova.CodiPartida);
                if (!_destruit) MostrarAvis("S'està preparant la nova sala…");
            }
            catch (OperationCanceledException)
            {
                // L'usuari ha sortit o s'ha destruït l'escena.
            }
            catch (ApiException e)
            {
                if (!_destruit) MostrarError(e.Message);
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
        // Handshake de sala
        // ------------------------------------------------------------------

        private async Task<bool> UnirSeAsync(string codiPartida, string nom, int? idParticipant, string token = null)
        {
            try
            {
                await _socket.UnirSeAsync(codiPartida, nom, idParticipant, token);
                return true;
            }
            catch (SocketJoinException e)
            {
                MostrarError(e.Message);
                return false;
            }
            catch (OperationCanceledException)
            {
                return false;
            }
            catch (Exception e)
            {
                MostrarError($"No s'ha pogut connectar amb la sala: {e.Message}");
                return false;
            }
        }

        // ------------------------------------------------------------------
        // Esdeveniments del WebSocket
        // ------------------------------------------------------------------

        private void OnJoined(JoinedPayload payload)
        {
            State.AplicarJoined(payload, State.Nom);
            _reconnectant = false;
            _canviDeSala = false;
            _idHostNovaSala = null;

            Navegar(PantallaSegonsEstat());
        }

        private void OnRoomState(RoomStatePayload payload)
        {
            State.AplicarRoomState(payload);
        }

        private void OnRoundStarted(RoundStartedPayload payload)
        {
            if (!TeSessio) return;

            State.IniciarRonda(payload);
            Navegar(GameScreen.Question);
        }

        private void OnAnswerReceived(AnswerReceivedPayload payload)
        {
            if (payload != null && payload.Accepted) State.ConfirmarResposta();
            else State.CancelarRespostaPendent();
        }

        private void OnVoteProgress(VoteProgressPayload payload)
        {
            State.AplicarProgres(payload);
        }

        private void OnRoundResults(RoundResultsPayload payload)
        {
            State.AplicarResultats(payload);
            Navegar(GameScreen.Results);
        }

        private void OnGameFinished(GameFinishPayload payload)
        {
            State.FinalitzarPartida(payload);
            Navegar(GameScreen.Results);
        }

        private void OnNewGame(NewGamePayload payload)
        {
            if (payload == null || string.IsNullOrWhiteSpace(payload.CodiPartida)) return;

            int? idHost = State.EsHost
                ? payload.IdParticipantHost ?? _idHostNovaSala
                : null;
            string tokenHost = State.EsHost ? payload.Token : null;

            _canviDeSala = true;
            AsyncUtil.FireAndForget(CanviDeSalaAsync(payload.CodiPartida, State.Nom, idHost, tokenHost));
        }

        private void OnServerError(ServerErrorDto error)
        {
            if (error == null) return;

            switch (error.Code)
            {
                case "MUST_ROOM":
                case "NOT_IN_ROOM":
                    MostrarError(error.Message);
                    AsyncUtil.FireAndForget(TancarSessioAsync(eliminarParticipant: false));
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

        private void OnConnectionChanged(bool connectat)
        {
            State.MarcarConnectat(connectat);
            _screens.ActualitzarConnexio(EstatActual(), State.CodiPartida);
        }

        private void OnDisconnected(WebSocketCloseCode codi)
        {
            State.MarcarConnectat(false);
            _screens.ActualitzarConnexio(EstatActual(), State.CodiPartida);

            // Tancament demanat pel client (sortir, canvi de sala) o sessió ja neta.
            if (_socket.IsClosing || _canviDeSala || !TeSessio) return;

            if (!reconnectarAutomaticament)
            {
                MostrarAvis("S'ha perdut la connexió amb el servidor.");
                _screens.ActualitzarConnexio(EstatConnexio.Desconnectat, State.CodiPartida);
                return;
            }

            AsyncUtil.FireAndForget(ReconnectarAsync());
        }

        // ------------------------------------------------------------------
        // Reconnexió
        // ------------------------------------------------------------------

        /// <summary>
        /// Reintents limitats (1 s, 2 s, 4 s) amb `JOIN_ROOM`, l'id_participant
        /// i el token privat desats. Si el servidor diu que la sala no existeix
        /// o que la partida ha acabat, no es reintenta: es neteja la sessió.
        /// </summary>
        private async Task ReconnectarAsync()
        {
            if (_reconnectant) return;
            _reconnectant = true;

            CancellationToken token = _sessioCts.Token;

            try
            {
                for (int intent = 0; intent < EsperesReconnexioMs.Length; intent++)
                {
                    token.ThrowIfCancellationRequested();

                    _screens.ActualitzarConnexio(EstatConnexio.Reconnectant, State.CodiPartida);
                    MostrarAvis($"Connexió perduda. Reintent {intent + 1}/{EsperesReconnexioMs.Length}…");

                    await Task.Delay(EsperesReconnexioMs[intent], token);

                    if (!TeSessio) return;

                    try
                    {
                        await _socket.UnirSeAsync(
                            State.CodiPartida,
                            State.Nom,
                            State.IdParticipant,
                            State.Token);
                        MostrarAvis("Connexió restablerta.");
                        return;
                    }
                    catch (SocketJoinException e) when (e.EsDefinitiu)
                    {
                        MostrarError(e.Message);
                        await TancarSessioAsync(eliminarParticipant: false);
                        return;
                    }
                    catch (Exception e)
                    {
                        Debug.LogWarning($"[WS] reintent {intent + 1} fallit: {e.Message}");
                    }
                }

                MostrarError("No s'ha pogut restablir la connexió amb el servidor.");
                await TancarSessioAsync(eliminarParticipant: false);
            }
            catch (OperationCanceledException)
            {
                // L'usuari ha sortit o s'ha canviat de sala.
            }
            finally
            {
                _reconnectant = false;
                _screens.ActualitzarConnexio(EstatActual(), State.CodiPartida);
            }
        }

        private async Task CanviDeSalaAsync(string codiPartida, string nom, int? idParticipant, string token)
        {
            State.PrepararNovaPartida(codiPartida, token);

            try
            {
                await _socket.TancarAsync();
            }
            catch (Exception e)
            {
                Debug.LogWarning($"[WS] error tancant per canvi de sala: {e.Message}");
            }

            if (_destruit) return;

            bool ok = await UnirSeAsync(codiPartida, nom, idParticipant, token);
            if (_destruit) return;

            if (!ok)
            {
                _canviDeSala = false;
                await TancarSessioAsync(eliminarParticipant: false);
            }
        }

        // ------------------------------------------------------------------
        // Tancament de sessió
        // ------------------------------------------------------------------

        private async Task TancarSessioAsync(bool eliminarParticipant)
        {
            _reconnectant = false;
            _canviDeSala = false;

            if (_sessioCts != null && !_sessioCts.IsCancellationRequested)
            {
                try { _sessioCts.Cancel(); } catch (ObjectDisposedException) { }
            }

            int? idParticipant = State.IdParticipant;
            string token = State.Token;

            if (eliminarParticipant && idParticipant.HasValue)
            {
                try
                {
                    await _api.DeleteParticipantAsync(idParticipant.Value, token, CancellationToken.None);
                }
                catch (ApiException e) when (e.StatusCode == 409 || e.StatusCode == 404)
                {
                    // 409: el participant ja té respostes (FK RESTRICT) i no es pot
                    // esborrar. 404: la fila ja no existeix. En tots dos casos el
                    // client pot sortir igualment.
                }
                catch (Exception e)
                {
                    Debug.LogWarning($"[API] no s'ha pogut esborrar el participant: {e.Message}");
                }
            }

            try
            {
                await _socket.TancarAsync();
            }
            catch (Exception e)
            {
                Debug.LogWarning($"[WS] error en tancar la sessió: {e.Message}");
            }

            if (_destruit) return;

            State.Reiniciar();
            _screens.ActualitzarConnexio(EstatConnexio.SenseSessio, null);
            Navegar(GameScreen.Access);
        }

        // ------------------------------------------------------------------
        // Utilitats
        // ------------------------------------------------------------------

        private bool TeSessio => !string.IsNullOrEmpty(State.CodiPartida);

        private bool ComprovarConnexio()
        {
            if (State.Connectat && _socket.IsOpen) return true;

            MostrarError("No hi ha connexió amb el servidor.");
            return false;
        }

        private EstatConnexio EstatActual()
        {
            if (!TeSessio) return EstatConnexio.SenseSessio;
            if (_reconnectant) return EstatConnexio.Reconnectant;
            return State.Connectat ? EstatConnexio.Connectat : EstatConnexio.Desconnectat;
        }

        private GameScreen PantallaSegonsEstat()
        {
            // El snapshot de `joined` ja inclou estat/ronda/pregunta/resultats,
            // així que una reconnexió pot aterrar directament a preguntes o resultats.
            if (State.EstatPartida == "acabada" || State.PartidaFinalitzada) return GameScreen.Results;
            if (State.ResultatsRonda != null) return GameScreen.Results;
            if (State.PreguntaActual != null && State.EstatPartida != "esperant") return GameScreen.Question;
            return GameScreen.Lobby;
        }

        private void Navegar(GameScreen pantalla)
        {
            if (_screens == null) return;

            VisualElement arrel = _screens.Mostrar(pantalla);
            if (arrel == null) return;

            _actiu?.Unbind();
            _actiu = ControladorDe(pantalla);
            _actiu?.Bind(arrel);

            _screens.ActualitzarConnexio(EstatActual(), State.CodiPartida);
        }

        private ScreenController ControladorDe(GameScreen pantalla)
        {
            switch (pantalla)
            {
                case GameScreen.Lobby: return _lobby;
                case GameScreen.Question: return _question;
                case GameScreen.Results: return _results;
                default: return _access;
            }
        }

        private void ReiniciarCancellacio()
        {
            if (_sessioCts != null && !_sessioCts.IsCancellationRequested) return;

            _sessioCts?.Dispose();
            _sessioCts = new CancellationTokenSource();
        }

        public void MostrarError(string missatge)
        {
            if (!string.IsNullOrWhiteSpace(missatge)) ErrorSollicitat?.Invoke(missatge);
        }

        public void MostrarAvis(string missatge)
        {
            if (!string.IsNullOrWhiteSpace(missatge)) AvisSollicitat?.Invoke(missatge);
        }

        private void OnErrorGlobal(string missatge)
        {
            // A la pantalla d'accés l'error surt en línia (#error-label), sense toast.
            if (_screens != null && _screens.Actual != GameScreen.Access)
                _screens.MostrarToast(missatge, error: true);
        }

        private void OnAvisGlobal(string missatge)
        {
            _screens?.MostrarToast(missatge, error: false);
        }

        private async Task ComprovarApiAsync()
        {
            try
            {
                HealthDto salut = await _api.GetHealthAsync(_sessioCts.Token);
                if (salut == null || !salut.Ok)
                    MostrarError("L'API ha respost, però no ha confirmat l'estat correcte.");
            }
            catch (OperationCanceledException)
            {
                // Sortida de l'aplicació.
            }
            catch (ApiException e)
            {
                MostrarError($"No s'ha pogut contactar amb l'API: {e.Message}");
                Debug.LogWarning($"[API] comprovació inicial fallida: {e.Message}");
            }
            catch (Exception e)
            {
                MostrarError($"No s'ha pogut contactar amb l'API: {e.Message}");
            }
        }
    }
}
