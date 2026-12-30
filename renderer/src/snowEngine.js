(() => {
  const BIN_SIZE = 4;
  const MAX_WINDOW_SNOW = 24;
  const EDGE_TAPER_PX = 20;
  const DISAPPEAR_GRACE_MS = 140;

  const PRESETS = {
    light: {
      count: 140,
      speedScale: 0.78,
      windBase: 14,
      windGust: 18,
      depositScale: 0.95
    },
    normal: {
      count: 310,
      speedScale: 1.0,
      windBase: 22,
      windGust: 34,
      depositScale: 1.45
    },
    blizzard: {
      count: 540,
      speedScale: 1.48,
      windBase: 64,
      windGust: 78,
      depositScale: 2.1
    }
  };

  function createOffscreenCanvas(size) {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    return c;
  }

  function buildSnowSprites() {
    const sprites = {
      soft: [],
      crystal: [],
      bokeh: []
    };

    // 1) Yumuşak küresel kar taneleri (arka ve orta katman)
    for (const [size, innerAlpha] of [[16, 0.95], [22, 0.92], [28, 0.98]]) {
      const c = createOffscreenCanvas(size);
      const g = c.getContext('2d');
      const r = size / 2;
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0, `rgba(255, 255, 255, ${innerAlpha})`);
      grad.addColorStop(0.45, `rgba(240, 249, 255, ${innerAlpha * 0.82})`);
      grad.addColorStop(0.78, `rgba(219, 234, 254, ${innerAlpha * 0.25})`);
      grad.addColorStop(1, 'rgba(219, 234, 254, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      sprites.soft.push(c);
    }

    // 2) Kristal 6 kollu kar taneleri (büyük orta katman taneleri için)
    for (let variant = 0; variant < 2; variant++) {
      const size = 32;
      const c = createOffscreenCanvas(size);
      const g = c.getContext('2d');
      const r = size / 2;

      // Hafif merkez parıltı
      const glow = g.createRadialGradient(r, r, 0, r, r, r * 0.72);
      glow.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
      glow.addColorStop(0.55, 'rgba(224, 242, 254, 0.25)');
      glow.addColorStop(1, 'rgba(224, 242, 254, 0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, size, size);

      g.translate(r, r);
      g.strokeStyle = 'rgba(255, 255, 255, 0.92)';
      g.lineCap = 'round';
      g.lineWidth = variant === 0 ? 1.5 : 1.25;

      const armLen = variant === 0 ? 11 : 12;
      for (let i = 0; i < 6; i++) {
        g.save();
        g.rotate((i * Math.PI) / 3);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -armLen);
        g.stroke();

        // Yan dallar
        const branches = variant === 0 ? [0.55, 0.8] : [0.45, 0.72];
        for (const frac of branches) {
          const y = -armLen * frac;
          const bLen = armLen * (1 - frac) * 0.75 + 1.5;
          g.beginPath();
          g.moveTo(0, y);
          g.lineTo(-bLen * 0.7, y - bLen * 0.65);
          g.moveTo(0, y);
          g.lineTo(bLen * 0.7, y - bLen * 0.65);
          g.stroke();
        }
        g.restore();
      }
      sprites.crystal.push(c);
    }

    // 3) Ön plan bokeh kar taneleri
    for (const size of [36, 48]) {
      const c = createOffscreenCanvas(size);
      const g = c.getContext('2d');
      const r = size / 2;
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.62)');
      grad.addColorStop(0.5, 'rgba(241, 248, 255, 0.36)');
      grad.addColorStop(0.85, 'rgba(219, 234, 254, 0.08)');
      grad.addColorStop(1, 'rgba(219, 234, 254, 0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, size, size);
      sprites.bokeh.push(c);
    }

    return sprites;
  }

  class SnowEngine {
    constructor(options = {}) {
      this.width = options.width || window.innerWidth;
      this.height = options.height || window.innerHeight;
      this.onBottomLanding = options.onBottomLanding || null;

      this.sprites = buildSnowSprites();
      this.flakes = [];
      this.shedParticles = [];
      this.windowCaps = new Map(); // id -> WindowCap
      this.activeWindows = [];

      this.intensity = 'normal';
      this.paused = false;
      this.windowSnowEnabled = true;

      this.time = 0;
      this.currentWind = 18;
      this.relaxAccumulator = 0;

      this._syncFlakeCount(true);
    }

    resize(width, height) {
      this.width = Math.max(1, width);
      this.height = Math.max(1, height);
    }

    setConfig({ intensity, paused, windowSnowEnabled }) {
      if (intensity && PRESETS[intensity]) {
        this.intensity = intensity;
        this._syncFlakeCount(false);
      }
      if (typeof paused === 'boolean') {
        this.paused = paused;
      }
      if (typeof windowSnowEnabled === 'boolean') {
        if (!windowSnowEnabled && this.windowSnowEnabled) {
          this.clearWindowSnow(true);
        }
        this.windowSnowEnabled = windowSnowEnabled;
      }
    }

    clearWindowSnow(animateFall = true) {
      for (const cap of this.windowCaps.values()) {
        if (animateFall) {
          this._releaseCapSnow(cap, 1.0, 0, 0);
        }
        cap.bins.fill(0);
      }
      if (!animateFall) {
        this.windowCaps.clear();
      }
    }

    updateWindows(windows, now = performance.now()) {
      this.activeWindows = windows || [];
      if (!this.windowSnowEnabled) return;

      const seenIds = new Set();

      for (const win of this.activeWindows) {
        seenIds.add(win.id);
        const targetBins = Math.max(4, Math.ceil(win.w / BIN_SIZE));
        let cap = this.windowCaps.get(win.id);

        if (!cap) {
          cap = {
            id: win.id,
            x: win.x,
            y: win.y,
            w: win.w,
            h: win.h,
            segments: win.segments,
            bins: new Float32Array(targetBins),
            lastSeen: now,
            missingSince: 0
          };
          this.windowCaps.set(win.id, cap);
        } else {
          const dx = win.x - cap.x;
          const dy = win.y - cap.y;
          const speed = Math.hypot(dx, dy);

          // Pencere yeniden boyutlandıysa mevcut kar profilini yumuşakça yeniden örnekle
          if (Math.abs(win.w - cap.w) > 3 && targetBins !== cap.bins.length) {
            const oldBins = cap.bins;
            const nextBins = new Float32Array(targetBins);
            const ratio = oldBins.length / targetBins;
            for (let i = 0; i < targetBins; i++) {
              const srcIdx = Math.min(oldBins.length - 1, Math.floor(i * ratio));
              nextBins[i] = oldBins[srcIdx];
            }
            cap.bins = nextBins;
          }

          // Hızlı sürükleme / sarsma: karın bir kısmı dökülsün!
          if (speed > 10 || Math.abs(dy) > 9) {
            const shedRatio = Math.min(0.38, Math.max(0.06, (speed - 8) * 0.009 + Math.abs(dy) * 0.008));
            this._releaseCapSnow(cap, shedRatio, dx, dy);
          }

          cap.x = win.x;
          cap.y = win.y;
          cap.w = win.w;
          cap.h = win.h;
          cap.segments = win.segments;
          cap.lastSeen = now;
          cap.missingSince = 0;
        }
      }

      // Kapanan, küçültülen veya tam ekran olan pencerelerdeki karı dök
      for (const [id, cap] of this.windowCaps.entries()) {
        if (!seenIds.has(id)) {
          if (cap.missingSince === 0) {
            cap.missingSince = now;
          } else if (now - cap.missingSince >= DISAPPEAR_GRACE_MS) {
            this._releaseCapSnow(cap, 1.0, 0, 12);
            this.windowCaps.delete(id);
          }
        }
      }
    }

    _releaseCapSnow(cap, fraction, vxBoost = 0, vyBoost = 0) {
      const bins = cap.bins;
      const len = bins.length;
      const maxToSpawn = 90;
      let spawned = 0;

      for (let i = 0; i < len; i++) {
        const h = bins[i];
        if (h < 0.7) continue;

        const removed = h * fraction;
        bins[i] = Math.max(0, h - removed);

        // Performans için her 2-3 binden veya yüksek birikintiden dökülen parçacık üret
        if (spawned < maxToSpawn && (removed > 1.2 || Math.random() < 0.45)) {
          const px = cap.x + i * BIN_SIZE + Math.random() * BIN_SIZE;
          const py = cap.y - Math.random() * Math.min(h, 12);
          const count = removed > 6 ? 2 : 1;

          for (let k = 0; k < count && spawned < maxToSpawn; k++) {
            this.shedParticles.push({
              x: px + (Math.random() - 0.5) * 4,
              y: py,
              vx: vxBoost * 0.28 + (Math.random() - 0.5) * 55 + this.currentWind * 0.35,
              vy: vyBoost * 0.12 - Math.random() * 28 + 15,
              radius: 1.8 + Math.random() * Math.min(3.4, removed * 0.32 + 1.2),
              alpha: 0.75 + Math.random() * 0.25,
              life: 0,
              maxLife: 2.2 + Math.random() * 2.4,
              wobblePhase: Math.random() * Math.PI * 2
            });
            spawned++;
          }
        }
      }

      // Aşırı parçacık birikmesini önle
      if (this.shedParticles.length > 650) {
        this.shedParticles.splice(0, this.shedParticles.length - 650);
      }
    }

    _syncFlakeCount(scatterVertically) {
      const target = PRESETS[this.intensity].count;
      while (this.flakes.length < target) {
        this.flakes.push(this._createFlake(scatterVertically));
      }
      if (this.flakes.length > target) {
        this.flakes.length = target;
      }
    }

    _createFlake(randomY = false) {
      const roll = Math.random();
      let layer;
      if (roll < 0.28) layer = 0; // Uzak ince arka plan
      else if (roll < 0.84) layer = 1; // Orta katman (pencerelerle etkileşen)
      else layer = 2; // Yakın bokeh ön plan

      let radius;
      let baseSpeed;
      let opacity;
      let sprite;

      if (layer === 0) {
        radius = 1.2 + Math.random() * 1.4;
        baseSpeed = 24 + Math.random() * 22;
        opacity = 0.36 + Math.random() * 0.26;
        sprite = this.sprites.soft[0];
      } else if (layer === 1) {
        const isCrystal = Math.random() < 0.22;
        radius = isCrystal ? (3.2 + Math.random() * 2.3) : (2.0 + Math.random() * 2.1);
        baseSpeed = 42 + Math.random() * 36;
        opacity = 0.72 + Math.random() * 0.26;
        sprite = isCrystal
          ? this.sprites.crystal[Math.floor(Math.random() * this.sprites.crystal.length)]
          : this.sprites.soft[Math.floor(Math.random() * this.sprites.soft.length)];
      } else {
        radius = 5.2 + Math.random() * 4.4;
        baseSpeed = 68 + Math.random() * 48;
        opacity = 0.44 + Math.random() * 0.28;
        sprite = this.sprites.bokeh[Math.floor(Math.random() * this.sprites.bokeh.length)];
      }

      return {
        layer,
        x: Math.random() * (this.width + 120) - 60,
        y: randomY ? Math.random() * this.height : -radius * 2 - Math.random() * 40,
        radius,
        baseSpeed,
        opacity,
        sprite,
        swayAmp: (layer === 0 ? 10 : layer === 1 ? 22 : 34) * (0.6 + Math.random() * 0.8),
        swayFreq: 0.7 + Math.random() * 1.3,
        phase: Math.random() * Math.PI * 2,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.4,
        windFactor: layer === 0 ? 0.45 : layer === 1 ? 0.95 : 1.35
      };
    }

    _respawnFlake(f) {
      f.y = -f.radius * 2 - Math.random() * 24;
      // Rüzgâr yönüne göre kenarlardan da kar girsin ki ekranın bir tarafı boş kalmasın
      const windOffset = -this.currentWind * 2.5;
      f.x = Math.random() * (this.width + Math.abs(windOffset) + 80) - 40 + Math.min(0, windOffset);
      f.phase = Math.random() * Math.PI * 2;
    }

    _getMaxCapHeightAt(cap, binIndex) {
      const distLeft = binIndex * BIN_SIZE;
      const distRight = (cap.bins.length - 1 - binIndex) * BIN_SIZE;
      const edgeDist = Math.min(distLeft, distRight);
      if (edgeDist >= EDGE_TAPER_PX) return MAX_WINDOW_SNOW;
      const t = Math.max(0, edgeDist / EDGE_TAPER_PX);
      return MAX_WINDOW_SNOW * (0.5 - 0.5 * Math.cos(Math.PI * t));
    }

    _depositOnWindow(cap, hitX, radius, depositScale) {
      const localBin = Math.floor((hitX - cap.x) / BIN_SIZE);
      const bins = cap.bins;
      const len = bins.length;
      if (localBin < 0 || localBin >= len) return;

      const amount = (1.05 + radius * 0.42) * depositScale;
      // 7 bin genişliğinde yumuşak Gaussian dağılımı ile doğal kar tepesi
      const kernel = [0.14, 0.4, 0.78, 1.0, 0.78, 0.4, 0.14];
      for (let k = -3; k <= 3; k++) {
        const idx = localBin + k;
        if (idx < 0 || idx >= len) continue;
        const maxH = this._getMaxCapHeightAt(cap, idx);
        if (bins[idx] < maxH) {
          // Zirveye yaklaştıkça birikme doğal olarak yavaşlasın
          const roomRatio = Math.max(0.15, 1 - bins[idx] / (maxH + 0.01));
          bins[idx] = Math.min(maxH, bins[idx] + amount * kernel[k + 3] * roomRatio);
        }
      }
    }

    _relaxWindowCaps() {
      // Doğal kar eğimi yumuşatma (angle of repose)
      const maxSlope = 1.25;
      for (const cap of this.windowCaps.values()) {
        const bins = cap.bins;
        const len = bins.length;
        for (let i = 0; i < len - 1; i++) {
          const diff = bins[i] - bins[i + 1];
          if (diff > maxSlope) {
            const transfer = (diff - maxSlope) * 0.22;
            bins[i] -= transfer;
            bins[i + 1] += transfer;
          } else if (diff < -maxSlope) {
            const transfer = (-diff - maxSlope) * 0.22;
            bins[i] += transfer;
            bins[i + 1] -= transfer;
          }
        }
      }
    }

    update(dt) {
      if (this.paused) return;

      const clampedDt = Math.min(dt, 0.05);
      this.time += clampedDt;

      const preset = PRESETS[this.intensity];
      // Organik rüzgâr dalgası
      const gust =
        Math.sin(this.time * 0.42) * 0.6 +
        Math.sin(this.time * 1.17 + 1.3) * 0.28 +
        Math.sin(this.time * 2.3 + 0.4) * 0.12;
      this.currentWind = preset.windBase + preset.windGust * gust;

      // 1) Kar tanelerini güncelle
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        const prevY = f.y;

        const sway = Math.sin(this.time * f.swayFreq + f.phase) * f.swayAmp;
        f.x += (this.currentWind * f.windFactor + sway) * clampedDt;
        f.y += f.baseSpeed * preset.speedScale * clampedDt;
        f.angle += f.spin * clampedDt;

        // Yatay sarma
        if (f.x > this.width + 60) f.x = -50;
        else if (f.x < -60) f.x = this.width + 50;

        // Orta katman kar taneleri açık pencerelerin üst kenarlarına çarpıp biriksin
        let landedOnWindow = false;
        if (f.layer === 1 && this.windowSnowEnabled && this.activeWindows.length > 0) {
          for (let wIdx = 0; wIdx < this.activeWindows.length; wIdx++) {
            const win = this.activeWindows[wIdx];
            if (f.y < win.y - MAX_WINDOW_SNOW - 4 || prevY > win.y + 4) continue;

            // Bu X koordinatı pencerenin görünür (örtülmemiş) segmentlerinden birinde mi?
            let inSegment = false;
            for (let s = 0; s < win.segments.length; s++) {
              const seg = win.segments[s];
              if (f.x >= seg.x1 + 2 && f.x <= seg.x2 - 2) {
                inSegment = true;
                break;
              }
            }
            if (!inSegment) continue;

            const cap = this.windowCaps.get(win.id);
            if (!cap) continue;

            const binIdx = Math.min(
              cap.bins.length - 1,
              Math.max(0, Math.floor((f.x - cap.x) / BIN_SIZE))
            );
            const surfaceY = win.y - cap.bins[binIdx];

            if (prevY <= surfaceY + 4 && f.y >= surfaceY - 1) {
              this._depositOnWindow(cap, f.x, f.radius, preset.depositScale);
              this._respawnFlake(f);
              landedOnWindow = true;
              break;
            }
          }
        }

        if (landedOnWindow) continue;

        // Ekranın alt sınırına ulaştıysa (Faz 4'te kar birikintisini besleyecek)
        if (f.y > this.height + f.radius * 2) {
          if (f.layer === 1 && this.onBottomLanding) {
            this.onBottomLanding(f.x, f.radius);
          }
          this._respawnFlake(f);
        }
      }

      // 2) Pencereden dökülen / sarsılan kar parçacıklarını güncelle
      for (let i = this.shedParticles.length - 1; i >= 0; i--) {
        const p = this.shedParticles[i];
        p.life += clampedDt;
        p.vy += 175 * clampedDt; // Yerçekimi
        p.vx *= Math.pow(0.45, clampedDt); // Hava direnci
        p.x += (p.vx + Math.sin(this.time * 4 + p.wobblePhase) * 18 + this.currentWind * 0.25) * clampedDt;
        p.y += p.vy * clampedDt;

        if (p.life >= p.maxLife || p.y > this.height + 16) {
          this.shedParticles.splice(i, 1);
        }
      }

      // 3) Periyodik pencere karı yumuşatma
      this.relaxAccumulator += clampedDt;
      if (this.relaxAccumulator >= 0.08) {
        this._relaxWindowCaps();
        this.relaxAccumulator = 0;
      }
    }

    drawBackgroundSnow(ctx) {
      this._drawLayer(ctx, 0);
    }

    drawMidgroundSnow(ctx) {
      this._drawLayer(ctx, 1);
      this._drawShedParticles(ctx);
    }

    drawForegroundSnow(ctx) {
      this._drawLayer(ctx, 2);
    }

    _drawLayer(ctx, targetLayer) {
      ctx.save();
      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        if (f.layer !== targetLayer) continue;

        const size = f.radius * 2.6;
        ctx.globalAlpha = f.opacity;

        if (targetLayer === 1 && f.sprite.width === 32) {
          // Kristal taneler yavaşça dönsün
          ctx.save();
          ctx.translate(f.x, f.y);
          ctx.rotate(f.angle);
          ctx.drawImage(f.sprite, -size / 2, -size / 2, size, size);
          ctx.restore();
        } else {
          ctx.drawImage(f.sprite, f.x - size / 2, f.y - size / 2, size, size);
        }
      }
      ctx.restore();
    }

    _drawShedParticles(ctx) {
      if (!this.shedParticles.length) return;
      ctx.save();
      const sprite = this.sprites.soft[1];
      for (let i = 0; i < this.shedParticles.length; i++) {
        const p = this.shedParticles[i];
        const fade = Math.max(0, 1 - p.life / p.maxLife);
        ctx.globalAlpha = p.alpha * fade;
        const size = p.radius * 2.8;
        ctx.drawImage(sprite, p.x - size / 2, p.y - size / 2, size, size);
      }
      ctx.restore();
    }

    drawWindowSnowCaps(ctx) {
      if (!this.windowSnowEnabled || !this.activeWindows.length) return;

      ctx.save();
      // Arkadan öne doğru (ters Z-sırası) çiz ki öndeki pencerenin karı arkadakinin üstünde dursun
      for (let wIdx = this.activeWindows.length - 1; wIdx >= 0; wIdx--) {
        const win = this.activeWindows[wIdx];
        const cap = this.windowCaps.get(win.id);
        if (!cap) continue;

        const bins = cap.bins;
        const len = bins.length;

        for (let s = 0; s < win.segments.length; s++) {
          const seg = win.segments[s];
          const startBin = Math.max(0, Math.floor((seg.x1 - cap.x) / BIN_SIZE));
          const endBin = Math.min(len - 1, Math.ceil((seg.x2 - cap.x) / BIN_SIZE));
          if (endBin - startBin < 2) continue;

          // Bu segmentte görünür kar var mı?
          let maxH = 0;
          for (let i = startBin; i <= endBin; i++) {
            if (bins[i] > maxH) maxH = bins[i];
          }
          if (maxH < 0.6) continue;

          // Segment sınırlarına kırp (örtüşen ön pencerenin içine taşmasın)
          ctx.save();
          ctx.beginPath();
          ctx.rect(seg.x1, win.y - MAX_WINDOW_SNOW - 10, seg.x2 - seg.x1, MAX_WINDOW_SNOW + 20);
          ctx.clip();

          // 1) Alt temas gölgesi (pencere üst kenarına oturduğunu hissettirir)
          ctx.fillStyle = 'rgba(15, 35, 68, 0.22)';
          ctx.beginPath();
          ctx.moveTo(cap.x + startBin * BIN_SIZE, win.y + 0.5);
          for (let i = startBin; i <= endBin; i++) {
            const bx = cap.x + i * BIN_SIZE;
            const overhang = Math.min(3.8, bins[i] * 0.22);
            ctx.lineTo(bx, win.y + overhang + 1.5);
          }
          ctx.lineTo(cap.x + endBin * BIN_SIZE, win.y + 0.5);
          ctx.closePath();
          ctx.fill();

          // 2) Kar kütlesinin yumuşak spline eğrisi
          const topPoints = [];
          for (let i = startBin; i <= endBin; i++) {
            const bx = cap.x + i * BIN_SIZE;
            // Segmentin kesim kenarlarına yakınsa hafifçe yumuşat
            let h = bins[i];
            if (i === startBin || i === endBin) h *= 0.45;
            topPoints.push({ x: bx, y: win.y - h, h });
          }

          ctx.beginPath();
          ctx.moveTo(topPoints[0].x, win.y + 1);
          ctx.lineTo(topPoints[0].x, topPoints[0].y);

          for (let i = 0; i < topPoints.length - 1; i++) {
            const curr = topPoints[i];
            const next = topPoints[i + 1];
            const midX = (curr.x + next.x) * 0.5;
            const midY = (curr.y + next.y) * 0.5;
            ctx.quadraticCurveTo(curr.x, curr.y, midX, midY);
          }
          const lastPt = topPoints[topPoints.length - 1];
          ctx.lineTo(lastPt.x, lastPt.y);

          // Organik alt taşma dudağı (pencerenin üst çerçevesinden 1-3px taşan kar)
          for (let i = topPoints.length - 1; i >= 0; i--) {
            const pt = topPoints[i];
            const lip = pt.h > 1.2 ? Math.min(2.8, pt.h * 0.16 + Math.sin(pt.x * 0.08) * 0.6) : 0;
            ctx.lineTo(pt.x, win.y + Math.max(0, lip));
          }
          ctx.closePath();

          // Gerçekçi üstten aydınlatmalı kar gradyanı
          const snowGrad = ctx.createLinearGradient(0, win.y - maxH - 1, 0, win.y + 3);
          snowGrad.addColorStop(0, '#ffffff');
          snowGrad.addColorStop(0.55, '#f4f9ff');
          snowGrad.addColorStop(0.88, '#dce9f8');
          snowGrad.addColorStop(1, '#c3d7ee');
          ctx.fillStyle = snowGrad;
          ctx.fill();

          // 3) Üst sırt parlaklık çizgisi (crisp highlight)
          ctx.beginPath();
          ctx.moveTo(topPoints[0].x, topPoints[0].y + 0.5);
          for (let i = 0; i < topPoints.length - 1; i++) {
            const curr = topPoints[i];
            const next = topPoints[i + 1];
            ctx.quadraticCurveTo(curr.x, curr.y + 0.5, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5 + 0.5);
          }
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // 4) Kalın kar üzerinde hafif buz kristali parıltıları
          for (let i = 3; i < topPoints.length - 3; i += 7) {
            const pt = topPoints[i];
            if (pt.h < 6) continue;
            const glint = Math.sin(this.time * 3.1 + pt.x * 0.37);
            if (glint > 0.86) {
              const a = (glint - 0.86) / 0.14;
              ctx.fillStyle = `rgba(255, 255, 255, ${(a * 0.9).toFixed(2)})`;
              ctx.beginPath();
              ctx.arc(pt.x, pt.y + pt.h * 0.35, 1.2 + a * 0.8, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          ctx.restore();
        }
      }
      ctx.restore();
    }

    getStats() {
      let snowedWindows = 0;
      for (const cap of this.windowCaps.values()) {
        for (let i = 0; i < cap.bins.length; i++) {
          if (cap.bins[i] >= 1.0) {
            snowedWindows++;
            break;
          }
        }
      }
      return {
        flakeCount: this.flakes.length,
        shedCount: this.shedParticles.length,
        snowedWindows,
        wind: Math.round(this.currentWind)
      };
    }
  }

  window.SnowEngine = SnowEngine;
})();
