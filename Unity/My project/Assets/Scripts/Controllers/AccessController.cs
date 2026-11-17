using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using HowMuch.Managers;
using HowMuch.Models;
using HowMuch.UI;
using HowMuch.Utils;
using UnityEngine.UIElements;

namespace HowMuch.Controllers
{
    /// <summary>
    /// Pantalla d'accés (AccessScreen.uxml, equivalent a HomeView.vue):
    /// nom d'usuari, crear sala (categoria + rondes) i unir-se amb codi.
    ///
    /// Els errors es mostren a #error-label, com al disseny, i no amb alert().
    /// </summary>
    public sealed class AccessController : ScreenController
    {
        private enum Panell
        {
            Menu,
            Crear,
            UnirSe
        }

        private static readonly int[] RondesBase = { 1, 3, 5, 10, 15, 20 };
        private static readonly string[] RondesPerDefecte = { "5", "10", "15", "20" };

        private TextField _username;
        private TextField _roomCode;
        private DropdownField _categorySelect;
        private DropdownField _roundsSelect;
        private VisualElement _menuPanel;
        private VisualElement _createPanel;
        private VisualElement _joinPanel;
        private Label _errorLabel;

        private Button _btnCreate;
        private Button _btnJoin;
        private Button _btnConfirmCreate;
        private Button _btnBackCreate;
        private Button _btnEnter;
        private Button _btnBackJoin;

        private readonly List<CategoryDto> _categories = new List<CategoryDto>();
        private readonly List<string> _rondesActuals = new List<string>(RondesPerDefecte);
        private bool _ocupat;

        public AccessController(GameManager game) : base(game)
        {
        }

        protected override void OnBind()
        {
            _username = Root.Find<TextField>("username");
            _roomCode = Root.Find<TextField>("room-code-input");
            _categorySelect = Root.Find<DropdownField>("category-select");
            _roundsSelect = Root.Find<DropdownField>("rounds-select");
            _menuPanel = Root.Find<VisualElement>("menu-panel");
            _createPanel = Root.Find<VisualElement>("create-panel");
            _joinPanel = Root.Find<VisualElement>("join-panel");
            _errorLabel = Root.Find<Label>("error-label");

            _btnCreate = Root.Find<Button>("btn-create");
            _btnJoin = Root.Find<Button>("btn-join");
            _btnConfirmCreate = Root.Find<Button>("btn-confirm-create");
            _btnBackCreate = Root.Find<Button>("btn-back-create");
            _btnEnter = Root.Find<Button>("btn-enter");
            _btnBackJoin = Root.Find<Button>("btn-back-join");

            ConfigurarSelectors();

            if (_btnCreate != null) _btnCreate.clicked += OnObrirCrear;
            if (_btnJoin != null) _btnJoin.clicked += OnObrirUnirSe;
            if (_btnConfirmCreate != null) _btnConfirmCreate.clicked += OnCrear;
            if (_btnBackCreate != null) _btnBackCreate.clicked += OnTornarAlMenu;
            if (_btnEnter != null) _btnEnter.clicked += OnEntrar;
            if (_btnBackJoin != null) _btnBackJoin.clicked += OnTornarAlMenu;
            if (_categorySelect != null) _categorySelect.RegisterValueChangedCallback(OnCategoriaChanged);

            Game.ErrorSollicitat += MostrarError;

            OcultarError();
            MostrarPanell(Panell.Menu);

            AsyncUtil.FireAndForget(CarregarCategoriesAsync());
        }

        protected override void OnUnbind()
        {
            if (_btnCreate != null) _btnCreate.clicked -= OnObrirCrear;
            if (_btnJoin != null) _btnJoin.clicked -= OnObrirUnirSe;
            if (_btnConfirmCreate != null) _btnConfirmCreate.clicked -= OnCrear;
            if (_btnBackCreate != null) _btnBackCreate.clicked -= OnTornarAlMenu;
            if (_btnEnter != null) _btnEnter.clicked -= OnEntrar;
            if (_btnBackJoin != null) _btnBackJoin.clicked -= OnTornarAlMenu;
            if (_categorySelect != null) _categorySelect.UnregisterValueChangedCallback(OnCategoriaChanged);

            Game.ErrorSollicitat -= MostrarError;
        }

        private void ConfigurarSelectors()
        {
            // Categoria General (8) sempre disponible encara que l'API trigui.
            _categories.Clear();
            _categories.Add(new CategoryDto { IdCategoria = 8, NomCategoria = "General" });

            if (_categorySelect != null)
            {
                _categorySelect.choices = new List<string> { "General" };
                _categorySelect.index = 0;
            }

            ActualitzarOpcionsRondes();
        }

        private async Task CarregarCategoriesAsync()
        {
            List<CategoryDto> categories;

            try
            {
                categories = await Game.CarregarCategoriesAsync();
            }
            catch (OperationCanceledException)
            {
                return; // salida normal, no mostrar error
            }
            catch (Exception e)
            {
                MostrarError($"No s'han pogut carregar les categories: {e.Message}");
                return;
            }

            if (!IsBound || categories == null || categories.Count == 0) return;

            _categories.Clear();
            _categories.AddRange(categories);

            // La categoria General sempre ha d'estar disponible (com al Vue).
            if (!_categories.Exists(c => c.IdCategoria == 8))
                _categories.Add(new CategoryDto { IdCategoria = 8, NomCategoria = "General" });

            if (_categorySelect != null)
            {
                List<string> noms = _categories.ConvertAll(c => c.NomCategoria);
                _categorySelect.choices = noms;
                int indexGeneral = _categories.FindIndex(c => c.IdCategoria == 8);
                _categorySelect.SetValueWithoutNotify(noms[indexGeneral >= 0 ? indexGeneral : 0]);
            }

            ActualitzarOpcionsRondes();
        }

