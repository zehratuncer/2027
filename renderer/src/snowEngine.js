(() => {
  const BIN_SIZE = 4;
  const ICON_BIN_SIZE = 3;
  const MAX_WINDOW_SNOW = 24;
  const MAX_ICON_SNOW = 11;
  const EDGE_TAPER_PX = 20;
  const ICON_EDGE_TAPER_PX = 10;
  const DISAPPEAR_GRACE_MS = 140;

  // Tam yukarıdan aşağı dengeli kar yağışı (sağa yatma yok, rüzgâr 0 merkezli hafif salınım)
  const PRESETS = {
    light: {
      count: 150,
      speedScale: 0.78,
      windBase: 0,
      windGust: 5,
      depositScale: 0.95
    },
    normal: {
      count: 320,
      speedScale: 1.0,
      windBase: 0,
      windGust: 9,
      depositScale: 1.45
    },
    blizzard: {
      count: 540,
      speedScale: 1.45,
      windBase: 0,
      windGust: 18,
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

    for (let variant = 0; variant < 2; variant++) {
      const size = 32;
      const c = createOffscreenCanvas(size);
      const g = c.getContext('2d');
      const r = size / 2;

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
      this.getBottomSurfaceY = options.getBottomSurfaceY || null;

      this.sprites = buildSnowSprites();
      this.flakes = [];
      this.shedParticles = [];
      this.windowCaps = new Map(); // windowId -> WindowCap
      this.iconCaps = new Map();   // iconId -> IconCap
      this.activeWindows = [];
      this.activeIcons = [];

      this.intensity = 'blizzard';
      this.paused = false;
      this.windowSnowEnabled = true;

      this.time = 0;
      this.currentWind = 0;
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
          this.clearAccumulatedSnow(true);
        }
        this.windowSnowEnabled = windowSnowEnabled;
      }
    }

    clearAccumulatedSnow(animateFall = true) {
      for (const cap of this.windowCaps.values()) {
        if (animateFall) {
          this._releaseCapSnow(cap, 1.0, 0, 0, BIN_SIZE);
        }
        cap.bins.fill(0);
      }
      for (const cap of this.iconCaps.values()) {
        if (animateFall) {
          this._releaseCapSnow(cap, 1.0, 0, 0, ICON_BIN_SIZE);
        }
        cap.bins.fill(0);
      }
      if (!animateFall) {
        this.windowCaps.clear();
        this.iconCaps.clear();
      }
    }

    updateSceneTargets(windows, icons, iconDrag = null, now = performance.now()) {
      this.activeWindows = windows || [];
      this.activeIcons = icons || [];
      this.activeIconDrag = iconDrag;
      if (!this.windowSnowEnabled) return;

      // 1) Açık pencere üst kenarlarını güncelle
      const seenWinIds = new Set();
      for (const win of this.activeWindows) {
        seenWinIds.add(win.id);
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

          if (speed > 10 || Math.abs(dy) > 9) {
            const shedRatio = Math.min(0.38, Math.max(0.06, (speed - 8) * 0.009 + Math.abs(dy) * 0.008));
            this._releaseCapSnow(cap, shedRatio, dx, dy, BIN_SIZE);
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

      for (const [id, cap] of this.windowCaps.entries()) {
        if (!seenWinIds.has(id)) {
          if (cap.missingSince === 0) {
            cap.missingSince = now;
          } else if (now - cap.missingSince >= DISAPPEAR_GRACE_MS) {
            this._releaseCapSnow(cap, 1.0, 0, 12, BIN_SIZE);
            this.windowCaps.delete(id);
          }
        }
      }

      // 2) Masaüstü simge ve klasörlerini güncelle (taşıma ve sallama fiziği dahil)
      const seenIconIds = new Set();
      for (const icon of this.activeIcons) {
        seenIconIds.add(icon.id);
        let cap = this.iconCaps.get(icon.id);
        const targetBins = Math.max(5, Math.ceil(icon.w / ICON_BIN_SIZE));

        if (!cap) {
          cap = {
            id: icon.id,
            x: icon.x,
            y: icon.y,
            w: icon.w,
            h: icon.h,
            dragOffsetX: 0,
            dragOffsetY: 0,
            bins: new Float32Array(targetBins)
          };
          this.iconCaps.set(icon.id, cap);
        } else {
          // Simge bırakıldığında yeni koordinata atladıysa karın bir kısmı hareketten dökülsün
          const moveDx = icon.x - cap.x;
          const moveDy = icon.y - cap.y;
          const moveDist = Math.hypot(moveDx, moveDy);
          if (moveDist > 8) {
            const dropShed = Math.min(0.65, Math.max(0.18, moveDist * 0.005));
            this._releaseCapSnow(cap, dropShed, moveDx * 0.2, moveDy * 0.15, ICON_BIN_SIZE);
          }

          cap.x = icon.x;
          cap.y = icon.y;
          cap.w = icon.w;
          cap.h = icon.h;
        }

        // Canlı sürükleme / sallama efekti: simge fareyle sallandıkça karlar anında dökülür!
        if (iconDrag && iconDrag.id === icon.id) {
          cap.dragOffsetX = iconDrag.offsetX;
          cap.dragOffsetY = iconDrag.offsetY;

          const speed = Math.hypot(iconDrag.dx, iconDrag.dy);
          if (speed > 4) {
            const shedRatio = Math.min(0.42, Math.max(0.08, (speed - 3) * 0.016));
            // Kar parçacıklarını simgenin anlık sürüklendiği (hayalet) konumundan dök
            const ghostCap = {
              x: cap.x + cap.dragOffsetX,
              y: cap.y + cap.dragOffsetY,
              bins: cap.bins
            };
            this._releaseCapSnow(ghostCap, shedRatio, iconDrag.dx * 1.15, iconDrag.dy * 0.85, ICON_BIN_SIZE);
          }
        } else {
          cap.dragOffsetX = 0;
          cap.dragOffsetY = 0;
        }
      }

      // Taşınan veya silinen simgelerin eski kayıtlarını temizle (yalnızca çok uzun süre görünmeyenleri)
      if (this.iconCaps.size > 400) {
        for (const id of this.iconCaps.keys()) {
          if (!seenIconIds.has(id)) {
            this.iconCaps.delete(id);
          }
        }
      }
    }

    _releaseCapSnow(cap, fraction, vxBoost = 0, vyBoost = 0, binSize = BIN_SIZE) {
      const bins = cap.bins;
      const len = bins.length;
      const maxToSpawn = 90;
      let spawned = 0;

      for (let i = 0; i < len; i++) {
        const h = bins[i];
        if (h < 0.7) continue;

        const removed = h * fraction;
        bins[i] = Math.max(0, h - removed);

        if (spawned < maxToSpawn && (removed > 1.2 || Math.random() < 0.45)) {
          const px = cap.x + i * binSize + Math.random() * binSize;
          const py = cap.y - Math.random() * Math.min(h, 12);
          const count = removed > 6 ? 2 : 1;

          for (let k = 0; k < count && spawned < maxToSpawn; k++) {
            this.shedParticles.push({
              x: px + (Math.random() - 0.5) * 4,
              y: py,
              vx: vxBoost * 0.25 + (Math.random() - 0.5) * 42,
              vy: vyBoost * 0.12 - Math.random() * 24 + 18,
              radius: 1.8 + Math.random() * Math.min(3.2, removed * 0.3 + 1.1),
              alpha: 0.75 + Math.random() * 0.25,
              life: 0,
              maxLife: 2.2 + Math.random() * 2.2,
              wobblePhase: Math.random() * Math.PI * 2
            });
            spawned++;
          }
        }
      }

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
      if (roll < 0.26) layer = 0;
      else if (roll < 0.84) layer = 1;
      else layer = 2;

      let radius;
      let baseSpeed;
      let opacity;
      let sprite;

      if (layer === 0) {
        radius = 1.2 + Math.random() * 1.4;
        baseSpeed = 28 + Math.random() * 22;
        opacity = 0.38 + Math.random() * 0.26;
        sprite = this.sprites.soft[0];
      } else if (layer === 1) {
        const isCrystal = Math.random() < 0.22;
        radius = isCrystal ? (3.2 + Math.random() * 2.2) : (2.0 + Math.random() * 2.0);
        baseSpeed = 46 + Math.random() * 34;
        opacity = 0.74 + Math.random() * 0.24;
        sprite = isCrystal
          ? this.sprites.crystal[Math.floor(Math.random() * this.sprites.crystal.length)]
          : this.sprites.soft[Math.floor(Math.random() * this.sprites.soft.length)];
      } else {
        radius = 5.0 + Math.random() * 4.2;
        baseSpeed = 72 + Math.random() * 44;
        opacity = 0.44 + Math.random() * 0.28;
        sprite = this.sprites.bokeh[Math.floor(Math.random() * this.sprites.bokeh.length)];
      }

      return {
        layer,
        x: Math.random() * this.width,
        y: randomY ? Math.random() * this.height : -radius * 2 - Math.random() * 40,
        radius,
        baseSpeed,
        opacity,
        sprite,
        // Hafif ve dengeli dikey salınım (sağa sürüklenme yok)
        swayAmp: (layer === 0 ? 5 : layer === 1 ? 10 : 14) * (0.6 + Math.random() * 0.7),
        swayFreq: 0.7 + Math.random() * 1.1,
        phase: Math.random() * Math.PI * 2,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 1.3,
        windFactor: layer === 0 ? 0.35 : layer === 1 ? 0.75 : 1.0
      };
    }

    _respawnFlake(f) {
      f.y = -f.radius * 2 - Math.random() * 24;
      f.x = Math.random() * this.width;
      f.phase = Math.random() * Math.PI * 2;
    }

    _getMaxCapHeightAt(binIndex, totalBins, binSize, maxSnow, taperPx) {
      const distLeft = binIndex * binSize;
      const distRight = (totalBins - 1 - binIndex) * binSize;
      const edgeDist = Math.min(distLeft, distRight);
      if (edgeDist >= taperPx) return maxSnow;
      const t = Math.max(0, edgeDist / taperPx);
      return maxSnow * (0.5 - 0.5 * Math.cos(Math.PI * t));
    }

    _depositOnWindow(cap, hitX, radius, depositScale) {
      const localBin = Math.floor((hitX - cap.x) / BIN_SIZE);
      const bins = cap.bins;
      const len = bins.length;
      if (localBin < 0 || localBin >= len) return;

      const amount = (1.05 + radius * 0.42) * depositScale;
      const kernel = [0.14, 0.4, 0.78, 1.0, 0.78, 0.4, 0.14];
      for (let k = -3; k <= 3; k++) {
        const idx = localBin + k;
        if (idx < 0 || idx >= len) continue;
        const maxH = this._getMaxCapHeightAt(idx, len, BIN_SIZE, MAX_WINDOW_SNOW, EDGE_TAPER_PX);
        if (bins[idx] < maxH) {
          const roomRatio = Math.max(0.15, 1 - bins[idx] / (maxH + 0.01));
          bins[idx] = Math.min(maxH, bins[idx] + amount * kernel[k + 3] * roomRatio);
        }
      }
    }

    _depositOnIcon(cap, hitX, radius, depositScale) {
      const localBin = Math.floor((hitX - cap.x) / ICON_BIN_SIZE);
      const bins = cap.bins;
      const len = bins.length;
      if (localBin < 0 || localBin >= len) return;

      // Masaüstü simgeleri dar olduğu için tatmin edici doğal birikme hızı
      const amount = (1.25 + radius * 0.45) * depositScale * 1.35;
      const kernel = [0.22, 0.62, 1.0, 0.62, 0.22];
      for (let k = -2; k <= 2; k++) {
        const idx = localBin + k;
        if (idx < 0 || idx >= len) continue;
        const maxH = this._getMaxCapHeightAt(idx, len, ICON_BIN_SIZE, MAX_ICON_SNOW, ICON_EDGE_TAPER_PX);
        if (bins[idx] < maxH) {
          const roomRatio = Math.max(0.18, 1 - bins[idx] / (maxH + 0.01));
          bins[idx] = Math.min(maxH, bins[idx] + amount * kernel[k + 2] * roomRatio);
        }
      }
    }

    _relaxBins(bins, maxSlope) {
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

    _relaxAllCaps() {
      for (const cap of this.windowCaps.values()) {
        this._relaxBins(cap.bins, 1.25);
      }
      for (const cap of this.iconCaps.values()) {
        this._relaxBins(cap.bins, 0.95);
      }
    }

    update(dt) {
      if (this.paused) return;

      const clampedDt = Math.min(dt, 0.05);
      this.time += clampedDt;

      const preset = PRESETS[this.intensity];
      // 0 merkezli çok hafif sağ-sol nefes alan rüzgâr (sağa doğru akmaz!)
      const gust =
        Math.sin(this.time * 0.35) * 0.65 +
        Math.sin(this.time * 0.95 + 1.4) * 0.35;
      this.currentWind = preset.windBase + preset.windGust * gust;

      for (let i = 0; i < this.flakes.length; i++) {
        const f = this.flakes[i];
        const prevY = f.y;

        const sway = Math.sin(this.time * f.swayFreq + f.phase) * f.swayAmp;
        f.x += (this.currentWind * f.windFactor + sway) * clampedDt;
        f.y += f.baseSpeed * preset.speedScale * clampedDt;
        f.angle += f.spin * clampedDt;

        if (f.x > this.width + 20) f.x = -16;
        else if (f.x < -20) f.x = this.width + 16;

        let landed = false;

        // 1) Açık pencere üst kenarlarına çarpma
        if (f.layer === 1 && this.windowSnowEnabled && this.activeWindows.length > 0) {
          for (let wIdx = 0; wIdx < this.activeWindows.length; wIdx++) {
            const win = this.activeWindows[wIdx];
            if (f.y < win.y - MAX_WINDOW_SNOW - 4 || prevY > win.y + 4) continue;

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
              landed = true;
              break;
            }
          }
        }

        if (landed) continue;

        // 2) Masaüstü klasör ve simgelerinin üstüne çarpma
        if (f.layer === 1 && this.windowSnowEnabled && this.activeIcons.length > 0) {
          for (let iIdx = 0; iIdx < this.activeIcons.length; iIdx++) {
            const icon = this.activeIcons[iIdx];
            if (f.x < icon.x || f.x > icon.x + icon.w) continue;
            if (f.y < icon.y - MAX_ICON_SNOW - 3 || prevY > icon.y + 4) continue;

            const cap = this.iconCaps.get(icon.id);
            if (!cap) continue;

            const binIdx = Math.min(
              cap.bins.length - 1,
              Math.max(0, Math.floor((f.x - cap.x) / ICON_BIN_SIZE))
            );
            const surfaceY = icon.y - cap.bins[binIdx];

            if (prevY <= surfaceY + 4 && f.y >= surfaceY - 1) {
              this._depositOnIcon(cap, f.x, f.radius, preset.depositScale);
              this._respawnFlake(f);
              landed = true;
              break;
            }
          }
        }

        if (landed) continue;

        // 3) Ekran altı kar birikintisi yüzeyine çarpıp canlı olarak biriksin
        const bottomSurfaceY = this.getBottomSurfaceY
          ? this.getBottomSurfaceY(f.x)
          : this.height;

        if (f.y >= bottomSurfaceY) {
          if ((f.layer === 1 || f.layer === 2) && this.onBottomLanding) {
            const weight = f.layer === 2 ? f.radius * 1.15 : f.radius;
            this.onBottomLanding(f.x, weight);
          }
          this._respawnFlake(f);
        }
      }

      for (let i = this.shedParticles.length - 1; i >= 0; i--) {
        const p = this.shedParticles[i];
        p.life += clampedDt;
        p.vy += 175 * clampedDt;
        p.vx *= Math.pow(0.45, clampedDt);
        p.x += (p.vx + Math.sin(this.time * 4 + p.wobblePhase) * 14) * clampedDt;
        p.y += p.vy * clampedDt;

        const bottomSurfaceY = this.getBottomSurfaceY
          ? this.getBottomSurfaceY(p.x)
          : this.height;

        if (p.y >= bottomSurfaceY) {
          if (this.onBottomLanding) {
            this.onBottomLanding(p.x, p.radius * 1.4);
          }
          this.shedParticles.splice(i, 1);
          continue;
        }

        if (p.life >= p.maxLife || p.y > this.height + 16) {
          this.shedParticles.splice(i, 1);
        }
      }

      this.relaxAccumulator += clampedDt;
      if (this.relaxAccumulator >= 0.08) {
        this._relaxAllCaps();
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

    _drawSnowCapStrip(ctx, originX, baseY, bins, startBin, endBin, binSize, maxSnow, clipX1, clipX2, isIcon) {
      let maxH = 0;
      for (let i = startBin; i <= endBin; i++) {
        if (bins[i] > maxH) maxH = bins[i];
      }
      if (maxH < 0.55) return;

      ctx.save();
      ctx.beginPath();
      ctx.rect(clipX1, baseY - maxSnow - 10, clipX2 - clipX1, maxSnow + 18);
      ctx.clip();

      // 1) Alt temas gölgesi
      ctx.fillStyle = isIcon ? 'rgba(15, 35, 68, 0.25)' : 'rgba(15, 35, 68, 0.22)';
      ctx.beginPath();
      ctx.moveTo(originX + startBin * binSize, baseY + 0.5);
      for (let i = startBin; i <= endBin; i++) {
        const bx = originX + i * binSize;
        const overhang = Math.min(isIcon ? 2.4 : 3.8, bins[i] * 0.22);
        ctx.lineTo(bx, baseY + overhang + 1.2);
      }
      ctx.lineTo(originX + endBin * binSize, baseY + 0.5);
      ctx.closePath();
      ctx.fill();

      // 2) Yumuşak spline kar tepeciği
      const topPoints = [];
      for (let i = startBin; i <= endBin; i++) {
        const bx = originX + i * binSize;
        let h = bins[i];
        if (i === startBin || i === endBin) h *= 0.45;
        topPoints.push({ x: bx, y: baseY - h, h });
      }

      ctx.beginPath();
      ctx.moveTo(topPoints[0].x, baseY + 1);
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

      for (let i = topPoints.length - 1; i >= 0; i--) {
        const pt = topPoints[i];
        const lip = pt.h > 1.0 ? Math.min(isIcon ? 2.0 : 2.8, pt.h * 0.16 + Math.sin(pt.x * 0.09) * 0.5) : 0;
        ctx.lineTo(pt.x, baseY + Math.max(0, lip));
      }
      ctx.closePath();

      const snowGrad = ctx.createLinearGradient(0, baseY - maxH - 1, 0, baseY + 3);
      snowGrad.addColorStop(0, '#ffffff');
      snowGrad.addColorStop(0.55, '#f4f9ff');
      snowGrad.addColorStop(0.88, '#dce9f8');
      snowGrad.addColorStop(1, '#c3d7ee');
      ctx.fillStyle = snowGrad;
      ctx.fill();

      // 3) Üst kenar parlaklığı
      ctx.beginPath();
      ctx.moveTo(topPoints[0].x, topPoints[0].y + 0.5);
      for (let i = 0; i < topPoints.length - 1; i++) {
        const curr = topPoints[i];
        const next = topPoints[i + 1];
        ctx.quadraticCurveTo(curr.x, curr.y + 0.5, (curr.x + next.x) * 0.5, (curr.y + next.y) * 0.5 + 0.5);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = isIcon ? 1.0 : 1.2;
      ctx.stroke();

      // 4) İnce buz kristali parıltıları
      const step = isIcon ? 5 : 7;
      for (let i = 2; i < topPoints.length - 2; i += step) {
        const pt = topPoints[i];
        if (pt.h < (isIcon ? 4 : 6)) continue;
        const glint = Math.sin(this.time * 3.1 + pt.x * 0.37);
        if (glint > 0.86) {
          const a = (glint - 0.86) / 0.14;
          ctx.fillStyle = `rgba(255, 255, 255, ${(a * 0.9).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y + pt.h * 0.35, 1.0 + a * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }

    drawDesktopIconSnowCaps(ctx) {
      if (!this.windowSnowEnabled || !this.activeIcons.length) return;
      ctx.save();
      for (let i = 0; i < this.activeIcons.length; i++) {
        const icon = this.activeIcons[i];
        const cap = this.iconCaps.get(icon.id);
        if (!cap || cap.bins.length < 2) continue;

        // Simge sürükleniyorsa kalan kar şapkası da anlık olarak simgenin üstünde hareket etsin
        const drawX = cap.x + (cap.dragOffsetX || 0);
        const drawY = icon.y + (cap.dragOffsetY || 0);

        this._drawSnowCapStrip(
          ctx,
          drawX,
          drawY,
          cap.bins,
          0,
          cap.bins.length - 1,
          ICON_BIN_SIZE,
          MAX_ICON_SNOW,
          drawX - 1,
          drawX + icon.w + 1,
          true
        );
      }
      ctx.restore();
    }

    drawWindowSnowCaps(ctx) {
      if (!this.windowSnowEnabled || !this.activeWindows.length) return;

      ctx.save();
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

          this._drawSnowCapStrip(
            ctx,
            cap.x,
            win.y,
            bins,
            startBin,
            endBin,
            BIN_SIZE,
            MAX_WINDOW_SNOW,
            seg.x1,
            seg.x2,
            false
          );
        }
      }
      ctx.restore();
    }

    getStats() {
      return {
        flakeCount: this.flakes.length,
        shedCount: this.shedParticles.length,
        iconCount: this.activeIcons.length,
        wind: Math.round(this.currentWind)
      };
    }
  }

  window.SnowEngine = SnowEngine;
})();
