using System;
using System.Threading.Tasks;
using HowMuch.Managers;
using HowMuch.Models;
using HowMuch.UI;
using UnityEngine;
using UnityEngine.UIElements;

namespace HowMuch.Controllers
{
    /// <summary>
    /// Pantalla de pregunta (QuestionScreen.uxml, equivalent a QuestionView.vue):
    /// contador de ronda, enunciat, slider de resposta i progrés de votació.
    ///
    /// El protocol real no inclou cap camp d'imatge a `ROUND_STARTED`, així que
    /// es manté el marc amb el text d'ajuda de l'UXML i no es pinta cap sprite.
    /// </summary>
    public sealed class QuestionController : ScreenController
    {
        private Label _roomCode;
        private Label _roundCounter;
        private Label _questionText;
        private Image _questionImage;
        private Label _imagePlaceholder;
        private Label _answerValue;
        private Label _answerUnit;
        private Label _sliderMin;
        private Label _sliderMax;
        private SliderInt _answerSlider;
        private Button _btnAnswer;
        private Button _btnCloseRound;
        private ProgressBar _voteProgress;
        private ProgressBar _timeProgress;
        private IVisualElementScheduledItem _tempsScheduled;

        private int _idPreguntaMostrada = -1;
        private int _rondaMostrada = -1;

        public QuestionController(GameManager game) : base(game)
        {
        }

        protected override void OnBind()
        {
            _roomCode = Root.Find<Label>("room-code");
            _roundCounter = Root.Find<Label>("round-counter");
            _questionText = Root.Find<Label>("question-text");
            _questionImage = Root.Find<Image>("question-image");
            _imagePlaceholder = Root.Find<Label>("image-placeholder");
            _answerValue = Root.Find<Label>("answer-value");
            _answerUnit = Root.Find<Label>("answer-unit");
            _sliderMin = Root.Find<Label>("slider-min");
            _sliderMax = Root.Find<Label>("slider-max");
            _answerSlider = Root.Find<SliderInt>("answer-slider");
            _btnAnswer = Root.Find<Button>("btn-answer");
            _btnCloseRound = Root.Find<Button>("btn-close-round");
            _voteProgress = Root.Find<ProgressBar>("vote-progress");
            _timeProgress = Root.Find<ProgressBar>("time-progress");

            if (_answerSlider != null) _answerSlider.RegisterValueChangedCallback(OnSliderChanged);
            if (_btnAnswer != null) _btnAnswer.clicked += OnRespondre;
            if (_btnCloseRound != null) _btnCloseRound.clicked += OnTancarRonda;

            // En reconstruir la pantalla (reconnexió) cal tornar a inicialitzar el
            // slider encara que la ronda sigui la mateixa.
            _idPreguntaMostrada = -1;
            _rondaMostrada = -1;

            // ScreenManager clona una arrel nova a cada navegació: el scheduler
            // s'ha de crear sobre l'arrel actual atada al controlador.
            _tempsScheduled?.Pause();
            _tempsScheduled = Root.schedule.Execute(ActualitzarTemps).Every(250);
        }

        protected override void OnUnbind()
        {
            _tempsScheduled?.Pause();
            _tempsScheduled = null;

            if (_answerSlider != null) _answerSlider.UnregisterValueChangedCallback(OnSliderChanged);
            if (_btnAnswer != null) _btnAnswer.clicked -= OnRespondre;
            if (_btnCloseRound != null) _btnCloseRound.clicked -= OnTancarRonda;
        }

        protected override void Render()
        {
            QuestionDto pregunta = State.PreguntaActual;
            if (pregunta == null) return;

            _roomCode.SetText(string.IsNullOrEmpty(State.CodiPartida) ? "XXXXX" : State.CodiPartida);

            bool novaPregunta = _idPreguntaMostrada != pregunta.IdPregunta || _rondaMostrada != State.Ronda;
            if (novaPregunta)
            {
                InicialitzarPregunta(pregunta);
                _idPreguntaMostrada = pregunta.IdPregunta;
                _rondaMostrada = State.Ronda;
            }

            int total = State.NumRondesPartida > 0 ? State.NumRondesPartida : State.NumRondas;
            _roundCounter.SetText($"RONDA {State.Ronda} / {total}");
            _roundCounter.SetVisible(State.Ronda > 0);

            _questionText.SetText(pregunta.Enunciat);
            _answerUnit.SetText(pregunta.Unitat);

            ActualitzarProgress();
            ActualitzarTemps();
            ActualitzarBoto();
            ActualitzarBotoTancar();
        }

