using System;
using System.Collections.Generic;
using System.Linq;
using HowMuch.Models;
using UnityEngine;

namespace HowMuch.Managers
{
    /// <summary>
    /// Única font de veritat de la sessió al client. La modifiquen el
    /// <see cref="GameManager"/> (respostes HTTP i esdeveniments WebSocket) i la
    /// llegeixen els controladors de pantalla per pintar la interfície.
    ///
    /// Cada mutació dispara <see cref="Changed"/>; els controladors actius es
    /// re-renderitzen a partir de l'estat, de manera que no hi ha variables
    /// duplicades repartides per les pantalles.
    /// </summary>
    public sealed class GameState
    {
        /// <summary>
        /// Snapshot d'un deadline rebut del servidor. Guarda el rellotge local
        /// (<see cref="Time.realtimeSinceStartupAsDouble"/>) al moment de rebre'l
        /// per descomptar el temps transcorregut sense dependre de l'hora del mòbil.
        /// </summary>
        private struct SnapshotTemporitzador
        {
            public long? Deadline;
            public long? DuradaMs;
            public long AraServidorMs;
            public double RellotgeLocal;

            public bool TeDades =>
                Deadline.HasValue && DuradaMs.HasValue && DuradaMs.Value > 0 && AraServidorMs > 0;
        }

        private readonly List<PlayerDto> _jugadors = new List<PlayerDto>();
        private readonly List<ClassificationRowDto> _classificacioFinal = new List<ClassificationRowDto>();
        private SnapshotTemporitzador _temporitzadorVot;
        private SnapshotTemporitzador _temporitzadorResultats;

        public event Action Changed;

        // ----- Sessió -----
        public string Nom { get; private set; } = string.Empty;
        public string PlayerId { get; private set; } = string.Empty;
        public int? IdParticipant { get; private set; }
        /// <summary>Token privat que el servidor envia a `joined`; cal per reentrar.</summary>
        public string Token { get; private set; } = string.Empty;
        public string Role { get; private set; } = string.Empty;
        public bool Listo { get; private set; }
        public int Punts { get; private set; }
        public string CodiPartida { get; private set; } = string.Empty;

        /// <summary>
        /// Estat de la partida segons el servidor (`esperant` | `en curs` | `acabada`).
        /// Arriba al snapshot de `joined` i el mantenen `ROUND_STARTED` i `GAME_FINISH`.
        /// </summary>
        public string EstatPartida { get; private set; } = string.Empty;

        /// <summary>Categoria triada en crear la sala (per reutilitzar-la a NEW_GAME).</summary>
        public int IdCategoria { get; private set; } = 8;

        /// <summary>Rondes demanades en crear la sala.</summary>
        public int NumRondas { get; private set; } = 5;

        /// <summary>Rondes reals que ha preparat el servidor (`ROUND_STARTED.num_rondas`).</summary>
        public int NumRondesPartida { get; private set; }

        // ----- Sala -----
        public IReadOnlyList<PlayerDto> Jugadors => _jugadors;

        // ----- Ronda -----
        public QuestionDto PreguntaActual { get; private set; }
        public int Ronda { get; private set; }
        public VoteProgressPayload Progres { get; private set; } = new VoteProgressPayload();

        // ----- Resposta del jugador -----
        public bool RespostaPendent { get; private set; }
        public bool RespostaEnviada { get; private set; }
        public int? ValorEnviament { get; private set; }

        // ----- Resultats -----
        public RoundResultsPayload ResultatsRonda { get; private set; }
        public IReadOnlyList<ClassificationRowDto> ClassificacioFinal => _classificacioFinal;
        public bool PartidaFinalitzada { get; private set; }

        // ----- Connexió -----
        public bool Connectat { get; private set; }

        public bool EsHost => Role == "host";

        public bool TotsPreparats => _jugadors.Count > 0 && _jugadors.All(j => j.Listo);

        public bool RespostaBloquejada => RespostaPendent || RespostaEnviada;

        // ----- Temporitzadors (només lectura pels controladors) -----
        // El client no tanca rondes: només mostra el temps que el servidor ha
        // comunicat. Sense connexió s'amaguen les barres.
        public bool TeTemporitzadorVot => Connectat && _temporitzadorVot.TeDades;
        public bool TeTemporitzadorResultats => Connectat && _temporitzadorResultats.TeDades;

