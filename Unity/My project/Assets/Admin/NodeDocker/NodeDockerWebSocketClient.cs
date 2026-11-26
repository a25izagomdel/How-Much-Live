using System;
using System.Text;
using System.Threading.Tasks;
using NativeWebSocket;
using UnityEngine;

namespace HowMuch.Admin
{
    /// <summary>
    /// Transport WebSocket per al gestor de serveis de referència
    /// (repo extern Draco544/node_docker, vegeu Unity/node_docker/ORIGIN.md).
    ///
    /// És independent del client del joc (HowMuch.Network.WebSocketClient):
    /// parla un protocol diferent ({ "servei", "accio" }), viu en un namespace
    /// propi i no comparteix estat ni connexió amb la partida.
    ///
    /// El port per defecte és el 3100, no el 3000 de la demo, perquè el
    /// 3000 ja l'usa game-service. No s'escriuen payloads complets als logs.
    /// </summary>
    public sealed class NodeDockerWebSocketClient : MonoBehaviour
    {
        [SerializeField]
        private string websocketUrl = "ws://localhost:3100";

        private WebSocket _socket;
        private Action<string> _onMessage;
        private Action _onOpen;
        private bool _connecting;

        public string Url => websocketUrl;

        public bool IsOpen => _socket != null && _socket.State == WebSocketState.Open;

        private async void Start()
        {
            try
            {
                await ConnectAsync();
            }
            catch (Exception e)
            {
                Debug.LogError("Gestor de serveis: " + e.Message);
            }
        }

        /// <summary>
        /// Obre la connexió i torna quan el socket està obert (o falla / expira).
        /// Connect() de NativeWebSocket no retorna fins al tancament, així que
        /// es deixa córrer i s'espera l'esdeveniment OnOpen amb un límit de temps,
        /// igual que fa el client del joc.
        /// </summary>
        public async Task ConnectAsync(float timeoutSegons = 10f)
        {
            if (IsOpen || _connecting) return;

            _connecting = true;
            WebSocket socket = new WebSocket(websocketUrl);
            TaskCompletionSource<bool> obertura = new TaskCompletionSource<bool>(
                TaskCreationOptions.RunContinuationsAsynchronously);
            bool cancelOnOpen = false;

            socket.OnOpen += () =>
            {
                if (cancelOnOpen || !ReferenceEquals(_socket, socket)) return;

                _connecting = false;
                obertura.TrySetResult(true);
                _onOpen?.Invoke();
                Debug.Log("Gestor de serveis: connexió oberta");
            };

            socket.OnError += missatge =>
            {
                if (!ReferenceEquals(_socket, socket)) return;

                _connecting = false;
                obertura.TrySetResult(false);
                Debug.LogError("Gestor de serveis: error de WebSocket: " + missatge);
            };

            socket.OnClose += codi =>
            {
                if (!ReferenceEquals(_socket, socket)) return;

                _connecting = false;
                obertura.TrySetResult(false);
                Debug.Log("Gestor de serveis: connexió tancada (" + codi + ")");
            };

            socket.OnMessage += bytes =>
            {
                if (!ReferenceEquals(_socket, socket)) return;

                // Només es reparteix el missatge; no es mostra el contingut.
                _onMessage?.Invoke(Encoding.UTF8.GetString(bytes));
            };

            _socket = socket;
            _ = socket.Connect().ContinueWith(
                t => { _ = t.Exception; },
                TaskContinuationOptions.OnlyOnFaulted);

            Task<bool> oberturaTask = obertura.Task;
            int timeoutMs = Mathf.RoundToInt(Mathf.Max(1f, timeoutSegons) * 1000f);
            Task completat = await Task.WhenAny(oberturaTask, Task.Delay(timeoutMs));

            if (completat != oberturaTask)
            {
                cancelOnOpen = true;
                _connecting = false;
                NetejarSocket(socket);
                TancarSilenciosament(socket);
                throw new TimeoutException("Temps d'espera esgotat obrint el WebSocket del gestor a " + websocketUrl);
            }

            if (!await oberturaTask)
            {
                _connecting = false;
                NetejarSocket(socket);
                TancarSilenciosament(socket);
                throw new InvalidOperationException("No s'ha pogut obrir el WebSocket del gestor a " + websocketUrl);
            }
        }

        /// <summary>Envia una ordre al gestor. El text el construeix el controlador.</summary>
        public async void SendAsync(string message)
        {
            if (!IsOpen)
            {
                Debug.LogWarning("Gestor de serveis: connexió no oberta; ordre no enviada.");
                return;
            }

            try
            {
                await _socket.SendText(message);
            }
            catch (Exception e)
            {
                Debug.LogError("Gestor de serveis: error en enviar: " + e.Message);
            }
        }

        public async Task CloseAsync()
        {
            WebSocket socket = _socket;
            if (socket == null) return;

            _connecting = false;

            try
            {
                if (socket.State == WebSocketState.Open || socket.State == WebSocketState.Connecting)
                    await socket.Close();
            }
            catch (Exception e)
            {
                Debug.LogWarning("Gestor de serveis: error en tancar: " + e.Message);
            }
            finally
            {
                // La referència es manté fins al final perquè Update() pugui
                // seguir buidant la cua de missatges de NativeWebSocket.
                NetejarSocket(socket);
            }
        }

        public void SetMessageHandler(Action<string> handler)
        {
            _onMessage = handler;
        }

        public void SetOpenHandler(Action handler)
        {
            _onOpen = handler;

            if (IsOpen)
            {
                _onOpen?.Invoke();
            }
        }

        private void Update()
        {
            _socket?.DispatchMessageQueue();
        }

        private async void OnApplicationQuit()
        {
            await CloseAsync();
        }

        private void NetejarSocket(WebSocket socket)
        {
            if (ReferenceEquals(_socket, socket)) _socket = null;
        }

        private static async void TancarSilenciosament(WebSocket socket)
        {
            try
            {
                await socket.Close();
            }
            catch (Exception)
            {
                // Tancament best-effort després d'un timeout o error d'obertura.
            }
        }
    }
}