        private void InicialitzarPregunta(QuestionDto pregunta)
        {
            if (_answerSlider == null) return;

            // `SliderInt` només accepta int: retallem el rang BIGINT a l'abast de la UI.
            long minimLong = Math.Max((long)int.MinValue, Math.Min((long)int.MaxValue, pregunta.Minimo));
            long maximLong = Math.Max(minimLong, Math.Min((long)int.MaxValue, pregunta.Maximo));
            int minim = (int)minimLong;
            int maxim = (int)maximLong;
            if (maxim <= minim && maxim < int.MaxValue) maxim = minim + 1;

            int valorInicial = State.ValorEnviament.HasValue
                ? Mathf.Clamp(State.ValorEnviament.Value, minim, maxim)
                : minim;

            _answerSlider.lowValue = minim;
            _answerSlider.highValue = maxim;
            _answerSlider.SetValueWithoutNotify(valorInicial);
            _answerSlider.SetEnabled(!State.RespostaBloquejada && State.Connectat);

            _answerValue.SetText(UiExtensions.FormatNombre(valorInicial));
            _sliderMin.SetText($"{UiExtensions.FormatNombre(minim)} {pregunta.Unitat}");
            _sliderMax.SetText($"{UiExtensions.FormatNombre(maxim)} {pregunta.Unitat}");

            // Sense camp d'imatge al protocol: es manté l'ajuda visual de l'UXML.
            _questionImage.SetVisible(false);
            _imagePlaceholder.SetText("SENSE IMATGE");

            if (_answerSlider != null) _answerSlider.tooltip = pregunta.Enunciat;
        }

        private void ActualitzarProgress()
        {
            if (_voteProgress == null) return;

            VoteProgressPayload progres = State.Progres;
            bool visible = progres != null && progres.Total > 0;

            if (!visible)
            {
                _voteProgress.SetVisible(false);
                return;
            }

            _voteProgress.SetVisible(true);
            _voteProgress.title = $"{progres.Answered} / {progres.Total}";
            _voteProgress.value = Mathf.Clamp01((float)progres.Answered / progres.Total) * 100f;
        }

        /// <summary>
        /// Temps restant per tancar la votació. El deadline és del servidor: el
        /// client només el descompta i no envia cap missatge ni tanca la ronda.
        /// </summary>
        private void ActualitzarTemps()
        {
            if (_timeProgress == null || !IsBound) return;

            if (!State.TeTemporitzadorVot)
            {
                AmagarTemps(_timeProgress);
                return;
            }

            double segonsRestants;
            double progres = State.ObtenerProgresVot(out segonsRestants);

            _timeProgress.SetVisible(true);
            _timeProgress.value = Mathf.Clamp01((float)progres) * 100f;
            _timeProgress.title = $"TEMPS PER VOTAR · {Math.Ceiling(segonsRestants):0} s";

            bool danger = segonsRestants <= 5d;
            _timeProgress.EnableInClassList("time-progress--warning", segonsRestants <= 10d && !danger);
            _timeProgress.EnableInClassList("time-progress--danger", danger);
        }

        private static void AmagarTemps(ProgressBar barra)
        {
            barra.SetVisible(false);
            barra.EnableInClassList("time-progress--warning", false);
            barra.EnableInClassList("time-progress--danger", false);
        }

        private void ActualitzarBoto()
        {
            if (_btnAnswer == null) return;

            bool bloquejat = State.RespostaBloquejada;
            _btnAnswer.SetEnabled(!bloquejat && State.Connectat);
            _btnAnswer.text = State.RespostaEnviada ? "RESPOSTA ENVIADA" : "RESPONDRE";

            if (_answerSlider != null)
                _answerSlider.SetEnabled(!bloquejat && State.Connectat);
        }

        /// <summary>
        /// El tancament manual és una acció d'amfitrió i només té sentit mentre
        /// hi hagi una ronda oberta (encara no hi hagi resultats ni final).
        /// El servidor torna `NOT_HOST` / `ROUND_NOT_ACTIVE` si l'estat canvia.
        /// </summary>
        private void ActualitzarBotoTancar()
        {
            if (_btnCloseRound == null) return;

            bool rondaActiva = State.PreguntaActual != null
                && State.ResultatsRonda == null
                && !State.PartidaFinalitzada
                && State.EstatPartida != "esperant"
                && State.EstatPartida != "acabada";

            bool mostrar = State.EsHost && rondaActiva;
            _btnCloseRound.SetVisible(mostrar);
            _btnCloseRound.SetEnabled(mostrar && State.Connectat);
        }

        private void OnSliderChanged(ChangeEvent<int> evt)
        {
            _answerValue.SetText(UiExtensions.FormatNombre(evt.newValue));
        }

        private void OnRespondre()
        {
            AsyncUtil.FireAndForget(EnviarRespostaAsync());
        }

        private void OnTancarRonda()
        {
            AsyncUtil.FireAndForget(Game.TancarRondaAsync());
        }

        private async Task EnviarRespostaAsync()
        {
            if (_answerSlider == null) return;

            bool enviada = await Game.EnviarRespostaAsync(_answerSlider.value);
            if (!enviada && IsBound) ActualitzarBoto();
        }
    }
}
