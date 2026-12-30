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
    snowIntensity: 'normal',
    windowSnowEnabled: true,
    countdownVisible: true,
    soundEnabled: true,
    showTrackerPreview: false
  };

  let trackerData = {
    connected: false,
    windows: [],
    timestamp: 0
  };

  let viewport = { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 };
  let toastTimer = null;

  let frames = 0;
  let lastFpsTick = performance.now();
  let lastFrameTime = performance.now();

  const snowEngine = new window.SnowEngine({
    width: viewport.width,
    height: viewport.height
  });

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
      paused: state.paused,
      windowSnowEnabled: state.windowSnowEnabled
    });
    updateDebugHud();
  }

  function updateDebugHud() {
    debugHud.classList.toggle('hidden', !state.showTrackerPreview);
    if (!state.showTrackerPreview) return;

    if (trackerData.connected) {
      statTracker.textContent = 'BAĞLI (30 Hz)';
      statTracker.className = 'ok';
    } else {
      statTracker.textContent = 'BEKLENİYOR';
      statTracker.className = 'warn';
    }

    const totalWindows = trackerData.windows.length;
    const totalSegments = trackerData.windows.reduce((sum, w) => sum + w.segments.length, 0);
    statWinCount.textContent = `${totalWindows} / ${totalSegments}`;

    const s = snowEngine.getStats();
    statSnow.textContent = `${s.flakeCount} tane • ${s.wind}px/s`;
  }

  function drawTrackerDebugOverlay() {
    if (!state.showTrackerPreview || !trackerData.windows.length) return;
    ctx.save();
    for (const win of trackerData.windows) {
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

    snowEngine.update(dt);

    ctx.clearRect(0, 0, viewport.width, viewport.height);

    // Katmanlı çizim sırası: arka kar -> pencere üstü kar -> orta kar -> ön bokeh kar -> debug
    snowEngine.drawBackgroundSnow(ctx);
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
      snowEngine.updateWindows(trackerData.windows, performance.now());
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
        snowEngine.updateWindows(trackerData.windows, performance.now());
        if (state.showTrackerPreview) updateDebugHud();
      });

      window.winterAPI.onAction((action) => {
        if (!action) return;
        if (action.type === 'clear-window-snow') {
          snowEngine.clearWindowSnow(true);
          showToast('❄ Pencere üzerindeki karlar temizlendi!');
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
