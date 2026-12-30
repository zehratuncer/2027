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
    cursor: null,
    timestamp: 0
  };

  let viewport = { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 };
  let toastTimer = null;
  let lastInteractive = false;
  let lastNativeMouseMove = 0;

  let frames = 0;
  let lastFpsTick = performance.now();
  let lastFrameTime = performance.now();

  const fireworkAudio = new window.FireworkAudio();

  const fireworks = new window.FireworksEngine({
    width: viewport.width,
    height: viewport.height,
    audio: fireworkAudio
  });

  const countdown = new window.CountdownController({
    width: viewport.width,
    height: viewport.height,
    audio: fireworkAudio,
    onLayoutChange: (cdLayout) => {
      if (window.winterAPI && window.winterAPI.saveLayout) {
        window.winterAPI.saveLayout({ countdown: cdLayout });
      }
    },
    onMidnightReached: () => {
      fireworks.start();
      snowdriftAndMen.setPartyDanceMode(true);
      if (window.winterAPI && window.winterAPI.notifyCelebrationState) {
        window.winterAPI.notifyCelebrationState(true);
      }
    },
    onCelebrationEnded: () => {
      fireworks.stop();
      snowdriftAndMen.setPartyDanceMode(false);
      if (window.winterAPI && window.winterAPI.notifyCelebrationState) {
        window.winterAPI.notifyCelebrationState(false);
      }
    }
  });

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

  function isCelebrationOverrideActive() {
    return countdown.isCelebrating() || countdown.isInFinal10() || fireworks.isRunning();
  }

  function isOverlayActive() {
    if (!state.visible) return false;
    if (isCelebrationOverrideActive()) return true;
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
    document.body.classList.toggle('cursor-nwse', next && cursor === 'nwse');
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
    fireworks.resize(width, height);
    countdown.resizeViewport(width, height);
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
    countdown.setVisible(state.countdownVisible && active);
    fireworkAudio.setEnabled(state.soundEnabled);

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
    return countdown.isInteracting() || snowdriftAndMen.isDragging();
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
      if (!isAnyOverlayDragging()) {
        setInteractiveState(false, 'default');
      }
      return;
    }

    // Fare gizli görev çubuğu tetikleme şeridindeyse veya görev çubuğu açıldıysa overlay'i hemen pasif yap
    if (!isAnyOverlayDragging() && isPointInTaskbar(cursor.x, cursor.y)) {
      setInteractiveState(false, 'default');
      return;
    }

    // 1) Aktif sayaç taşıma/boyutlandırma devam ediyorsa
    if (countdown.isInteracting()) {
      if (!cursor.down) {
        const res = countdown.handlePointerUp(cursor.x, cursor.y);
        setInteractiveState(res.interactive, res.cursor);
      } else {
        if (performance.now() - lastNativeMouseMove > 40) {
          const res = countdown.handlePointerMove(cursor.x, cursor.y);
          setInteractiveState(res.interactive, res.cursor);
        } else {
          setInteractiveState(true, countdown.interaction.kind === 'resize' ? 'nwse' : 'grabbing');
        }
      }
      return;
    }

    // 2) Aktif kardan adam / kartopu sürükleme devam ediyorsa
    if (snowdriftAndMen.isDragging()) {
      if (!cursor.down) {
        const res = snowdriftAndMen.handlePointerUp(cursor.x, cursor.y, trackerData.windows || []);
        setInteractiveState(res.interactive, res.cursor);
      } else {
        if (performance.now() - lastNativeMouseMove > 40) {
          snowdriftAndMen.handlePointerMove(cursor.x, cursor.y, performance.now(), trackerData.windows || []);
        }
        setInteractiveState(true, 'grabbing');
      }
      return;
    }

    if (cursor.down) {
      setInteractiveState(false, 'default');
      return;
    }

    // 3) Önce geri sayım sayacı üstünde mi kontrol et
    const cdRes = countdown.handlePointerMove(cursor.x, cursor.y);
    if (cdRes.interactive) {
      setInteractiveState(true, cdRes.cursor);
      return;
    }

    // 4) Değilse kardan adam / kartopu / kar birikintisi üstünde mi kontrol et
    if (state.snowdriftEnabled) {
      const res = snowdriftAndMen.handlePointerMove(
        cursor.x,
        cursor.y,
        performance.now(),
        trackerData.windows || []
      );
      setInteractiveState(res.interactive, res.cursor);
    } else {
      setInteractiveState(false, 'default');
    }
  }

  function setupPointerInteractions() {
    window.addEventListener('mousemove', (e) => {
      lastNativeMouseMove = performance.now();
      if (!isOverlayActive()) {
        setInteractiveState(false, 'default');
        return;
      }

      if (!isAnyOverlayDragging() && isPointInTaskbar(e.clientX, e.clientY)) {
        setInteractiveState(false, 'default');
        return;
      }

      if (countdown.isInteracting()) {
        const cdRes = countdown.handlePointerMove(e.clientX, e.clientY);
        setInteractiveState(cdRes.interactive, cdRes.cursor);
        return;
      }

      if (snowdriftAndMen.isDragging()) {
        const res = snowdriftAndMen.handlePointerMove(
          e.clientX,
          e.clientY,
          performance.now(),
          trackerData.windows || []
        );
        setInteractiveState(res.interactive, res.cursor);
        return;
      }

      const cdRes = countdown.handlePointerMove(e.clientX, e.clientY);
      if (cdRes.interactive) {
        setInteractiveState(true, cdRes.cursor);
        return;
      }

      if (state.snowdriftEnabled) {
        const res = snowdriftAndMen.handlePointerMove(
          e.clientX,
          e.clientY,
          performance.now(),
          trackerData.windows || []
        );
        setInteractiveState(res.interactive, res.cursor);
      } else {
        setInteractiveState(false, 'default');
      }
    });

    window.addEventListener('mousedown', (e) => {
      if (e.button !== 0 || !isOverlayActive()) return;

      const cdCursor = countdown.handlePointerDown(e.clientX, e.clientY);
      if (cdCursor) {
        setInteractiveState(true, cdCursor);
        return;
      }

      if (state.snowdriftEnabled) {
        const grabbed = snowdriftAndMen.handlePointerDown(
          e.clientX,
          e.clientY,
          performance.now(),
          trackerData.windows || []
        );
        if (grabbed) {
          setInteractiveState(true, 'grabbing');
        }
      }
    });

    window.addEventListener('wheel', (e) => {
      if (!isOverlayActive()) return;
      if (countdown.handleWheel(e.clientX, e.clientY, e.deltaY)) {
        e.preventDefault();
      }
    }, { passive: false });

    const endDrag = (e) => {
      const px = e ? e.clientX : 0;
      const py = e ? e.clientY : 0;

      if (countdown.isInteracting()) {
        const res = countdown.handlePointerUp(px, py);
        setInteractiveState(res.interactive, res.cursor);
        return;
      }

      if (snowdriftAndMen.isDragging()) {
        const res = snowdriftAndMen.handlePointerUp(px, py, trackerData.windows || []);
        setInteractiveState(res.interactive, res.cursor);
      }
    };

    window.addEventListener('contextmenu', (e) => {
      if (!isOverlayActive() || !state.snowdriftEnabled) return;
      const sm = snowdriftAndMen.getSnowmanAt(e.clientX, e.clientY);
      if (sm && window.winterAPI && window.winterAPI.openSnowmanMenu) {
        e.preventDefault();
        window.winterAPI.openSnowmanMenu({
          id: sm.id,
          key: sm.key,
          sizeScale: sm.sizeScale,
          dancing: sm.dancing,
          canWalk: sm.canWalk
        });
      }
    });

    window.addEventListener('dblclick', (e) => {
      if (!isOverlayActive() || !state.snowdriftEnabled) return;
      snowdriftAndMen.handleDoubleClick(e.clientX, e.clientY);
    });

    window.addEventListener('mouseup', endDrag);
    window.addEventListener('blur', () => {
      if (countdown.isInteracting()) {
        countdown.handlePointerUp(0, 0);
      }
      if (snowdriftAndMen.isDragging()) {
        snowdriftAndMen.handlePointerUp(0, 0, trackerData.windows || []);
      }
      setInteractiveState(false, 'default');
    });
  }

  function render(now) {
    const dt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;

    // 1 Ocak 2027 saat kontrolü her zaman çalışır (gece yarısı otomatik tetiklenme için)
    countdown.update(Date.now());

    if (!isOverlayActive()) {
      ctx.clearRect(0, 0, viewport.width, viewport.height);
      requestAnimationFrame(render);
      return;
    }

    snowEngine.update(dt);
    fireworks.update(dt);

    // Havai fişek patlamalarının sıcak kırmızı/altın ışığını alt kar örtüsüne ve kardan adamlara yansıt!
    const flash = fireworks.getAmbientFlash();
    snowdriftAndMen.setAmbientFlash(flash.r, flash.g, flash.b, flash.intensity);
    snowdriftAndMen.update(dt, trackerData.windows || []);

    ctx.clearRect(0, 0, viewport.width, viewport.height);

    // Katmanlı çizim sırası:
    // 1. Uzak arka kar taneleri
    // 2. Gece yarısı kırmızı-altın havai fişekleri ve aydınlatmalı duman bulutları
    // 3. Masaüstü simge karı
    // 4. Alt canlı kar birikintisi, sürüklenebilir 3B kardan adamlar ve kartopları
    // 5. Açık pencere üstü kar
    // 6. Orta & ön bokeh kar taneleri
    // 7. 2027 yazısı etrafındaki parıltı kıvılcımları + Debug
    snowEngine.drawBackgroundSnow(ctx);
    fireworks.draw(ctx);
    snowEngine.drawDesktopIconSnowCaps(ctx);
    snowdriftAndMen.draw(ctx);
    snowEngine.drawWindowSnowCaps(ctx);
    snowEngine.drawMidgroundSnow(ctx);
    snowEngine.drawForegroundSnow(ctx);
    countdown.drawCelebrationSparkles(ctx, viewport.width, viewport.height, now * 0.001);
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
      if (initial.layout) {
        if (initial.layout.countdown) {
          countdown.applySavedLayout(initial.layout.countdown);
        }
        if (initial.layout.snowmen) {
          snowdriftAndMen.applySavedSnowmen(initial.layout.snowmen);
        }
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
        } else if (action.type === 'reset-countdown') {
          countdown.resetPositionAndScale();
          showToast('⏱ Geri sayım sayacı merkeze ve varsayılan boyuta alındı!');
        } else if (action.type === 'test-celebration') {
          countdown.startTestCelebration(45_000);
          applyState();
        } else if (action.type === 'test-final10') {
          countdown.startTestFinal10();
          applyState();
        } else if (action.type === 'real-final10') {
          countdown.triggerRealFinal10();
          applyState();
        } else if (action.type === 'real-midnight') {
          countdown.triggerRealMidnight();
          applyState();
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
        } else if (action.type === 'stop-celebration') {
          countdown.stopCelebration();
          fireworks.clear();
          applyState();
          showToast('⏹ Kutlama önizlemesi durduruldu.');
        }
      });
    } else {
      applyState();
    }

    lastFrameTime = performance.now();
    // Pencere gizliyken bile 1 Ocak 2027 00:00:00 anını kaçırmamak için 250ms saat kontrolü
    setInterval(() => {
      countdown.update(Date.now());
    }, 250);
    requestAnimationFrame(render);
  }

  init();
})();
