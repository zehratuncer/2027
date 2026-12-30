(() => {
  const DRIFT_BIN_SIZE = 6;
  const MAX_EXTRA_ACCUM = 68;

  class SnowdriftAndMen {
    constructor(options = {}) {
      this.width = options.width || window.innerWidth;
      this.height = options.height || window.innerHeight;
      this.enabled = true;
      this.time = 0;

      // Faz 5 havai fişek ışık yansıması kancası (r, g, b, intensity 0..1)
      this.ambientFlash = { r: 255, g: 180, b: 120, intensity: 0 };

      this.baseDrift = new Float32Array(0);
      this.extraDrift = new Float32Array(0);
      this.glints = [];

      // 3 gerçekçi kardan adam konfigürasyonu (sol masaüstü simge sütunlarını ve orta sayacı kapatmayacak şekilde dengeli)
      this.snowmen = [
        {
          key: 'classic',
          src: './assets/snowman_classic.png',
          img: null,
          loaded: false,
          xFrac: 0.23,
          sizeScale: 1.08,
          sinkPx: 14,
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
          sinkPx: 14,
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
          sinkPx: 12,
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
      this.extraDrift.fill(0);
    }

    _backHeightAt(x) {
      const t = x / Math.max(1, this.width);
      // Canlı birikinti yükseldikçe arka tepeler de uyumlu şekilde derinlik kazansın
      const liveLift = this.getAverageExtraSnow() * 0.68;
      const leftMound = Math.exp(-Math.pow((t - 0.23) / 0.14, 2)) * 28;
      const rightMound = Math.exp(-Math.pow((t - 0.81) / 0.16, 2)) * 32;
      const rolling =
        Math.sin(t * Math.PI * 3.2 + 0.6) * 8 +
        Math.sin(t * Math.PI * 6.8 + 1.8) * 3.5;
      return Math.max(18, 28 + liveLift + leftMound + rightMound + rolling);
    }

    _midHeightAt(x) {
      const t = x / Math.max(1, this.width);
      const liveLift = this.getAverageExtraSnow() * 0.55;
      const leftMound = Math.exp(-Math.pow((t - 0.23) / 0.11, 2)) * 18;
      const rightMound = Math.exp(-Math.pow((t - 0.82) / 0.14, 2)) * 20;
      const wave =
        Math.sin(t * Math.PI * 4.5 + 2.2) * 5.5 +
        Math.sin(t * Math.PI * 9.2 + 0.4) * 2.5;
      return Math.max(12, 18 + liveLift + leftMound + rightMound + wave);
    }

    _foreBaseHeightAt(x) {
      const t = x / Math.max(1, this.width);
      // Başlangıçta ince doğal taban; kar yağdıkça canlı olarak gözle görülür şekilde büyür!
      const leftPillow = Math.exp(-Math.pow((t - 0.22) / 0.10, 2)) * 9;
      const rightPillow = Math.exp(-Math.pow((t - 0.82) / 0.13, 2)) * 11;
      const wave =
        Math.sin(t * Math.PI * 5.0 + 0.9) * 3.5 +
        Math.sin(t * Math.PI * 11.0 + 2.5) * 1.5;
      return Math.max(7, 11 + leftPillow + rightPillow + wave);
    }

    getAverageExtraSnow() {
      const extra = this.extraDrift;
      if (!extra || extra.length === 0) return 0;
      let sum = 0;
      for (let i = 0; i < extra.length; i += 4) {
        sum += extra[i];
      }
      return sum / Math.max(1, Math.ceil(extra.length / 4));
    }

    _rebuildDrifts() {
      const count = Math.max(8, Math.ceil(this.width / DRIFT_BIN_SIZE) + 1);
      const prevExtra = this.extraDrift;

      this.baseDrift = new Float32Array(count);
      this.extraDrift = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const x = i * DRIFT_BIN_SIZE;
        this.baseDrift[i] = this._foreBaseHeightAt(x);
        if (prevExtra.length > 0) {
          const oldIdx = Math.min(prevExtra.length - 1, Math.floor((i / count) * prevExtra.length));
          this.extraDrift[i] = prevExtra[oldIdx];
        }
      }

      // Kar örtüsü üstünde parıldayan ince buz kristali noktaları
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
      if (!this.enabled || this.extraDrift.length === 0) return;
      const bin = Math.floor(hitX / DRIFT_BIN_SIZE);
      if (bin < 0 || bin >= this.extraDrift.length) return;

      // Gözle görülür canlı büyüme: geniş yumuşak kar yastığı dağılımı
      const amount = 0.55 + radius * 0.24;
      const kernel = [0.10, 0.28, 0.58, 0.86, 1.0, 0.86, 0.58, 0.28, 0.10];
      const half = 4;
      for (let k = -half; k <= half; k++) {
        const idx = bin + k;
        if (idx < 0 || idx >= this.extraDrift.length) continue;
        // Sol masaüstü simge bölgesinde aşırı yükselmemesi için hafif sınır, sağ/ortada dolgun tepecikler
        const xFrac = (idx * DRIFT_BIN_SIZE) / Math.max(1, this.width);
        const localMax = xFrac < 0.14 ? MAX_EXTRA_ACCUM * 0.62 : MAX_EXTRA_ACCUM;
        const room = Math.max(0.06, 1 - this.extraDrift[idx] / localMax);
        this.extraDrift[idx] = Math.min(
          localMax,
          this.extraDrift[idx] + amount * kernel[k + half] * room
        );
      }
    }

    getForegroundSurfaceY(x) {
      if (this.baseDrift.length === 0) return this.height;
      const idx = Math.min(
        this.baseDrift.length - 1,
        Math.max(0, Math.round(x / DRIFT_BIN_SIZE))
      );
      return this.height - (this.baseDrift[idx] + this.extraDrift[idx]);
    }

    update(dt) {
      const clampedDt = Math.min(dt, 0.05);
      this.time += clampedDt;

      // Yumuşak doğal kar tepesi eğimi (sivrilmeleri pürüzsüz tepelere dönüştürür)
      const extra = this.extraDrift;
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < extra.length - 1; i++) {
          const diff = extra[i] - extra[i + 1];
          if (Math.abs(diff) > 0.55) {
            const transfer = diff * 0.12;
            extra[i] -= transfer;
            extra[i + 1] += transfer;
          }
        }
      }
    }

    _drawHillLayer(ctx, heightFn, colors, rimAlpha) {
      const step = 12;
      const pts = [];
      for (let x = 0; x <= this.width + step; x += step) {
        const cx = Math.min(x, this.width);
        pts.push({ x: cx, y: this.height - heightFn(cx) });
      }

      let minY = this.height;
      for (const p of pts) {
        if (p.y < minY) minY = p.y;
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

      const grad = ctx.createLinearGradient(0, minY - 4, 0, this.height);
      grad.addColorStop(0, colors[0]);
      grad.addColorStop(0.55, colors[1]);
      grad.addColorStop(1, colors[2]);
      ctx.fillStyle = grad;
      ctx.fill();

      // Üst kar sırtında yumuşak aydınlık hat
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y + 0.6);
      for (let i = 0; i < pts.length - 1; i++) {
        const curr = pts[i];
        const next = pts[i + 1];
        ctx.quadraticCurveTo(curr.x, curr.y + 0.6, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5 + 0.6);
      }
      ctx.strokeStyle = `rgba(255, 255, 255, ${rimAlpha})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();

      ctx.restore();
    }

    _drawSnowmen(ctx) {
      const baseHeight = Math.min(238, Math.max(150, this.height * 0.215));

      for (const sm of this.snowmen) {
        if (!sm.loaded || !sm.img) continue;

        const targetH = baseHeight * sm.sizeScale;
        const aspect = sm.img.naturalWidth / Math.max(1, sm.img.naturalHeight);
        const targetW = targetH * aspect;

        const anchorX = this.width * sm.xFrac;
        const midSurfaceY = this.height - this._midHeightAt(anchorX);
        const anchorY = midSurfaceY + sm.sinkPx;

        // 1) Kar üzerindeki yumuşak temas gölgesi
        ctx.save();
        const shadowGrad = ctx.createRadialGradient(
          anchorX, anchorY - 4, targetW * 0.08,
          anchorX, anchorY - 4, targetW * 0.42
        );
        shadowGrad.addColorStop(0, 'rgba(30, 58, 108, 0.34)');
        shadowGrad.addColorStop(0.6, 'rgba(51, 86, 138, 0.14)');
        shadowGrad.addColorStop(1, 'rgba(51, 86, 138, 0)');
        ctx.fillStyle = shadowGrad;
        ctx.beginPath();
        ctx.ellipse(anchorX, anchorY - 4, targetW * 0.42, targetH * 0.08, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // 2) Gerçekçi kardan adam görseli (tabandan çok hafif canlı salınım ile)
        const tilt = Math.sin(this.time * sm.swaySpeed + sm.swayPhase) * sm.swayAmp;
        const breathe = 1 + Math.sin(this.time * (sm.swaySpeed * 0.8) + sm.swayPhase) * 0.004;

        ctx.save();
        ctx.translate(anchorX, anchorY);
        ctx.rotate(tilt);
        ctx.scale(1 / breathe, breathe);

        // Hafif soğuk atmosfer gölgesi (arka planla bütünleşmesi için)
        ctx.shadowColor = 'rgba(15, 32, 65, 0.22)';
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 4;

        ctx.drawImage(sm.img, -targetW / 2, -targetH, targetW, targetH);

        // Faz 5 havai fişek ışığı kardan adamın üstüne hafifçe yansısın
        if (this.ambientFlash.intensity > 0.02) {
          ctx.shadowBlur = 0;
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = `rgba(${this.ambientFlash.r}, ${this.ambientFlash.g}, ${this.ambientFlash.b}, ${(this.ambientFlash.intensity * 0.22).toFixed(3)})`;
          ctx.fillRect(-targetW / 2, -targetH, targetW, targetH);
        }

        ctx.restore();
      }
    }

    _drawForegroundDynamicDrift(ctx) {
      const len = this.baseDrift.length;
      if (len < 2) return;

      const pts = [];
      let minY = this.height;
      for (let i = 0; i < len; i++) {
        const x = Math.min(this.width, i * DRIFT_BIN_SIZE);
        const h = this.baseDrift[i] + this.extraDrift[i];
        const y = this.height - h;
        if (y < minY) minY = y;
        pts.push({ x, y, h });
      }

      ctx.save();
      // Ana ön kar birikintisi gövdesi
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

      // Faz 5 havai fişek ışığının ön kar birikintisi üzerine sıcak yansıması
      if (this.ambientFlash.intensity > 0.02) {
        const flashGrad = ctx.createLinearGradient(0, minY, 0, this.height);
        const aTop = (this.ambientFlash.intensity * 0.28).toFixed(3);
        const aBot = (this.ambientFlash.intensity * 0.05).toFixed(3);
        flashGrad.addColorStop(0, `rgba(${this.ambientFlash.r}, ${this.ambientFlash.g}, ${this.ambientFlash.b}, ${aTop})`);
        flashGrad.addColorStop(1, `rgba(${this.ambientFlash.r}, ${this.ambientFlash.g}, ${this.ambientFlash.b}, ${aBot})`);
        ctx.fillStyle = flashGrad;
        ctx.fill();
      }

      // Üst kar sırtı net parlak hat
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y + 0.8);
      for (let i = 0; i < pts.length - 1; i++) {
        const curr = pts[i];
        const next = pts[i + 1];
        ctx.quadraticCurveTo(curr.x, curr.y + 0.8, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5 + 0.8);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // Parıldayan kar kristali ışıltıları
      for (const g of this.glints) {
        const shimmer = Math.sin(this.time * g.speed + g.phase);
        if (shimmer < 0.72) continue;
        const surfY = this.getForegroundSurfaceY(g.x);
        const y = surfY + (this.height - surfY) * g.depthFrac;
        const alpha = ((shimmer - 0.72) / 0.28) * 0.88;
        ctx.fillStyle = `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(g.x, y, g.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    draw(ctx) {
      if (!this.enabled) return;

      // 1) Arka derinlik kar tepeleri (soğuk mavi-beyaz)
      this._drawHillLayer(
        ctx,
        (x) => this._backHeightAt(x),
        ['#eef6ff', '#d5e6f8', '#b8d0ec'],
        0.55
      );

      // 2) Orta kar tepesi (kardan adamların içine gömülü oturduğu zemin)
      this._drawHillLayer(
        ctx,
        (x) => this._midHeightAt(x),
        ['#f8fbff', '#e4effb', '#cbe0f5'],
        0.78
      );

      // 3) Gerçekçi kardan adamlar
      this._drawSnowmen(ctx);

      // 4) Ön plan dinamik kar birikintisi (kardan adamların alt kenarını sarar ve karla büyür)
      this._drawForegroundDynamicDrift(ctx);
    }
  }

  window.SnowdriftAndMen = SnowdriftAndMen;
})();
