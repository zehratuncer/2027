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
    snowmanWalkEnabled: true,
    snowballFightEnabled: true,
    desktopOnlyMode: true,
    showTrackerPreview: false
  };

  let trackerData = {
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

  let viewport = { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 };
  let toastTimer = null;
  let lastInteractive = false;
  let prevTrackerLeftDown = false;
  let prevTrackerRightDown = false;
  let lastSnowmanTap = { id: null, time: 0 };

  let frames = 0;
  let lastFpsTick = performance.now();
  let lastFrameTime = performance.now();

  const snowdriftAndMen = new window.SnowdriftAndMen({
    width: viewport.width,
    height: viewport.height,
    onSnowmanCreated: () => {
      showToast('⛄ Yeni bir kardan adam oluşturuldu! İstediğiniz yere sürükleyebilirsiniz.');
    },
    onLayoutChange: (smLayout) => {
      if (window.winterAPI && window.winterAPI.saveLayout) {
        window.winterAPI.saveLayout({ snowmen: smLayout });
      }
    }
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

  function setInteractiveState(interactive, cursor = 'default') {
    const next = Boolean(interactive) && isOverlayActive();
    if (next !== lastInteractive) {
      lastInteractive = next;
      if (window.winterAPI && window.winterAPI.setInteractive) {
        window.winterAPI.setInteractive(next);
      }
    }
    document.body.classList.toggle('cursor-grab', next && cursor === 'grab');
    document.body.classList.toggle('cursor-grabbing', next && cursor === 'grabbing');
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
    }, 3400);
  }

  function applyState() {
    const active = isOverlayActive();
    snowEngine.setConfig({
      intensity: state.snowIntensity,
      paused: state.paused || !active,
      windowSnowEnabled: state.windowSnowEnabled
    });
    snowdriftAndMen.setEnabled(state.snowdriftEnabled);
    snowdriftAndMen.setWalkEnabled(state.snowmanWalkEnabled);
    snowdriftAndMen.setSnowballFightEnabled(state.snowballFightEnabled);

    if (!active || !state.snowdriftEnabled) {
      setInteractiveState(false, 'default');
    }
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

  function isAnyOverlayDragging() {
    return snowdriftAndMen.isDragging();
  }

  function isPointInTaskbar(px, py) {
    // Ekranın en alt 12px şeridi gizli görev çubuğunu çağırmak için her zaman tıklama geçirir
    if (py >= viewport.height - 12) return true;
    const tb = trackerData.taskbar;
    if (!tb) return false;
    return px >= tb.x && px <= tb.x + tb.w && py >= tb.y - 4 && py <= tb.y + tb.h;
  }

  function syncCursorHoverFromTracker(cursor) {
    if (!cursor || !isOverlayActive()) {
      prevTrackerLeftDown = false;
      prevTrackerRightDown = false;
      if (!isAnyOverlayDragging()) {
        setInteractiveState(false, 'default');
      }
      return;
    }

    const now = performance.now();
    const leftPressed = cursor.down && !prevTrackerLeftDown;
    const leftReleased = !cursor.down && prevTrackerLeftDown;
    const rightPressed = Boolean(cursor.rightDown) && !prevTrackerRightDown;
    prevTrackerLeftDown = Boolean(cursor.down);
    prevTrackerRightDown = Boolean(cursor.rightDown);

    // Sağ tık menüsü açıkken menüye yapılan tıklamaları sürükleme olarak yakalama
    if (trackerData.menuOpen) {
      return;
    }

    // Fare açık bir uygulamanın (Dosya Gezgini, tarayıcı, Başlat menüsü vb.) üzerindeyse arkadaki kardan adamları etkileme!
    if (!isAnyOverlayDragging() && cursor.overDesktop === false) {
      setInteractiveState(false, 'default');
      return;
    }

    // Fare gizli görev çubuğu tetikleme şeridindeyse veya görev çubuğu açıldıysa overlay'i hemen pasif yap
    if (!isAnyOverlayDragging() && isPointInTaskbar(cursor.x, cursor.y)) {
      setInteractiveState(false, 'default');
      return;
    }

    // 1) Sağ tık -> Kardan adam menüsü (focusable=false iken de %100 çalışır!)
    if (rightPressed && state.snowdriftEnabled && !isAnyOverlayDragging()) {
      const sm = snowdriftAndMen.getSnowmanAt(cursor.x, cursor.y);
      if (sm && window.winterAPI && window.winterAPI.openSnowmanMenu) {
        window.winterAPI.openSnowmanMenu({
          id: sm.id,
          key: sm.key,
          sizeScale: sm.sizeScale,
          dancing: sm.dancing,
          canWalk: sm.canWalk
        });
        return;
      }
    }

    // 2) Sol tık basma başlangıcı (focusable=false iken Win32 60Hz imleç akışıyla anında yakala!)
    if (leftPressed && !isAnyOverlayDragging() && state.snowdriftEnabled) {
      const tappedSm = snowdriftAndMen.getSnowmanAt(cursor.x, cursor.y);
      if (tappedSm) {
        // Çift tıklama algılama (< 340ms aynı kardan adama) -> mutlu zıplama!
        if (lastSnowmanTap.id === tappedSm.id && now - lastSnowmanTap.time < 340) {
          lastSnowmanTap = { id: null, time: 0 };
          snowdriftAndMen.triggerSnowmanHop(tappedSm.id);
          setInteractiveState(true, 'grab');
          return;
        }
        lastSnowmanTap = { id: tappedSm.id, time: now };
      } else {
        lastSnowmanTap = { id: null, time: 0 };
      }

      const grabbed = snowdriftAndMen.handlePointerDown(
        cursor.x,
        cursor.y,
        now,
        trackerData.windows || []
      );
      if (grabbed) {
        setInteractiveState(true, 'grabbing');
        return;
      }
    }

    // 3) Aktif kardan adam / kartopu sürükleme devam ediyorsa
    if (snowdriftAndMen.isDragging()) {
      if (leftReleased || !cursor.down) {
        const res = snowdriftAndMen.handlePointerUp(cursor.x, cursor.y, trackerData.windows || []);
        setInteractiveState(res.interactive, res.cursor);
      } else {
        snowdriftAndMen.handlePointerMove(cursor.x, cursor.y, now, trackerData.windows || []);
        setInteractiveState(true, 'grabbing');
      }
      return;
    }

    // Kullanıcı masaüstünde başka bir öğeyi (simge/pencere) sürüklüyorsa araya girme
    if (cursor.down) {
      setInteractiveState(false, 'default');
      return;
    }

    // 4) Hover kontrolü: kardan adam, kartopu veya kar birikintisi
    if (state.snowdriftEnabled) {
      const res = snowdriftAndMen.handlePointerMove(
        cursor.x,
        cursor.y,
        now,
        trackerData.windows || []
      );
      setInteractiveState(res.interactive, res.cursor);
    } else {
      setInteractiveState(false, 'default');
    }
  }

  function setupPointerInteractions() {
    window.addEventListener('contextmenu', (e) => {
      e.preventDefault();
    });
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
    snowdriftAndMen.update(dt, trackerData.windows || []);

    ctx.clearRect(0, 0, viewport.width, viewport.height);

    // Katmanlı kış sahnesi çizim sırası:
    // 1. Uzak arka kar taneleri
    // 2. Masaüstü simge karı
    // 3. Alt canlı kar birikintisi, sürüklenebilir 3B kardan adamlar ve kartopları
    // 4. Açık pencere üstü kar
    // 5. Orta & ön bokeh kar taneleri + Debug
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
    setupPointerInteractions();

    if (window.winterAPI) {
      const [initial, initialWindows] = await Promise.all([
        window.winterAPI.getInitialState(),
        window.winterAPI.getTrackedWindows()
      ]);

      state = { ...state, ...initial.state };
      if (initial.layout && initial.layout.snowmen) {
        snowdriftAndMen.applySavedSnowmen(initial.layout.snowmen);
      }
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
        syncCursorHoverFromTracker(trackerData.cursor);
        const effectiveIconDrag = (isAnyOverlayDragging() || lastInteractive) ? null : trackerData.iconDrag;
        snowEngine.updateSceneTargets(trackerData.windows, trackerData.icons, effectiveIconDrag, performance.now());
        applyState();
      });

      window.winterAPI.onAction((action) => {
        if (!action) return;
        if (action.type === 'clear-window-snow') {
          snowEngine.clearAccumulatedSnow(true);
          snowdriftAndMen.resetExtraSnow();
          showToast('❄ Biriken karlar temizlendi!');
        } else if (action.type === 'reset-snowmen') {
          snowdriftAndMen.resetSnowmen();
          showToast('⛄ Kardan adamlar başlangıç konumuna alındı!');
        } else if (action.type === 'snowman-cmd') {
          const result = snowdriftAndMen.executeSnowmanCommand(action.id, action.cmd, action);
          if (result === 'deleted') {
            showToast('🗑️ Kardan adam kar tanelerine dönüştü!');
          } else if (result === 'styled') {
            showToast('🎭 Kardan adamın görünümü değiştirildi!');
          } else if (result === 'dance-on') {
            showToast('💃 Kar dansı başladı!');
          } else if (result === 'walk-now') {
            showToast('🚶 Kardan adam paytak paytak yürüyüşe çıktı!');
          } else if (result === 'greet-now') {
            showToast('👋 Kardan adamlar selamlaşıyor!');
          } else if (result === 'walk-to-greet') {
            showToast('🚶 Kardan adam arkadaşına selam vermeye gidiyor!');
          } else if (result === 'fight-started') {
            showToast('🎯 Mini kartopu savaşı başladı!');
          } else if (result === 'fight-need-two') {
            showToast('⛄ Kartopu savaşı için en az 2 kardan adam gerekiyor!');
          } else if (result === 'hat-tip') {
            showToast('🎩 Kardan adam şapkasını kaldırıp selam verdi!');
          } else if (result === 'hat-wind') {
            showToast('💨 Rüzgâr şapkayı havalandırdı!');
          } else if (result === 'walk-off') {
            showToast('🛑 Bu kardan adam yerinde sabit kalacak.');
          } else if (result === 'walk-on') {
            showToast('🚶 Bu kardan adam artık gezinebilir.');
          }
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
