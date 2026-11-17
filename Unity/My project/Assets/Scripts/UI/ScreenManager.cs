using UnityEngine;
using UnityEngine.UIElements;

namespace HowMuch.UI
{
    public enum GameScreen
    {
        Access,
        Lobby,
        Question,
        Results
    }

    public enum EstatConnexio
    {
        SenseSessio,
        Connectat,
        Desconnectat
    }

    /// <summary>
    /// Canvia la pantalla visible dins l'<see cref="UIDocument"/> i manté el
    /// xip d'estat de connexió i el toast d'avisos globals.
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

        public GameScreen Actual { get; private set; } = GameScreen.Access;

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

        private void Construir()
        {
            VisualElement arrel = _document != null ? _document.rootVisualElement : null;
            if (arrel == null)
            {
                Debug.LogError("[UI] El UIDocument no té rootVisualElement.");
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

        public VisualElement Mostrar(GameScreen pantalla)
        {
            VisualTreeAsset plantilla = pantalla switch
            {
                GameScreen.Lobby => _lobby,
                GameScreen.Question => _question,
                GameScreen.Results => _results,
                _ => _access,
            };

            if (plantilla == null || _screenHost == null) return null;

            _screenHost.Clear();
            VisualElement arrel = plantilla.Instantiate();
            arrel.style.flexGrow = 1;
            arrel.style.height = Length.Percent(100);
            _screenHost.Add(arrel);

            Actual = pantalla;
            return arrel;
        }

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
            _chip.RemoveFromClassList("connection-chip--offline");

            if (estat == EstatConnexio.Connectat)
            {
                _chip.AddToClassList("connection-chip--connected");
                _chipLabel.text = string.IsNullOrEmpty(codiPartida)
                    ? "CONNECTAT"
                    : $"CONNECTAT · {codiPartida}";
            }
            else
            {
                _chip.AddToClassList("connection-chip--offline");
                _chipLabel.text = "DESCONNECTAT";
            }
        }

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
