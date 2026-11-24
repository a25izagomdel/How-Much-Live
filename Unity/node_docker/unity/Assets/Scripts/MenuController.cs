using System;
using System.Collections.Generic;
using System.Threading;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.UIElements;
using ManagerServiceInfo = WebSocketClient.ManagerServiceInfo;

/// <summary>
/// Pantalla d'administració del `service-manager` en orientació vertical.
///
/// Les files de serveis es construeixen dinàmicament a partir de `GET /services`:
/// no hi ha serveis ni contenidors escrits a mà. El camp `webSocketClient` conserva
/// el seu nom perquè `SampleScene.unity` té enllaçada la referència amb aquest camp,
/// tot i que el component ara és un client HTTP (vegeu WebSocketClient.cs).
/// </summary>
public class MenuController : MonoBehaviour
{
    private static readonly Color ColorCorrecte = new Color(0.40f, 0.90f, 0.55f);
    private static readonly Color ColorError = new Color(1.00f, 0.45f, 0.45f);
    private static readonly Color ColorAdvertencia = new Color(1.00f, 0.82f, 0.35f);
    private static readonly Color ColorText = new Color(0.88f, 0.90f, 0.95f);
    private static readonly Color ColorSecundari = new Color(0.65f, 0.70f, 0.80f);

    [SerializeField] private UIDocument menu;

    // El nom del camp es manté per compatibilitat amb la referència serialitzada de l'escena.
    [SerializeField] private WebSocketClient webSocketClient;

    private VisualElement _root;
    private VisualElement _safeArea;
    private Label _connectionStatus;
    private TextField _managerPassword;
    private Button _connectButton;
    private VisualElement _serviceList;
    private VisualElement _serviceRows;
    private ScrollView _logsPanel;
    private Label _logsTitle;

    private const float IntervalRefrescoSegons = 5f;

    private readonly Dictionary<Button, Action> _botons = new Dictionary<Button, Action>();
    private readonly Dictionary<string, Label> _estats = new Dictionary<string, Label>();
    private CancellationTokenSource _refresco;
    private int _seq;

    private void Start()
    {
        if (menu == null || webSocketClient == null)
        {
            Debug.LogError("[ServiceManager] Falta la referència al UIDocument o al client HTTP a l'escena.");
            return;
        }

        _root = menu.rootVisualElement;
        if (_root == null) return;

        _safeArea = _root.Q<VisualElement>("safeArea");
        _connectionStatus = _root.Q<Label>("connectionStatus");
        _managerPassword = _root.Q<TextField>("managerPassword");
        _connectButton = _root.Q<Button>("connectButton");
        _serviceList = _root.Q<VisualElement>("serviceList");
        _logsPanel = _root.Q<ScrollView>("logsPanel");
        _logsTitle = _root.Q<Label>("logsTitle");

        if (_serviceList != null)
        {
            ScrollView scroll = _serviceList as ScrollView;
            _serviceRows = scroll != null ? scroll.contentContainer : _serviceList;
        }

        if (_connectButton != null) _connectButton.clicked += OnConnectClicked;
        _root.RegisterCallback<GeometryChangedEvent>(OnGeometryChanged);
        AplicarSafeArea();

        MostrarEstatConnexio("Entorn " + webSocketClient.EntornNom + " · carregant serveis…", false);
        ConnectarAsync();
        IniciarRefresco();
    }

    private void OnDisable()
    {
        AturarRefresco();

        if (_root != null) _root.UnregisterCallback<GeometryChangedEvent>(OnGeometryChanged);
        if (_connectButton != null) _connectButton.clicked -= OnConnectClicked;

        foreach (KeyValuePair<Button, Action> parella in _botons)
        {
            if (parella.Key != null) parella.Key.clicked -= parella.Value;
        }
        _botons.Clear();
        _estats.Clear();
    }

    private void OnConnectClicked()
    {
        ConnectarAsync();
    }

    /// <summary>La contrasenya del camp nunca s'escriu ni es mostra a la interfície.</summary>
    private void AplicarPassword()
    {
        if (webSocketClient == null) return;
        webSocketClient.SetPassword(_managerPassword != null ? _managerPassword.value : null);
    }

