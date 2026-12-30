(() => {
  const DRIFT_BIN_SIZE = 6;
  const MAX_LIVE_SNOW = 82;

  class SnowdriftAndMen {
    constructor(options = {}) {
      this.width = options.width || window.innerWidth;
      this.height = options.height || window.innerHeight;
      this.enabled = true;
      this.time = 0;

      // Faz 5 havai fişek ışık yansıması kancası (r, g, b, intensity 0..1)
      this.ambientFlash = { r: 255, g: 180, b: 120, intensity: 0 };

      // Varsayılan statik kar birikintisi yok: tamamen 0'dan başlayıp yağan karla canlı birikir!
      this.liveDrift = new Float32Array(0);
      this.glints = [];

      // 3 gerçekçi kardan adam konfigürasyonu
      this.snowmen = [
        {
          key: 'classic',
          src: './assets/snowman_classic.png',
          img: null,
          loaded: false,
          xFrac: 0.23,
          sizeScale: 1.08,
          swayAmp: 0.0085,
          swaySpeed: 0.95,
          swayPhase: 0.2
        },
        {
          key: 'beanie',
          src: './assets/snowman_beanie.png',
          img: null,
          loaded: false,
          xFrac: 0.765,
          sizeScale: 0.98,
          swayAmp: 0.010,
          swaySpeed: 1.1,
          swayPhase: 2.1
        },
        {
          key: 'small',
          src: './assets/snowman_small.png',
          img: null,
          loaded: false,
          xFrac: 0.872,
          sizeScale: 0.72,
          swayAmp: 0.012,
          swaySpeed: 1.32,
          swayPhase: 4.0
        }
      ];

      this._loadSnowmanImages();
      this._rebuildDrifts();
    }

    _loadSnowmanImages() {
      for (const sm of this.snowmen) {
        const img = new Image();
        img.onload = () => {
          sm.img = img;
          sm.loaded = true;
        };
        img.onerror = () => {
          sm.loaded = false;
        };
        img.src = sm.src;
      }
    }

    resize(width, height) {
      this.width = Math.max(1, width);
      this.height = Math.max(1, height);
      this._rebuildDrifts();
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
    }

    setAmbientFlash(r, g, b, intensity) {
      this.ambientFlash.r = r;
      this.ambientFlash.g = g;
      this.ambientFlash.b = b;
      this.ambientFlash.intensity = Math.max(0, Math.min(1, intensity));
    }

    resetExtraSnow() {
      this.liveDrift.fill(0);
    }

    _rebuildDrifts() {
      const count = Math.max(8, Math.ceil(this.width / DRIFT_BIN_SIZE) + 1);
      const prev = this.liveDrift;
      this.liveDrift = new Float32Array(count);

      if (prev.length > 0) {
        for (let i = 0; i < count; i++) {
          const oldIdx = Math.min(prev.length - 1, Math.floor((i / count) * prev.length));
          this.liveDrift[i] = prev[oldIdx];
        }
      }

      this.glints = [];
      const glintCount = Math.floor(this.width / 28);
      for (let i = 0; i < glintCount; i++) {
        this.glints.push({
          x: Math.random() * this.width,
          depthFrac: 0.15 + Math.random() * 0.65,
          phase: Math.random() * Math.PI * 2,
          speed: 1.4 + Math.random() * 2.2,
          size: 1.0 + Math.random() * 1.4
        });
      }
    }

    addSnow(hitX, radius = 2.5) {
      if (!this.enabled || this.liveDrift.length === 0) return;
      const bin = Math.floor(hitX / DRIFT_BIN_SIZE);
      if (bin < 0 || bin >= this.liveDrift.length) return;

      // Sadece yağan gerçek kar taneleriyle 0'dan canlı olarak birikir
      const amount = 0.62 + radius * 0.28;
      const kernel = [0.10, 0.28, 0.58, 0.86, 1.0, 0.86, 0.58, 0.28, 0.10];
      const half = 4;
      for (let k = -half; k <= half; k++) {
        const idx = bin + k;
        if (idx < 0 || idx >= this.liveDrift.length) continue;
        const xFrac = (idx * DRIFT_BIN_SIZE) / Math.max(1, this.width);
        const localMax = xFrac < 0.14 ? MAX_LIVE_SNOW * 0.62 : MAX_LIVE_SNOW;
        const room = Math.max(0.06, 1 - this.liveDrift[idx] / localMax);
        this.liveDrift[idx] = Math.min(
          localMax,
          this.liveDrift[idx] + amount * kernel[k + half] * room
        );
      }
    }

    getSnowHeightAt(x) {
      if (this.liveDrift.length === 0) return 0;
      const idx = Math.min(
        this.liveDrift.length - 1,
        Math.max(0, Math.round(x / DRIFT_BIN_SIZE))
      );
      return this.liveDrift[idx];
    }

    getForegroundSurfaceY(x) {
      return this.height - this.getSnowHeightAt(x);
    }

    update(dt) {
      const clampedDt = Math.min(dt, 0.05);
      this.time += clampedDt;

      // Yumuşak doğal kar tepesi eğimi (sivrilmeleri pürüzsüzleştirir)
      const drift = this.liveDrift;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < drift.length - 1; i++) {
          const diff = drift[i] - drift[i + 1];
          if (Math.abs(diff) > 0.55) {
            const transfer = diff * 0.12;
            drift[i] -= transfer;
            drift[i + 1] += transfer;
          }
        }
      }
    }

    _drawSnowmen(ctx) {
      const baseHeight = Math.min(238, Math.max(150, this.height * 0.215));

      for (const sm of this.snowmen) {
        if (!sm.loaded || !sm.img) continue;

        const targetH = baseHeight * sm.sizeScale;
        const aspect = sm.img.naturalWidth / Math.max(1, sm.img.naturalHeight);
        const targetW = targetH * aspect;

        const anchorX = this.width * sm.xFrac;
        const localSnow = this.getSnowHeightAt(anchorX);
        // Başlangıçta doğrudan görev çubuğunun üstünde durur; kar biriktikçe hafifçe yükselip tabanı karla sarılır
        const anchorY = this.height - Math.max(0, localSnow * 0.58) + 4;

        // 1) Yumuşak zemin temas gölgesi
        ctx.save();
        const shadowGrad = ctx.createRadialGradient(
          anchorX, anchorY - 4, targetW * 0.08,
          anchorX, anchorY - 4, targetW * 0.42
        );
        shadowGrad.addColorStop(0, 'rgba(20, 42, 82, 0.32)');
        shadowGrad.addColorStop(0.6, 'rgba(40, 72, 120, 0.12)');
        shadowGrad.addColorStop(1, 'rgba(40, 72, 120, 0)');
        ctx.fillStyle = shadowGrad;
        ctx.beginPath();
        ctx.ellipse(anchorX, anchorY - 4, targetW * 0.42, targetH * 0.075, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 2) Gerçekçi 3B kardan adam
        const tilt = Math.sin(this.time * sm.swaySpeed + sm.swayPhase) * sm.swayAmp;
        const breathe = 1 + Math.sin(this.time * (sm.swaySpeed * 0.8) + sm.swayPhase) * 0.004;

        ctx.save();
        ctx.translate(anchorX, anchorY);
        ctx.rotate(tilt);
        ctx.scale(1 / breathe, breathe);

        ctx.shadowColor = 'rgba(15, 32, 65, 0.22)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 4;

        ctx.drawImage(sm.img, -targetW / 2, -targetH, targetW, targetH);

        // Faz 5 havai fişek ışığının kardan adamın üstüne yansıması
        if (this.ambientFlash.intensity > 0.02) {
          ctx.shadowBlur = 0;
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = `rgba(${this.ambientFlash.r}, ${this.ambientFlash.g}, ${this.ambientFlash.b}, ${(this.ambientFlash.intensity * 0.22).toFixed(3)})`;
          ctx.fillRect(-targetW / 2, -targetH, targetW, targetH);
        }

        ctx.restore();
      }
    }

    _drawLiveAccumulatedDrift(ctx) {
      const len = this.liveDrift.length;
      if (len < 2) return;

      let maxH = 0;
      for (let i = 0; i < len; i++) {
        if (this.liveDrift[i] > maxH) maxH = this.liveDrift[i];
      }
      // Henüz hiç kar birikmediyse hiçbir şey çizme
      if (maxH < 0.4) return;

      const pts = [];
      let minY = this.height;
      for (let i = 0; i < len; i++) {
        const x = Math.min(this.width, i * DRIFT_BIN_SIZE);
        const h = this.liveDrift[i];
        const y = this.height - h;
        if (y < minY) minY = y;
        pts.push({ x, y, h });
      }

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, this.height + 2);
      ctx.lineTo(pts[0].x, pts[0].y);
      for (let i = 0; i < pts.length - 1; i++) {
        const curr = pts[i];
        const next = pts[i + 1];
        ctx.quadraticCurveTo(curr.x, curr.y, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5);
      }
      ctx.lineTo(this.width, pts[pts.length - 1].y);
      ctx.lineTo(this.width, this.height + 2);
      ctx.closePath();

      const grad = ctx.createLinearGradient(0, minY - 2, 0, this.height);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.32, '#f5faff');
      grad.addColorStop(0.75, '#dfecfa');
      grad.addColorStop(1, '#c8dcf2');
      ctx.fillStyle = grad;
      ctx.fill();

      // Faz 5 havai fişek ışığı yansıması
      if (this.ambientFlash.intensity > 0.02) {
        const flashGrad = ctx.createLinearGradient(0, minY, 0, this.height);
        const aTop = (this.ambientFlash.intensity * 0.28).toFixed(3);
        const aBot = (this.ambientFlash.intensity * 0.05).toFixed(3);
        flashGrad.addColorStop(0, `rgba(${this.ambientFlash.r}, ${this.ambientFlash.g}, ${this.ambientFlash.b}, ${aTop})`);
        flashGrad.addColorStop(1, `rgba(${this.ambientFlash.r}, ${this.ambientFlash.g}, ${this.ambientFlash.b}, ${aBot})`);
        ctx.fillStyle = flashGrad;
        ctx.fill();
      }

      // Yalnızca kar olan bölgelerde üst parlak hat
      if (maxH >= 1.5) {
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y + 0.8);
        for (let i = 0; i < pts.length - 1; i++) {
          const curr = pts[i];
          const next = pts[i + 1];
          ctx.quadraticCurveTo(curr.x, curr.y + 0.8, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5 + 0.8);
        }
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.94)';
        ctx.lineWidth = 1.8;
        ctx.stroke();
      }

      // Yeterince kar biriken yerlerde ince kar kristali parıltıları
      if (maxH >= 6) {
        for (const g of this.glints) {
          const hHere = this.getSnowHeightAt(g.x);
          if (hHere < 6) continue;
          const shimmer = Math.sin(this.time * g.speed + g.phase);
          if (shimmer < 0.72) continue;
          const surfY = this.height - hHere;
          const y = surfY + hHere * g.depthFrac;
          const alpha = ((shimmer - 0.72) / 0.28) * 0.88;
          ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(g.x, y, g.size, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    draw(ctx) {
      if (!this.enabled) return;

      // 1) Gerçekçi kardan adamlar
      this._drawSnowmen(ctx);

      // 2) Tamamen 0'dan yağan karla canlı biriken ön kar örtüsü
      this._drawLiveAccumulatedDrift(ctx);
    }
  }

  window.SnowdriftAndMen = SnowdriftAndMen;
})();