        /// <summary>
        /// Progrés visual [0..1]: 0 en rebre el deadline, 1 quan s'esgota.
        /// El servidor és l'única autoritat; aquí només es calcula amb el rellotge local.
        /// </summary>
        public double ObtenerProgresVot() => ObtenerProgresVot(out _);

        public double ObtenerProgresVot(out double segonsRestants) =>
            CalcularProgres(_temporitzadorVot, out segonsRestants);

        /// <summary>Progrés i segons restants de la barra "següent pregunta".</summary>
        public double ObtenerProgresResultats() => ObtenerProgresResultats(out _);

        public double ObtenerProgresResultats(out double segonsRestants) =>
            CalcularProgres(_temporitzadorResultats, out segonsRestants);

        /// <summary>Classificació calculada localment mentre no hi ha resultats del servidor.</summary>
        public IReadOnlyList<ClassificationRowDto> ClassificacioActual
        {
            get
            {
                if (PartidaFinalitzada && _classificacioFinal.Count > 0) return _classificacioFinal;
                if (ResultatsRonda != null && ResultatsRonda.Classificacio.Count > 0)
                    return ResultatsRonda.Classificacio;

                return _jugadors
                    .OrderByDescending(j => j.Punts)
                    .Select((j, i) => new ClassificationRowDto
                    {
                        Posicio = i + 1,
                        PlayerId = j.PlayerId,
                        IdParticipant = j.IdParticipant,
                        Nom = j.Nom,
                        Punts = j.Punts,
                    })
                    .ToList();
            }
        }

        // ------------------------------------------------------------------
        // Mutacions
        // ------------------------------------------------------------------

        public void EstablirNom(string nom)
        {
            Nom = (nom ?? string.Empty).Trim();
            Notificar();
        }

        public void ConfigurarSessio(int idCategoria, int numRondas)
        {
            IdCategoria = idCategoria;
            NumRondas = numRondas;
            Notificar();
        }

        public void AplicarJoined(JoinedPayload payload, string nom)
        {
            if (payload == null) return;

            PlayerId = payload.PlayerId ?? string.Empty;
            if (payload.IdParticipant.HasValue) IdParticipant = payload.IdParticipant;
            if (!string.IsNullOrEmpty(payload.Token)) Token = payload.Token;
            CodiPartida = payload.CodiPartida ?? CodiPartida;
            Role = payload.Role ?? string.Empty;
            Punts = payload.Punts;
            Listo = payload.Listo;

            // El servidor envia el nom al `joined`; el local és el fallback.
            Nom = !string.IsNullOrWhiteSpace(payload.Nom)
                ? payload.Nom.Trim()
                : (string.IsNullOrWhiteSpace(nom) ? Nom : nom.Trim());

            // Snapshot complet: després d'un F5/reconnexió s'ha de tornar a la
            // pantalla on era el jugador, no sempre al lobby.
            EstatPartida = payload.Estat ?? string.Empty;
            Ronda = payload.Ronda;
            NumRondesPartida = payload.NumRondas > 0 ? payload.NumRondas : NumRondesPartida;
            PreguntaActual = payload.Pregunta;
            ResultatsRonda = payload.Resultats;

            _classificacioFinal.Clear();
            if (payload.ClassificacioFinal != null) _classificacioFinal.AddRange(payload.ClassificacioFinal);
            PartidaFinalitzada = EstatPartida == "acabada" || _classificacioFinal.Count > 0;

            // Snapshot de temporitzadors del `joined`: només els que corresponen
            // a la pantalla on reconstruïm la sessió.
            _temporitzadorVot = payload.Pregunta != null
                ? CrearSnapshotTemporitzador(payload.DeadlineVot, payload.DuradaVotMs, payload.AraServidorMs)
                : default(SnapshotTemporitzador);
            _temporitzadorResultats = payload.Resultats != null && !PartidaFinalitzada
                ? CrearSnapshotTemporitzador(payload.DeadlineResultats, payload.DuradaResultatsMs, payload.AraServidorMs)
                : default(SnapshotTemporitzador);

            // `jaHaRespost` bloqueja un segon SUBMIT_ANSWER si ja hem votat a
            // la ronda oberta abans de perdre la connexió.
            RespostaEnviada = payload.JaHaRespost;
            RespostaPendent = false;
            ValorEnviament = null;
            Progres = new VoteProgressPayload(); // ROOM_STATE arriba just després amb answered/count.

            Notificar();
        }

