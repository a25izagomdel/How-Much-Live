using System.Collections.Generic;
using System.Threading.Tasks;
using HowMuch.Managers;
using HowMuch.Models;
using HowMuch.UI;
using HowMuch.Utils;
using UnityEngine;
using UnityEngine.UIElements;

namespace HowMuch.Controllers
{
    /// <summary>
    /// Lobby (LobbyScreen.uxml, equivalent a LobbyView.vue): codi de sala,
    /// targetes de jugadors generades amb PlayerCard/PlayerCardHost, toggle
    /// LISTO propi, botó INICIAR (només amfitrió) i SALIR.
    /// </summary>
    public sealed class LobbyController : ScreenController
    {
        private Label _roomCode;
        private VisualElement _playersList;
        private Button _btnStart;
        private Button _btnLeave;

        private readonly List<Toggle> _readyToggles = new List<Toggle>();

        public LobbyController(GameManager game) : base(game)
        {
        }

        protected override void OnBind()
        {
            _roomCode = Root.Find<Label>("room-code");
            _playersList = Root.Find<VisualElement>("players-list");
            _btnStart = Root.Find<Button>("btn-start");
            _btnLeave = Root.Find<Button>("btn-leave");

            if (_btnStart != null) _btnStart.clicked += OnIniciar;
            if (_btnLeave != null) _btnLeave.clicked += OnSortir;
        }

        protected override void OnUnbind()
        {
            if (_btnStart != null) _btnStart.clicked -= OnIniciar;
            if (_btnLeave != null) _btnLeave.clicked -= OnSortir;

            DesregistrarToggles();
        }

        protected override void Render()
        {
            _roomCode.SetText(string.IsNullOrEmpty(State.CodiPartida) ? "XXXXX" : State.CodiPartida);

            RefrescarJugadors();

            // Igual que el Vue: el botó només existeix per a l'amfitrió i només
            // s'activa quan tothom està preparat.
            _btnStart.SetVisible(State.EsHost);
            _btnStart.SetEnabledSafe(State.EsHost && State.TotsPreparats && State.Connectat);
        }

        private void RefrescarJugadors()
        {
            if (_playersList == null) return;

            DesregistrarToggles();
            _playersList.Clear();

            IReadOnlyList<PlayerDto> jugadors = State.Jugadors;

            for (int i = 0; i < jugadors.Count; i++)
            {
                PlayerDto jugador = jugadors[i];
                VisualTreeAsset plantilla = jugador.EsHost
                    ? Game.Templates.PlayerCardHost
                    : Game.Templates.PlayerCard;

                if (plantilla == null)
                {
                    Debug.LogWarning("[UI] Falta la plantilla PlayerCard/PlayerCardHost.");
                    continue;
                }

                TemplateContainer targeta = plantilla.Instantiate();
                targeta.name = $"player-{i}";

                Label nom = targeta.Q<Label>("player-name");
                Label inicial = targeta.Q<Label>("avatar-initial");
                Toggle ready = targeta.Q<Toggle>("ready-toggle");

                nom.SetText(jugador.Nom);
                inicial.SetText(UiExtensions.Inicial(jugador.Nom));

                bool esJo = jugador.PlayerId == State.PlayerId;

                if (ready != null)
                {
                    // SetValueWithoutNotify evita que el canvi programàtic
                    // s'interprete com una acció de l'usuari.
                    ready.SetValueWithoutNotify(jugador.Listo);
                    ready.SetEnabled(esJo && State.Connectat);
                    ready.tooltip = esJo
                        ? "Marca't com a preparat"
                        : "Només el propi jugador pot canviar el seu estat";

                    if (esJo)
                    {
                        ready.RegisterValueChangedCallback(OnReadyChanged);
                        _readyToggles.Add(ready);
                    }
                }

                _playersList.Add(targeta);
            }
        }

        private void DesregistrarToggles()
        {
            foreach (Toggle toggle in _readyToggles)
            {
                if (toggle != null) toggle.UnregisterValueChangedCallback(OnReadyChanged);
            }

            _readyToggles.Clear();
        }

        private void OnReadyChanged(ChangeEvent<bool> evt)
        {
            AsyncUtil.FireAndForget(EnviarPreparatAsync(evt.newValue));
        }

        private async Task EnviarPreparatAsync(bool preparat)
        {
            bool ok = await Game.CanviarPreparatAsync(preparat);
            if (!ok && IsBound) Render();
        }

        private void OnIniciar()
        {
            AsyncUtil.FireAndForget(Game.IniciarPartidaAsync());
        }

        private void OnSortir()
        {
            AsyncUtil.FireAndForget(Game.SortirSalaAsync());
        }
    }
}
