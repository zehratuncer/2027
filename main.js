const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { app, BrowserWindow, Tray, Menu, screen, ipcMain, nativeImage, powerMonitor } = require('electron');

// Tek örnek (single-instance) kilidi: overlay birden fazla kez açılmasın
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
}

// Şeffaf pencere uyumluluğu, GPU hızlandırma ve gece yarısı otomatik ses izni
app.commandLine.appendSwitch('enable-transparent-visuals');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// 1 Ocak 2027 00:00:00 (yerel sistem saati)
const TARGET_NEW_YEAR_2027 = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();

let overlayWindow = null;
let menuHostWindow = null;
let tray = null;
let trackerProc = null;
let midnightWatchdog = null;
let isQuitting = false;
let lastAppliedVisibility = null;
let isOverlayInteractive = false;
let isSnowmanMenuOpen = false;
let celebrationForceShow = false;
let realFinal10Dispatched = false;
let realMidnightDispatched = false;
let saveTimer = null;

const DEFAULT_STATE = {
  visible: true,
  paused: false,
  snowIntensity: 'blizzard', // Varsayılan: Tipi ('light' | 'normal' | 'blizzard')
  windowSnowEnabled: true,
  snowdriftEnabled: true,
  snowmanWalkEnabled: true,
  snowballFightEnabled: true,
  desktopOnlyMode: true,
  countdownVisible: true,
  soundEnabled: true,
  showTrackerPreview: false
};

let appState = { ...DEFAULT_STATE };
let savedLayout = {
  countdown: null, // { xFrac, yFrac, scale }
  snowmen: null    // [{ key, xFrac, yFrac, sizeScale, grounded }]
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
  menuOpen: false,
  timestamp: 0
};

function getSettingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadPersistedSettings() {
  try {
    const file = getSettingsPath();
    if (!fs.existsSync(file)) return;
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw && typeof raw === 'object') {
      if (raw.state && typeof raw.state === 'object') {
        appState = {
          ...DEFAULT_STATE,
          snowIntensity: ['light', 'normal', 'blizzard'].includes(raw.state.snowIntensity)
            ? raw.state.snowIntensity
            : DEFAULT_STATE.snowIntensity,
          windowSnowEnabled: typeof raw.state.windowSnowEnabled === 'boolean' ? raw.state.windowSnowEnabled : DEFAULT_STATE.windowSnowEnabled,
          snowdriftEnabled: typeof raw.state.snowdriftEnabled === 'boolean' ? raw.state.snowdriftEnabled : DEFAULT_STATE.snowdriftEnabled,
          snowmanWalkEnabled: typeof raw.state.snowmanWalkEnabled === 'boolean' ? raw.state.snowmanWalkEnabled : DEFAULT_STATE.snowmanWalkEnabled,
          snowballFightEnabled: typeof raw.state.snowballFightEnabled === 'boolean' ? raw.state.snowballFightEnabled : DEFAULT_STATE.snowballFightEnabled,
          desktopOnlyMode: typeof raw.state.desktopOnlyMode === 'boolean' ? raw.state.desktopOnlyMode : DEFAULT_STATE.desktopOnlyMode,
          countdownVisible: typeof raw.state.countdownVisible === 'boolean' ? raw.state.countdownVisible : DEFAULT_STATE.countdownVisible,
          soundEnabled: typeof raw.state.soundEnabled === 'boolean' ? raw.state.soundEnabled : DEFAULT_STATE.soundEnabled
        };
      }
      if (raw.layout && typeof raw.layout === 'object') {
        savedLayout = {
          countdown: raw.layout.countdown || null,
          snowmen: Array.isArray(raw.layout.snowmen) ? raw.layout.snowmen : null
        };
      }
    }
  } catch (err) {
    console.warn('[Settings] Okuma hatası, varsayılanlar kullanılıyor:', err.message);
  }
}

function scheduleSaveSettings() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const file = getSettingsPath();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const data = {
        state: {
          snowIntensity: appState.snowIntensity,
          windowSnowEnabled: appState.windowSnowEnabled,
          snowdriftEnabled: appState.snowdriftEnabled,
          snowmanWalkEnabled: appState.snowmanWalkEnabled,
          snowballFightEnabled: appState.snowballFightEnabled,
          desktopOnlyMode: appState.desktopOnlyMode,
          countdownVisible: appState.countdownVisible,
          soundEnabled: appState.soundEnabled
        },
        layout: savedLayout
      };
      fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf8');
    } catch (err) {
      console.warn('[Settings] Kaydetme hatası:', err.message);
    }
  }, 220);
}

