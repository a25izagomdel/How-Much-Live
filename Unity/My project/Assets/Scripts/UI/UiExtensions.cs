using System.Globalization;
using UnityEngine;
using UnityEngine.UIElements;

namespace HowMuch.UI
{
    /// <summary>
    /// Ajudes d'UI Toolkit que eviten NullReferenceException quan un element de
    /// l'UXML canvia de nom: si no existeix s'avisa amb un error clar i la
    /// pantalla continua funcionant amb la resta d'elements.
    /// </summary>
    public static class UiExtensions
    {
        public static void SetText(this TextElement element, string text)
        {
            if (element != null) element.text = text;
        }

        public static void SetVisible(this VisualElement element, bool visible)
        {
            if (element != null) element.style.display = visible ? DisplayStyle.Flex : DisplayStyle.None;
        }

        public static void SetEnabledSafe(this VisualElement element, bool enabled)
        {
            if (element != null) element.SetEnabled(enabled);
        }

        /// <summary>Retorna el fill amb aquest nom o null, deixant un error al log.</summary>
        public static T Find<T>(this VisualElement root, string nom) where T : VisualElement
        {
            T element = root != null ? root.Q<T>(nom) : null;
            if (element == null)
                Debug.LogError($"[UI] No s'ha trobat l'element '#{nom}' ({typeof(T).Name}). Revisa l'UXML.");
            return element;
        }

        /// <summary>Primera lletra del nom, per a l'avatar de text.</summary>
        public static string Inicial(string nom)
        {
            if (string.IsNullOrWhiteSpace(nom)) return "?";
            return nom.Trim().Substring(0, 1).ToUpperInvariant();
        }

        /// <summary>
        /// Enter amb separador de milers (50.000), com al disseny. S'evita la
        /// cultura del sistema perquè no depengui de la configuració de l'equip.
        /// </summary>
        public static string FormatNombre(long valor)
        {
            return valor.ToString("N0", CultureInfo.InvariantCulture).Replace(',', '.');
        }

        /// <summary>Ordinal català: 1r, 2n, 3r, 4t, 5è, 11è…</summary>
        public static string Ordinal(int posicio)
        {
            if (posicio <= 0) return "—";

            switch (posicio)
            {
                case 1: return "1r";
                case 2: return "2n";
                case 3: return "3r";
                case 4: return "4t";
                default: return $"{posicio}è";
            }
        }
    }

    /// <summary>Plantilles UXML compartides per generar files i targetes en temps d'execució.</summary>
    public sealed class UiTemplates
    {
        public VisualTreeAsset PlayerCard { get; set; }
        public VisualTreeAsset PlayerCardHost { get; set; }
        public VisualTreeAsset LeaderboardRow { get; set; }
        public VisualTreeAsset ResultRow { get; set; }
    }
}
