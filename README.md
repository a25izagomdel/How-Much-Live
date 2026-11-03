
# GRUP 2

## 1. Informació del grup

- **Nom del grup:** grup2
- **Integrants del projecte:**
  - Izan Gomez
  - Erik Calvo
  - Jiashan Ye
  - David Quispe
  - Adrià Urbina

## 2. Descripció del projecte

[Nom del projecte] és una aplicació/joc desenvolupat com a part del projecte de [nom de l'assignatura o mòdul].

**Objectiu principal:**

[Explicar breument què fa el projecte, quin problema resol i què es vol aconseguir amb el seu desenvolupament.]

## 3. Estat actual del desenvolupament

**Estat:** En desenvolupament.

| Component | Estat |
|---|---|
| Aplicació Unity | [Pendent / En desenvolupament / Finalitzada] |
| Aplicació Electron | [Pendent / En desenvolupament / Finalitzada] |
| Servidor | [Pendent / En desenvolupament / Finalitzat] |
| Base de dades | [Pendent / En desenvolupament / Finalitzada] |
| Desplegament Docker | [Pendent / En desenvolupament / Finalitzat] |
| Documentació tècnica | [Pendent / En desenvolupament / Finalitzada] |

## 4. Instruccions d'execució

### 4.1. Aplicació Unity

**Requisits previs:**
- Unity Hub instal·lat.
- Versió de Unity utilitzada al projecte.
- Projecte descarregat o clonat del repositori.

**Passos:**

1. Obrir Unity Hub.
2. Seleccionar l'opció `Add project from disk`.
3. Seleccionar la carpeta de l'aplicació Unity.
4. Obrir el projecte amb la versió corresponent.
5. Executar el projecte des de l'editor mitjançant el botó `Play`.

### 4.2. Aplicació Electron

**Requisits previs:**
- Node.js instal·lat.
- npm instal·lat.

**Passos:**

1. Accedir a la carpeta de l'aplicació Electron:

   ```bash
   cd electron
   ```

2. Instal·lar les dependències:

   ```bash
   npm install
   ```

3. Executar l'aplicació:

   ```bash
   npm start
   ```

*Nota: adaptar les ordres segons els scripts definits al `package.json`.*

## 5. Desplegament del servidor amb Docker Compose

**Requisits previs:**
- Docker instal·lat.
- Docker Compose disponible.

**Passos per desplegar el servidor:**

1. Clonar el repositori:

   ```bash
   git clone [URL_DEL_REPOSITORI]
   ```

2. Accedir a la carpeta del projecte:

   ```bash
   cd [NOM_DEL_PROJECTE]
   ```

3. Configurar les variables d'entorn necessàries (`.env`).

4. Iniciar els serveis:

   ```bash
   docker compose up -d --build
   ```

5. Comprovar que els contenidors estan funcionant:

   ```bash
   docker compose ps
   ```

**Per aturar els serveis:**

```bash
docker compose down
```

## 6. Adreces del projecte

| Recurs | Adreça |
|---|---|
| Repositori Git | [URL DEL REPOSITORI] |
| Servidor desplegat | [URL O IP DEL SERVIDOR] |
| Documentació tècnica | [URL DE LA DOCUMENTACIÓ] |
| Documentació API | [URL DE SWAGGER / API DOCS] |

## 7. Prototips i wireframes

Els prototips i wireframes del projecte es poden consultar als següents enllaços:

- **Prototip interactiu:** [ENLLAÇ AL PROTOTIP]
- **Wireframes:** [ENLLAÇ ALS WIREFRAMES]
- **PENPOT** [https://design.penpot.app/?screen=viewer&file-id=542abcb8-15f9-80f7-8008-e218ff318ec5&page-id=542abcb8-15f9-80f7-8008-e218ff318ec6&section=interactions&frame-id=3cf2c47a-ca39-80a0-8008-e21e23cfe49d&index=10]
- **Exportació dels dissenys:** disponible a la carpeta `docs/prototips/` del repositori.

Els fitxers exportats es conservaran dins del repositori per facilitar-ne la consulta i garantir que tots els integrants tinguin accés als dissenys originals.

## 8. Estructura del repositori

```text
projecte/
│
├── unity/              # Aplicació desenvolupada amb Unity
│
├── frontend/           # Aplicació d'escriptori Electron
│
├── docker/             # Carpeta dels dockers
│
├── backend/            # Servidor i lògica backend
│
├── database/           # Servidor i lògica de la BBDD
│
├── docs/               # Documentació del projecte
│   └── prototips/      # Exportacions dels prototips i wireframes
│
├── docker-compose.yml  # Configuració Docker Compose
│
├── .env.example        # Exemple de variables d'entorn
│
└── README.md           # Documentació principal
```

---

**Projecte desenvolupat per:** grup1  
**Curs acadèmic:** 2026-2027  
**Última actualització:** Novembre de 2026