function getLoginItemArgs() {
  // Paketlenmiş (.exe) modda process.execPath uygulamanın kendisidir, argüman gerekmez.
  return app.isPackaged ? [] : [__dirname];
}

function getAutoStartEnabled() {
  try {
    const info = app.getLoginItemSettings({
      path: process.execPath,
      args: getLoginItemArgs()
    });
    return Boolean(info.openAtLogin);
  } catch {
    return false;
  }
}

function setAutoStartEnabled(enabled) {
  try {
    app.setLoginItemSettings({
      openAtLogin: Boolean(enabled),
      openAsHidden: true,
      path: process.execPath,
      args: getLoginItemArgs()
    });
    return true;
  } catch (err) {
    console.error('[AutoStart] Ayarlanamadı:', err.message);
    return false;
  }
}

function getPrimaryMetrics() {
  const display = screen.getPrimaryDisplay();
  const bounds = display.bounds;
  const rawWork = display.workArea;

  // Görev çubuğu otomatik gizli kullanılıyorsa Windows'un görev çubuğunu açabilmesi için en altta 4px boşluk bırak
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
    if (!overlayWindow.isVisible()) {
      overlayWindow.showInactive();
    }
    // Normal modda açık uygulamaların arkasında (masaüstünün hemen üstünde) kal;
    // yalnızca 1 Ocak 2027 gece yarısı kutlamasında en öne çık!
    if (celebrationForceShow) {
      if (!overlayWindow.isAlwaysOnTop()) {
        overlayWindow.setAlwaysOnTop(true, 'floating');
      }
    } else if (overlayWindow.isAlwaysOnTop()) {
      overlayWindow.setAlwaysOnTop(false);
    }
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

// Ana süreç (Node.js) 1 Ocak 2027 gece yarısı bekçisi:
// Pencere gizli veya uyku modundan uyanmış olsa bile 23:59:50 -> 00:00:00 anını %100 kesinlikle tetikler!
function checkMidnightWatchdog() {
  if (isQuitting || !overlayWindow || overlayWindow.isDestroyed()) return;

  const now = Date.now();
  const diffMs = TARGET_NEW_YEAR_2027 - now;

  // 1) 2026-12-31 23:59:49.6 - 23:59:59.9: Son 10 saniye geri sayımını zorla öne getir ve başlat!
  if (!realFinal10Dispatched && diffMs <= 10_400 && diffMs > 0) {
    realFinal10Dispatched = true;
    appState.visible = true;
    celebrationForceShow = true;
    syncOverlayVisibility(true);
    broadcastState();
    overlayWindow.webContents.send('app:action', { type: 'real-final10' });
    return;
  }

  // 2) 2027-01-01 00:00:00 (ve ilk 30 dakika içinde uyku modundan uyanılsa dahi): Havai fişek + 2027 şovu!
  if (!realMidnightDispatched && diffMs <= 0 && diffMs > -30 * 60 * 1000) {
    realMidnightDispatched = true;
    realFinal10Dispatched = true;
    appState.visible = true;
    celebrationForceShow = true;
    syncOverlayVisibility(true);
    broadcastState();
    overlayWindow.webContents.send('app:action', { type: 'real-midnight' });
  }
}

function startMidnightWatchdog() {
  if (midnightWatchdog) clearInterval(midnightWatchdog);
  midnightWatchdog = setInterval(checkMidnightWatchdog, 200);
  checkMidnightWatchdog();
}

function mapPhysicalFrameToOverlay(rawFrame) {
  const metrics = getPrimaryMetrics();
  const physWork = rawFrame.workArea;
  if (!physWork || physWork.w <= 0 || physWork.h <= 0) {
    return { windows: [], icons: [], iconDrag: null, cursor: null, taskbar: null };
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
        down: Boolean(rawFrame.cursor.down),
        rightDown: Boolean(rawFrame.cursor.rightDown),
        overDesktop: rawFrame.cursor.overDesktop !== false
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

function getOverlayHwndDecimal() {
  if (!overlayWindow || overlayWindow.isDestroyed()) return '0';
  try {
    const buf = overlayWindow.getNativeWindowHandle();
    if (buf.length >= 8) {
      return buf.readBigUInt64LE(0).toString();
    }
    if (buf.length >= 4) {
      return String(buf.readUInt32LE(0));
    }
  } catch {
    // yoksay
  }
  return '0';
}

function resolveWindowTrackerPath() {
  const candidates = app.isPackaged
    ? [
        path.join(process.resourcesPath, 'tracker', 'WindowTracker.exe')
      ]
    : [
        path.join(__dirname, 'tracker', 'bin', 'Release', 'net10.0-windows', 'WindowTracker.exe'),
        path.join(__dirname, 'tracker', 'publish', 'win-x64', 'WindowTracker.exe')
      ];
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}

function startWindowTracker() {
  if (trackerProc && !trackerProc.killed) return;

  const exePath = resolveWindowTrackerPath();
  if (!fs.existsSync(exePath)) {
    console.error('[WindowTracker] Derlenmiş EXE bulunamadı:', exePath);
    latestWindowsPayload = {
      connected: false,
      desktopMode: true,
      hasFullscreenOrMaximized: false,
      windows: [],
      icons: [],
      iconDrag: null,
      cursor: null,
      taskbar: null,
      timestamp: Date.now()
    };
    broadcastWindows();
    return;
  }

  const trackerArgs = [
    '--ignore-pid', String(process.pid),
    '--parent-pid', String(process.pid),
    '--interval', '16'
  ];
  const hwndStr = getOverlayHwndDecimal();
  if (hwndStr !== '0') {
    trackerArgs.push('--overlay-hwnd', hwndStr);
  }

  trackerProc = spawn(
    exePath,
    trackerArgs,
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
          menuOpen: isSnowmanMenuOpen,
          timestamp: Date.now()
        };

        const transitionedToDesktop = !prevDesktopMode && latestWindowsPayload.desktopMode;
        syncOverlayVisibility(transitionedToDesktop);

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
      iconDrag: null,
      cursor: null,
      taskbar: null,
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

function getMenuHostWindow() {
  if (menuHostWindow && !menuHostWindow.isDestroyed()) {
    return menuHostWindow;
  }
  // Sağ tık menüsünü barındıran görünmez, ekran dışı yardımcı pencere:
  // Böylece sağ tık menüsü açıldığında bile ana şeffaf overlay penceresi ASLA odaklanmaz!
  menuHostWindow = new BrowserWindow({
    x: -10000,
    y: -10000,
    width: 1,
    height: 1,
    show: false,
    frame: false,
    skipTaskbar: true,
    focusable: true,
    transparent: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false
  });
  menuHostWindow.on('closed', () => {
    menuHostWindow = null;
  });
  return menuHostWindow;
}

function createOverlayWindow() {
  const metrics = getPrimaryMetrics();
  const { x, y, width, height } = metrics.overlayArea;

  overlayWindow = new BrowserWindow({
    x,
    y,
    width,
    height,
    title: '',
    transparent: true,
    backgroundColor: '#00000000',
    frame: false,
    thickFrame: false,
    autoHideMenuBar: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    alwaysOnTop: false,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  overlayWindow.setMenu(null);
  overlayWindow.setIgnoreMouseEvents(true, { forward: true });

  overlayWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  overlayWindow.once('ready-to-show', () => {
    syncOverlayVisibility(true);
    broadcastState();
    broadcastWindows();
    overlayWindow.webContents.send('display:metrics', getPrimaryMetrics());
    startMidnightWatchdog();
  });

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
      label: '❄ 2027 Kış Masaüstü v1.0',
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
        scheduleSaveSettings();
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
            scheduleSaveSettings();
          }
        },
        {
          label: 'Normal',
          type: 'radio',
          checked: appState.snowIntensity === 'normal',
          click: () => {
            appState.snowIntensity = 'normal';
            broadcastState();
            scheduleSaveSettings();
          }
        },
        {
          label: 'Tipi',
          type: 'radio',
          checked: appState.snowIntensity === 'blizzard',
          click: () => {
            appState.snowIntensity = 'blizzard';
            broadcastState();
            scheduleSaveSettings();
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
        scheduleSaveSettings();
      }
    },
    {
      label: 'Alt Kar Birikintisi ve Kardan Adamlar',
      type: 'checkbox',
      checked: appState.snowdriftEnabled,
      click: (item) => {
        appState.snowdriftEnabled = item.checked;
        broadcastState();
        scheduleSaveSettings();
      }
    },
    {
      label: 'Kardan Adam Gezinmesi (Paytak Yürüme)',
      type: 'checkbox',
      checked: appState.snowmanWalkEnabled,
      click: (item) => {
        appState.snowmanWalkEnabled = item.checked;
        broadcastState();
        scheduleSaveSettings();
      }
    },
    {
      label: 'Kardan Adam Kartopu Savaşı',
      type: 'checkbox',
      checked: appState.snowballFightEnabled,
      click: (item) => {
        appState.snowballFightEnabled = item.checked;
        broadcastState();
        scheduleSaveSettings();
      }
    },
    {
      label: '2027 Geri Sayım Sayacı',
      type: 'checkbox',
      checked: appState.countdownVisible,
      click: (item) => {
        appState.countdownVisible = item.checked;
        broadcastState();
        scheduleSaveSettings();
      }
    },
    {
      label: 'Havai Fişek Sesleri',
      type: 'checkbox',
      checked: appState.soundEnabled,
      click: (item) => {
        appState.soundEnabled = item.checked;
        broadcastState();
        scheduleSaveSettings();
      }
    },
    { type: 'separator' },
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
        savedLayout.snowmen = null;
        scheduleSaveSettings();
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:action', { type: 'reset-snowmen' });
        }
      }
    },
    {
      label: 'Sayacı Ortala ve Sıfırla',
      click: () => {
        savedLayout.countdown = null;
        scheduleSaveSettings();
        if (overlayWindow && !overlayWindow.isDestroyed()) {
          overlayWindow.webContents.send('app:action', { type: 'reset-countdown' });
        }
      }
    },
    { type: 'separator' },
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
      label: 'Windows Açılışında Otomatik Başlat',
      type: 'checkbox',
      checked: getAutoStartEnabled(),
      click: (item) => {
        setAutoStartEnabled(item.checked);
        tray.setContextMenu(buildTrayMenu());
      }
    },
    {
      label: 'Pencere ve Simge Çizgilerini Göster (Debug)',
      type: 'checkbox',
      checked: appState.showTrackerPreview,
      click: (item) => {
        appState.showTrackerPreview = item.checked;
        broadcastState();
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
  layout: savedLayout,
  metrics: getPrimaryMetrics()
}));

