using System;
using System.Globalization;
using Newtonsoft.Json;

namespace HowMuch.Network
{
    /// <summary>
    /// Configuració única de JSON (Newtonsoft.Json).
    ///
    /// Per què Newtonsoft i no JsonUtility: el protocol necessita coses que
    /// JsonUtility no sap fer i que aquí són obligatòries:
    ///   · arrels que són arrays (`GET /api/categoria`),
    ///   · camps numèrics nuls (`ROUND_RESULTS.results[].valor_estimat` és null
    ///     quan el jugador no ha respost, i `posicio` també pot ser null).
    /// </summary>
    public static class ApiJson
    {
        private static readonly JsonSerializerSettings Settings = new JsonSerializerSettings
        {
            NullValueHandling = NullValueHandling.Ignore,
            MissingMemberHandling = MissingMemberHandling.Ignore,
            Culture = CultureInfo.InvariantCulture,
            DateParseHandling = DateParseHandling.None,
        };

        public static string Serialize(object valor)
        {
            return JsonConvert.SerializeObject(valor, Settings);
        }

        public static T Deserialize<T>(string json) where T : class
        {
            if (string.IsNullOrWhiteSpace(json)) return null;
            return JsonConvert.DeserializeObject<T>(json, Settings);
        }

        public static object Deserialize(string json, Type tipus)
        {
            if (string.IsNullOrWhiteSpace(json)) return null;
            return JsonConvert.DeserializeObject(json, tipus, Settings);
        }
    }
}