        public void AplicarRoomState(RoomStatePayload payload)
        {
            if (payload == null) return;

            if (!string.IsNullOrEmpty(payload.CodiPartida)) CodiPartida = payload.CodiPartida;

            _jugadors.Clear();
            if (payload.Jugadors != null) _jugadors.AddRange(payload.Jugadors);

            // `answered` (ROOM_STATE) té el mateix significat que `VOTE_PROGRESS.answered`.
            Progres = new VoteProgressPayload
            {
                Answered = Math.Max(0, payload.Answered),
                Total = Math.Max(0, payload.Count),
            };

            PlayerDto jo = _jugadors.FirstOrDefault(j => j.PlayerId == PlayerId)
                ?? _jugadors.FirstOrDefault(j => IdParticipant.HasValue && j.IdParticipant == IdParticipant.Value);
            if (jo != null)
            {
                Listo = jo.Listo;
                Punts = jo.Punts;
                Role = jo.Role;
                IdParticipant = jo.IdParticipant;

                // `haRespost` només pot bloquejar: un ROOM_STATE posterior amb
                // false no ha de desbloquejar una resposta ja enviada/confirmada.
                if (jo.HaRespost)
                {
                    RespostaEnviada = true;
                    RespostaPendent = false;
                }
            }

            Notificar();
        }

        public void IniciarRonda(RoundStartedPayload payload)
        {
            if (payload == null) return;

            PreguntaActual = payload.Question;
            Ronda = payload.NombreRonda;
            NumRondesPartida = payload.NumRondas;
            EstatPartida = "en curs";
            PartidaFinalitzada = false;

            ResultatsRonda = null;
            Progres = new VoteProgressPayload();
            RespostaPendent = false;
            RespostaEnviada = false;
            ValorEnviament = null;
            _temporitzadorVot = CrearSnapshotTemporitzador(
                payload.DeadlineVot, payload.DuradaVotMs, payload.AraServidorMs);
            _temporitzadorResultats = default(SnapshotTemporitzador);

            Notificar();
        }

        public void MarcarRespostaPendent()
        {
            RespostaPendent = true;
            Notificar();
        }

        public void ConfirmarResposta()
        {
            RespostaPendent = false;
            RespostaEnviada = true;
            Notificar();
        }

        public void CancelarRespostaPendent()
        {
            RespostaPendent = false;
            Notificar();
        }

        public void GuardarValorEnviament(int valor)
        {
            ValorEnviament = valor;
            Notificar();
        }

        public void AplicarProgres(VoteProgressPayload payload)
        {
            if (payload == null) return;
            Progres = payload;

            // `VOTE_PROGRESS` acostuma a portar el deadline vigent. Si no porta
            // cap camp de temps (ROOM_STATE o servidor antic), es conserva l'snapshot
            // anterior per no reiniciar la barra a cada missatge de progrés.
            if (payload.DeadlineVot.HasValue || payload.DuradaVotMs.HasValue || payload.AraServidorMs > 0)
            {
                _temporitzadorVot = CrearSnapshotTemporitzador(
                    payload.DeadlineVot, payload.DuradaVotMs, payload.AraServidorMs);
            }

            Notificar();
        }

        public void AplicarResultats(RoundResultsPayload payload)
        {
            if (payload == null) return;

            ResultatsRonda = payload;
            _temporitzadorResultats = CrearSnapshotTemporitzador(
                payload.DeadlineResultats, payload.DuradaResultatsMs, payload.AraServidorMs);
            _temporitzadorVot = default(SnapshotTemporitzador);

            // Es mantenen els punts de la sala al dia amb la classificació oficial.
            if (payload.Classificacio != null)
            {
                foreach (ClassificationRowDto fila in payload.Classificacio)
                {
                    PlayerDto jugador = _jugadors.FirstOrDefault(j => j.PlayerId == fila.PlayerId);
                    if (jugador != null) jugador.Punts = fila.Punts;
                }
            }

            Notificar();
        }

