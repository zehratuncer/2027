const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage } = require('electron');

// Tek örnek (single-instance) kilidi: overlay birden fazla kez açılmasın
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

// Şeffaf pencere uyumluluğu, GPU hızlandırma ve gece yarısı otomatik ses izni
app.commandLine.appendSwitch('enable-transparent-visuals');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let overlayWindow = null;
let tray = null;
let trackerProc = null;
let isQuitting = false;
let lastAppliedVisibility = null;
let isOverlayInteractive = false;
let celebrationForceShow = false;

const appState = {
  visible: true,
  paused: false,
  snowIntensity: 'blizzard', // Varsayılan: Tipi ('light' | 'normal' | 'blizzard')
  windowSnowEnabled: true,
  snowdriftEnabled: true,
  desktopOnlyMode: true, // Tam ekran/büyütülmüş pencerede gizlen, masaüstünde (Win+D) çalış
  countdownVisible: true,
  soundEnabled: true,
  showTrackerPreview: false
};

let latestWindowsPayload = {
  connected: false,
  desktopMode: true,
  hasFullscreenOrMaximized: false,
  windows: [],
  icons: [],
  iconDrag: null,
  cursor: null,
  taskbar: null,
  timestamp: 0
};

function getPrimaryMetrics() {
  const display = screen.getPrimaryDisplay();
  const bounds = display.bounds;
  const rawWork = display.workArea;

  // Görev çubuğu otomatik gizli kullanılıyorsa (workArea ekranın en altına kadar iniyorsa),
  // Windows'un görev çubuğunu açabilmesi için en altta 4px tetikleme boşluğu bırak!
  const isAutoHideTaskbar = rawWork.y + rawWork.height >= bounds.y + bounds.height - 4;
  const overlayArea = {
    x: rawWork.x,
    y: rawWork.y,
    width: rawWork.width,
    height: isAutoHideTaskbar ? Math.max(100, rawWork.height - 4) : rawWork.height
  };

  return {
    bounds,
    workArea: rawWork,
    overlayArea,
    isAutoHideTaskbar,
    scaleFactor: display.scaleFactor
  };
}

function shouldOverlayBeShown() {
  if (!appState.visible) return false;
  if (celebrationForceShow) return true;
  if (appState.desktopOnlyMode && latestWindowsPayload.connected && !latestWindowsPayload.desktopMode) {
    return false;
  }
  return true;
}

function syncOverlayVisibility(forceReassert = false) {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;

  const targetVisible = shouldOverlayBeShown();
  if (!forceReassert && targetVisible === lastAppliedVisibility && overlayWindow.isVisible() === targetVisible) {
    return;
  }

  lastAppliedVisibility = targetVisible;

  if (targetVisible) {
    if (overlayWindow.isMinimized()) {
      overlayWindow.restore();
    }
    overlayWindow.showInactive();
    // 'floating' seviyesi açık pencerelerin üstünde kalırken gizli Windows görev çubuğunun üstten açılmasına izin verir
    overlayWindow.setAlwaysOnTop(true, 'floating');
  } else {
    isOverlayInteractive = false;
    overlayWindow.setIgnoreMouseEvents(true, { forward: true });
    overlayWindow.hide();
  }
}

function broadcastState() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('state:update', { ...appState });
  }
}

function broadcastWindows() {
  if (overlayWindow && !overlayWindow.isDestroyed()) {
    overlayWindow.webContents.send('windows:update', latestWindowsPayload);
  }
}

function syncOverlayBounds() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const metrics = getPrimaryMetrics();
  const { x, y, width, height } = metrics.overlayArea;
  overlayWindow.setBounds({ x, y, width, height });
  overlayWindow.webContents.send('display:metrics', metrics);
}

