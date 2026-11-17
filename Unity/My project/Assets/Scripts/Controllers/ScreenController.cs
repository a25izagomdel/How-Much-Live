using HowMuch.Managers;
using UnityEngine.UIElements;

namespace HowMuch.Controllers
{
    /// <summary>
    /// Base dels controladors de pantalla. Cada controlador:
    ///   · s'enganxa a l'arrel de la seva pantalla UXML quan es mostra,
    ///   · escolta els canvis de <see cref="GameState"/>,
    ///   · es desenganxa quan la pantalla es substitueix (sense deixar events oberts).
    ///
    /// No guarden estat propi de la partida: tot es llegeix de GameState.
    /// </summary>
    public abstract class ScreenController
    {
        protected ScreenController(GameManager game)
        {
            Game = game;
        }

        protected GameManager Game { get; }

        protected GameState State => Game.State;

        protected VisualElement Root { get; private set; }

        protected bool IsBound => Root != null;

        public void Bind(VisualElement root)
        {
            if (root == null) return;

            Root = root;
            State.Changed += Render;
            OnBind();
            Render();
        }

        public void Unbind()
        {
            if (Root == null) return;

            State.Changed -= Render;
            OnUnbind();
            Root = null;
        }

        /// <summary>Consulta elements, connecta botons i subscripcions puntuals.</summary>
        protected abstract void OnBind();

        /// <summary>Allibera subscripcions que no penja del cicle de vida de l'arrel.</summary>
        protected virtual void OnUnbind()
        {
        }

        /// <summary>Pinta la pantalla a partir de l'estat actual.</summary>
        protected abstract void Render();
    }
}
