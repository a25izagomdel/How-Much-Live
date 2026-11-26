using System;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.UIElements;

namespace HowMuch.Admin
{
    /// <summary>Ordre plana del protocol del gestor extern: { servei, accio }.</summary>
    [Serializable]
    public class NodeDockerRequest
    {
        public string servei;
        public string accio;

        public NodeDockerRequest(string servei, string accio)
        {
            this.servei = servei;
            this.accio = accio;
        }
    }

    /// <summary>Resposta plana del gestor extern.</summary>
    [Serializable]
    public class NodeDockerResponse
    {
        public string servei;
        public string accio;
        public int codi;
        public string sortida;
        public string errors;
        public string error;
    }

    /// <summary>
    /// Pantalla d'administració derivada del client Unity del repo
    /// Draco544/node_docker. No substitueix el service-manager del projecte:
    /// és una eina de demostració aïllada, amb els seus propis noms de servei
    /// (servei-api / servei-worker, definits a Unity/node_docker/services.json).
    ///
    /// La interfície és Assets/UI/Admin/ServiceManagerMenu.uxml; cal enllaçar
    /// el UIDocument i el NodeDockerWebSocketClient des de l'Inspector.
    /// </summary>
    public sealed class NodeDockerMenuController : MonoBehaviour
    {
        [SerializeField]
        private UIDocument menu;

        [SerializeField]
        private NodeDockerWebSocketClient gestor;

        private VisualElement _root;
        private ScrollView _logsPanel;
        private Label _logsTitle;
        private readonly Dictionary<string, Label> _estats = new Dictionary<string, Label>();

        private void Start()
        {
            if (menu == null || gestor == null)
            {
                Debug.LogError("Gestor de serveis: cal assignar UIDocument i NodeDockerWebSocketClient a l'Inspector.");
                enabled = false;
                return;
            }

            _root = menu.rootVisualElement;
            _logsPanel = _root.Q<ScrollView>("logsPanel");
            _logsTitle = _root.Q<Label>("logsTitle");

            ConfigurarServei("servei-api", "api");
            ConfigurarServei("servei-worker", "worker");

            gestor.SetMessageHandler(OnMessage);
            gestor.SetOpenHandler(OnOpen);
        }

        private void ConfigurarServei(string servei, string prefix)
        {
            Label estat = _root.Q<Label>(prefix + "State");
            if (estat == null)
            {
                Debug.LogError("Gestor de serveis: falta el camp " + prefix + "State a la interfície.");
                return;
            }

            _estats[servei] = estat;

            Boto(prefix + "Start", () => Enviar(servei, "iniciar"));
            Boto(prefix + "Stop", () => Enviar(servei, "parar"));
            Boto(prefix + "Restart", () => Enviar(servei, "reiniciar"));
            Boto(prefix + "Status", () => Enviar(servei, "estat"));
            Boto(prefix + "Logs", () => Enviar(servei, "logs"));
        }

        private void Boto(string id, Action accio)
        {
            Button boto = _root.Q<Button>(id);
            if (boto == null)
            {
                Debug.LogError("Gestor de serveis: falta el botó " + id + " a la interfície.");
                return;
            }

            boto.clicked += accio;
        }

        private void OnOpen()
        {
            Enviar("servei-api", "estat");
            Enviar("servei-worker", "estat");
        }

        private void Enviar(string servei, string accio)
        {
            gestor.SendAsync(JsonUtility.ToJson(new NodeDockerRequest(servei, accio)));
        }

        private void OnMessage(string missatge)
        {
            NodeDockerResponse resposta;

            try
            {
                resposta = JsonUtility.FromJson<NodeDockerResponse>(missatge);
            }
            catch (Exception)
            {
                // No es mostra el payload: podria contenir sortida de logs.
                AfegirLog("Resposta incorrecta del gestor.");
                return;
            }

            if (resposta == null)
            {
                AfegirLog("Resposta buida del gestor.");
                return;
            }

            if (!string.IsNullOrEmpty(resposta.error))
            {
                AfegirLog("Error: " + resposta.error);
                return;
            }

            if (resposta.accio == "estat")
            {
                if (_estats.TryGetValue(resposta.servei, out Label estat))
                {
                    string text = string.IsNullOrEmpty(resposta.sortida) ? resposta.errors : resposta.sortida;
                    estat.text = TextEstat(text);
                    estat.style.color = resposta.codi != 0 ? Color.red : ColorEstat(text);
                }
                return;
            }

            if (resposta.accio == "logs")
            {
                MostrarLogs(resposta);
                return;
            }

            AfegirLog(resposta.servei + ": " + resposta.accio + " (codi " + resposta.codi + ")");
            Enviar(resposta.servei, "estat");
        }

        private static string TextEstat(string estat)
        {
            switch (estat)
            {
                case "running": return "En marxa";
                case "exited": return "Aturat";
                case "restarting": return "Reiniciant";
                case "paused": return "Pausat";
                case "created": return "Creat";
                default: return string.IsNullOrEmpty(estat) ? "desconegut" : estat;
            }
        }

        private static Color ColorEstat(string estat)
        {
            switch (estat)
            {
                case "running": return Color.green;
                case "exited": return Color.red;
                case "restarting": return Color.yellow;
                case "paused": return Color.yellow;
                case "created": return Color.cyan;
                default: return Color.gray;
            }
        }

        private void MostrarLogs(NodeDockerResponse resposta)
        {
            _logsTitle.text = "Logs: " + resposta.servei;
            _logsPanel.Clear();

            string text = string.IsNullOrEmpty(resposta.sortida) ? resposta.errors : resposta.sortida;
            if (string.IsNullOrEmpty(text))
            {
                text = "(sense logs)";
            }

            foreach (string linia in text.Split('\n'))
            {
                Label label = new Label(linia);
                label.style.color = Color.white;
                _logsPanel.Add(label);
            }

            BaixarScroll();
        }

        private void AfegirLog(string missatge)
        {
            if (_logsPanel == null) return;

            string hora = DateTime.Now.ToString("HH:mm:ss");
            Label label = new Label("[" + hora + "] " + missatge);
            label.style.color = Color.white;
            _logsPanel.Add(label);
            BaixarScroll();
        }

        private void BaixarScroll()
        {
            _logsPanel.schedule.Execute(() =>
            {
                _logsPanel.scrollOffset = new Vector2(0, _logsPanel.contentContainer.layout.height);
            });
        }
    }
}
