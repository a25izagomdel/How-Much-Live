using System;
using System.Text;
using System.Threading.Tasks;
using NativeWebSocket;
using UnityEngine;

namespace HowMuch.Network
{
    /// <summary>
    /// Client WebSocket basat en NativeWebSocket (com al projecte de referència).
    ///
    /// Responsabilitats:
    ///   · obrir i tancar la connexió,
    ///   · enviar text,
    ///   · rebre text i repartir-lo amb esdeveniments,
    ///   · impedir connexions duplicades i enviaments amb el socket tancat,
    ///   · processar la cua de missatges de NativeWebSocket a Update().
    ///
    /// NativeWebSocket crida els callbacks dins de <see cref="Update"/> o al fil
    /// principal, així que els esdeveniments es poden fer servir per tocar
    /// elements d'UI Toolkit directament.
    ///
    /// No s'escriu mai el payload als logs (només el tipus de missatge, i això
    /// ho fa la capa de servei): `JOIN_ROOM` porta l'`id_participant` i el token.
    /// </summary>
    public sealed class WebSocketClient : MonoBehaviour
    {
        /// <summary>Connexió oberta.</summary>
        public event Action OnConnected;

        /// <summary>Connexió tancada (codi de tancament de l'estàndard WebSocket).</summary>
        public event Action<WebSocketCloseCode> OnDisconnected;

        /// <summary>Canvi d'estat de la connexió (true = oberta, false = tancada).</summary>
        public event Action<bool> OnConnectionStateChanged;

        /// <summary>Error del transport.</summary>
        public event Action<string> OnError;

        /// <summary>Missatge de text rebut.</summary>
        public event Action<string> OnMessageReceived;

        private WebSocket _socket;
        private string _url;
        private bool _tancamentVoluntari = true;
        private TaskCompletionSource<bool> _obertura;

        public bool IsOpen => _socket != null && _socket.State == WebSocketState.Open;

        public bool IsConnecting => _socket != null && _socket.State == WebSocketState.Connecting;

        /// <summary>Cert mentre el tancament l'ha demanat el client.</summary>
        public bool IsClosing => _tancamentVoluntari;

        public string Url => _url;

        /// <summary>
        /// Obre la connexió. Si ja hi ha una connexió oberta o obrint-se cap a la
        /// mateixa URL no fa res (evita sockets duplicats).
        ///
        /// IMPORTANT: no s'espera la tasca de <c>WebSocket.Connect()</c> perquè
        /// en l'execució gestionada de NativeWebSocket aquesta tasca no acaba
        /// fins que el socket es tanca (inclou el bucle de recepció). Es deixa
        /// córrer i s'espera el senyal OnOpen amb un temps límit.
        /// </summary>
        public async Task ConnectAsync(string url, float timeoutSegons = 10f)
        {
            if (string.IsNullOrWhiteSpace(url))
                throw new ArgumentException("La URL del WebSocket és buida", nameof(url));

            if (_socket != null && _url == url && (IsOpen || IsConnecting)) return;

            if (_socket != null) await CloseAsync();

            _url = url;
            _tancamentVoluntari = false;

            TaskCompletionSource<bool> obertura = new TaskCompletionSource<bool>(
                TaskCreationOptions.RunContinuationsAsynchronously);
            _obertura = obertura;

            WebSocket socket = new WebSocket(url);
            bool cancelOnOpen = false;

            // Els callbacks comproven que el socket que respon segueix sent el
            // vigent: si ja s'ha substituït (reconnexió), no s'ha de notificar res.
            socket.OnOpen += () =>
            {
                if (cancelOnOpen || !ReferenceEquals(_socket, socket))
                {
                    TancarSilenciosament(socket);
                    return;
                }

                obertura.TrySetResult(true);
                OnConnectionStateChanged?.Invoke(true);
                OnConnected?.Invoke();
            };
            socket.OnMessage += bytes =>
            {
                if (!ReferenceEquals(_socket, socket)) return;
                OnMessageReceived?.Invoke(Encoding.UTF8.GetString(bytes));
            };
            socket.OnError += missatge =>
            {
                if (!ReferenceEquals(_socket, socket)) return;
                obertura.TrySetResult(false);
                OnError?.Invoke(string.IsNullOrWhiteSpace(missatge) ? "Error de WebSocket" : missatge);
            };
            socket.OnClose += code =>
            {
                if (!ReferenceEquals(_socket, socket)) return;
                obertura.TrySetResult(false);
                OnConnectionStateChanged?.Invoke(false);
                OnDisconnected?.Invoke(code);
            };

            _socket = socket;

            // Connect() s'executa sol: en el camí gestionat no retorna fins al
            // tancament, així que no es pot esperar sense bloquejar el JOIN.
            _ = socket.Connect().ContinueWith(
                t => { _ = t.Exception; },
                TaskContinuationOptions.OnlyOnFaulted);

            Task<bool> oberturaTask = obertura.Task;
            int timeoutMs = Mathf.RoundToInt(Mathf.Max(1f, timeoutSegons) * 1000f);
            Task completat = await Task.WhenAny(oberturaTask, Task.Delay(timeoutMs));

            if (completat != oberturaTask)
            {
                cancelOnOpen = true;
                NetejarSocket(socket);
                TancarSilenciosament(socket);
                throw new TimeoutException($"Temps d'espera esgotat obrint el WebSocket a {url}");
            }

            if (!await oberturaTask)
            {
                NetejarSocket(socket);
                TancarSilenciosament(socket);
                throw new InvalidOperationException($"No s'ha pogut obrir el WebSocket a {url}");
            }
        }

