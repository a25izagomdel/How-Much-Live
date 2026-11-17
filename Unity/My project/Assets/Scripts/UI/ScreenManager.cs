using UnityEngine;
using UnityEngine.UIElements;

namespace HowMuch.UI
{
    /// <summary>Pantalles del client. L'ordre no és significatiu.</summary>
    public enum GameScreen
    {
        Access,
        Lobby,
        Question,
        Results
    }

    /// <summary>Estat de la connexió que mostra el xip de la cantonada.</summary>
    public enum EstatConnexio
    {
        /// <summary>Encara no s'ha entrat en cap sala.</summary>
        SenseSessio,

        /// <summary>Socket obert i sala confirmada.</summary>
        Connectat,

        /// <summary>S'ha perdut la connexió i s'està reintentant.</summary>
        Reconnectant,

        /// <summary>Sense connexió i sense reintents en curs.</summary>
        Desconnectat
    }

    /// <summary>
    /// Gestiona el DOM d'UI Toolkit: manté un <see cref="UIDocument"/> únic,
    /// intercanvia la pantalla clonada i dibuixa els elements transversals
    /// (xip de connexió i avisos).
    ///
    /// La navegació no es decideix aquí: la ordena el GameManager a partir dels
    /// esdeveniments del servidor.
    /// </summary>
    public sealed class ScreenManager
    {
        private readonly UIDocument _document;
        private readonly VisualTreeAsset _access;
        private readonly VisualTreeAsset _lobby;
        private readonly VisualTreeAsset _question;
        private readonly VisualTreeAsset _results;

        private VisualElement _screenHost;
        private VisualElement _chip;
        private Label _chipLabel;
        private VisualElement _toast;
        private Label _toastLabel;
        private IVisualElementScheduledItem _toastTimer;

        public ScreenManager(
            UIDocument document,
            VisualTreeAsset access,
            VisualTreeAsset lobby,
            VisualTreeAsset question,
            VisualTreeAsset results)
        {
            _document = document;
            _access = access;
            _lobby = lobby;
            _question = question;
            _results = results;

            Construir();
        }

        /// <summary>Pantalla visible ara mateix.</summary>
        public GameScreen Actual { get; private set; } = GameScreen.Access;

        private VisualElement Arrel => _document != null ? _document.rootVisualElement : null;

        /// <summary>
        /// Prepara l'arrel del document: contenidor de pantalla + xip + toast.
        /// S'executa un sol cop; els elements transversals no es destrueixen en
        /// canviar de pantalla.
        /// </summary>
        private void Construir()
        {
            VisualElement arrel = Arrel;
            if (arrel == null)
            {
                Debug.LogError("[UI] El UIDocument no té rootVisualElement. Revisa l'Inspector.");
                return;
            }

            arrel.Clear();
            arrel.style.flexGrow = 1;
            arrel.style.height = Length.Percent(100);

            _screenHost = new VisualElement { name = "screen-host" };
            _screenHost.style.flexGrow = 1;
            _screenHost.style.height = Length.Percent(100);
            arrel.Add(_screenHost);

            _chip = new VisualElement { name = "connection-chip", pickingMode = PickingMode.Ignore };
            _chip.AddToClassList("connection-chip");
            _chipLabel = new Label { name = "connection-chip-label", pickingMode = PickingMode.Ignore };
            _chipLabel.AddToClassList("connection-chip__label");
            _chip.Add(_chipLabel);
            _chip.SetVisible(false);
            arrel.Add(_chip);

            _toast = new VisualElement { name = "toast", pickingMode = PickingMode.Ignore };
            _toast.AddToClassList("toast");
            _toastLabel = new Label { name = "toast-text", pickingMode = PickingMode.Ignore };
            _toastLabel.AddToClassList("toast__text");
            _toast.Add(_toastLabel);
            _toast.SetVisible(false);
            arrel.Add(_toast);
        }

        /// <summary>
        /// Substitueix la pantalla visible per la plantilla demanada i retorna
        /// l'arrel clonada perquè el controlador hi enganxi els elements.
        /// </summary>
        public VisualElement Mostrar(GameScreen pantalla)
        {
            VisualTreeAsset plantilla = PlantillaDe(pantalla);
            if (plantilla == null || _screenHost == null)
            {
                Debug.LogError($"[UI] No hi ha plantilla per a la pantalla {pantalla}.");
                return null;
            }

            _screenHost.Clear();

            VisualElement arrel = plantilla.Instantiate();
            arrel.style.flexGrow = 1;
            arrel.style.height = Length.Percent(100);
            _screenHost.Add(arrel);

            Actual = pantalla;
            return arrel;
        }

        private VisualTreeAsset PlantillaDe(GameScreen pantalla)
        {
            switch (pantalla)
            {
                case GameScreen.Lobby: return _lobby;
                case GameScreen.Question: return _question;
                case GameScreen.Results: return _results;
                default: return _access;
            }
        }

        /// <summary>Actualitza el xip de connexió (o l'amaga si no hi ha sessió).</summary>
        public void ActualitzarConnexio(EstatConnexio estat, string codiPartida)
        {
            if (_chip == null) return;

            if (estat == EstatConnexio.SenseSessio)
            {
                _chip.SetVisible(false);
                return;
            }

            _chip.SetVisible(true);
            _chip.RemoveFromClassList("connection-chip--connected");
            _chip.RemoveFromClassList("connection-chip--reconnecting");
            _chip.RemoveFromClassList("connection-chip--offline");

            switch (estat)
            {
                case EstatConnexio.Connectat:
                    _chip.AddToClassList("connection-chip--connected");
                    _chipLabel.text = string.IsNullOrEmpty(codiPartida)
                        ? "CONNECTAT"
                        : $"CONNECTAT · {codiPartida}";
                    break;

                case EstatConnexio.Reconnectant:
                    _chip.AddToClassList("connection-chip--reconnecting");
                    _chipLabel.text = "RECONNECTANT…";
                    break;

                default:
                    _chip.AddToClassList("connection-chip--offline");
                    _chipLabel.text = "DESCONNECTAT";
                    break;
            }
        }

        /// <summary>Mostra un avís temporal a la part inferior.</summary>
        public void MostrarToast(string missatge, bool error)
        {
            if (_toast == null || string.IsNullOrWhiteSpace(missatge)) return;

            _toastLabel.text = missatge;
            _toast.RemoveFromClassList("toast--error");
            _toast.RemoveFromClassList("toast--info");
            _toast.AddToClassList(error ? "toast--error" : "toast--info");
            _toast.SetVisible(true);

            _toastTimer?.Pause();
            _toastTimer = _toast.schedule.Execute(() => _toast.SetVisible(false)).StartingIn(4000);
        }
    }
}
