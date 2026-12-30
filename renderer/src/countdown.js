(() => {
  const TARGET_NEW_YEAR_2027 = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();
  const MIN_SCALE = 0.55;
  const MAX_SCALE = 2.35;

  function pad2(n) {
    return String(Math.max(0, Math.floor(n))).padStart(2, '0');
  }

  class CountdownController {
    constructor(options = {}) {
      this.audio = options.audio || null;
      this.onMidnightReached = options.onMidnightReached || null;
      this.onCelebrationEnded = options.onCelebrationEnded || null;
      this.onLayoutChange = options.onLayoutChange || null;
      this.width = options.width || window.innerWidth;
      this.height = options.height || window.innerHeight;

      this.countdownEl = document.getElementById('countdown-widget');
      this.daysBoxEl = document.getElementById('cd-days-box');
      this.daysSepEl = document.getElementById('cd-days-sep');
      this.daysEl = document.getElementById('cd-days');
      this.hoursEl = document.getElementById('cd-hours');
      this.minsEl = document.getElementById('cd-mins');
      this.secsEl = document.getElementById('cd-secs');

      this.final10El = document.getElementById('final10-overlay');
      this.final10NumEl = document.getElementById('final10-number');

      this.celebrationEl = document.getElementById('celebration-2027');

      this.visible = true;
      this.mode = 'countdown'; // 'countdown' | 'final10' | 'celebrating'
      this.isTestRun = false;
      this.simulatedTargetMs = null;
      this.celebrationEndMs = null;
      this.lastTickSecond = -1;
      this.realMidnightTriggered = false;

      // Taşınabilir ve büyültülebilir sayaç konumu & ölçeği (varsayılan: ekranın tam ortası)
      this.posX = this.width * 0.5;
      this.posY = this.height * 0.5;
      this.scale = 1.0;
      this.interaction = null; // { kind: 'move'|'resize', startX, startY, origX, origY, origScale, startDist }
      this.isHovered = false;

      // 2027 yazısının etrafında parıldayan ışık ampul/kıvılcım parçacıkları
      this.glitterDots = [];
      for (let i = 0; i < 42; i++) {
        this.glitterDots.push({
          angle: Math.random() * Math.PI * 2,
          rx: 0.55 + Math.random() * 0.65,
          ry: 0.45 + Math.random() * 0.70,
          phase: Math.random() * Math.PI * 2,
          speed: 2.2 + Math.random() * 3.8,
          size: 1.8 + Math.random() * 2.8,
          warm: Math.random() < 0.72
        });
      }

      this._applyLayout();
    }

    resizeViewport(width, height) {
      const prevW = Math.max(1, this.width);
      const prevH = Math.max(1, this.height);
      this.width = Math.max(1, width);
      this.height = Math.max(1, height);
      this.posX = (this.posX / prevW) * this.width;
      this.posY = (this.posY / prevH) * this.height;
      this._clampPosition();
      this._applyLayout();
    }

    resetPositionAndScale() {
      this.interaction = null;
      this.posX = this.width * 0.5;
      this.posY = this.height * 0.5;
      this.scale = 1.0;
      this._applyLayout();
    }

    _clampPosition() {
      const marginX = 60;
      const marginY = 40;
      this.posX = Math.max(marginX, Math.min(this.width - marginX, this.posX));
      this.posY = Math.max(marginY, Math.min(this.height - marginY, this.posY));
    }

    _applyLayout() {
      if (!this.countdownEl) return;
      this.countdownEl.style.left = `${this.posX.toFixed(1)}px`;
      this.countdownEl.style.top = `${this.posY.toFixed(1)}px`;
      this.countdownEl.style.transform = `translate(-50%, -50%) scale(${this.scale.toFixed(3)})`;
    }

    isInteracting() {
      return Boolean(this.interaction);
    }

    _canInteractWithCountdown() {
      return this.visible && this.mode === 'countdown' && Boolean(this.countdownEl);
    }

    hitTest(px, py) {
      if (!this._canInteractWithCountdown()) return null;
      const rect = this.countdownEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      if (px < rect.left || px > rect.right || py < rect.top || py > rect.bottom) {
        return null;
      }

      // Sağ alt köşe boyutlandırma tutamacı (ölçeğe göre uyarlanır)
      const cornerZone = Math.max(24, Math.min(44, 28 * this.scale));
      if (px >= rect.right - cornerZone && py >= rect.bottom - cornerZone) {
        return 'resize';
      }
      return 'move';
    }

    handlePointerMove(px, py) {
      if (!this._canInteractWithCountdown()) {
        this._setHoverVisual(false, false);
        return { interactive: false, cursor: 'default' };
      }

      if (this.interaction) {
        const it = this.interaction;
        if (it.kind === 'move') {
          this.posX = it.origX + (px - it.startX);
          this.posY = it.origY + (py - it.startY);
          this._clampPosition();
          this._applyLayout();
          this._setHoverVisual(true, true);
          return { interactive: true, cursor: 'grabbing' };
        }
        if (it.kind === 'resize') {
          const curDist = Math.hypot(px - this.posX, py - this.posY);
          const ratio = curDist / Math.max(24, it.startDist);
          this.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, it.origScale * ratio));
          this._applyLayout();
          this._setHoverVisual(true, true);
          return { interactive: true, cursor: 'nwse' };
        }
      }

      const zone = this.hitTest(px, py);
      if (!zone) {
        this._setHoverVisual(false, false);
        return { interactive: false, cursor: 'default' };
      }

      this._setHoverVisual(true, false);
      return {
        interactive: true,
        cursor: zone === 'resize' ? 'nwse' : 'grab'
      };
    }

    handlePointerDown(px, py) {
      const zone = this.hitTest(px, py);
      if (!zone) return false;

      if (zone === 'move') {
        this.interaction = {
          kind: 'move',
          startX: px,
          startY: py,
          origX: this.posX,
          origY: this.posY
        };
        this._setHoverVisual(true, true);
        return 'grabbing';
      }

      if (zone === 'resize') {
        const startDist = Math.hypot(px - this.posX, py - this.posY);
        this.interaction = {
          kind: 'resize',
          startX: px,
          startY: py,
          origScale: this.scale,
          startDist: Math.max(24, startDist)
        };
        this._setHoverVisual(true, true);
        return 'nwse';
      }

      return false;
    }

    applySavedLayout(saved) {
      if (!saved || typeof saved !== 'object') return;
      if (typeof saved.xFrac === 'number' && Number.isFinite(saved.xFrac)) {
        this.posX = saved.xFrac * this.width;
      }
      if (typeof saved.yFrac === 'number' && Number.isFinite(saved.yFrac)) {
        this.posY = saved.yFrac * this.height;
      }
      if (typeof saved.scale === 'number' && Number.isFinite(saved.scale)) {
        this.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, saved.scale));
      }
      this._clampPosition();
      this._applyLayout();
    }

    getLayoutSnapshot() {
      return {
        xFrac: this.posX / Math.max(1, this.width),
        yFrac: this.posY / Math.max(1, this.height),
        scale: Number(this.scale.toFixed(3))
      };
    }

    _notifyLayoutChange() {
      if (this.onLayoutChange) {
        this.onLayoutChange(this.getLayoutSnapshot());
      }
    }

    handlePointerUp(px, py) {
      if (!this.interaction) return { interactive: false, cursor: 'default' };
      this.interaction = null;
      this._notifyLayoutChange();
      const zone = this.hitTest(px, py);
      this._setHoverVisual(Boolean(zone), false);
      return {
        interactive: Boolean(zone),
        cursor: zone === 'resize' ? 'nwse' : (zone === 'move' ? 'grab' : 'default')
      };
    }

    handleWheel(px, py, deltaY) {
      if (!this._canInteractWithCountdown()) return false;
      if (!this.hitTest(px, py)) return false;

      const step = deltaY < 0 ? 0.08 : -0.08;
      this.scale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, this.scale + step));
      this._applyLayout();
      this._notifyLayoutChange();
      return true;
    }

    _setHoverVisual(hovered, interacting) {
      this.isHovered = hovered;
      if (!this.countdownEl) return;
      this.countdownEl.classList.toggle('hovered', hovered);
      this.countdownEl.classList.toggle('interacting', interacting);
    }

    setVisible(visible) {
      this.visible = Boolean(visible);
      if (!this.visible) {
        this.interaction = null;
        this._setHoverVisual(false, false);
      }
      this._syncVisibility();
    }

    isCelebrating() {
      return this.mode === 'celebrating';
    }

    isInFinal10() {
      return this.mode === 'final10';
    }

    triggerRealFinal10() {
      if (this.mode === 'celebrating') return;
      this.isTestRun = false;
      this.simulatedTargetMs = null;
      this.celebrationEndMs = null;
      this.interaction = null;
      if (this.mode !== 'final10') {
        this.mode = 'final10';
        this._syncVisibility();
      }
      this.update(Date.now());
    }

    triggerRealMidnight() {
      this.isTestRun = false;
      this.simulatedTargetMs = null;
      this.celebrationEndMs = null;
      this.realMidnightTriggered = true;
      this._enterCelebration();
    }

    startTestFinal10() {
      this.interaction = null;
      this.isTestRun = true;
      this.simulatedTargetMs = Date.now() + 10_400;
      this.celebrationEndMs = null;
      this.lastTickSecond = -1;
      this.mode = 'final10';
      this._syncVisibility();
    }

    startTestCelebration(durationMs = 45_000) {
      this.interaction = null;
      this.isTestRun = true;
      this.simulatedTargetMs = null;
      this.celebrationEndMs = Date.now() + durationMs;
      this._enterCelebration();
    }

    stopCelebration() {
      const wasCelebrating = this.mode === 'celebrating' || this.mode === 'final10';
      this.isTestRun = false;
      this.simulatedTargetMs = null;
      this.celebrationEndMs = null;
      this.lastTickSecond = -1;
      this.mode = 'countdown';
      this._syncVisibility();
      if (wasCelebrating && this.onCelebrationEnded) {
        this.onCelebrationEnded();
      }
    }

    _enterCelebration() {
      if (this.mode === 'celebrating') return;
      this.interaction = null;
      this.mode = 'celebrating';
      this._syncVisibility();
      if (this.onMidnightReached) {
        this.onMidnightReached({ isTest: this.isTestRun });
      }
    }

    _syncVisibility() {
      const showNormal = this.visible && this.mode === 'countdown';
      const showFinal10 = this.mode === 'final10';
      const showCelebration = this.mode === 'celebrating';

      if (this.countdownEl) this.countdownEl.classList.toggle('hidden', !showNormal);
      if (this.final10El) this.final10El.classList.toggle('hidden', !showFinal10);
      if (this.celebrationEl) this.celebrationEl.classList.toggle('hidden', !showCelebration);
    }

    update(nowMs = Date.now()) {
      if (this.mode === 'celebrating') {
        if (this.isTestRun && this.celebrationEndMs && nowMs >= this.celebrationEndMs) {
          this.stopCelebration();
        }
        return;
      }

      const targetMs = this.simulatedTargetMs !== null ? this.simulatedTargetMs : TARGET_NEW_YEAR_2027;
      const diffMs = targetMs - nowMs;

      if (diffMs <= 0) {
        if (this.simulatedTargetMs !== null) {
          this.simulatedTargetMs = null;
          this.celebrationEndMs = nowMs + 45_000;
          this._enterCelebration();
        } else if (!this.realMidnightTriggered) {
          this.realMidnightTriggered = true;
          this.isTestRun = false;
          this.celebrationEndMs = null;
          this._enterCelebration();
        }
        return;
      }

      if (diffMs <= 10_500) {
        const sec = Math.min(10, Math.ceil(diffMs / 1000));
        if (this.mode !== 'final10') {
          this.interaction = null;
          this.mode = 'final10';
          this._syncVisibility();
          if (window.winterAPI && window.winterAPI.notifyCelebrationState) {
            window.winterAPI.notifyCelebrationState(true);
          }
        }
        if (sec !== this.lastTickSecond) {
          this.lastTickSecond = sec;
          if (this.final10NumEl) {
            this.final10NumEl.textContent = String(sec);
            this.final10NumEl.classList.remove('pop');
            void this.final10NumEl.offsetWidth;
            this.final10NumEl.classList.add('pop');
          }
          if (this.audio) {
            this.audio.playCountdownTick(sec);
          }
        }
        return;
      }

      if (this.mode !== 'countdown') {
        this.mode = 'countdown';
        this._syncVisibility();
      }

      const totalSeconds = Math.floor(diffMs / 1000);
      const days = Math.floor(totalSeconds / 86400);
      const hours = Math.floor((totalSeconds % 86400) / 3600);
      const mins = Math.floor((totalSeconds % 3600) / 60);
      const secs = totalSeconds % 60;

      if (this.daysBoxEl && this.daysSepEl) {
        const showDays = days > 0;
        this.daysBoxEl.classList.toggle('hidden-unit', !showDays);
        this.daysSepEl.classList.toggle('hidden-unit', !showDays);
      }

      if (this.daysEl) this.daysEl.textContent = pad2(days);
      if (this.hoursEl) this.hoursEl.textContent = pad2(hours);
      if (this.minsEl) this.minsEl.textContent = pad2(mins);
      if (this.secsEl) this.secsEl.textContent = pad2(secs);
    }

    drawCelebrationSparkles(ctx, width, height, timeSec) {
      if (this.mode !== 'celebrating') return;

      const cx = width * 0.5;
      const cy = height * 0.5;
      const spreadX = Math.min(340, width * 0.28);
      const spreadY = Math.min(130, height * 0.14);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (const d of this.glitterDots) {
        const twinkle = 0.5 + 0.5 * Math.sin(timeSec * d.speed + d.phase);
        if (twinkle < 0.25) continue;
        const a = (twinkle - 0.25) / 0.75;
        const x = cx + Math.cos(d.angle + timeSec * 0.12) * spreadX * d.rx;
        const y = cy + Math.sin(d.angle + timeSec * 0.15) * spreadY * d.ry;

        const r = d.size * (0.65 + 0.55 * a);
        const grad = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
        if (d.warm) {
          grad.addColorStop(0, `rgba(255, 252, 230, ${(a * 0.95).toFixed(2)})`);
          grad.addColorStop(0.4, `rgba(255, 204, 82, ${(a * 0.55).toFixed(2)})`);
          grad.addColorStop(1, 'rgba(255, 160, 40, 0)');
        } else {
          grad.addColorStop(0, `rgba(255, 240, 242, ${(a * 0.95).toFixed(2)})`);
          grad.addColorStop(0.4, `rgba(255, 68, 92, ${(a * 0.55).toFixed(2)})`);
          grad.addColorStop(1, 'rgba(255, 36, 60, 0)');
        }

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  window.CountdownController = CountdownController;
})();
