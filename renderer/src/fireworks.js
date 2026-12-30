(() => {
  // Referans görseldeki gerçekçi gece yarısı havai fişek paleti:
  // Yakut kırmızı, parlak beyaz-altın çekirdekler, sıcak şampanya altın simler ve kızıl duman parıltısı
  const PALETTES = {
    crimsonGold: {
      core: '#fffdf2',
      ray: '#ffe5a8',
      tip: '#ff243c',
      smoke: [235, 36, 56],
      flash: [255, 92, 92]
    },
    rubyBurst: {
      core: '#ffffff',
      ray: '#ffd4d8',
      tip: '#ff1e42',
      smoke: [220, 22, 52],
      flash: [255, 68, 88]
    },
    champagneBrocade: {
      core: '#ffffff',
      ray: '#ffefc2',
      tip: '#f5b841',
      smoke: [240, 148, 62],
      flash: [255, 198, 110]
    },
    roseGold: {
      core: '#fffaf0',
      ray: '#ffd9b3',
      tip: '#ff3b5c',
      smoke: [230, 58, 72],
      flash: [255, 130, 110]
    }
  };

  class FireworksEngine {
    constructor(options = {}) {
      this.width = options.width || window.innerWidth;
      this.height = options.height || window.innerHeight;
      this.audio = options.audio || null;

      this.active = false;
      this.rockets = [];
      this.sparks = [];
      this.smokeClouds = [];
      this.flashes = [];
      this.nextLaunchTimer = 0;
      this.elapsed = 0;
    }

    resize(width, height) {
      this.width = Math.max(1, width);
      this.height = Math.max(1, height);
    }

    start() {
      this.active = true;
      this.elapsed = 0;
      this.nextLaunchTimer = 0.25;

      // Açılışta görkemli çok katmanlı havai fişek salvosu!
      if (this.audio) {
        this.audio.playMidnightChime();
      }
      this._launchOpeningVolley();
    }

    stop() {
      this.active = false;
      this.nextLaunchTimer = 0;
    }

    clear() {
      this.active = false;
      this.rockets = [];
      this.sparks = [];
      this.smokeClouds = [];
      this.flashes = [];
    }

    isRunning() {
      return this.active || this.rockets.length > 0 || this.sparks.length > 0 || this.smokeClouds.length > 0;
    }

    _panForX(x) {
      return ((x / Math.max(1, this.width)) * 2 - 1) * 0.8;
    }

    _launchOpeningVolley() {
      const w = this.width;
      const h = this.height;
      // 5 farklı yükseklik ve türde eşzamanlı görkemli başlangıç
      const shots = [
        { x: w * 0.36, ty: h * 0.22, type: 'chrysanthemum', pal: PALETTES.crimsonGold, scale: 1.25, delay: 0.0 },
        { x: w * 0.65, ty: h * 0.27, type: 'rubyPeony', pal: PALETTES.rubyBurst, scale: 1.12, delay: 0.16 },
        { x: w * 0.20, ty: h * 0.36, type: 'chrysanthemum', pal: PALETTES.roseGold, scale: 0.95, delay: 0.32 },
        { x: w * 0.82, ty: h * 0.44, type: 'brocade', pal: PALETTES.champagneBrocade, scale: 1.18, delay: 0.42 },
        { x: w * 0.52, ty: h * 0.18, type: 'doubleRing', pal: PALETTES.crimsonGold, scale: 1.32, delay: 0.62 }
      ];

      for (const s of shots) {
        this._spawnRocket(s.x, s.ty, s.type, s.pal, s.scale, s.delay);
      }
      // Alt köşelerden yukarı açılan altın koni/yelpaze fişekleri (referans fotoğraftaki gibi)
      this._spawnFanBurst(w * 0.11, h * 0.82, 0.92);
      this._spawnFanBurst(w * 0.89, h * 0.80, 0.92);
    }

    _spawnRocket(targetX, targetY, burstType, palette, scale = 1.0, delay = 0) {
      const startX = targetX + (Math.random() - 0.5) * 90;
      const startY = this.height + 10;
      const flightTime = 0.58 + Math.random() * 0.28;
      const gravity = 280;
      const vx = (targetX - startX) / flightTime;
      const vy = (targetY - startY - 0.5 * gravity * flightTime * flightTime) / flightTime;

      this.rockets.push({
        x: startX,
        y: startY,
        vx,
        vy,
        gravity,
        age: -delay,
        flightTime,
        burstType,
        palette,
        scale,
        launchedAudio: false,
        trail: []
      });
    }

    _spawnRandomFirework() {
      const w = this.width;
      const h = this.height;
      const roll = Math.random();

      if (roll < 0.16) {
        // Alt-yanlardan yükselen parlak altın yelpaze/kuyruklu fişek
        const fx = Math.random() < 0.5
          ? w * (0.06 + Math.random() * 0.24)
          : w * (0.70 + Math.random() * 0.24);
        const fy = h * (0.68 + Math.random() * 0.18);
        this._spawnFanBurst(fx, fy, 0.8 + Math.random() * 0.35);
        return;
      }

      const targetX = w * (0.10 + Math.random() * 0.80);
      const targetY = h * (0.12 + Math.random() * 0.44);
      const scale = 0.78 + Math.random() * 0.52;

      let type;
      let pal;
      if (roll < 0.44) {
        type = 'chrysanthemum';
        pal = Math.random() < 0.65 ? PALETTES.crimsonGold : PALETTES.roseGold;
      } else if (roll < 0.68) {
        type = 'brocade';
        pal = PALETTES.champagneBrocade;
      } else if (roll < 0.88) {
        type = 'rubyPeony';
        pal = PALETTES.rubyBurst;
      } else {
        type = 'doubleRing';
        pal = PALETTES.crimsonGold;
      }

      this._spawnRocket(targetX, targetY, type, pal, scale, 0);
    }

    _spawnFanBurst(originX, originY, scale = 1.0) {
      const count = Math.round(18 + Math.random() * 10);
      const pal = PALETTES.champagneBrocade;
      const pan = this._panForX(originX);

      if (this.audio) {
        this.audio.playLaunch(pan);
      }

      for (let i = 0; i < count; i++) {
        const spread = ((i / (count - 1)) - 0.5) * 0.68 + (Math.random() - 0.5) * 0.08;
        const angle = -Math.PI / 2 + spread;
        const speed = (280 + Math.random() * 170) * scale;
        this.sparks.push({
          x: originX,
          y: originY,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          drag: 0.965,
          gravity: 210,
          life: 0,
          maxLife: 0.75 + Math.random() * 0.45,
          width: 2.0 + Math.random() * 1.1,
          colorCore: '#ffffff',
          colorTrail: '#ffe29c',
          colorTip: '#ffaa44',
          isGlitter: false,
          flickerPhase: Math.random() * Math.PI * 2,
          trail: [{ x: originX, y: originY }],
          maxTrail: 12
        });
      }

      this.smokeClouds.push({
        x: originX,
        y: originY - 30,
        radius: 26 * scale,
        maxRadius: 95 * scale,
        rgb: [255, 165, 80],
        alpha: 0.24,
        life: 0,
        maxLife: 0.85
      });
    }

    _explode(r) {
      const { x, y, burstType, palette, scale } = r;
      const pan = this._panForX(x);

      // Gerçekçi stereo patlama sesi
      if (this.audio) {
        this.audio.playExplosion(scale, pan);
      }

      // Referans fotoğraftaki karakteristik kırmızı/altın aydınlatmalı duman bulutu
      this.smokeClouds.push({
        x,
        y,
        radius: 18 * scale,
        maxRadius: (135 + Math.random() * 55) * scale,
        rgb: palette.smoke,
        alpha: burstType === 'brocade' ? 0.26 : 0.34,
        life: 0,
        maxLife: 1.35 + Math.random() * 0.45
      });

      // Anlık beyaz-altın çekirdek patlama parıltısı + kardan adamlara ışık yansıması
      this.flashes.push({
        x,
        y,
        radius: 120 * scale,
        rgb: palette.flash,
        intensity: Math.min(1, 0.85 * scale),
        life: 0,
        maxLife: 0.38
      });

      if (burstType === 'chrysanthemum' || burstType === 'doubleRing') {
        // Referans fotoğraftaki dev parlak beyaz-altın ışınlı, kırmızı uçlu krizantem patlaması
        const count = Math.round((92 + Math.random() * 34) * Math.min(1.25, scale));
        for (let i = 0; i < count; i++) {
          const angle = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.08;
          const speed = (170 + Math.random() * 215) * scale;
          const hasRedTip = Math.random() < 0.82;
          this.sparks.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            drag: 0.958,
            gravity: 118,
            life: 0,
            maxLife: 1.15 + Math.random() * 0.65,
            width: 1.7 + Math.random() * 1.4,
            colorCore: palette.core,
            colorTrail: palette.ray,
            colorTip: hasRedTip ? palette.tip : '#ffe6a8',
            isGlitter: false,
            flickerPhase: Math.random() * Math.PI * 2,
            trail: [{ x, y }],
            maxTrail: 13
          });
        }

        // DoubleRing için iç yoğun altın-beyaz çekirdek patlaması
        if (burstType === 'doubleRing') {
          const innerCount = 46;
          for (let i = 0; i < innerCount; i++) {
            const angle = (i / innerCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.1;
            const speed = (78 + Math.random() * 72) * scale;
            this.sparks.push({
              x,
              y,
              vx: Math.cos(angle) * speed,
              vy: Math.sin(angle) * speed,
              drag: 0.945,
              gravity: 95,
              life: 0,
              maxLife: 0.85 + Math.random() * 0.35,
              width: 2.1,
              colorCore: '#ffffff',
              colorTrail: '#ffdd88',
              colorTip: '#ff4d5a',
              isGlitter: true,
              flickerPhase: Math.random() * Math.PI * 2,
              trail: [{ x, y }],
              maxTrail: 8
            });
          }
          if (this.audio) this.audio.playCrackle(pan, 12);
        }
      } else if (burstType === 'rubyPeony') {
        // Yoğun yakut kırmızı & parlayan beyaz merkezli patlama
        const count = Math.round((84 + Math.random() * 28) * Math.min(1.2, scale));
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = (65 + Math.pow(Math.random(), 0.55) * 260) * scale;
          this.sparks.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            drag: 0.952,
            gravity: 112,
            life: 0,
            maxLife: 1.05 + Math.random() * 0.55,
            width: 1.8 + Math.random() * 1.4,
            colorCore: '#ffffff',
            colorTrail: '#ff6b7a',
            colorTip: '#ff1738',
            isGlitter: Math.random() < 0.25,
            flickerPhase: Math.random() * Math.PI * 2,
            trail: [{ x, y }],
            maxTrail: 10
          });
        }
      } else if (burstType === 'brocade') {
        // Referans fotoğraftaki sağ alt yoğun altın-şampanya simli çıtırdayan bulut!
        const count = Math.round((135 + Math.random() * 45) * Math.min(1.25, scale));
        if (this.audio) {
          this.audio.playCrackle(pan, Math.round(16 * scale));
        }
        for (let i = 0; i < count; i++) {
          const angle = Math.random() * Math.PI * 2;
          const speed = (45 + Math.pow(Math.random(), 0.6) * 255) * scale;
          const isWarmRed = Math.random() < 0.18;
          this.sparks.push({
            x,
            y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            drag: 0.935,
            gravity: 138,
            life: 0,
            maxLife: 1.35 + Math.random() * 0.85,
            width: 1.5 + Math.random() * 1.3,
            colorCore: '#fffef5',
            colorTrail: isWarmRed ? '#ff7b6b' : '#ffd884',
            colorTip: isWarmRed ? '#ff2c46' : '#f8c35c',
            isGlitter: true,
            flickerPhase: Math.random() * Math.PI * 2,
            trail: [{ x, y }],
            maxTrail: 7
          });
        }
      }

      // Aşırı parçacık birikmesini performans için sınırla
      if (this.sparks.length > 1650) {
        this.sparks.splice(0, this.sparks.length - 1650);
      }
    }

    update(dt) {
      const clampedDt = Math.min(dt, 0.05);

      if (this.active) {
        this.elapsed += clampedDt;
        this.nextLaunchTimer -= clampedDt;
        if (this.nextLaunchTimer <= 0) {
          // Zengin ve canlı üst üste binen havai fişek ritmi (referans fotoğraftaki yoğunluk)
          const burstBatch = Math.random() < 0.35 ? 2 : 1;
          for (let i = 0; i < burstBatch; i++) {
            this._spawnRandomFirework();
          }
          this.nextLaunchTimer = 0.28 + Math.random() * 0.48;
        }
      }

      // 1) Yükselen roketler
      for (let i = this.rockets.length - 1; i >= 0; i--) {
        const r = this.rockets[i];
        r.age += clampedDt;
        if (r.age < 0) continue;

        if (!r.launchedAudio) {
          r.launchedAudio = true;
          if (this.audio && Math.random() < 0.65) {
            this.audio.playLaunch(this._panForX(r.x));
          }
        }

        r.vy += r.gravity * clampedDt;
        r.x += r.vx * clampedDt;
        r.y += r.vy * clampedDt;
        r.trail.push({ x: r.x, y: r.y });
        if (r.trail.length > 9) r.trail.shift();

        if (r.age >= r.flightTime) {
          this._explode(r);
          this.rockets.splice(i, 1);
        }
      }

      // 2) Patlama kıvılcımları ve ışık izleri
      const dragPow = clampedDt * 60;
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const s = this.sparks[i];
        s.life += clampedDt;
        if (s.life >= s.maxLife) {
          this.sparks.splice(i, 1);
          continue;
        }

        const d = Math.pow(s.drag, dragPow);
        s.vx *= d;
        s.vy = s.vy * d + s.gravity * clampedDt;
        s.x += s.vx * clampedDt;
        s.y += s.vy * clampedDt;

        s.trail.push({ x: s.x, y: s.y });
        if (s.trail.length > s.maxTrail) {
          s.trail.shift();
        }
      }

      // 3) Aydınlatmalı kızıl-altın duman bulutları
      for (let i = this.smokeClouds.length - 1; i >= 0; i--) {
        const c = this.smokeClouds[i];
        c.life += clampedDt;
        if (c.life >= c.maxLife) {
          this.smokeClouds.splice(i, 1);
          continue;
        }
        const p = c.life / c.maxLife;
        c.radius = c.radius + (c.maxRadius - c.radius) * Math.min(1, clampedDt * 2.8);
        c.y -= 10 * clampedDt;
        c.currentAlpha = c.alpha * Math.pow(1 - p, 1.45);
      }

      // 4) Anlık parlama ışıkları
      for (let i = this.flashes.length - 1; i >= 0; i--) {
        const f = this.flashes[i];
        f.life += clampedDt;
        if (f.life >= f.maxLife) {
          this.flashes.splice(i, 1);
        }
      }
    }

    getAmbientFlash() {
      if (!this.flashes.length && !this.smokeClouds.length) {
        return { r: 255, g: 160, b: 100, intensity: 0 };
      }

      let totalI = 0;
      let r = 0;
      let g = 0;
      let b = 0;

      for (const f of this.flashes) {
        const fade = Math.max(0, 1 - f.life / f.maxLife);
        const w = f.intensity * fade * fade;
        r += f.rgb[0] * w;
        g += f.rgb[1] * w;
        b += f.rgb[2] * w;
        totalI += w;
      }

      for (const c of this.smokeClouds) {
        const w = (c.currentAlpha || 0) * 0.45;
        r += c.rgb[0] * w;
        g += c.rgb[1] * w;
        b += c.rgb[2] * w;
        totalI += w;
      }

      if (totalI <= 0.001) {
        return { r: 255, g: 160, b: 100, intensity: 0 };
      }

      return {
        r: Math.round(r / totalI),
        g: Math.round(g / totalI),
        b: Math.round(b / totalI),
        intensity: Math.min(1, totalI * 0.85)
      };
    }

    draw(ctx) {
      if (!this.isRunning()) return;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // 1) Kızıl-altın aydınlatmalı duman bulutları (fotoğrafik derinlik!)
      for (const c of this.smokeClouds) {
        const a = c.currentAlpha || 0;
        if (a <= 0.005) continue;
        const grad = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.radius);
        grad.addColorStop(0, `rgba(${c.rgb[0]}, ${c.rgb[1]}, ${c.rgb[2]}, ${(a * 0.85).toFixed(3)})`);
        grad.addColorStop(0.45, `rgba(${c.rgb[0]}, ${c.rgb[1]}, ${c.rgb[2]}, ${(a * 0.35).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${c.rgb[0]}, ${c.rgb[1]}, ${c.rgb[2]}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // 2) Anlık patlama çekirdek parıltıları
      for (const f of this.flashes) {
        const fade = Math.max(0, 1 - f.life / f.maxLife);
        const rad = f.radius * (0.45 + 0.65 * (1 - fade));
        const grad = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, rad);
        grad.addColorStop(0, `rgba(255, 255, 245, ${(fade * 0.92).toFixed(3)})`);
        grad.addColorStop(0.28, `rgba(${f.rgb[0]}, ${f.rgb[1]}, ${f.rgb[2]}, ${(fade * 0.58).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${f.rgb[0]}, ${f.rgb[1]}, ${f.rgb[2]}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(f.x, f.y, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // 3) Yükselen roket izleri
      ctx.lineCap = 'round';
      for (const r of this.rockets) {
        if (r.age < 0 || r.trail.length < 2) continue;
        const first = r.trail[0];
        const last = r.trail[r.trail.length - 1];
        const grad = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
        grad.addColorStop(0, 'rgba(255, 210, 130, 0)');
        grad.addColorStop(1, 'rgba(255, 248, 220, 0.95)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(first.x, first.y);
        for (let i = 1; i < r.trail.length; i++) {
          ctx.lineTo(r.trail[i].x, r.trail[i].y);
        }
        ctx.stroke();
      }

      // 4) Havai fişek ışınları, kırmızı uç incileri ve çıtırdayan altın simler
      for (let i = 0; i < this.sparks.length; i++) {
        const s = this.sparks[i];
        const p = s.life / s.maxLife;
        let alpha = Math.pow(1 - p, 1.35);

        if (s.isGlitter) {
          // Brocade simli yanıp sönme (referans fotoğraftaki parıltılı bulutlar)
          const twinkle = 0.5 + 0.5 * Math.sin(this.elapsed * 32 + s.flickerPhase);
          if (p > 0.25 && twinkle < 0.28) continue;
          alpha *= (0.45 + 0.55 * twinkle);
        }

        if (alpha <= 0.02 || s.trail.length < 2) continue;

        const tail = s.trail[0];
        const head = s.trail[s.trail.length - 1];

        // Parlayan kuyruk çizgisi
        ctx.globalAlpha = Math.min(1, alpha * 0.92);
        const lineGrad = ctx.createLinearGradient(tail.x, tail.y, head.x, head.y);
        lineGrad.addColorStop(0, 'rgba(255, 220, 160, 0)');
        lineGrad.addColorStop(0.55, s.colorTrail);
        lineGrad.addColorStop(1, p < 0.32 ? s.colorCore : s.colorTip);

        ctx.strokeStyle = lineGrad;
        ctx.lineWidth = s.width * (0.45 + 0.55 * (1 - p));
        ctx.beginPath();
        ctx.moveTo(tail.x, tail.y);
        for (let k = 1; k < s.trail.length; k++) {
          ctx.lineTo(s.trail[k].x, s.trail[k].y);
        }
        ctx.stroke();

        // Parlak kıvılcım ucu (kırmızı inci / altın sim noktası)
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.fillStyle = p < 0.22 ? '#ffffff' : s.colorTip;
        const headR = s.isGlitter ? (1.4 + (1 - p) * 1.4) : (1.5 + (1 - p) * 1.6);
        ctx.beginPath();
        ctx.arc(head.x, head.y, headR, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  window.FireworksEngine = FireworksEngine;
})();
