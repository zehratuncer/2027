(() => {
  const TARGET_NEW_YEAR_2027 = new Date(2027, 0, 1, 0, 0, 0, 0).getTime();

  function pad2(n) {
    return String(Math.max(0, Math.floor(n))).padStart(2, '0');
  }

  class CountdownController {
    constructor(options = {}) {
      this.audio = options.audio || null;
      this.onMidnightReached = options.onMidnightReached || null;
      this.onCelebrationEnded = options.onCelebrationEnded || null;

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

      // 2027 yazısının etrafında parıldayan ışık ampul/kıvılcım parçacıkları (canvas üstünde)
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
    }

    setVisible(visible) {
      this.visible = Boolean(visible);
      this._syncVisibility();
    }

    isCelebrating() {
      return this.mode === 'celebrating';
    }

    isInFinal10() {
      return this.mode === 'final10';
    }

    startTestFinal10() {
      this.isTestRun = true;
      this.simulatedTargetMs = Date.now() + 10_400; // Tam 10 saniye geri sayıp 2027 şovunu patlatır
      this.celebrationEndMs = null;
      this.lastTickSecond = -1;
      this.mode = 'final10';
      this._syncVisibility();
    }

    startTestCelebration(durationMs = 45_000) {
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
      // 1) Test kutlaması süresi dolduysa nazikçe geri dön
      if (this.mode === 'celebrating') {
        if (this.isTestRun && this.celebrationEndMs && nowMs >= this.celebrationEndMs) {
          this.stopCelebration();
        }
        return;
      }

      const targetMs = this.simulatedTargetMs !== null ? this.simulatedTargetMs : TARGET_NEW_YEAR_2027;
      const diffMs = targetMs - nowMs;

      // 2) 00:00:00 anına ulaşıldı -> 2027 KUTLAMA MODU!
      if (diffMs <= 0) {
        if (this.simulatedTargetMs !== null) {
          this.simulatedTargetMs = null;
          this.celebrationEndMs = nowMs + 45_000; // Test için 45 sn kutlama
          this._enterCelebration();
        } else if (!this.realMidnightTriggered) {
          this.realMidnightTriggered = true;
          this.isTestRun = false;
          this.celebrationEndMs = null; // Gerçek 1 Ocak 2027 kutlaması kullanıcı kapatana kadar sürer!
          this._enterCelebration();
        }
        return;
      }

      // 3) Son 10 saniye heyecan modu
      if (diffMs <= 10_500) {
        const sec = Math.min(10, Math.ceil(diffMs / 1000));
        if (this.mode !== 'final10') {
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
            // Reflow ile her saniyede vurucu animasyonu yeniden tetikle
            void this.final10NumEl.offsetWidth;
            this.final10NumEl.classList.add('pop');
          }
          if (this.audio) {
            this.audio.playCountdownTick(sec);
          }
        }
        return;
      }

      // 4) Normal 2027 geri sayım sayacı (ekranın tam ortasında)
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