    /// <summary>Carrega (o recarrega) la llista de serveis del gestor.</summary>
    private async void ConnectarAsync()
    {
        if (webSocketClient == null) return;

        int seq = ++_seq;
        AplicarPassword();
        MostrarEstatConnexio("Carregant serveis…", false);

        try
        {
            ManagerServiceInfo[] serveis = await webSocketClient.GetServicesAsync();
            if (seq != _seq) return;

            ConstruirFiles(serveis ?? Array.Empty<ManagerServiceInfo>());
            int total = serveis == null ? 0 : serveis.Length;
            MostrarEstatConnexio(total == 0
                ? "Cap servei registrat al gestor."
                : total + " servei(s) registrat(s). " + webSocketClient.HttpBase,
                false);
        }
        catch (OperationCanceledException)
        {
            // Cancel·lació de sortida: no cal mostrar cap error.
        }
        catch (ServiceManagerApiException ex)
        {
            if (seq != _seq) return;
            MostrarError("No s'han pogut carregar els serveis: " + ex.Message);
        }
        catch (Exception)
        {
            if (seq != _seq) return;
            MostrarError("No s'han pogut carregar els serveis. Comprova la connexió amb el gestor.");
        }
    }

    private void ConstruirFiles(ManagerServiceInfo[] serveis)
    {
        DesuscribirBotons();
        if (_serviceRows == null) return;

        _serviceRows.Clear();
        _estats.Clear();

        foreach (ManagerServiceInfo servei in serveis)
        {
            if (servei == null || string.IsNullOrWhiteSpace(servei.name)) continue;
            string nom = servei.name;
            _serviceRows.Add(CrearFila(servei, nom));
        }
    }

    private VisualElement CrearFila(ManagerServiceInfo servei, string nom)
    {
        VisualElement fila = new VisualElement();
        fila.style.flexDirection = FlexDirection.Column;
        fila.style.backgroundColor = new Color(0.16f, 0.19f, 0.25f);
        fila.style.borderTopLeftRadius = 10;
        fila.style.borderTopRightRadius = 10;
        fila.style.borderBottomLeftRadius = 10;
        fila.style.borderBottomRightRadius = 10;
        fila.style.paddingBottom = 12;
        fila.style.paddingTop = 12;
        fila.style.paddingLeft = 12;
        fila.style.paddingRight = 12;
        fila.style.marginBottom = 10;

        Label nomLabel = new Label(nom);
        nomLabel.style.color = ColorText;
        nomLabel.style.fontSize = 18;
        nomLabel.style.unityFontStyleAndWeight = FontStyle.Bold;
        nomLabel.style.marginBottom = 6;
        fila.Add(nomLabel);

        Label estatLabel = new Label(TextEstat(ObtenirEstat(servei)));
        estatLabel.style.color = ColorEstat(ObtenirEstat(servei));
        estatLabel.style.fontSize = 14;
        estatLabel.style.marginBottom = 8;
        _estats[nom] = estatLabel;
        fila.Add(estatLabel);

        VisualElement accions = new VisualElement();
        accions.style.flexDirection = FlexDirection.Row;
        accions.style.flexWrap = Wrap.Wrap;

        AfegirBoto(accions, "Iniciar", () => ControlarAsync(nom, "start"));
        AfegirBoto(accions, "Parar", () => ControlarAsync(nom, "stop"));
        AfegirBoto(accions, "Reiniciar", () => ControlarAsync(nom, "restart"));
        AfegirBoto(accions, "Estat", () => RefrescarEstatAsync(nom));
        AfegirBoto(accions, "Logs", () => MostrarLogsAsync(nom));
        AfegirBoto(accions, "Alertes", () => MostrarAlertesAsync(nom));

        fila.Add(accions);
        return fila;
    }

    private Button AfegirBoto(VisualElement contenidor, string text, Action accio)
    {
        Button boto = new Button(accio) { text = text };
        boto.style.minHeight = 44;
        boto.style.minWidth = 92;
        boto.style.marginRight = 4;
        boto.style.marginBottom = 4;
        boto.style.paddingLeft = 8;
        boto.style.paddingRight = 8;
        _botons[boto] = accio;
        contenidor.Add(boto);
        return boto;
    }

    private void DesuscribirBotons()
    {
        foreach (KeyValuePair<Button, Action> parella in _botons)
        {
            if (parella.Key != null) parella.Key.clicked -= parella.Value;
        }
        _botons.Clear();
    }

