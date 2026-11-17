using System;
using System.Text;
using System.Threading.Tasks;
using NativeWebSocket;
using Newtonsoft.Json;
using UnityEngine;

namespace HowMuch.Network
{
    /// <summary>
    /// Client WebSocket basat en NativeWebSocket (mateix patró que el projecte de xat):
    /// gestiona connexió, tancament, enviament i DispatchMessageQueue() a Update().
    /// </summary>
    public sealed class WebSocketClient : MonoBehaviour
    {
        public event Action OnConnected;
        public event Action<WebSocketCloseCode> OnDisconnected;
        public event Action<bool> OnConnectionStateChanged;
        public event Action<string> OnError;
        public event Action<string> OnMessageReceived;

        private WebSocket _socket;
        private string _url;
        private bool _tancamentVoluntari = true;

        public bool IsOpen => _socket != null && _socket.State == WebSocketState.Open;
        public bool IsConnecting => _socket != null && _socket.State == WebSocketState.Connecting;
        public bool IsClosing => _tancamentVoluntari;

        public async Task ConnectAsync(string url, float timeoutSegons = 10f)
        {
            if (string.IsNullOrWhiteSpace(url))
                throw new ArgumentException("La URL del WebSocket és buida.", nameof(url));

            if (_socket != null && _url == url && (IsOpen || IsConnecting)) return;
            if (_socket != null) await CloseAsync();

            _url = url;
            _tancamentVoluntari = false;

            TaskCompletionSource<bool> obertura = new TaskCompletionSource<bool>(
                TaskCreationOptions.RunContinuationsAsynchronously);

            WebSocket socket = new WebSocket(url);
            bool cancelOnOpen = false;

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

            // Connect() queda escoltant fins al tancament: esperem OnOpen amb timeout.
            _ = socket.Connect().ContinueWith(
                t => { _ = t.Exception; },
                TaskContinuationOptions.OnlyOnFaulted);

            int timeoutMs = Mathf.RoundToInt(Mathf.Max(1f, timeoutSegons) * 1000f);
            Task completat = await Task.WhenAny(obertura.Task, Task.Delay(timeoutMs));

            if (completat != obertura.Task)
            {
                cancelOnOpen = true;
                NetejarSocket(socket);
                TancarSilenciosament(socket);
                throw new TimeoutException($"Temps d'espera esgotat obrint el WebSocket a {url}");
            }

            if (!await obertura.Task)
            {
                NetejarSocket(socket);
                TancarSilenciosament(socket);
                throw new InvalidOperationException($"No s'ha pogut obrir el WebSocket a {url}");
            }
        }

        public Task SendJsonAsync(object missatge)
        {
            return SendTextAsync(JsonConvert.SerializeObject(missatge));
        }

        public async Task SendTextAsync(string text)
        {
            if (!IsOpen || _socket == null)
                throw new InvalidOperationException("No hi ha connexió amb el servidor.");

            await _socket.SendText(text);
        }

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
                NetejarSocket(socket);
            }
        }

        private void NetejarSocket(WebSocket socket)
        {
            if (!ReferenceEquals(_socket, socket)) return;
            _socket = null;
            _url = null;
            _tancamentVoluntari = true;
        }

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
                // Ignorem errors en sockets ja tancats o no oberts.
            }
        }

        private void Update()
        {
            // Processa la cua de NativeWebSocket al fil principal d'Unity.
            if (_socket != null) _socket.DispatchMessageQueue();
        }

        private void OnDestroy()
        {
            WebSocket socket = _socket;
            _socket = null;
            if (socket != null) TancarSilenciosament(socket);
        }
    }
}
