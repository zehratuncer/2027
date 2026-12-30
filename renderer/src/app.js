(() => {
  const canvas = document.getElementById('overlay-canvas');
  const ctx = canvas.getContext('2d');

  const debugHud = document.getElementById('debug-hud');
  const statTracker = document.getElementById('stat-tracker');
  const statWinCount = document.getElementById('stat-win-count');
  const statSnow = document.getElementById('stat-snow');
  const statFps = document.getElementById('stat-fps');
  const toastEl = document.getElementById('toast-banner');

  let state = {
    visible: true,
    paused: false,
    snowIntensity: 'blizzard',
    windowSnowEnabled: true,
    snowdriftEnabled: true,
    desktopOnlyMode: true,
    countdownVisible: true,
    soundEnabled: true,
    showTrackerPreview: false
  };

  let trackerData = {
    connected: false,
    desktopMode: true,
    hasFullscreenOrMaximized: false,
    windows: [],
    icons: [],
    iconDrag: null,
    timestamp: 0
  };

  let viewport = { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 };
  let toastTimer = null;

  let frames = 0;
  let lastFpsTick = performance.now();
  let lastFrameTime = performance.now();

  const snowdriftAndMen = new window.SnowdriftAndMen({
    width: viewport.width,
    height: viewport.height
  });

  const snowEngine = new window.SnowEngine({
    width: viewport.width,
    height: viewport.height,
    getBottomSurfaceY: (x) => (
      state.snowdriftEnabled ? snowdriftAndMen.getForegroundSurfaceY(x) : viewport.height
    ),
    onBottomLanding: (x, radius) => {
      snowdriftAndMen.addSnow(x, radius);
    }
  });

  function isOverlayActive() {
    if (!state.visible) return false;
    if (state.desktopOnlyMode && trackerData.connected && !trackerData.desktopMode) {
      return false;
    }
    return true;
  }

  function resizeCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const width = window.innerWidth;
    const height = window.innerHeight;
    viewport = { width, height, dpr };

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    snowEngine.resize(width, height);
    snowdriftAndMen.resize(width, height);
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.add('hidden');
    }, 3200);
  }

  function applyState() {
    snowEngine.setConfig({
      intensity: state.snowIntensity,
      paused: state.paused || !isOverlayActive(),
      windowSnowEnabled: state.windowSnowEnabled
    });
    snowdriftAndMen.setEnabled(state.snowdriftEnabled);
    updateDebugHud();
  }

  function updateDebugHud() {
    debugHud.classList.toggle('hidden', !state.showTrackerPreview);
    if (!state.showTrackerPreview) return;

    if (trackerData.connected) {
      statTracker.textContent = trackerData.desktopMode ? 'MASAÜSTÜ (AKTİF)' : 'TAM EKRAN (GİZLİ)';
      statTracker.className = trackerData.desktopMode ? 'ok' : 'warn';
    } else {
      statTracker.textContent = 'BEKLENİYOR';
      statTracker.className = 'warn';
    }

    const totalWindows = trackerData.windows.length;
    const totalIcons = (trackerData.icons || []).length;
    statWinCount.textContent = `${totalWindows} pencere • ${totalIcons} simge`;

    const s = snowEngine.getStats();
    statSnow.textContent = `${s.flakeCount} tane • ${s.wind}px/s`;
  }

  function drawTrackerDebugOverlay() {
    if (!state.showTrackerPreview) return;
    ctx.save();

    for (const icon of (trackerData.icons || [])) {
      ctx.strokeStyle = 'rgba(110, 231, 183, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(icon.x, icon.y);
      ctx.lineTo(icon.x + icon.w, icon.y);
      ctx.stroke();
    }

    for (const win of (trackerData.windows || [])) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.lineWidth = 1;
      ctx.strokeRect(win.x + 0.5, win.y + 0.5, win.w - 1, win.h - 1);

      for (const seg of win.segments) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(seg.x1, win.y);
        ctx.lineTo(seg.x2, win.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  function render(now) {
    const dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;

    if (!isOverlayActive()) {
      ctx.clearRect(0, 0, viewport.width, viewport.height);
      requestAnimationFrame(render);
      return;
    }

    snowEngine.update(dt);
    if (!state.paused) {
      snowdriftAndMen.update(dt);
    }

    ctx.clearRect(0, 0, viewport.width, viewport.height);

    // Çizim sırası:
    // 1. Uzak arka kar taneleri
    // 2. Masaüstü simge karı
    // 3. Alt kar birikintileri & gerçekçi kardan adamlar (ön kar taneleri onların da önünden geçsin!)
    // 4. Açık pencere üstü kar
    // 5. Orta & ön bokeh kar taneleri
    // 6. Debug (açıksa)
    snowEngine.drawBackgroundSnow(ctx);
    snowEngine.drawDesktopIconSnowCaps(ctx);
    snowdriftAndMen.draw(ctx);
    snowEngine.drawWindowSnowCaps(ctx);
    snowEngine.drawMidgroundSnow(ctx);
    snowEngine.drawForegroundSnow(ctx);
    drawTrackerDebugOverlay();

    frames += 1;
    if (now - lastFpsTick >= 1000) {
      statFps.textContent = String(frames);
      if (state.showTrackerPreview) updateDebugHud();
      frames = 0;
      lastFpsTick = now;
    }

    requestAnimationFrame(render);
  }

  async function init() {
    resizeCanvas();
    window.addEventListener('resize', resizeCanvas);

    if (window.winterAPI) {
      const [initial, initialWindows] = await Promise.all([
        window.winterAPI.getInitialState(),
        window.winterAPI.getTrackedWindows()
      ]);

      state = { ...state, ...initial.state };
      trackerData = initialWindows || trackerData;
      snowEngine.updateSceneTargets(trackerData.windows, trackerData.icons, trackerData.iconDrag, performance.now());
      applyState();

      window.winterAPI.onStateChange((nextState) => {
        state = { ...state, ...nextState };
        applyState();
      });

      window.winterAPI.onMetricsChange(() => {
        resizeCanvas();
      });

      window.winterAPI.onWindowsUpdate((payload) => {
        trackerData = payload;
        snowEngine.updateSceneTargets(trackerData.windows, trackerData.icons, trackerData.iconDrag, performance.now());
        applyState();
      });

      window.winterAPI.onAction((action) => {
        if (!action) return;
        if (action.type === 'clear-window-snow') {
          snowEngine.clearAccumulatedSnow(true);
          snowdriftAndMen.resetExtraSnow();
          showToast('❄ Biriken karlar temizlendi!');
        } else if (action.type === 'test-celebration') {
          showToast('🎆 Havai fişek ve 2027 kutlama şovu Faz 5’te aktif edilecek!');
        }
      });
    } else {
      applyState();
    }

    lastFrameTime = performance.now();
    requestAnimationFrame(render);
  }

  init();
})();
