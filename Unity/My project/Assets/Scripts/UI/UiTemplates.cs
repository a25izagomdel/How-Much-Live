using UnityEngine.UIElements;

namespace HowMuch.UI
{
    /// <summary>
    /// Plantilles UXML de components que es clonen dinàmicament des de codi.
    /// S'assignen a l'Inspector del GameManager.
    /// </summary>
    public sealed class UiTemplates
    {
        public VisualTreeAsset PlayerCard { get; set; }
        public VisualTreeAsset PlayerCardHost { get; set; }
        public VisualTreeAsset LeaderboardRow { get; set; }
        public VisualTreeAsset ResultRow { get; set; }
    }
}
