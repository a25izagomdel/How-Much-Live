using System;
using System.Globalization;
using System.Threading.Tasks;
using UnityEngine;
using UnityEngine.UIElements;

namespace HowMuch.UI
{
    /// <summary>Plantilles UXML que es clonen dinàmicament a Lobby i Resultats.</summary>
    public sealed class UiTemplates
    {
        public VisualTreeAsset PlayerCard { get; set; }
        public VisualTreeAsset PlayerCardHost { get; set; }
        public VisualTreeAsset LeaderboardRow { get; set; }
        public VisualTreeAsset ResultRow { get; set; }
    }

    /// <summary>
    /// Utilitats per treballar còmodament amb UI Toolkit i tasques asíncrones
    /// des de callbacks d'UI (botons, toggles, etc.).
    /// </summary>
    public static class UiHelpers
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

        public static T Find<T>(this VisualElement root, string nom) where T : VisualElement
        {
            T element = root != null ? root.Q<T>(nom) : null;
            if (element == null)
                Debug.LogError($"[UI] No s'ha trobat l'element '#{nom}' ({typeof(T).Name}).");
            return element;
        }

        public static string Inicial(string nom)
        {
            if (string.IsNullOrWhiteSpace(nom)) return "?";
            return nom.Trim().Substring(0, 1).ToUpperInvariant();
        }

        public static string FormatNombre(long valor)
        {
            return valor.ToString("N0", CultureInfo.InvariantCulture).Replace(',', '.');
        }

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

        public static async void FireAndForget(Task tasca)
        {
            if (tasca == null) return;

            try
            {
                await tasca;
            }
            catch (Exception e)
            {
                Debug.LogException(e);
            }
        }
    }
}