function mapPhysicalFrameToOverlay(rawFrame) {
  const metrics = getPrimaryMetrics();
  const physWork = rawFrame.workArea;
  if (!physWork || physWork.w <= 0 || physWork.h <= 0) {
    return { windows: [], icons: [] };
  }

  const scaleX = metrics.workArea.width / physWork.w;
  const scaleY = metrics.workArea.height / physWork.h;

  const windows = (rawFrame.windows || []).map((w) => ({
    id: w.id,
    title: w.title,
    x: (w.x - physWork.x) * scaleX,
    y: (w.y - physWork.y) * scaleY,
    w: w.w * scaleX,
    h: w.h * scaleY,
    z: w.z,
    segments: (w.segments || []).map((s) => ({
      x1: (s.x1 - physWork.x) * scaleX,
      x2: (s.x2 - physWork.x) * scaleX
    }))
  }));

  const icons = (rawFrame.icons || []).map((ic) => ({
    id: ic.id,
    name: ic.name,
    x: (ic.x - physWork.x) * scaleX,
    y: (ic.y - physWork.y) * scaleY,
    w: ic.w * scaleX,
    h: ic.h * scaleY
  }));

  const iconDrag = rawFrame.iconDrag
    ? {
        id: rawFrame.iconDrag.id,
        dx: rawFrame.iconDrag.dx * scaleX,
        dy: rawFrame.iconDrag.dy * scaleY,
        offsetX: rawFrame.iconDrag.offsetX * scaleX,
        offsetY: rawFrame.iconDrag.offsetY * scaleY
      }
    : null;

  const cursor = rawFrame.cursor
    ? {
        x: (rawFrame.cursor.x - physWork.x) * scaleX,
        y: (rawFrame.cursor.y - physWork.y) * scaleY,
        down: Boolean(rawFrame.cursor.down)
      }
    : null;

  const taskbar = rawFrame.taskbar
    ? {
        x: (rawFrame.taskbar.x - physWork.x) * scaleX,
        y: (rawFrame.taskbar.y - physWork.y) * scaleY,
        w: rawFrame.taskbar.w * scaleX,
        h: rawFrame.taskbar.h * scaleY
      }
    : null;

  return { windows, icons, iconDrag, cursor, taskbar };
}

function startWindowTracker() {
  const exePath = path.join(__dirname, 'tracker', 'bin', 'Release', 'net10.0-windows', 'WindowTracker.exe');
  if (!fs.existsSync(exePath)) {
    console.error('[WindowTracker] Derlenmiş EXE bulunamadı:', exePath);
    latestWindowsPayload = {
      connected: false,
      desktopMode: true,
      hasFullscreenOrMaximized: false,
      windows: [],
      icons: [],
      timestamp: Date.now()
    };
    broadcastWindows();
    return;
  }

  trackerProc = spawn(
    exePath,
    [
      '--ignore-pid', String(process.pid),
      '--parent-pid', String(process.pid),
      '--interval', '20'
    ],
    {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    }
  );

  let stdoutBuffer = '';

  trackerProc.stdout.setEncoding('utf8');
  trackerProc.stdout.on('data', (chunk) => {
    stdoutBuffer += chunk;
    let newlineIndex;
    while ((newlineIndex = stdoutBuffer.indexOf('\n')) !== -1) {
      const line = stdoutBuffer.slice(0, newlineIndex).trim();
      stdoutBuffer = stdoutBuffer.slice(newlineIndex + 1);
      if (!line) continue;

      try {
        const parsed = JSON.parse(line);
        const prevDesktopMode = latestWindowsPayload.desktopMode;
        const mapped = mapPhysicalFrameToOverlay(parsed);

        latestWindowsPayload = {
          connected: true,
          desktopMode: Boolean(parsed.desktopMode),
          hasFullscreenOrMaximized: Boolean(parsed.hasFullscreenOrMaximized),
          windows: mapped.windows,
          icons: mapped.icons,
          iconDrag: mapped.iconDrag,
          cursor: mapped.cursor,
          taskbar: mapped.taskbar,
          timestamp: Date.now()
        };

        const transitionedToDesktop = !prevDesktopMode && latestWindowsPayload.desktopMode;
        syncOverlayVisibility(transitionedToDesktop);

        // Win+D geçiş animasyonundan sonra overlay'in kesinlikle masaüstü üstünde kalmasını garanti et
        if (transitionedToDesktop && shouldOverlayBeShown()) {
          setTimeout(() => syncOverlayVisibility(true), 220);
        }

        broadcastWindows();
      } catch (err) {
        console.error('[WindowTracker] JSON ayrıştırma hatası:', err.message);
      }
    }
  });

  trackerProc.stderr.setEncoding('utf8');
  trackerProc.stderr.on('data', (msg) => {
    console.error('[WindowTracker stderr]', msg.trim());
  });

  trackerProc.on('exit', (code) => {
    trackerProc = null;
    latestWindowsPayload = {
      connected: false,
      desktopMode: true,
      hasFullscreenOrMaximized: false,
      windows: [],
      icons: [],
      timestamp: Date.now()
    };
    broadcastWindows();
    if (!isQuitting) {
      console.warn(`[WindowTracker] Beklenmedik şekilde kapandı (kod: ${code}), 2 sn sonra yeniden başlatılacak.`);
      setTimeout(() => {
        if (!isQuitting) startWindowTracker();
      }, 2000);
    }
  });
}

function stopWindowTracker() {
  if (trackerProc && !trackerProc.killed) {
    try {
      trackerProc.kill();
    } catch {
      // yoksay
    }
    trackerProc = null;
  }
}

