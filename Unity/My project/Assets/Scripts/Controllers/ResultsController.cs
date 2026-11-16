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
    /// Resultats de ronda i classificació (ResultsScreen.uxml, equivalent a
    /// ResultsView.vue + Leaderboard.vue).
    ///
    /// · Ronda: mostra la resposta correcta i el detall de cada jugador.
    /// · Final: amaga el bloc de ronda, mostra #finished-title i pinta la
    ///   classificació final.
    /// · #btn-new-game només existeix per a l'amfitrió (com al Vue).
    /// </summary>
    public sealed class ResultsController : ScreenController
    {
        private Label _roomCode;
        private Label _finishedTitle;
        private VisualElement _resultBlock;
        private Label _correctAnswer;
        private VisualElement _resultsList;
        private VisualElement _leaderboard;
        private Button _btnNewGame;
        private Button _btnLeave;

        public ResultsController(GameManager game) : base(game)
        {
        }

        protected override void OnBind()
        {
            _roomCode = Root.Find<Label>("room-code");
            _finishedTitle = Root.Find<Label>("finished-title");
            _resultBlock = Root.Find<VisualElement>("result-block");
            _correctAnswer = Root.Find<Label>("correct-answer");
            _resultsList = Root.Find<VisualElement>("results-list");
            _leaderboard = Root.Find<VisualElement>("leaderboard");
            _btnNewGame = Root.Find<Button>("btn-new-game");
            _btnLeave = Root.Find<Button>("btn-leave");

            if (_btnNewGame != null) _btnNewGame.clicked += OnNovaPartida;
            if (_btnLeave != null) _btnLeave.clicked += OnSortir;
        }

        protected override void OnUnbind()
        {
            if (_btnNewGame != null) _btnNewGame.clicked -= OnNovaPartida;
            if (_btnLeave != null) _btnLeave.clicked -= OnSortir;
        }

        protected override void Render()
        {
            _roomCode.SetText(string.IsNullOrEmpty(State.CodiPartida) ? "XXXXX" : State.CodiPartida);

            bool finalitzada = State.PartidaFinalitzada;
            RoundResultsPayload resultats = State.ResultatsRonda;

            _finishedTitle.SetVisible(finalitzada);
            _resultBlock.SetVisible(!finalitzada && resultats != null);

            if (!finalitzada && resultats != null)
            {
                _correctAnswer.SetText(
                    $"RESPOSTA CORRECTA: {UiExtensions.FormatNombre(resultats.RespostaCorrecta)} {resultats.Unitat}");
                RefrescarResultats(resultats.Results);
            }

            RefrescarClassificacio();

            _btnNewGame.SetVisible(State.EsHost);
            _btnNewGame.SetEnabledSafe(State.EsHost && State.Connectat);
        }

        private void RefrescarResultats(List<RoundResultRowDto> files)
        {
            if (_resultsList == null) return;

            _resultsList.Clear();

            if (files == null) return;

            foreach (RoundResultRowDto fila in files)
            {
                VisualTreeAsset plantilla = Game.Templates.ResultRow;
                if (plantilla == null) break;

                TemplateContainer element = plantilla.Instantiate();
                Label text = element.Q<Label>("result-text");

                string valor = fila.ValorEstimat.HasValue
                    ? UiExtensions.FormatNombre(fila.ValorEstimat.Value)
                    : "—";

                text.SetText($"{fila.Nom}: {valor} → {fila.Punts} punts (total {fila.Total})");
                _resultsList.Add(element);
            }
        }

        private void RefrescarClassificacio()
        {
            if (_leaderboard == null) return;

            _leaderboard.Clear();

            IReadOnlyList<ClassificationRowDto> classificacio = State.ClassificacioActual;

            if (classificacio.Count == 0)
            {
                Label buit = new Label("Encara no hi ha puntuacions");
                buit.AddToClassList("lb-empty");
                _leaderboard.Add(buit);
                return;
            }

            foreach (ClassificationRowDto fila in classificacio)
            {
                VisualTreeAsset plantilla = Game.Templates.LeaderboardRow;
                if (plantilla == null) break;

                TemplateContainer element = plantilla.Instantiate();

                element.Q<Label>("lb-name").SetText(fila.Nom);
                element.Q<Label>("lb-avatar-initial").SetText(UiExtensions.Inicial(fila.Nom));
                element.Q<Label>("lb-points").SetText($"{fila.Punts}p");
                element.Q<Label>("lb-position").SetText(UiExtensions.Ordinal(fila.Posicio));

                // Diferencia el jugador actual, com .tarjeta--yo al Vue.
                VisualElement targeta = element.Q<VisualElement>("lb-card");
                if (targeta != null && !string.IsNullOrEmpty(State.PlayerId) && fila.PlayerId == State.PlayerId)
                    targeta.AddToClassList("lb-card--me");

                _leaderboard.Add(element);
            }
        }

        private void OnNovaPartida()
        {
            AsyncUtil.FireAndForget(NovaPartidaAsync());
        }

        private async Task NovaPartidaAsync()
        {
            if (_btnNewGame == null) return;

            _btnNewGame.SetEnabled(false);
            try
            {
                await Game.TornarASalaAsync();
            }
            finally
            {
                if (IsBound) _btnNewGame.SetEnabled(State.EsHost && State.Connectat);
            }
        }

        private void OnSortir()
        {
            AsyncUtil.FireAndForget(Game.SortirSalaAsync());
        }
    }
}
