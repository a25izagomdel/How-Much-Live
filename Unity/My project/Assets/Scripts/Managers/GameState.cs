using System;
using System.Collections.Generic;
using System.Linq;
using HowMuch.Models;

namespace HowMuch.Managers
{
    /// <summary>
    /// Estat compartit de la partida (equivalent a `frontend/src/stores/game.js`).
    /// Tots els controladors llegeixen d'aquí i es repinten quan es dispara <see cref="Changed"/>.
    /// </summary>
    public sealed class GameState
    {
        private readonly List<PlayerDto> _jugadors = new List<PlayerDto>();
        private readonly List<ClassificationRowDto> _classificacioFinal = new List<ClassificationRowDto>();

        public event Action Changed;

        // Sessió
        public string Nom { get; private set; } = string.Empty;
        public string PlayerId { get; private set; } = string.Empty;
        public int? IdParticipant { get; private set; }
        public string Role { get; private set; } = string.Empty;
        public bool Listo { get; private set; }
        public int Punts { get; private set; }
        public string CodiPartida { get; private set; } = string.Empty;
        public int IdCategoria { get; private set; } = 8;
        public int NumRondas { get; private set; } = 5;
        public int NumRondesPartida { get; private set; }

        // Sala i ronda
        public IReadOnlyList<PlayerDto> Jugadors => _jugadors;
        public QuestionDto PreguntaActual { get; private set; }
        public int Ronda { get; private set; }
        public VoteProgressPayload Progres { get; private set; } = new VoteProgressPayload();

        // Resposta pròpia
        public bool RespostaPendent { get; private set; }
        public bool RespostaEnviada { get; private set; }
        public int? ValorEnviament { get; private set; }

        // Resultats
        public RoundResultsPayload ResultatsRonda { get; private set; }
        public IReadOnlyList<ClassificationRowDto> ClassificacioFinal => _classificacioFinal;
        public bool PartidaFinalitzada { get; private set; }

        // Connexió
        public bool Connectat { get; private set; }
        public bool EsHost => Role == "host";
        public bool TotsPreparats => _jugadors.Count > 0 && _jugadors.All(j => j.Listo);
        public bool RespostaBloquejada => RespostaPendent || RespostaEnviada;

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

        public void EstablirNom(string nom)
        {
            Nom = (nom ?? string.Empty).Trim();
            Changed?.Invoke();
        }

        public void ConfigurarSessio(int idCategoria, int numRondas)
        {
            IdCategoria = idCategoria;
            NumRondas = numRondas;
            Changed?.Invoke();
        }

        public void AplicarJoined(JoinedPayload payload, string nom)
        {
            if (payload == null) return;

            PlayerId = payload.PlayerId ?? string.Empty;
            if (payload.IdParticipant.HasValue) IdParticipant = payload.IdParticipant;
            CodiPartida = payload.CodiPartida ?? CodiPartida;
            Role = payload.Role ?? string.Empty;
            Punts = payload.Punts;
            Listo = payload.Listo;
            if (!string.IsNullOrWhiteSpace(nom)) Nom = nom.Trim();

            Changed?.Invoke();
        }

        public void AplicarRoomState(RoomStatePayload payload)
        {
            if (payload == null) return;
            if (!string.IsNullOrEmpty(payload.CodiPartida)) CodiPartida = payload.CodiPartida;

            _jugadors.Clear();
            if (payload.Jugadors != null) _jugadors.AddRange(payload.Jugadors);

            PlayerDto jo = _jugadors.FirstOrDefault(j => j.PlayerId == PlayerId);
            if (jo != null)
            {
                Listo = jo.Listo;
                Punts = jo.Punts;
                Role = jo.Role;
                IdParticipant = jo.IdParticipant;
            }

            Changed?.Invoke();
        }

        public void IniciarRonda(RoundStartedPayload payload)
        {
            if (payload == null) return;

            PreguntaActual = payload.Question;
            Ronda = payload.NombreRonda;
            NumRondesPartida = payload.NumRondas;
            ResultatsRonda = null;
            Progres = new VoteProgressPayload();
            RespostaPendent = false;
            RespostaEnviada = false;
            ValorEnviament = null;

            Changed?.Invoke();
        }

        public void MarcarEnviament(int valor)
        {
            ValorEnviament = valor;
            RespostaPendent = true;
            Changed?.Invoke();
        }

        public void ConfirmarResposta()
        {
            RespostaPendent = false;
            RespostaEnviada = true;
            Changed?.Invoke();
        }

        public void CancelarRespostaPendent()
        {
            RespostaPendent = false;
            Changed?.Invoke();
        }

        public void AplicarProgres(VoteProgressPayload payload)
        {
            if (payload == null) return;
            Progres = payload;
            Changed?.Invoke();
        }

        public void AplicarResultats(RoundResultsPayload payload)
        {
            if (payload == null) return;

            ResultatsRonda = payload;
            if (payload.Classificacio != null)
            {
                foreach (ClassificationRowDto fila in payload.Classificacio)
                {
                    PlayerDto jugador = _jugadors.FirstOrDefault(j => j.PlayerId == fila.PlayerId);
                    if (jugador != null) jugador.Punts = fila.Punts;
                }
            }

            Changed?.Invoke();
        }

        public void FinalitzarPartida(GameFinishPayload payload)
        {
            if (payload == null) return;

            PartidaFinalitzada = true;
            _classificacioFinal.Clear();
            if (payload.Classificacio != null) _classificacioFinal.AddRange(payload.Classificacio);

            foreach (ClassificationRowDto fila in _classificacioFinal)
            {
                PlayerDto jugador = _jugadors.FirstOrDefault(j => j.PlayerId == fila.PlayerId);
                if (jugador != null) jugador.Punts = fila.Punts;
            }

            Changed?.Invoke();
        }

        public void PrepararNovaPartida(string codiPartida)
        {
            CodiPartida = codiPartida ?? string.Empty;
            PlayerId = string.Empty;
            IdParticipant = null;
            Role = string.Empty;
            Listo = false;
            Punts = 0;
            NetejarRondaIResultats();
            Changed?.Invoke();
        }

        public void MarcarConnectat(bool connectat)
        {
            Connectat = connectat;
            Changed?.Invoke();
        }

        public void Reiniciar()
        {
            Nom = string.Empty;
            PlayerId = string.Empty;
            IdParticipant = null;
            Role = string.Empty;
            Listo = false;
            Punts = 0;
            CodiPartida = string.Empty;
            IdCategoria = 8;
            NumRondas = 5;
            NetejarRondaIResultats();
            Changed?.Invoke();
        }

        private void NetejarRondaIResultats()
        {
            _jugadors.Clear();
            _classificacioFinal.Clear();
            PreguntaActual = null;
            Ronda = 0;
            NumRondesPartida = 0;
            Progres = new VoteProgressPayload();
            ResultatsRonda = null;
            PartidaFinalitzada = false;
            RespostaPendent = false;
            RespostaEnviada = false;
            ValorEnviament = null;
        }
    }
}
