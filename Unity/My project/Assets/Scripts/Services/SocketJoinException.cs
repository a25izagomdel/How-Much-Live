using System;

namespace HowMuch.Services
{
    /// <summary>
    /// Error en el handshake `JOIN_ROOM`. Conserva el codi del missatge `ERROR`
    /// del servidor (`ROOM_NOT_FOUND`, `GAME_FINISHED`, `MUST_ROOM`, ...) o
    /// `TIMEOUT` / `DISCONNECTED` si el problema és del client.
    ///
    /// El codi és important per distingir els errors que no té sentit reintentar
    /// (`ROOM_NOT_FOUND`, `GAME_FINISHED`) dels que sí (`DISCONNECTED`).
    /// </summary>
    public class SocketJoinException : Exception
    {
        public string Codi { get; }

        public SocketJoinException(string codi, string missatge) : base(missatge)
        {
            Codi = codi;
        }

        /// <summary>Cert si la sala ja no existeix o la partida ha acabat.</summary>
        public bool EsDefinitiu =>
            Codi == "ROOM_NOT_FOUND" ||
            Codi == "GAME_FINISHED" ||
            Codi == "PARTICIPANT_MISMATCH" ||
            Codi == "PARTICIPANT_NOT_FOUND";
    }
}