ipcMain.handle('windows:get', () => latestWindowsPayload);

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

ipcMain.on('layout:save', (_event, patch) => {
  if (!patch || typeof patch !== 'object') return;
  if (patch.countdown) {
    savedLayout.countdown = patch.countdown;
  }
  if (Array.isArray(patch.snowmen)) {
    savedLayout.snowmen = patch.snowmen;
  }
  scheduleSaveSettings();
});

// Kardan adam sağ tık menüsü (yerel Windows menüsü — odak/başlık sorunu üretmez!)
ipcMain.on('snowman:context-menu', (_event, info) => {
  if (!overlayWindow || overlayWindow.isDestroyed() || !info || !info.id) return;

  const keyLabels = {
    classic: 'Klasik Silindir Şapkalı',
    beanie: 'Bordo Bereli',
    small: 'Kulaklıklı Mini',
    santa: 'Noel Şapkalı',
    cool: 'Güneş Gözlüklü'
  };

  const sendSnowmanAction = (cmd, payload = {}) => {
    if (overlayWindow && !overlayWindow.isDestroyed()) {
      overlayWindow.webContents.send('app:action', {
        type: 'snowman-cmd',
        id: info.id,
        cmd,
        ...payload
      });
    }
  };

  const menu = Menu.buildFromTemplate([
    {
      label: `⛄ Kardan Adam (${keyLabels[info.key] || 'Özel'})`,
      enabled: false
    },
    { type: 'separator' },
    {
      label: '🎭 Görünümünü Değiştir',
      submenu: [
        {
          label: '🎩 Klasik Silindir Şapkalı',
          type: 'radio',
          checked: info.key === 'classic',
          click: () => sendSnowmanAction('set-style', { key: 'classic' })
        },
        {
          label: '🧶 Bordo Bereli (El Sallayan)',
          type: 'radio',
          checked: info.key === 'beanie',
          click: () => sendSnowmanAction('set-style', { key: 'beanie' })
        },
        {
          label: '🎧 Kulaklıklı Mini Kardan Adam',
          type: 'radio',
          checked: info.key === 'small',
          click: () => sendSnowmanAction('set-style', { key: 'small' })
        },
        {
          label: '🎅 Noel Şapkalı (Yılbaşı)',
          type: 'radio',
          checked: info.key === 'santa',
          click: () => sendSnowmanAction('set-style', { key: 'santa' })
        },
        {
          label: '🕶️ Havalı Güneş Gözlüklü',
          type: 'radio',
          checked: info.key === 'cool',
          click: () => sendSnowmanAction('set-style', { key: 'cool' })
        },
        { type: 'separator' },
        {
          label: '🎲 Rastgele Değiştir',
          click: () => sendSnowmanAction('random-style')
        }
      ]
    },
    {
      label: '✨ Animasyonlar',
      submenu: [
        {
          label: '😄 Mutlu Zıplama!',
          click: () => sendSnowmanAction('hop')
        },
        {
          label: '🚶 Şimdi Paytak Yürü!',
          click: () => sendSnowmanAction('walk-now')
        },
        {
          label: '👋 Arkadaşıyla Selamlaş!',
          click: () => sendSnowmanAction('greet-nearest')
        },
        {
          label: '🎩 Şapka Kaldır / Selam Ver!',
          click: () => sendSnowmanAction('hat-tip')
        },
        {
          label: '💨 Rüzgârda Şapka Uçuşsun!',
          click: () => sendSnowmanAction('hat-wind')
        },
        {
          label: '🎯 Kartopu Savaşı Başlat!',
          click: () => sendSnowmanAction('start-fight')
        },
        {
          label: '🚶 Bu Kardan Adam Gezinebilsin',
          type: 'checkbox',
          checked: info.canWalk !== false,
          click: () => sendSnowmanAction('toggle-walk')
        },
        {
          label: '💃 Kar Dansı',
          type: 'checkbox',
          checked: Boolean(info.dancing),
          click: () => sendSnowmanAction('toggle-dance')
        },
        {
          label: '❄️ Üşüme Titremesi',
          click: () => sendSnowmanAction('shiver')
        },
        {
          label: '🎯 Etrafa Kar Püskürt!',
          click: () => sendSnowmanAction('snow-fountain')
        }
      ]
    },
    {
      label: '📏 Boyut',
      submenu: [
        {
          label: '➕ Büyüt (+15%)',
          click: () => sendSnowmanAction('resize', { factor: 1.15 })
        },
        {
          label: '➖ Küçült (-15%)',
          click: () => sendSnowmanAction('resize', { factor: 0.87 })
        },
        {
          label: '↺ Normal Boyut',
          click: () => sendSnowmanAction('resize', { absolute: info.key === 'small' ? 0.72 : 1.0 })
        }
      ]
    },
    { type: 'separator' },
    {
      label: '🗑️ Bu Kardan Adamı Sil',
      click: () => sendSnowmanAction('delete')
    }
  ]);

  isSnowmanMenuOpen = true;
  latestWindowsPayload = { ...latestWindowsPayload, menuOpen: true };
  broadcastWindows();

  const hostWin = getMenuHostWindow();
  menu.popup({
    window: hostWin || overlayWindow,
    callback: () => {
      // Menü kapandıktan kısa süre sonra sürükleme kilidini aç (menü tıklaması altındaki öğeyi yakalamasın)
      setTimeout(() => {
        isSnowmanMenuOpen = false;
        latestWindowsPayload = { ...latestWindowsPayload, menuOpen: false };
        broadcastWindows();
      }, 90);
    }
  });
});

app.whenReady().then(() => {
  loadPersistedSettings();
  createOverlayWindow();
  createTray();
  startWindowTracker();

  screen.on('display-metrics-changed', () => {
    syncOverlayBounds();
  });

  // Bilgisayar uyku modundan uyandığında saat bekçisini ve pencere takipçisini anında tazele
  powerMonitor.on('resume', () => {
    syncOverlayBounds();
    startWindowTracker();
    checkMidnightWatchdog();
  });
});

app.on('before-quit', () => {
  isQuitting = true;
  if (midnightWatchdog) clearInterval(midnightWatchdog);
  stopWindowTracker();
  if (menuHostWindow && !menuHostWindow.isDestroyed()) {
    menuHostWindow.destroy();
    menuHostWindow = null;
  }
});

app.on('window-all-closed', () => {
  isQuitting = true;
  if (midnightWatchdog) clearInterval(midnightWatchdog);
  stopWindowTracker();
  app.quit();
});
