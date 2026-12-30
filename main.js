const path = require('path');
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage } = require('electron');

// Tek örnek (single-instance) kilidi: overlay birden fazla kez açılmasın
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

// Şeffaf pencere uyumluluğu ve GPU hızlandırma
app.commandLine.appendSwitch('enable-transparent-visuals');

let overlayWindow = null;
let tray = null;

const appState = {
  visible: true,
  paused: false,
  snowIntensity: 'normal', // 'light' | 'normal' | 'blizzard'
  windowSnowEnabled: true,
  countdownVisible: true,
  soundEnabled: true,
  showPhase1Guide: true
};

function getPrimaryMetrics() {
  const display = screen.getPrimaryDisplay();
  return {
    bounds: display.bounds,
    workArea: display.workArea,
    scaleFactor: display.scaleFactor
  };
}

function broadcastState() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('state:update', { ...appState });
  }
}

function syncOverlayBounds() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const metrics = getPrimaryMetrics();
  const { x, y, width, height } = metrics.workArea;
  overlayWindow.setBounds({ x, y, width, height });
  overlayWindow.webContents.send('display:metrics', metrics);
}

function createOverlayWindow() {
  const metrics = getPrimaryMetrics();
  const { x, y, width, height } = metrics.workArea;

  overlayWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  // Tüm fare tıklamalarını altındaki masaüstüne ve açık pencerelere geçir
  overlayWindow.setIgnoreMouseEvents(true, { forward: true });

  // Her zaman normal pencerelerin üzerinde kalsın (workArea kullandığımız için görev çubuğu kapanmaz)
  overlayWindow.setAlwaysOnTop(true, 'screen-saver');

  overlayWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  overlayWindow.once('ready-to-show', () => {
    if (appState.visible) {
      overlayWindow.showInactive();
    }
    broadcastState();
    overlayWindow.webContents.send('display:metrics', getPrimaryMetrics());
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    {
      label: '❄ 2027 Kış Masaüstü (Faz 1)',
      enabled: false
    },
    { type: 'separator' },
    {
      label: 'Overlay Katmanı Görünür',
      type: 'checkbox',
      checked: appState.visible,
      click: (item) => {
        appState.visible = item.checked;
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          if (appState.visible) {
            overlayWindow.showInactive();
            overlayWindow.setAlwaysOnTop(true, 'screen-saver');
          } else {
            overlayWindow.hide();
          }
        }
        broadcastState();
      }
    },
    {
      label: 'Kar Yağışını Duraklat',
      type: 'checkbox',
      checked: appState.paused,
      click: (item) => {
        appState.paused = item.checked;
        broadcastState();
      }
    },
    {
      label: 'Kar Yoğunluğu',
      submenu: [
        {
          label: 'Hafif',
          type: 'radio',
          checked: appState.snowIntensity === 'light',
          click: () => {
            appState.snowIntensity = 'light';
            broadcastState();
          }
        },
        {
          label: 'Normal',
          type: 'radio',
          checked: appState.snowIntensity === 'normal',
          click: () => {
            appState.snowIntensity = 'normal';
            broadcastState();
          }
        },
        {
          label: 'Tipi',
          type: 'radio',
          checked: appState.snowIntensity === 'blizzard',
          click: () => {
            appState.snowIntensity = 'blizzard';
            broadcastState();
          }
        }
      ]
    },
    {
      label: 'Pencere Üstü Kar Birikmesi',
      type: 'checkbox',
      checked: appState.windowSnowEnabled,
      click: (item) => {
        appState.windowSnowEnabled = item.checked;
        broadcastState();
      }
    },
    {
      label: '2027 Geri Sayım Sayacı',
      type: 'checkbox',
      checked: appState.countdownVisible,
      click: (item) => {
        appState.countdownVisible = item.checked;
        broadcastState();
      }
    },
    {
      label: 'Havai Fişek Sesleri',
      type: 'checkbox',
      checked: appState.soundEnabled,
      click: (item) => {
        appState.soundEnabled = item.checked;
        broadcastState();
      }
    },
    { type: 'separator' },
    {
      label: 'Faz 1 Test Kılavuzunu Göster',
      type: 'checkbox',
      checked: appState.showPhase1Guide,
      click: (item) => {
        appState.showPhase1Guide = item.checked;
        broadcastState();
      }
    },
    {
      label: '2027 Kutlamasını Test Et (Faz 5)',
      click: () => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:action', { type: 'test-celebration' });
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Çıkış',
      click: () => {
        app.quit();
      }
    }
  ]);
}

function createTray() {
  const iconPath = path.join(__dirname, 'assets', 'tray-icon.png');
  const icon = nativeImage.createFromPath(iconPath);
  tray = new Tray(icon);
  tray.setToolTip('2027 Kış Masaüstü');
  tray.setContextMenu(buildTrayMenu());

  tray.on('double-click', () => {
    appState.visible = !appState.visible;
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      if (appState.visible) {
        overlayWindow.showInactive();
        overlayWindow.setAlwaysOnTop(true, 'screen-saver');
      } else {
        overlayWindow.hide();
      }
    }
    tray.setContextMenu(buildTrayMenu());
    broadcastState();
  });
}

ipcMain.handle('state:get', () => ({
  state: { ...appState },
  metrics: getPrimaryMetrics()
}));

app.whenReady().then(() => {
  createOverlayWindow();
  createTray();

  screen.on('display-metrics-changed', () => {
    syncOverlayBounds();
  });
});

app.on('window-all-closed', () => {
  app.quit();
});
