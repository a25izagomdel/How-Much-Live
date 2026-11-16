using System;
using System.Threading.Tasks;
using UnityEngine;

namespace HowMuch.Utils
{
    /// <summary>
    /// Llança una tasca sense bloquejar el cridador (callbacks d'UI, per exemple)
    /// i garanteix que cap excepció quedi com a "unobserved task".
    ///
    /// Només s'ha de fer servir en punts d'entrada que no poden ser `async Task`
    /// (clicked, RegisterValueChangedCallback, esdeveniments de xarxa).
    /// </summary>
    public static class AsyncUtil
    {
        public static async void FireAndForget(Task tasca, Action<Exception> onError = null)
        {
            if (tasca == null) return;

            try
            {
                await tasca;
            }
            catch (Exception e)
            {
                if (onError != null) onError(e);
                else Debug.LogException(e);
            }
        }

        public static void FireAndForget(Func<Task> fabrica, Action<Exception> onError = null)
        {
            if (fabrica == null) return;

            Task tasca;
            try
            {
                tasca = fabrica();
            }
            catch (Exception e)
            {
                if (onError != null) onError(e);
                else Debug.LogException(e);
                return;
            }

            FireAndForget(tasca, onError);
        }
    }
}
