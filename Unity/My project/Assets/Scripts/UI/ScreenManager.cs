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
    /// (xip de connexió i avisos) dins de Screen.safeArea.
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
        private VisualElement _safeHeader;
        private VisualElement _safeFooter;
        private VisualElement _chip;
        private Label _chipLabel;
        private VisualElement _toast;
        private Label _toastLabel;
        private IVisualElementScheduledItem _toastTimer;

        /* Cache de l'última zona segura aplicada. Evita recalcular (i tornar a
         * disparar GeometryChangedEvent) quan no ha canviat res. */
        private Rect _ultimaAreaSegura;
        private int _ultimAmplePantalla = -1;
        private int _ultimAlcadaPantalla = -1;
        private float _ultimAmplePanell = -1f;
        private float _ultimAlcadaPanell = -1f;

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
        /// Prepara l'arrel del document: estils globals, contenidor de pantalla,
        /// capçalera i peu segurs (xip i toast). S'executa un sol cop; els
        /// elements transversals no es destrueixen en canviar de pantalla.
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

            /* Els fulls carregats pels UXML s'apliquen al seu sub-arbre; els
             * overlays viuen a l'arrel i, per això, necessiten els mateixos
             * fulls enllaçats directament aquí. */
            AfegirEstilsGlobals(arrel);

            _screenHost = new VisualElement { name = "screen-host" };
            _screenHost.style.flexGrow = 1;
            _screenHost.style.height = Length.Percent(100);
            arrel.Add(_screenHost);

            _safeHeader = new VisualElement { name = "safe-header", pickingMode = PickingMode.Ignore };
            _safeHeader.AddToClassList("safe-header");

            _chip = new VisualElement { name = "connection-chip", pickingMode = PickingMode.Ignore };
            _chip.AddToClassList("connection-chip");
            _chipLabel = new Label { name = "connection-chip-label", pickingMode = PickingMode.Ignore };
            _chipLabel.AddToClassList("connection-chip__label");
            _chip.Add(_chipLabel);
            _chip.SetVisible(false);
            _safeHeader.Add(_chip);
            arrel.Add(_safeHeader);

            _safeFooter = new VisualElement { name = "safe-footer", pickingMode = PickingMode.Ignore };
            _safeFooter.AddToClassList("safe-footer");

            _toast = new VisualElement { name = "toast", pickingMode = PickingMode.Ignore };
            _toast.AddToClassList("toast");
            _toastLabel = new Label { name = "toast-text", pickingMode = PickingMode.Ignore };
            _toastLabel.AddToClassList("toast__text");
            _toast.Add(_toastLabel);
            _toast.SetVisible(false);
            _safeFooter.Add(_toast);
            arrel.Add(_safeFooter);

            /* El layout pot no estar resolt encara en construir l'arrel; el
             * callback tornarà a aplicar la zona segura quan es mesuri. */
            arrel.RegisterCallback<GeometryChangedEvent>(_ => AplicarAreaSegura());
            AplicarAreaSegura();
        }

        /// <summary>Enllaça els fulls dels UXML a l'arrel per als overlays.</summary>
        private void AfegirEstilsGlobals(VisualElement arrel)
        {
            VisualTreeAsset[] plantilles = { _access, _lobby, _question, _results };
            foreach (VisualTreeAsset plantilla in plantilles)
            {
                if (plantilla == null || plantilla.stylesheets == null) continue;

                foreach (StyleSheet estil in plantilla.stylesheets)
                {
                    if (estil != null && !arrel.styleSheets.Contains(estil))
                    {
                        arrel.styleSheets.Add(estil);
                    }
                }
            }
        }

        /// <summary>
        /// Converteix Screen.safeArea (píxels de pantalla, orige inferior
        /// esquerre) a unitats del panell i les aplica a l'arrel i als
        /// contenidors del xip i del toast.
        /// </summary>
        private void AplicarAreaSegura()
        {
            VisualElement arrel = Arrel;
            if (arrel == null || Screen.width <= 0 || Screen.height <= 0) return;

            float amplePanell = arrel.layout.width;
            float alcadaPanell = arrel.layout.height;
            if (amplePanell <= 1f || alcadaPanell <= 1f) return;

            Rect area = Screen.safeArea;
            float xMin = Mathf.Clamp(area.xMin, 0f, Screen.width);
            float xMax = Mathf.Clamp(area.xMax, xMin, Screen.width);
            float yMin = Mathf.Clamp(area.yMin, 0f, Screen.height);
            float yMax = Mathf.Clamp(area.yMax, yMin, Screen.height);
            Rect areaSegura = Rect.MinMaxRect(xMin, yMin, xMax, yMax);

            if (areaSegura == _ultimaAreaSegura
                && Screen.width == _ultimAmplePantalla
                && Screen.height == _ultimAlcadaPantalla
                && Mathf.Approximately(amplePanell, _ultimAmplePanell)
                && Mathf.Approximately(alcadaPanell, _ultimAlcadaPanell))
            {
                return;
            }

            /* En Scale With Screen Size, `layout` dóna la mida lògica del
             * panell: aquesta raó transforma correctament píxels -> unitats USS. */
            float unitatsPerPixelX = amplePanell / Screen.width;
            float unitatsPerPixelY = alcadaPanell / Screen.height;

            float esquerra = xMin * unitatsPerPixelX;
            float dreta = (Screen.width - xMax) * unitatsPerPixelX;
            float superior = (Screen.height - yMax) * unitatsPerPixelY;
            float inferior = yMin * unitatsPerPixelY;

            AplicarPadding(arrel, esquerra, superior, dreta, inferior);

            if (_safeHeader != null)
            {
                _safeHeader.style.position = Position.Absolute;
                _safeHeader.style.left = Unitat(esquerra);
                _safeHeader.style.right = Unitat(dreta);
                _safeHeader.style.top = Unitat(superior);
            }

            if (_safeFooter != null)
            {
                _safeFooter.style.position = Position.Absolute;
                _safeFooter.style.left = Unitat(esquerra);
                _safeFooter.style.right = Unitat(dreta);
                _safeFooter.style.bottom = Unitat(inferior);
            }

            _ultimaAreaSegura = areaSegura;
            _ultimAmplePantalla = Screen.width;
            _ultimAlcadaPantalla = Screen.height;
            _ultimAmplePanell = amplePanell;
            _ultimAlcadaPanell = alcadaPanell;
        }

        private static void AplicarPadding(VisualElement element, float esquerra, float superior, float dreta, float inferior)
        {
            element.style.paddingLeft = Unitat(esquerra);
            element.style.paddingTop = Unitat(superior);
            element.style.paddingRight = Unitat(dreta);
            element.style.paddingBottom = Unitat(inferior);
        }

        private static StyleLength Unitat(float valor)
        {
            return new StyleLength(new Length(valor, LengthUnit.Pixel));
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

            AplicarAreaSegura();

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
            if (_chip == null || _chipLabel == null) return;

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
