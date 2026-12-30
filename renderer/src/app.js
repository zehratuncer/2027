(() => {
  const canvas = document.getElementById('overlay-canvas');
  const ctx = canvas.getContext('2d');

  const guideEl = document.getElementById('phase1-guide');
  const statIntensity = document.getElementById('stat-intensity');
  const statPaused = document.getElementById('stat-paused');
  const statSound = document.getElementById('stat-sound');
  const statBounds = document.getElementById('stat-bounds');
  const statFps = document.getElementById('stat-fps');
  const toastEl = document.getElementById('guide-toast');

  const INTENSITY_LABELS = {
    light: 'Hafif',
    normal: 'Normal',
    blizzard: 'Tipi'
  };

  let state = {
    visible: true,
    paused: false,
    snowIntensity: 'normal',
    windowSnowEnabled: true,
    countdownVisible: true,
    soundEnabled: true,
    showPhase1Guide: true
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

  function updateGuideUI(metrics) {
    guideEl.classList.toggle('hidden', !state.showPhase1Guide);
    statIntensity.textContent = INTENSITY_LABELS[state.snowIntensity] || state.snowIntensity;
    statPaused.textContent = state.paused ? 'Duraklatıldı' : 'Çalışıyor';
    statSound.textContent = state.soundEnabled ? 'Açık' : 'Sessiz';
    if (metrics && metrics.workArea) {
      statBounds.textContent = `${metrics.workArea.width}×${metrics.workArea.height}`;
    } else {
      statBounds.textContent = `${viewport.width}×${viewport.height}`;
    }
  }

  function drawPhase1Corners(time) {
    const { width, height } = viewport;
    const pulse = 0.45 + 0.25 * Math.sin(time * 0.0025);
    const pad = 10;
    const arm = 34;

    ctx.save();
    ctx.strokeStyle = `rgba(125, 211, 252, ${pulse.toFixed(3)})`;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.shadowColor = 'rgba(56, 189, 248, 0.55)';
    ctx.shadowBlur = 10;

    // 4 köşe işaretçisi (görev çubuğu üst hizasını doğrulamak için)
    const corners = [
      [pad, pad + arm, pad, pad, pad + arm, pad],
      [width - pad - arm, pad, width - pad, pad, width - pad, pad + arm],
      [pad, height - pad - arm, pad, height - pad, pad + arm, height - pad],
      [width - pad - arm, height - pad, width - pad, height - pad, width - pad, height - pad - arm]
    ];

    for (const [x1, y1, cx, cy, x2, y2] of corners) {
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(cx, cy);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    }

    // Alt kenar (görev çubuğu üstü — gelecekte kar birikintisi ve kardan adamların oturacağı hat)
    ctx.strokeStyle = `rgba(186, 230, 253, ${(pulse * 0.65).toFixed(3)})`;
    ctx.setLineDash([8, 8]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad + arm + 12, height - 3);
    ctx.lineTo(width - pad - arm - 12, height - 3);
    ctx.stroke();
    ctx.restore();
  }

  function render(now) {
    ctx.clearRect(0, 0, viewport.width, viewport.height);

    if (state.showPhase1Guide) {
      drawPhase1Corners(now);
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
      const initial = await window.winterAPI.getInitialState();
      state = { ...state, ...initial.state };
      updateGuideUI(initial.metrics);

      window.winterAPI.onStateChange((nextState) => {
        state = { ...state, ...nextState };
        updateGuideUI();
      });

      window.winterAPI.onMetricsChange((metrics) => {
        resizeCanvas();
        updateGuideUI(metrics);
      });

      window.winterAPI.onAction((action) => {
        if (action && action.type === 'test-celebration') {
          showToast('🎆 Havai fişek ve 2027 kutlama şovu Faz 5’te aktif edilecek!');
        }
      });
    } else {
      updateGuideUI();
    }

    requestAnimationFrame(render);
  }

  init();
})();