function createOverlayWindow() {
  const metrics = getPrimaryMetrics();
  const { x, y, width, height } = metrics.overlayArea;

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
    focusable: true,
    alwaysOnTop: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  overlayWindow.setAlwaysOnTop(true, 'floating');

  overlayWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  overlayWindow.once('ready-to-show', () => {
    syncOverlayVisibility(true);
    broadcastState();
    broadcastWindows();
    overlayWindow.webContents.send('display:metrics', getPrimaryMetrics());
  });

  // Win+D basıldığında Windows overlay'i küçültmeye çalışırsa anında geri getir
  overlayWindow.on('minimize', () => {
    if (shouldOverlayBeShown()) {
      setTimeout(() => syncOverlayVisibility(true), 60);
    }
  });

  overlayWindow.on('closed', () => {
    overlayWindow = null;
  });
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    {
      label: '❄ 2027 Kış Masaüstü (Faz 5)',
      enabled: false
    },
    { type: 'separator' },
    {
      label: 'Overlay Katmanı Görünür',
      type: 'checkbox',
      checked: appState.visible,
      click: (item) => {
        appState.visible = item.checked;
        syncOverlayVisibility(true);
        broadcastState();
      }
    },
    {
      label: 'Yalnızca Masaüstünde Yağ (Tam Ekranda Gizle)',
      type: 'checkbox',
      checked: appState.desktopOnlyMode,
      click: (item) => {
        appState.desktopOnlyMode = item.checked;
        syncOverlayVisibility(true);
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
      label: 'Pencere ve Simge Üstü Kar Birikmesi',
      type: 'checkbox',
      checked: appState.windowSnowEnabled,
      click: (item) => {
        appState.windowSnowEnabled = item.checked;
        broadcastState();
      }
    },
    {
      label: 'Alt Kar Birikintisi ve Kardan Adamlar',
      type: 'checkbox',
      checked: appState.snowdriftEnabled,
      click: (item) => {
        appState.snowdriftEnabled = item.checked;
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
    {
      label: 'Biriken Karları Temizle',
      click: () => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:action', { type: 'clear-window-snow' });
        }
      }
    },
    {
      label: 'Kardan Adamları Başlangıç Konumuna Al',
      click: () => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:action', { type: 'reset-snowmen' });
        }
      }
    },
    {
      label: 'Sayacı Ortala ve Sıfırla',
      click: () => {
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:action', { type: 'reset-countdown' });
        }
      }
    },
    { type: 'separator' },
    {
      label: 'Pencere ve Simge Çizgilerini Göster (Debug)',
      type: 'checkbox',
      checked: appState.showTrackerPreview,
      click: (item) => {
        appState.showTrackerPreview = item.checked;
        broadcastState();
      }
    },
    {
      label: '🎆 2027 Kutlamasını Test Et (Havai Fişek)',
      click: () => {
        celebrationForceShow = true;
        syncOverlayVisibility(true);
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:action', { type: 'test-celebration' });
        }
      }
    },
    {
      label: '⏱ Son 10 Saniye + 2027 Testi',
      click: () => {
        celebrationForceShow = true;
        syncOverlayVisibility(true);
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:action', { type: 'test-final10' });
        }
      }
    },
    {
      label: '⏹ Kutlamayı Durdur',
      click: () => {
        celebrationForceShow = false;
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:action', { type: 'stop-celebration' });
        }
        syncOverlayVisibility(true);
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
    syncOverlayVisibility(true);
    tray.setContextMenu(buildTrayMenu());
    broadcastState();
  });
}

ipcMain.handle('state:get', () => ({
  state: { ...appState },
  metrics: getPrimaryMetrics()
}));

ipcMain.handle('windows:get', () => latestWindowsPayload);

// Fare kardan adam, kar topu veya alt kar birikintisinin üstündeyken etkileşimi aç; diğer yerlerde tıklama geçir
ipcMain.on('overlay:set-interactive', (_event, interactive) => {
  if (!overlayWindow || overlayWindow.isDestroyed()) return;
  const next = Boolean(interactive) && shouldOverlayBeShown();
  if (next === isOverlayInteractive) return;
  isOverlayInteractive = next;
  if (next) {
    overlayWindow.setIgnoreMouseEvents(false);
  } else {
    overlayWindow.setIgnoreMouseEvents(true, { forward: true });
  }
});

ipcMain.on('celebration:state', (_event, active) => {
  celebrationForceShow = Boolean(active);
  syncOverlayVisibility(true);
});

app.whenReady().then(() => {
  createOverlayWindow();
  createTray();
  startWindowTracker();

  screen.on('display-metrics-changed', () => {
    syncOverlayBounds();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  stopWindowTracker();
});

app.on('window-all-closed', () => {
  isQuitting = true;
  stopWindowTracker();
  app.quit();
});
