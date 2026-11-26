if (require('electron-squirrel-startup')) {
  app.quit();
}

const { app, BrowserWindow, Menu } = require('electron');
const path = require('node:path');

const APP_URL = process.env.HOW_MUCH_URL || 'https://grup2howmuch.dam.inspedralbes.cat';

function createWindow() {
  const win = new BrowserWindow({
    // Dimensions
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,

    // Comportament
    resizable: true,
    maximizable: true,
    minimizable: true,
    fullscreen: false,
    center: true,

    // Aparença
    title: 'La meva aplicació',
    icon: path.join(__dirname, 'assets', 'icon.png'),
    backgroundColor: '#ffffff',
    show: false,

    // Seguretat
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      webSecurity: true,
      devTools: !app.isPackaged
    }
  });

  // Mostrem la finestra quan estigui preparada
  win.once('ready-to-show', () => {
    win.show();
  });

  // Carreguem el contingut web
  win.loadURL(APP_URL);
}

app.whenReady().then(() => {
  // Eliminem el menú per defecte
  Menu.setApplicationMenu(null);


  createWindow();

  // Comportament habitual a macOS
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

// Tanquem l'aplicació quan no queden finestres,
// excepte a macOS
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});