    private async void ControlarAsync(string nom, string accio)
    {
        if (webSocketClient == null) return;
        AplicarPassword();

        MostrarEstatConnexio("Executant " + accio + " · " + nom + "…", false);
        try
        {
            await webSocketClient.ControlAsync(nom, accio);
            MostrarEstatConnexio("Ordre " + accio + " enviada a " + nom + ".", false);
            AfegirLinia("[" + Hora() + "] " + nom + ": " + accio + " OK", ColorSecundari);
        }
        catch (ServiceManagerApiException ex)
        {
            MostrarError("No s'ha pogut executar " + accio + " a " + nom + ": " + ex.Message);
        }
        catch (ArgumentException ex)
        {
            MostrarError("No s'ha pogut executar " + accio + " a " + nom + ": " + ex.Message);
        }
        catch (Exception)
        {
            MostrarError("No s'ha pogut executar " + accio + " a " + nom + ".");
        }
        finally
        {
            // Docker pot trigar un instant a estabilitzar l'estat després d'una ordre.
            try
            {
                await Task.Delay(TimeSpan.FromSeconds(1));
            }
            catch (Exception)
            {
                // Un retard interromput no ha de trencar el flux de la interfície.
            }
            await RefrescarEstatAsync(nom);
        }
    }

    private void IniciarRefresco()
    {
        if (_refresco != null) return;
        _refresco = new CancellationTokenSource();
        CancellationToken token = _refresco.Token;
        _ = BucleRefrescoAsync(token);
    }

    private void AturarRefresco()
    {
        if (_refresco == null) return;
        _refresco.Cancel();
        _refresco.Dispose();
        _refresco = null;
    }

    /// <summary>Refresca les etiquetes mentre la pantalla estigui activa.</summary>
    private async Task BucleRefrescoAsync(CancellationToken token)
    {
        try
        {
            while (!token.IsCancellationRequested)
            {
                await Task.Delay(TimeSpan.FromSeconds(IntervalRefrescoSegons), token);
                if (token.IsCancellationRequested) return;
                await RefrescarTotsElsEstatsAsync(token);
            }
        }
        catch (OperationCanceledException)
        {
            // Sortida de l'escena: no cal fer res més.
        }
        catch (Exception)
        {
            // Un error puntual no ha d'aturar el refresco periòdic.
        }
    }

    private async Task RefrescarTotsElsEstatsAsync(CancellationToken token)
    {
        if (_estats.Count == 0) return;

        // Copia de les claus: ConstruirFiles() pot buidar el diccionari mentre es reflexiona.
        foreach (string nom in new List<string>(_estats.Keys))
        {
            if (token.IsCancellationRequested) return;
            await RefrescarEstatAsync(nom, token);
        }
    }

    private async Task RefrescarEstatAsync(string nom, CancellationToken ct = default)
    {
        if (webSocketClient == null || string.IsNullOrWhiteSpace(nom)) return;
        AplicarPassword();

        Label label;
        bool teLabel = _estats.TryGetValue(nom, out label);

        try
        {
            string estat;
            try
            {
                // Estat real del contenidor, amb la contrasenya ja configurada al client.
                estat = await webSocketClient.GetServiceStatusAsync(nom, ct);
            }
            catch (ServiceManagerApiException)
            {
                // Fallback al registre si la ruta de control encara no està desplegada.
                ManagerServiceInfo servei = await webSocketClient.GetServiceAsync(nom, ct);
                estat = ObtenirEstat(servei);
            }

            if (!teLabel) return;
            label.text = TextEstat(estat);
            label.style.color = ColorEstat(estat);
        }
        catch (OperationCanceledException)
        {
            // Sortida o recàrrega en curs: es descarta el resultat.
        }
        catch (ServiceManagerApiException ex)
        {
            if (teLabel)
            {
                label.text = "estat no disponible";
                label.style.color = ColorError;
            }
            MostrarError("No s'ha pogut actualitzar l'estat de " + nom + ": " + ex.Message);
        }
        catch (Exception)
        {
            if (teLabel)
            {
                label.text = "estat no disponible";
                label.style.color = ColorError;
            }
            MostrarError("No s'ha pogut actualitzar l'estat de " + nom + ".");
        }
    }

    private async void MostrarLogsAsync(string nom)
    {
        if (webSocketClient == null) return;
        AplicarPassword();

        try
        {
            string logs = await webSocketClient.GetLogsAsync(nom, 200);
            if (_logsTitle != null) _logsTitle.text = "Logs: " + nom;
            if (_logsPanel != null) _logsPanel.Clear();

            string[] linies = (logs ?? string.Empty).Split('\n');
            if (linies.Length == 1 && string.IsNullOrWhiteSpace(linies[0])) linies = new[] { "(sense logs)" };
            foreach (string linia in linies) AfegirLinia(linia, ColorText);
            BaixarScroll();
        }
        catch (ServiceManagerApiException ex)
        {
            MostrarError("No s'han pogut obtenir els logs de " + nom + ": " + ex.Message);
        }
        catch (Exception)
        {
            MostrarError("No s'han pogut obtenir els logs de " + nom + ".");
        }
    }