        public void FinalitzarPartida(GameFinishPayload payload)
        {
            if (payload == null) return;

            PartidaFinalitzada = true;
            EstatPartida = "acabada";
            _temporitzadorVot = default(SnapshotTemporitzador);
            _temporitzadorResultats = default(SnapshotTemporitzador);
            _classificacioFinal.Clear();
            if (payload.Classificacio != null) _classificacioFinal.AddRange(payload.Classificacio);

            foreach (ClassificationRowDto fila in _classificacioFinal)
            {
                PlayerDto jugador = _jugadors.FirstOrDefault(j => j.PlayerId == fila.PlayerId);
                if (jugador != null) jugador.Punts = fila.Punts;
            }

            Notificar();
        }

        /// <summary>
        /// Prepara el client per entrar a una sala nova (missatge `NEW_GAME`)
        /// conservant el nom del jugador però netejant ronda i resultats.
        /// L'amfitrió rep el token de la sala nova al mateix missatge.
        /// </summary>
        public void PrepararNovaPartida(string codiPartida, string token = null)
        {
            CodiPartida = codiPartida ?? string.Empty;
            PlayerId = string.Empty;
            IdParticipant = null;
            Token = token ?? string.Empty;
            Role = string.Empty;
            Listo = false;
            Punts = 0;

            _jugadors.Clear();
            _classificacioFinal.Clear();
            PreguntaActual = null;
            Ronda = 0;
            NumRondesPartida = 0;
            Progres = new VoteProgressPayload();
            ResultatsRonda = null;
            PartidaFinalitzada = false;
            EstatPartida = string.Empty;
            _temporitzadorVot = default(SnapshotTemporitzador);
            _temporitzadorResultats = default(SnapshotTemporitzador);
            RespostaPendent = false;
            RespostaEnviada = false;
            ValorEnviament = null;

            Notificar();
        }

        public void MarcarConnectat(bool connectat)
        {
            Connectat = connectat;
            Notificar();
        }

        /// <summary>Reinicia tota la sessió (equivalent a `reset()` del store de Vue).</summary>
        public void Reiniciar()
        {
            Nom = string.Empty;
            PlayerId = string.Empty;
            IdParticipant = null;
            Token = string.Empty;
            Role = string.Empty;
            Listo = false;
            Punts = 0;
            CodiPartida = string.Empty;
            IdCategoria = 8;
            NumRondas = 5;
            NumRondesPartida = 0;

            _jugadors.Clear();
            _classificacioFinal.Clear();
            PreguntaActual = null;
            Ronda = 0;
            Progres = new VoteProgressPayload();
            ResultatsRonda = null;
            PartidaFinalitzada = false;
            EstatPartida = string.Empty;
            _temporitzadorVot = default(SnapshotTemporitzador);
            _temporitzadorResultats = default(SnapshotTemporitzador);
            RespostaPendent = false;
            RespostaEnviada = false;
            ValorEnviament = null;

            Notificar();
        }

        private static SnapshotTemporitzador CrearSnapshotTemporitzador(
            long? deadline, long? duradaMs, long araServidorMs)
        {
            return new SnapshotTemporitzador
            {
                Deadline = deadline,
                DuradaMs = duradaMs,
                AraServidorMs = araServidorMs,
                RellotgeLocal = Time.realtimeSinceStartupAsDouble,
            };
        }

        private static double CalcularProgres(SnapshotTemporitzador snapshot, out double segonsRestants)
        {
            if (!snapshot.TeDades)
            {
                segonsRestants = 0d;
                return 0d;
            }

            double transcorregutMs = (Time.realtimeSinceStartupAsDouble - snapshot.RellotgeLocal) * 1000d;
            double restantMs = ((double)snapshot.Deadline.Value - (double)snapshot.AraServidorMs) - transcorregutMs;
            double duradaMs = (double)snapshot.DuradaMs.Value;

            restantMs = Math.Max(0d, Math.Min(duradaMs, restantMs));
            segonsRestants = restantMs / 1000d;
            return 1d - (restantMs / duradaMs);
        }

        private void Notificar()
        {
            Changed?.Invoke();
        }
    }
}
