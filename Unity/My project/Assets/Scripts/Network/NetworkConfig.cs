using UnityEngine;

namespace HowMuch.Network
{
    /// <summary>
    /// Configuració única de les URLs del backend. Evita tenir adreces repartides
    /// per diferents scripts i permet canviar entre entorn local i remot sense
    /// tocar codi.
    ///
    /// Com crear-lo: clic dret a Assets/UI → Create → HOW MUCH → Network Config.
    /// Si el deixes buit a <see cref="HowMuch.Managers.GameManager"/>, es fa
    /// servir un preset local en memòria.
    ///
    /// El backend WS del projecte escolta qualsevol ruta (`WebSocketServer({ server })`),
    /// però Nginx només fa upgrade a `/ws`, així que es fa servir sempre `/ws`.
    /// </summary>
    [CreateAssetMenu(menuName = "HOW MUCH/Network Config", fileName = "NetworkConfig")]
    public class NetworkConfig : ScriptableObject
    {
        public enum Entorn
        {
            Local,
            Remot
        }

        [Header("Entorn actiu")]
        [SerializeField] private Entorn entorn = Entorn.Local;

        [Header("Local (Docker Compose o serveis al host)")]
        [Tooltip("API REST. Dev Vite/Compose: http://localhost:5173/api · Nginx prod: http://localhost/api (o :8080) · "
                 + "game-service directe: http://localhost:3000/api")]
        [SerializeField] private string localHttpBase = "http://localhost:5173/api";

        [Tooltip("WebSocket. Mateix host/port que l'API i ruta /ws.")]
        [SerializeField] private string localWsUrl = "ws://localhost:5173/ws";

        [Header("Remot (servidor desplegat)")]
        [Tooltip("API REST pública, p. ex. https://grup2howmuch.dam.inspedralbes.cat/api")]
        [SerializeField] private string remotHttpBase = "https://grup2howmuch.dam.inspedralbes.cat/api";

        [Tooltip("WebSocket públic, p. ex. wss://grup2howmuch.dam.inspedralbes.cat/ws")]
        [SerializeField] private string remotWsUrl = "wss://grup2howmuch.dam.inspedralbes.cat/ws";

        /// <summary>URL base de les peticions HTTP, sense barra final.</summary>
        public string HttpBase => Normalitzar(entorn == Entorn.Local ? localHttpBase : remotHttpBase);

        /// <summary>URL completa del WebSocket.</summary>
        public string WsUrl => Normalitzar(entorn == Entorn.Local ? localWsUrl : remotWsUrl);

        public Entorn EntornActiu => entorn;

        private static string Normalitzar(string url)
        {
            if (string.IsNullOrWhiteSpace(url)) return string.Empty;
            return url.Trim().TrimEnd('/');
        }

        /// <summary>Preset local per quan no s'ha assignat cap asset a l'Inspector.</summary>
        public static NetworkConfig CrearPerDefecte()
        {
            NetworkConfig config = CreateInstance<NetworkConfig>();
            config.name = "NetworkConfig (runtime)";
            return config;
        }
    }
}
