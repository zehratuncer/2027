(() => {
  const canvas = document.getElementById('overlay-canvas');
  const ctx = canvas.getContext('2d');

  const hudEl = document.getElementById('tracker-hud');
  const statTracker = document.getElementById('stat-tracker');
  const statWinCount = document.getElementById('stat-win-count');
  const statSegCount = document.getElementById('stat-seg-count');
  const statWinSnow = document.getElementById('stat-win-snow');
  const statBounds = document.getElementById('stat-bounds');
  const statFps = document.getElementById('stat-fps');
  const toastEl = document.getElementById('guide-toast');

  let state = {
    visible: true,
    paused: false,
    snowIntensity: 'normal',
    windowSnowEnabled: true,
    countdownVisible: true,
    soundEnabled: true,
    showTrackerPreview: true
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
  }

  function showToast(message) {
    toastEl.textContent = message;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.textContent = '';
    }, 3500);
  }

  function updateHud(metrics) {
    hudEl.classList.toggle('hidden', !state.showTrackerPreview);

    if (trackerData.connected) {
      statTracker.textContent = 'BAĞLI (30 Hz)';
      statTracker.className = 'ok';
    } else {
      statTracker.textContent = 'BEKLENİYOR';
      statTracker.className = 'warn';
    }

    const totalWindows = trackerData.windows.length;
    const totalSegments = trackerData.windows.reduce((sum, w) => sum + w.segments.length, 0);

    statWinCount.textContent = String(totalWindows);
    statSegCount.textContent = String(totalSegments);
    statWinSnow.textContent = state.windowSnowEnabled ? 'Açık' : 'Kapalı';

    if (metrics && metrics.workArea) {
      statBounds.textContent = `${metrics.workArea.width}×${metrics.workArea.height}`;
    } else {
      statBounds.textContent = `${viewport.width}×${viewport.height}`;
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
  }

  function drawTrackedWindowPreviews(now) {
    if (!state.windowSnowEnabled || !trackerData.windows.length) return;

    const shimmer = 0.72 + 0.28 * Math.sin(now * 0.004);

    ctx.save();
    for (const win of trackerData.windows) {
      // Hafif pencere dış çerçevesi (hizalama doğrulaması için)
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(win.x + 0.5, win.y + 0.5, win.w - 1, win.h - 1);

      // Görünür üst kenar parçaları (Z-sırası örtüşme sonrası karın birikeceği alanlar)
      for (const seg of win.segments) {
        const segW = seg.x2 - seg.x1;

        // Parlayan buz-kar önizleme şeridi
        ctx.save();
        ctx.shadowColor = `rgba(56, 189, 248, ${(0.75 * shimmer).toFixed(3)})`;
        ctx.shadowBlur = 12;
        ctx.strokeStyle = `rgba(224, 242, 254, ${(0.95 * shimmer).toFixed(3)})`;
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(seg.x1 + 2, win.y);
        ctx.lineTo(seg.x2 - 2, win.y);
        ctx.stroke();

        // Uç nokta işaretçileri
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(seg.x1 + 2, win.y, 3.5, 0, Math.PI * 2);
        ctx.arc(seg.x2 - 2, win.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Segment genişliği yeterliyse üstüne küçük bilgi etiketi çiz
        if (segW >= 120) {
          const label = `❄ ${win.title} (${Math.round(segW)}px)`;
          ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
          const textW = Math.min(ctx.measureText(label).width, segW - 16);
          const pillW = textW + 14;
          const pillH = 20;
          const pillX = seg.x1 + 6;
          const pillY = Math.max(4, win.y - pillH - 6);

          ctx.fillStyle = 'rgba(12, 22, 40, 0.82)';
          drawRoundedRect(pillX, pillY, pillW, pillH, 6);
          ctx.fill();

          ctx.strokeStyle = 'rgba(125, 211, 252, 0.45)';
          ctx.lineWidth = 1;
          ctx.stroke();

          ctx.fillStyle = '#e0f2fe';
          ctx.textBaseline = 'middle';
          ctx.fillText(label, pillX + 7, pillY + pillH / 2 + 0.5, segW - 18);
        }
      }
    }
    ctx.restore();
  }

  function render(now) {
    ctx.clearRect(0, 0, viewport.width, viewport.height);

    if (state.showTrackerPreview) {
      drawTrackedWindowPreviews(now);
    }

    frames += 1;
    if (now - lastFpsTick >= 1000) {
      statFps.textContent = String(frames);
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
      updateHud(initial.metrics);

      window.winterAPI.onStateChange((nextState) => {
        state = { ...state, ...nextState };
        updateHud();
      });

      window.winterAPI.onMetricsChange((metrics) => {
        resizeCanvas();
        updateHud(metrics);
      });

      window.winterAPI.onWindowsUpdate((payload) => {
        trackerData = payload;
        updateHud();
      });

      window.winterAPI.onAction((action) => {
        if (action && action.type === 'test-celebration') {
          showToast('🎆 Havai fişek ve 2027 kutlama şovu Faz 5’te aktif edilecek!');
        }
      });
    } else {
      updateHud();
    }

    requestAnimationFrame(render);
  }

  init();
})();