    private async void MostrarAlertesAsync(string nom)
    {
        if (webSocketClient == null) return;
        AplicarPassword();

        try
        {
            string[] alertes = await webSocketClient.GetAlertsAsync(nom);
            if (_logsTitle != null) _logsTitle.text = "Alertes: " + nom;
            if (_logsPanel != null) _logsPanel.Clear();

            if (alertes == null || alertes.Length == 0)
            {
                AfegirLinia("(sense alertes)", ColorSecundari);
            }
            else
            {
                foreach (string alerta in alertes) AfegirLinia(alerta, ColorAdvertencia);
            }
            BaixarScroll();
        }
        catch (ServiceManagerApiException ex)
        {
            MostrarError("No s'han pogut obtenir les alertes de " + nom + ": " + ex.Message);
        }
        catch (Exception)
        {
            MostrarError("No s'han pogut obtenir les alertes de " + nom + ".");
        }
    }

    private static string ObtenirEstat(ManagerServiceInfo servei)
    {
        if (servei == null) return "desconegut";

        string estat = !string.IsNullOrWhiteSpace(servei.container_status)
            ? servei.container_status
            : servei.status;

        return string.IsNullOrWhiteSpace(estat) ? "desconegut" : estat.Trim();
    }

    private static string TextEstat(string estat)
    {
        switch ((estat ?? string.Empty).ToLowerInvariant())
        {
            case "online": return "En línia";
            case "offline": return "Fora de línia";
            case "running": return "En marxa";
            case "exited": return "Aturat";
            case "restarting": return "Reiniciant";
            case "paused": return "Pausat";
            case "created": return "Creat";
            case "desconegut": return "Desconegut";
            default: return estat;
        }
    }

    private static Color ColorEstat(string estat)
    {
        switch ((estat ?? string.Empty).ToLowerInvariant())
        {
            case "online":
            case "running":
                return ColorCorrecte;
            case "offline":
            case "exited":
                return ColorError;
            case "restarting":
            case "paused":
            case "created":
                return ColorAdvertencia;
            default:
                return ColorSecundari;
        }
    }

    private void MostrarEstatConnexio(string text, bool esError)
    {
        if (_connectionStatus == null) return;
        _connectionStatus.text = text;
        _connectionStatus.style.color = esError ? ColorError : ColorSecundari;
    }

    private void MostrarError(string text)
    {
        MostrarEstatConnexio(text, true);
        AfegirLinia("[" + Hora() + "] " + text, ColorError);
    }

    private void AfegirLinia(string text, Color color)
    {
        if (_logsPanel == null) return;

        Label label = new Label(text ?? string.Empty);
        label.style.color = color;
        label.style.fontSize = 13;
        label.style.marginBottom = 2;
        _logsPanel.Add(label);
    }

    private void BaixarScroll()
    {
        if (_logsPanel == null) return;
        _logsPanel.schedule.Execute(() =>
        {
            _logsPanel.scrollOffset = new Vector2(0, _logsPanel.contentContainer.layout.height);
        });
    }

    private static string Hora()
    {
        return DateTime.Now.ToString("HH:mm:ss");
    }

    private void OnGeometryChanged(GeometryChangedEvent _evt)
    {
        AplicarSafeArea();
    }

    /// <summary>Aplica `Screen.safeArea` al contenidor interior, sense tocar el fons de l'arrel.</summary>
    private void AplicarSafeArea()
    {
        if (_safeArea == null || _root == null) return;

        float amplada = Mathf.Max(1f, _root.resolvedStyle.width);
        float alcada = Mathf.Max(1f, _root.resolvedStyle.height);
        float escalaX = amplada / Mathf.Max(1f, Screen.width);
        float escalaY = alcada / Mathf.Max(1f, Screen.height);

        Rect safe = Screen.safeArea;
        const float marge = 16f;

        float esquerra = Mathf.Max(0f, safe.xMin) * escalaX;
        float dreta = Mathf.Max(0f, Screen.width - safe.xMax) * escalaX;
        float dalt = Mathf.Max(0f, Screen.height - safe.yMax) * escalaY;
        float baix = Mathf.Max(0f, safe.yMin) * escalaY;

        _safeArea.style.paddingLeft = marge + esquerra;
        _safeArea.style.paddingRight = marge + dreta;
        _safeArea.style.paddingTop = marge + dalt;
        _safeArea.style.paddingBottom = marge + baix;
    }
}