        /// <summary>Envia un missatge de text; falla si el socket no està obert.</summary>
        public async Task SendAsync(string missatge)
        {
            if (!IsOpen || _socket == null)
                throw new InvalidOperationException("No hi ha connexió amb el servidor");

            await _socket.SendText(missatge);
        }

        /// <summary>Tanca la connexió de forma ordenada.</summary>
        public async Task CloseAsync()
        {
            WebSocket socket = _socket;
            if (socket == null) return;

            _tancamentVoluntari = true;

            try
            {
                if (socket.State == WebSocketState.Open || socket.State == WebSocketState.Connecting)
                    await socket.Close();
            }
            catch (Exception e)
            {
                Debug.LogWarning($"[WS] error en tancar la connexió: {e.Message}");
            }
            finally
            {
                // Es manté la referència fins que el tancament acaba perquè
                // Update() pugui seguir buidant la cua de NativeWebSocket.
                NetejarSocket(socket);
            }
        }

        /// <summary>Allibera la referència al socket si encara és el vigent.</summary>
        private void NetejarSocket(WebSocket socket)
        {
            if (!ReferenceEquals(_socket, socket)) return;

            _socket = null;
            _url = null;
            _obertura = null;
            _tancamentVoluntari = true;
        }

        /// <summary>Tanca un socket que ja no interessa, sense notificar esdeveniments.</summary>
        private static void TancarSilenciosament(WebSocket socket)
        {
            try
            {
                _ = socket.Close().ContinueWith(
                    t => { _ = t.Exception; },
                    TaskContinuationOptions.OnlyOnFaulted);
            }
            catch
            {
                // Si encara no ha arribat a obrir-se, no cal fer res.
            }
        }

        private void Update()
        {
            // Necessari perquè NativeWebSocket buidi la cua de missatges al fil principal.
            if (_socket != null) _socket.DispatchMessageQueue();
        }

        private void OnDestroy()
        {
            WebSocket socket = _socket;
            _socket = null;
            _obertura = null;
            if (socket == null) return;

            try
            {
                _ = socket.Close();
            }
            catch
            {
                // Sense connexió oberta no cal fer res.
            }
        }
    }
}
