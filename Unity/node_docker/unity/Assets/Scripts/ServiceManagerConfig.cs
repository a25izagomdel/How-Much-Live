using UnityEngine;

/// <summary>
/// Configuració centralitzada de les URLs del `service-manager`.
///
/// L'asset viu a `Assets/Resources/ServiceManagerConfig.asset` i es carrega amb
/// `Resources.Load`. No emmagatzema cap secret: la contrasenya del gestor es demana
/// a la interfície i es manté només en memòria durant la sessió.
/// </summary>
[CreateAssetMenu(menuName = "HOW MUCH/Service Manager Config", fileName = "ServiceManagerConfig")]
public class ServiceManagerConfig : ScriptableObject
{
    public enum Entorn
    {
        Local,
        Remot
    }

    [Header("Entorn actiu")]
    [SerializeField] private Entorn entorn = Entorn.Local;

    [Header("Local (service-manager al host o proxy de desenvolupament)")]
    [Tooltip("Directe al port 4000. També pot ser http://localhost:8080/manager si es passa per Nginx.")]
    [SerializeField] private string localHttpBase = "http://localhost:4000";

    [Header("Remot (desplegament)")]
    [Tooltip("Ruta /manager publicada a través de Nginx/Caddy.")]
    [SerializeField] private string remotHttpBase = "https://grup2howmuch.dam.inspedralbes.cat/manager";

    /// <summary>URL base sense barra final. És on s'afegeixen `/services`, `/health`, etc.</summary>
    public string HttpBase => Normalitzar(entorn == Entorn.Local ? localHttpBase : remotHttpBase);

    /// <summary>Entorn seleccionat, per mostrar-lo a la interfície.</summary>
    public Entorn EntornActiu => entorn;

    /// <summary>
    /// Carrega l'asset de Resources. Si no existeix, avisa i fa servir un preset local
    /// en memòria perquè el client pugui arrencar sense dependre d'un fitxer.
    /// </summary>
    public static ServiceManagerConfig Cargar()
    {
        ServiceManagerConfig config = Resources.Load<ServiceManagerConfig>("ServiceManagerConfig");
        if (config != null) return config;

        Debug.LogWarning("[ServiceManager] No s'ha trobat Resources/ServiceManagerConfig.asset; "
                         + "s'usa la configuració local per defecte.");
        return CrearPerDefecte();
    }

    /// <summary>Preset local en memòria, sense cap credencial.</summary>
    public static ServiceManagerConfig CrearPerDefecte()
    {
        ServiceManagerConfig config = CreateInstance<ServiceManagerConfig>();
        config.name = "ServiceManagerConfig (runtime)";
        return config;
    }

    private static string Normalitzar(string url)
    {
        if (string.IsNullOrWhiteSpace(url)) return string.Empty;
        return url.Trim().TrimEnd('/');
    }
}
