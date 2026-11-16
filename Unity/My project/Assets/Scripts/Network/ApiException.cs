using System;

namespace HowMuch.Network
{
    /// <summary>
    /// Error d'una petició HTTP. Conserva el codi d'estat i el cos de la resposta
    /// per poder distingir errors de xarxa (codi 0) de respostes 4xx/5xx.
    /// </summary>
    public class ApiException : Exception
    {
        /// <summary>Codi HTTP; 0 quan no s'ha pogut connectar o s'ha esgotat el temps.</summary>
        public long StatusCode { get; }

        /// <summary>Cos cru de la resposta (pot estar buit).</summary>
        public string CosResposta { get; }

        public bool EsErrorDeXarxa => StatusCode == 0;

        public ApiException(long statusCode, string missatge, string cosResposta = null)
            : base(missatge)
        {
            StatusCode = statusCode;
            CosResposta = cosResposta;
        }
    }
}