        private void OnCategoriaChanged(ChangeEvent<string> _)
        {
            ActualitzarOpcionsRondes();
        }

        /// <summary>
        /// Replica la lògica de HomeView.vue: si l'API indica `num_preguntas`,
        /// només s'ofereixen nombres de rondes que la categoria pugui cobrir.
        /// </summary>
        private void ActualitzarOpcionsRondes()
        {
            string seleccioActual = _roundsSelect != null &&
                                    _roundsSelect.index >= 0 &&
                                    _roundsSelect.index < _rondesActuals.Count
                ? _rondesActuals[_roundsSelect.index]
                : "5";

            _rondesActuals.Clear();

            int? maxim = null;
            if (_categorySelect != null &&
                _categorySelect.index >= 0 &&
                _categorySelect.index < _categories.Count)
            {
                maxim = _categories[_categorySelect.index].NumPreguntas;
            }

            if (maxim.HasValue && maxim.Value > 0)
            {
                List<int> opcions = new List<int>();
                foreach (int n in RondesBase)
                {
                    if (n <= maxim.Value) opcions.Add(n);
                }

                if (maxim.Value <= 20 && !opcions.Contains(maxim.Value))
                    opcions.Add(maxim.Value);

                if (opcions.Count == 0) opcions.Add(maxim.Value);

                foreach (int opcio in opcions)
                    _rondesActuals.Add(opcio.ToString());
            }
            else
            {
                _rondesActuals.AddRange(RondesPerDefecte);
            }

            if (_roundsSelect == null) return;

            _roundsSelect.choices = new List<string>(_rondesActuals);
            int index = _rondesActuals.IndexOf(seleccioActual);
            if (index < 0) index = _rondesActuals.Count - 1;
            _roundsSelect.index = index;
        }

        protected override void Render()
        {
            // L'accés no depèn de l'estat de la partida: tot es fa per events.
        }

        // ------------------------------------------------------------------
        // Panells
        // ------------------------------------------------------------------

        private void OnObrirCrear()
        {
            OcultarError();
            MostrarPanell(Panell.Crear);
        }

        private void OnObrirUnirSe()
        {
            OcultarError();
            MostrarPanell(Panell.UnirSe);
        }

        private void OnTornarAlMenu()
        {
            OcultarError();
            MostrarPanell(Panell.Menu);
        }

        private void MostrarPanell(Panell panell)
        {
            _menuPanel.SetVisible(panell == Panell.Menu);
            _createPanel.SetVisible(panell == Panell.Crear);
            _joinPanel.SetVisible(panell == Panell.UnirSe);
        }

        // ------------------------------------------------------------------
        // Accions
        // ------------------------------------------------------------------

        private void OnCrear()
        {
            AsyncUtil.FireAndForget(CrearAsync());
        }

        private async Task CrearAsync()
        {
            if (_ocupat) return;
            OcultarError();

            string nom = (_username?.value ?? string.Empty).Trim();
            if (!ValidarNom(nom)) return;

            if (_categorySelect == null || _roundsSelect == null)
            {
                MostrarError("Falten els selectors de categoria o rondes a l'UXML.");
                return;
            }

            int indexCategoria = _categorySelect.index;
            int indexRondes = _roundsSelect.index;

            if (indexCategoria < 0 || indexCategoria >= _categories.Count)
            {
                MostrarError("Selecciona una categoria.");
                return;
            }

            if (indexRondes < 0 || indexRondes >= _rondesActuals.Count)
            {
                MostrarError("Selecciona el nombre de rondes.");
                return;
            }

            int idCategoria = _categories[indexCategoria].IdCategoria;
            int numRondes = int.Parse(_rondesActuals[indexRondes]);

            _ocupat = true;
            Bloquejar(true);

            try
            {
                await Game.CrearPartidaAsync(nom, idCategoria, numRondes);
            }
            finally
            {
                _ocupat = false;
                if (IsBound) Bloquejar(false);
            }
        }

        private void OnEntrar()
        {
            AsyncUtil.FireAndForget(EntrarAsync());
        }

        private async Task EntrarAsync()
        {
            if (_ocupat) return;
            OcultarError();

            string nom = (_username?.value ?? string.Empty).Trim();
            if (!ValidarNom(nom)) return;

            string codi = (_roomCode?.value ?? string.Empty).Trim().ToUpperInvariant();
            if (string.IsNullOrEmpty(codi))
            {
                MostrarError("Escriu el codi de la sala.");
                return;
            }

            _ocupat = true;
            Bloquejar(true);

            try
            {
                await Game.UnirSeSalaAsync(nom, codi);
            }
            finally
            {
                _ocupat = false;
                if (IsBound) Bloquejar(false);
            }
        }

        private bool ValidarNom(string nom)
        {
            if (string.IsNullOrEmpty(nom))
            {
                MostrarError("Escriu un nom d'usuari.");
                return false;
            }

            if (nom.Length > 20)
            {
                MostrarError("El nom no pot superar els 20 caràcters.");
                return false;
            }

            return true;
        }

        private void Bloquejar(bool bloquejat)
        {
            _btnCreate.SetEnabledSafe(!bloquejat);
            _btnJoin.SetEnabledSafe(!bloquejat);
            _btnConfirmCreate.SetEnabledSafe(!bloquejat);
            _btnEnter.SetEnabledSafe(!bloquejat);
        }

        private void MostrarError(string missatge)
        {
            if (_errorLabel == null) return;

            _errorLabel.text = missatge ?? string.Empty;
            _errorLabel.SetVisible(!string.IsNullOrWhiteSpace(missatge));
        }

        private void OcultarError()
        {
            MostrarError(string.Empty);
        }
    }
}
