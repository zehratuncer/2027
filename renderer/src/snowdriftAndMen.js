(() => {
  const DRIFT_BIN_SIZE = 6;
  const MAX_LIVE_SNOW = 82;

  const MIN_SNOWBALL_R = 10;
  const MAX_SNOWBALL_R = 46;
  const STACK_BASE_MIN_R = 22;
  const STACK_TOP_MIN_R = 15;
  const MAX_SNOWBALLS = 20;
  const MAX_SNOWMEN = 14;

  const SNOWMAN_CATALOG = [
    {
      key: 'classic',
      src: './assets/snowman_classic.png',
      bodySrc: './assets/snowman_classic_body.png',
      hatSrc: './assets/snowman_classic_hat.png',
      hatPivotX: 0.48,
      hatPivotY: 0.18
    },
    {
      key: 'beanie',
      src: './assets/snowman_beanie.png',
      bodySrc: './assets/snowman_beanie_body.png',
      hatSrc: './assets/snowman_beanie_hat.png',
      hatPivotX: 0.52,
      hatPivotY: 0.18
    },
    {
      key: 'small',
      src: './assets/snowman_small.png',
      bodySrc: './assets/snowman_small_body.png',
      hatSrc: './assets/snowman_small_hat.png',
      hatPivotX: 0.48,
      hatPivotY: 0.22
    },
    {
      key: 'santa',
      src: './assets/snowman_santa.png',
      bodySrc: './assets/snowman_santa_body.png',
      hatSrc: './assets/snowman_santa_hat.png',
      hatPivotX: 0.53,
      hatPivotY: 0.18
    },
    {
      key: 'cool',
      src: './assets/snowman_cool.png',
      bodySrc: './assets/snowman_cool_body.png',
      hatSrc: './assets/snowman_cool_hat.png',
      hatPivotX: 0.49,
      hatPivotY: 0.16
    }
  ];

  // Her 3B kardan adam görseli için ölçülmüş tam göz koordinatları (doğal göz kırpma animasyonu için)
  const SNOWMAN_EYES = {
    classic: { lx: 0.396, ly: 0.279, rx: 0.538, ry: 0.284, r: 0.036 },
    beanie:  { lx: 0.464, ly: 0.261, rx: 0.596, ry: 0.264, r: 0.036 },
    small:   { lx: 0.393, ly: 0.338, rx: 0.549, ry: 0.337, r: 0.038 },
    santa:   { lx: 0.460, ly: 0.262, rx: 0.582, ry: 0.261, r: 0.036 }
  };

  const HIT_REACTIONS = [
    'Ah! 😣',
    'Ayy! Soğuk! ❄',
    'Hey! ⛄',
    'Of! Burnuma geldi! 🥕',
    'Yaa! 😅',
    'Brrr! 🥶'
  ];

  const THROW_LINES = [
    '🎯 Yakala!',
    '❄ Geliyor!',
    '😈 Al bakalım!',
    '⛄ Sıra sende!'
  ];

  class SnowdriftAndMen {
    constructor(options = {}) {
      this.width = options.width || window.innerWidth;
      this.height = options.height || window.innerHeight;
      this.enabled = true;
      this.time = 0;
      this.onSnowmanCreated = options.onSnowmanCreated || null;
      this.onLayoutChange = options.onLayoutChange || null;

      // Faz 5 havai fişek ışık yansıması kancası
      this.ambientFlash = { r: 255, g: 180, b: 120, intensity: 0 };

      // 0'dan başlayıp yağan karla canlı biriken alt kar örtüsü
      this.liveDrift = new Float32Array(0);
      this.glints = [];

      // Etkileşimli nesneler
      this.images = {};
      this.snowmen = [];
      this.snowballs = [];
      this.burstParticles = [];
      this.nextId = 1;
      this.nextBuiltCatalogIdx = 0;

      // Fare sürükleme & hedefleme durumu
      this.dragState = null; // { type: 'snowman'|'snowball', item, offsetX, offsetY, lastX, lastY, vx, vy, stackTarget }
      this.hoverState = null; // { type: 'snowman'|'snowball'|'drift', item }
      this.cursorPos = { x: -9999, y: -9999 };
      this.partyDanceAll = false; // 2027 havai fişek kutlamasında tüm kardan adamlar neşeyle dans eder!
      this.walkEnabled = true;    // Paytak paytak yürüme & selamlaşma özelliği
      this.snowballFightEnabled = true; // Mini kartopu savaşı
      this.nextAutoFightTimer = 14 + Math.random() * 14;

      this._loadCatalogImages();
      this._rebuildDrifts();
      this._initDefaultSnowmen();
    }

    _loadCatalogImages() {
      for (const entry of SNOWMAN_CATALOG) {
        const record = {
          img: null,
          loaded: false,
          bodyImg: null,
          bodyLoaded: false,
          hatImg: null,
          hatLoaded: false,
          hatPivotX: entry.hatPivotX || 0.5,
          hatPivotY: entry.hatPivotY || 0.18
        };
        const img = new Image();
        img.onload = () => {
          record.img = img;
          record.loaded = true;
        };
        img.src = entry.src;

        if (entry.bodySrc && entry.hatSrc) {
          const bImg = new Image();
          bImg.onload = () => {
            record.bodyImg = bImg;
            record.bodyLoaded = true;
          };
          bImg.src = entry.bodySrc;

          const hImg = new Image();
          hImg.onload = () => {
            record.hatImg = hImg;
            record.hatLoaded = true;
          };
          hImg.src = entry.hatSrc;
        }

        this.images[entry.key] = record;
      }
    }

    _initDefaultSnowmen() {
      this.snowmen = [
        this._makeSnowman('classic', this.width * 0.23, this.height + 4, 1.08, true, 0.2),
        this._makeSnowman('beanie', this.width * 0.765, this.height + 4, 0.98, true, 2.1),
        this._makeSnowman('small', this.width * 0.872, this.height + 4, 0.72, true, 4.0)
      ];
    }

    _makeSnowman(key, x, y, sizeScale, grounded = true, swayPhase = Math.random() * Math.PI * 2, popAnim = 0) {
      return {
        id: this.nextId++,
        key,
        x,
        y,
        xFrac: x / Math.max(1, this.width),
        sizeScale,
        grounded,
        swayAmp: key === 'small' ? 0.012 : 0.009,
        swaySpeed: key === 'small' ? 1.28 : 1.0,
        swayPhase,
        dragTilt: 0,
        lookTilt: 0,
        popAnim,
        // Canlı animasyon durumları
        dancing: false,
        canWalk: true,
        walkState: 'idle', // 'idle' | 'walking' | 'greeting'
        walkTargetX: null,
        walkSpeed: 34 + Math.random() * 14,
        walkPhase: Math.random() * Math.PI * 2,
        walkStepAcc: 0,
        nextWalkTimer: 3.0 + Math.random() * 5.0,
        greetTimer: 0,
        greetDuration: 2.4,
        greetDir: 0,
        greetCooldown: 0,
        greetText: '',
        greetDelay: 0,
        // Kartopu savaşı ve konuşma/tepki balonu durumu
        bubble: null, // { text, timer, duration, delay, style: 'greet'|'hit'|'play' }
        throwAnim: 0, // 1 -> 0 fırlatma hareketi
        throwDir: 1,
        pendingThrow: null, // { targetId, delay, remainingVolleys }
        // Ayrı 3B katmanlı şapka animasyonu ('salute' | 'wind' | 'pop')
        hatAnim: null, // { mode, timer, duration, dir }
        nextAutoHatWind: 20 + Math.random() * 24,
        hopAnim: 0,      // 1 -> 0 mutlu zıplama
        shiverAnim: 0,   // 1 -> 0 üşüme titremesi
        wobbleAnim: 0,   // 1 -> 0 kartopu çarpma tepkisi
        wobbleDir: 1,
        blinkTimer: 2.0 + Math.random() * 4.5,
        blinkProgress: 0,
        nextAutoShiver: 18 + Math.random() * 26
      };
    }

    setWalkEnabled(enabled) {
      this.walkEnabled = Boolean(enabled);
      if (!this.walkEnabled) {
        for (const sm of this.snowmen) {
          if (sm.walkState === 'walking') {
            sm.walkState = 'idle';
            sm.walkTargetX = null;
          }
        }
      }
    }

    setSnowballFightEnabled(enabled) {
      this.snowballFightEnabled = Boolean(enabled);
      if (!this.snowballFightEnabled) {
        for (const sm of this.snowmen) {
          sm.pendingThrow = null;
        }
      }
    }

    _showBubble(sm, text, style = 'greet', duration = 2.0, delay = 0) {
      sm.bubble = {
        text,
        style,
        timer: duration,
        duration,
        delay
      };
    }

    _launchSnowballAtSnowman(thrower, target, remainingVolleys = 0, isRetaliation = false) {
      if (!thrower || !target || thrower === target) return false;
      const boxA = this._getSnowmanBox(thrower);
      const boxB = this._getSnowmanBox(target);

      const dir = boxB.anchorX >= boxA.anchorX ? 1 : -1;
      const startX = boxA.anchorX + dir * boxA.w * 0.34;
      const startY = boxA.anchorY - boxA.h * 0.54;
      const targetX = boxB.anchorX + (Math.random() - 0.5) * boxB.w * 0.16;
      const targetY = boxB.anchorY - boxB.h * (0.48 + Math.random() * 0.22);

      const dist = Math.abs(targetX - startX);
      const flightTime = Math.max(0.52, Math.min(1.18, 0.44 + dist / 980));
      const gravity = 820;

      // Hava sürtünmesini dengeleyen parabolik atış hesabı
      const vx = ((targetX - startX) / flightTime) * 1.07;
      const vy = (targetY - startY - 0.5 * gravity * flightTime * flightTime) / flightTime;

      thrower.throwAnim = 1.0;
      thrower.throwDir = dir;
      thrower.walkState = 'idle';
      thrower.walkTargetX = null;

      const line = isRetaliation
        ? (Math.random() < 0.5 ? '😈 Al bakalım!' : '⛄ Sıra bende!')
        : THROW_LINES[Math.floor(Math.random() * THROW_LINES.length)];
      this._showBubble(thrower, line, 'play', 1.65, 0);

      this.snowballs.push({
        id: this.nextId++,
        x: startX,
        y: startY,
        r: 10.5 + Math.random() * 3.5,
        vx,
        vy,
        rollAngle: 0,
        ignoreSnowmanId: thrower.id,
        fromSnowmanId: thrower.id,
        fightRemainingVolleys: remainingVolleys,
        state: 'flying'
      });

      if (this.snowballs.length > MAX_SNOWBALLS) {
        this.snowballs.splice(0, this.snowballs.length - MAX_SNOWBALLS);
      }
      this._spawnPowder(startX, startY, dir * 45, -45, 8);
      return true;
    }

    startSnowballFightFrom(throwerId) {
      const thrower = this.snowmen.find((s) => s.id === throwerId);
      if (!thrower || this.snowmen.length < 2) return false;
      const others = this.snowmen.filter((o) => o !== thrower && (!this.dragState || this.dragState.item !== o));
      if (others.length === 0) return false;

      // Çok bitişik olmayan uygun bir hedef seç (yoksa en uzağı seç)
      const spaced = others.filter((o) => Math.abs(o.x - thrower.x) >= 160);
      const pool = spaced.length > 0 ? spaced : others;
      const target = pool[Math.floor(Math.random() * pool.length)];

      const volleys = 2 + Math.floor(Math.random() * 3); // 2-4 karşılıklı atış!
      return this._launchSnowballAtSnowman(thrower, target, volleys, false);
    }

    _pickWalkTargetX(sm, preferBuddy = false) {
      const minX = Math.max(120, this.width * 0.14);
      const maxX = Math.min(this.width - 70, this.width * 0.92);

      // %45 ihtimalle (veya istendiğinde) bir kardan adam arkadaşını ziyarete yürüsün!
      const buddies = this.snowmen.filter((o) => o !== sm && o.grounded && (!this.dragState || this.dragState.item !== o));
      if (buddies.length > 0 && (preferBuddy || Math.random() < 0.45)) {
        // En yakın (ama zaten çok bitişik olmayan) arkadaşı seç
        let chosen = buddies[Math.floor(Math.random() * buddies.length)];
        if (preferBuddy) {
          chosen = buddies.reduce((best, cur) => (
            Math.abs(cur.x - sm.x) < Math.abs(best.x - sm.x) ? cur : best
          ), buddies[0]);
        }
        const side = sm.x <= chosen.x ? -1 : 1;
        const stopX = chosen.x + side * 148;
        return Math.max(minX, Math.min(maxX, stopX));
      }

      const dist = 110 + Math.random() * 240;
      let dir = Math.random() < 0.5 ? -1 : 1;
      if (sm.x - minX < 110) dir = 1;
      else if (maxX - sm.x < 110) dir = -1;
      return Math.max(minX, Math.min(maxX, sm.x + dir * dist));
    }

    _triggerGreetingPair(smA, smB) {
      const greetPairs = [
        ['👋 Selam!', '👋 Merhaba!'],
        ['👋 Hey dostum!', '⛄ Selam!'],
        ['❄ Merhaba!', '✨ Hoş geldin!'],
        ['👋 Naber?', '😄 Çok iyiyim!']
      ];
      const [textA, textB] = greetPairs[Math.floor(Math.random() * greetPairs.length)];
      const dirA = smB.x >= smA.x ? 1 : -1;

      smA.walkState = 'greeting';
      smA.walkTargetX = null;
      smA.greetDuration = 2.5;
      smA.greetTimer = 2.5;
      smA.greetDir = dirA;
      smA.greetCooldown = 8;
      smA.greetText = textA;
      smA.greetDelay = 0;
      smA.hopAnim = Math.max(smA.hopAnim, 0.85);
      smA.blinkProgress = 1.0;
      // Selamlaşırken tüm kardan adamların şapkaları/bereleri neşeyle havaya fırlayıp selam verir!
      this.triggerHatAnim(smA, smA.key === 'classic' ? 'salute' : 'pop', false);

      smB.walkState = 'greeting';
      smB.walkTargetX = null;
      smB.greetDuration = 2.5;
      smB.greetTimer = 2.5;
      smB.greetDir = -dirA;
      smB.greetCooldown = 8;
      smB.greetText = textB;
      smB.greetDelay = 0.25;
      smB.hopAnim = Math.max(smB.hopAnim, 0.85);
      smB.blinkProgress = 1.0;
      this.triggerHatAnim(smB, smB.key === 'classic' ? 'salute' : 'pop', false);

      const boxA = this._getSnowmanBox(smA);
      const boxB = this._getSnowmanBox(smB);
      const midX = (boxA.anchorX + boxB.anchorX) * 0.5;
      const midY = Math.min(boxA.anchorY - boxA.h * 0.65, boxB.anchorY - boxB.h * 0.65);
      this._spawnMagicBurst(midX, midY, 26);
    }

    setPartyDanceMode(active) {
      this.partyDanceAll = Boolean(active);
      if (active) {
        for (const sm of this.snowmen) {
          sm.hopAnim = 0.9;
        }
      }
    }

    getSnowmanAt(px, py) {
      const hit = this.hitTest(px, py);
      if (hit && hit.type === 'snowman') {
        return hit.item;
      }
      return null;
    }

    handleDoubleClick(px, py) {
      const sm = this.getSnowmanAt(px, py);
      if (!sm) return false;
      this.triggerSnowmanHop(sm.id);
      return true;
    }

    triggerHatAnim(sm, mode = 'salute', showReaction = true) {
      if (!sm) return false;
      const box = this._getSnowmanBox(sm);
      const isClassic = sm.key === 'classic';
      const dir = Math.random() < 0.5 ? 1 : -1;

      if (mode === 'wind') {
        sm.hatAnim = { mode: 'wind', timer: 1.55, duration: 1.55, dir };
        sm.blinkProgress = 1.0;
        this._spawnPowder(box.anchorX, box.anchorY - box.h * 0.82, dir * 130, -55, 16);
        if (showReaction) {
          this._showBubble(sm, isClassic ? '💨 Az kalsın uçuyordu!' : '💨 Berem uçuyordu!', 'play', 1.9, 0.1);
        }
      } else if (mode === 'pop') {
        sm.hatAnim = { mode: 'pop', timer: 1.15, duration: 1.15, dir };
        this._spawnPowder(box.anchorX, box.anchorY - box.h * 0.84, 0, -90, 10);
      } else {
        // Berelilerde eğlenceli fırlamalı selam, klasikte zarif beyefendi şapka selamı
        sm.hatAnim = {
          mode: isClassic ? 'salute' : 'pop',
          timer: isClassic ? 1.5 : 1.2,
          duration: isClassic ? 1.5 : 1.2,
          dir: isClassic ? 1 : dir
        };
        sm.blinkProgress = 1.0;
        this._spawnMagicBurst(box.anchorX + box.w * 0.06, box.anchorY - box.h * 0.90, 12);
        if (showReaction) {
          this._showBubble(sm, isClassic ? '🎩 Saygılar!' : '👋 Selamlar!', 'greet', 1.75, 0);
        }
      }
      return true;
    }

    executeSnowmanCommand(id, cmd, payload = {}) {
      const sm = this.snowmen.find((s) => s.id === id);
      if (!sm) return null;

      if (cmd === 'delete') {
        const box = this._getSnowmanBox(sm);
        this._spawnMagicBurst(box.anchorX, box.anchorY - box.h * 0.45, 34);
        this.snowmen = this.snowmen.filter((s) => s.id !== id);
        if (this.dragState && this.dragState.item === sm) this.dragState = null;
        this._notifyLayoutChange();
        return 'deleted';
      }

      if (cmd === 'set-style' && payload.key && this.images[payload.key]) {
        sm.key = payload.key;
        sm.popAnim = 0.95;
        const box = this._getSnowmanBox(sm);
        this._spawnMagicBurst(box.anchorX, box.anchorY - box.h * 0.5, 24);
        this._notifyLayoutChange();
        return 'styled';
      }

      if (cmd === 'random-style') {
        const others = SNOWMAN_CATALOG.map((c) => c.key).filter((k) => k !== sm.key);
        sm.key = others[Math.floor(Math.random() * others.length)];
        sm.popAnim = 0.95;
        const box = this._getSnowmanBox(sm);
        this._spawnMagicBurst(box.anchorX, box.anchorY - box.h * 0.5, 24);
        this._notifyLayoutChange();
        return 'styled';
      }

      if (cmd === 'hop') {
        this.triggerSnowmanHop(id);
        return 'animated';
      }

      if (cmd === 'walk-now') {
        sm.grounded = true;
        sm.canWalk = true;
        sm.dancing = false;
        sm.walkState = 'walking';
        sm.walkTargetX = this._pickWalkTargetX(sm, false);
        sm.nextWalkTimer = 0;
        return 'walk-now';
      }

      if (cmd === 'greet-nearest') {
        const others = this.snowmen.filter((o) => o !== sm);
        if (others.length === 0) return null;
        const nearest = others.reduce((best, cur) => (
          Math.abs(cur.x - sm.x) < Math.abs(best.x - sm.x) ? cur : best
        ), others[0]);
        sm.greetCooldown = 0;
        nearest.greetCooldown = 0;
        if (Math.abs(nearest.x - sm.x) <= 230) {
          this._triggerGreetingPair(sm, nearest);
          return 'greet-now';
        }
        sm.grounded = true;
        sm.canWalk = true;
        sm.dancing = false;
        sm.walkState = 'walking';
        sm.walkTargetX = this._pickWalkTargetX(sm, true);
        return 'walk-to-greet';
      }

      if (cmd === 'start-fight') {
        const started = this.startSnowballFightFrom(id);
        return started ? 'fight-started' : 'fight-need-two';
      }

      if (cmd === 'hat-tip') {
        this.triggerHatAnim(sm, 'salute', true);
        return 'hat-tip';
      }

      if (cmd === 'hat-wind') {
        this.triggerHatAnim(sm, 'wind', true);
        return 'hat-wind';
      }

      if (cmd === 'toggle-walk') {
        sm.canWalk = !sm.canWalk;
        if (!sm.canWalk && sm.walkState === 'walking') {
          sm.walkState = 'idle';
          sm.walkTargetX = null;
        }
        this._notifyLayoutChange();
        return sm.canWalk ? 'walk-on' : 'walk-off';
      }

      if (cmd === 'toggle-dance') {
        sm.dancing = !sm.dancing;
        if (sm.dancing) this.triggerSnowmanHop(id);
        this._notifyLayoutChange();
        return sm.dancing ? 'dance-on' : 'dance-off';
      }

      if (cmd === 'shiver') {
        sm.shiverAnim = 1.0;
        const box = this._getSnowmanBox(sm);
        this._spawnPowder(box.anchorX, box.anchorY - box.h * 0.65, 0, -40, 14);
        return 'animated';
      }

      if (cmd === 'snow-fountain') {
        const box = this._getSnowmanBox(sm);
        sm.hopAnim = 0.85;
        // Kardan adam neşeyle etrafa kar tozu ve küçük kartopları fırlatır!
        this._spawnMagicBurst(box.anchorX, box.anchorY - box.h * 0.65, 36);
        for (let k = 0; k < 4; k++) {
          const ang = -Math.PI * (0.22 + Math.random() * 0.56);
          const spd = 460 + Math.random() * 260;
          this.snowballs.push({
            id: this.nextId++,
            x: box.anchorX + (Math.random() - 0.5) * 20,
            y: box.anchorY - box.h * 0.72,
            r: 9 + Math.random() * 5,
            vx: Math.cos(ang) * spd,
            vy: Math.sin(ang) * spd,
            rollAngle: 0,
            ignoreSnowmanId: sm.id,
            state: 'flying'
          });
        }
        if (this.snowballs.length > MAX_SNOWBALLS) {
          this.snowballs.splice(0, this.snowballs.length - MAX_SNOWBALLS);
        }
        return 'animated';
      }

      if (cmd === 'resize') {
        if (typeof payload.absolute === 'number') {
          sm.sizeScale = payload.absolute;
        } else if (typeof payload.factor === 'number') {
          sm.sizeScale = Math.max(0.52, Math.min(1.55, sm.sizeScale * payload.factor));
        }
        sm.popAnim = 0.55;
        this._notifyLayoutChange();
        return 'resized';
      }

      return null;
    }

    triggerSnowmanHop(id) {
      const sm = this.snowmen.find((s) => s.id === id);
      if (!sm) return;
      sm.hopAnim = 1.0;
      const box = this._getSnowmanBox(sm);
      this._spawnPowder(box.anchorX, box.anchorY - 8, 0, -75, 14);
    }

    applySavedSnowmen(list) {
      if (!Array.isArray(list) || list.length === 0) return;
      const validKeys = new Set(['classic', 'beanie', 'small', 'santa', 'cool']);
      const restored = [];
      for (const item of list.slice(0, MAX_SNOWMEN)) {
        if (!item || !validKeys.has(item.key)) continue;
        const x = Math.max(24, Math.min(this.width - 24, (Number(item.xFrac) || 0.5) * this.width));
        const grounded = Boolean(item.grounded);
        const y = grounded
          ? this._groundedAnchorY(x)
          : Math.max(60, Math.min(this.height + 8, (Number(item.yFrac) || 0.95) * this.height));
        const scale = Math.max(0.52, Math.min(1.55, Number(item.sizeScale) || 1.0));
        const sm = this._makeSnowman(item.key, x, y, scale, grounded);
        sm.dancing = Boolean(item.dancing);
        sm.canWalk = item.canWalk !== false;
        restored.push(sm);
      }
      if (restored.length > 0) {
        this.snowmen = restored;
      }
    }

    getSnowmenLayoutSnapshot() {
      return this.snowmen.map((sm) => ({
        key: sm.key,
        xFrac: Number((sm.x / Math.max(1, this.width)).toFixed(4)),
        yFrac: Number((sm.y / Math.max(1, this.height)).toFixed(4)),
        sizeScale: Number(sm.sizeScale.toFixed(3)),
        grounded: Boolean(sm.grounded),
        dancing: Boolean(sm.dancing),
        canWalk: sm.canWalk !== false
      }));
    }

    _notifyLayoutChange() {
      if (this.onLayoutChange) {
        this.onLayoutChange(this.getSnowmenLayoutSnapshot());
      }
    }

    resetSnowmen() {
      this.dragState = null;
      this.snowballs = [];
      this._initDefaultSnowmen();
    }

    resize(width, height) {
      const prevW = Math.max(1, this.width);
      this.width = Math.max(1, width);
      this.height = Math.max(1, height);
      this._rebuildDrifts();

      for (const sm of this.snowmen) {
        sm.x = (sm.x / prevW) * this.width;
        if (sm.grounded) {
          sm.y = this._groundedAnchorY(sm.x);
        } else {
          sm.y = Math.min(this.height + 4, Math.max(40, sm.y));
        }
      }
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      if (!this.enabled) {
        this.dragState = null;
        this.hoverState = null;
      }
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

    isDragging() {
      return Boolean(this.dragState);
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

    _scoopSnow(centerX, depthAmount, spreadBins = 4) {
      if (this.liveDrift.length === 0) return 0;
      const bin = Math.floor(centerX / DRIFT_BIN_SIZE);
      let scooped = 0;
      for (let k = -spreadBins; k <= spreadBins; k++) {
        const idx = bin + k;
        if (idx < 0 || idx >= this.liveDrift.length) continue;
        const falloff = Math.cos((k / (spreadBins + 1)) * (Math.PI / 2));
        const take = Math.min(this.liveDrift[idx], depthAmount * falloff);
        this.liveDrift[idx] -= take;
        scooped += take;
      }
      return scooped;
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

    _groundedAnchorY(x) {
      const localSnow = this.getSnowHeightAt(x);
      return this.height - Math.max(0, localSnow * 0.58) + 4;
    }

    _getSnowmanBox(sm) {
      const rec = this.images[sm.key];
      const baseHeight = Math.min(238, Math.max(150, this.height * 0.215));
      const h = baseHeight * sm.sizeScale;
      const aspect = (rec && rec.loaded && rec.img)
        ? rec.img.naturalWidth / Math.max(1, rec.img.naturalHeight)
        : 0.78;
      const w = h * aspect;
      const anchorY = (this.dragState && this.dragState.item === sm)
        ? sm.y
        : (sm.grounded ? this._groundedAnchorY(sm.x) : sm.y);
      return {
        x: sm.x - w / 2,
        y: anchorY - h,
        w,
        h,
        anchorX: sm.x,
        anchorY
      };
    }

    hitTest(px, py, activeWindows = []) {
      if (!this.enabled) return null;

      // 1) Kar topları (en üstte kolay tutulsun)
      for (let i = this.snowballs.length - 1; i >= 0; i--) {
        const b = this.snowballs[i];
        const dist = Math.hypot(px - b.x, py - b.y);
        if (dist <= b.r + 8) {
          return { type: 'snowball', item: b };
        }
      }

      // 2) Kardan adamlar (önce son oluşturulanlar / üsttekiler)
      for (let i = this.snowmen.length - 1; i >= 0; i--) {
        const sm = this.snowmen[i];
        const box = this._getSnowmanBox(sm);
        const padX = box.w * 0.14;
        if (px >= box.x + padX && px <= box.x + box.w - padX &&
            py >= box.y + 4 && py <= box.y + box.h) {
          return { type: 'snowman', item: sm };
        }
      }

      // Ekranın en alt 12px şeridinde etkileşimi tetikleme ki gizli Windows görev çubuğu fareyle kolayca açılsın
      if (py >= this.height - 12) {
        return null;
      }

      // 3) Yerde biriken kar örtüsü (açık bir pencere üstünü kapatmıyorsa avuçlanabilir)
      const snowH = this.getSnowHeightAt(px);
      if (snowH >= 3 && py >= this.height - snowH - 14 && py <= this.height - 12) {
        let coveredByWindow = false;
        for (let i = 0; i < activeWindows.length; i++) {
          const w = activeWindows[i];
          if (px >= w.x && px <= w.x + w.w && py >= w.y && py <= w.y + w.h) {
            coveredByWindow = true;
            break;
          }
        }
        if (!coveredByWindow) {
          return { type: 'drift', item: null };
        }
      }

      return null;
    }

    handlePointerMove(px, py, now = performance.now(), activeWindows = []) {
      this.cursorPos.x = px;
      this.cursorPos.y = py;
      if (!this.enabled) return { interactive: false, cursor: 'default' };

      if (this.dragState) {
        const ds = this.dragState;
        const dtMs = Math.max(8, now - ds.lastTime);
        const dx = px - ds.lastX;
        const dy = py - ds.lastY;

        // Yumuşatılmış anlık fırlatma hızı (px/sn)
        const instVx = (dx / dtMs) * 1000;
        const instVy = (dy / dtMs) * 1000;
        ds.vx = ds.vx * 0.55 + instVx * 0.45;
        ds.vy = ds.vy * 0.55 + instVy * 0.45;
        ds.lastX = px;
        ds.lastY = py;
        ds.lastTime = now;

        if (ds.type === 'snowman') {
          const sm = ds.item;
          ds.movedDist = (ds.movedDist || 0) + Math.hypot(dx, dy);
          if (ds.movedDist >= 6) {
            sm.x = Math.max(24, Math.min(this.width - 24, px + ds.offsetX));
            sm.y = Math.max(60, Math.min(this.height + 8, py + ds.offsetY));
            sm.grounded = false;
            sm.dragTilt = Math.max(-0.22, Math.min(0.22, ds.vx * 0.00022));
          }
        } else if (ds.type === 'snowball') {
          const b = ds.item;
          b.x = Math.max(b.r, Math.min(this.width - b.r, px + ds.offsetX));
          b.y = Math.max(b.r, Math.min(this.height - b.r * 0.4, py + ds.offsetY));
          b.vx = 0;
          b.vy = 0;
          b.state = 'held';

          // Yerde kar üzerinde sürükleniyorsa yuvarlanıp büyüsün!
          const snowH = this.getSnowHeightAt(b.x);
          const groundY = this.height - snowH;
          const distFromSnow = groundY - (b.y + b.r);
          const horizMove = Math.abs(dx);

          if (horizMove > 0.6 && distFromSnow < 52 && snowH >= 1.5 && b.r < MAX_SNOWBALL_R) {
            b.rollAngle += dx / Math.max(8, b.r);
            const scooped = this._scoopSnow(b.x, Math.min(3.5, horizMove * 0.11), 3);
            const growth = (horizMove * 0.055) + scooped * 0.045;
            b.r = Math.min(MAX_SNOWBALL_R, b.r + growth);

            // Yuvarlanırken hafif kar tozu kıvılcımı
            if (Math.random() < 0.45) {
              this._spawnPowder(b.x - Math.sign(dx) * b.r * 0.6, b.y + b.r * 0.7, -dx * 2.5, -35 - Math.random() * 40, 2);
            }
          } else {
            b.rollAngle += dx * 0.025;
          }

          // Başka bir büyük kartopunun üstüne koymaya hazır mı?
          ds.stackTarget = this._findStackTarget(b);
        }

        return { interactive: true, cursor: 'grabbing' };
      }

      const hit = this.hitTest(px, py, activeWindows);
      this.hoverState = hit;
      return {
        interactive: Boolean(hit),
        cursor: hit ? 'grab' : 'default'
      };
    }

    handlePointerDown(px, py, now = performance.now(), activeWindows = []) {
      if (!this.enabled) return false;

      const hit = this.hitTest(px, py, activeWindows);
      if (!hit) return false;

      if (hit.type === 'snowman') {
        const sm = hit.item;
        const box = this._getSnowmanBox(sm);
        const wasGrounded = sm.grounded;
        sm.y = box.anchorY;
        // Tutulan kardan adamı çizim sırasının en üstüne al
        const idx = this.snowmen.indexOf(sm);
        if (idx >= 0) {
          this.snowmen.splice(idx, 1);
          this.snowmen.push(sm);
        }
        this.dragState = {
          type: 'snowman',
          item: sm,
          wasGrounded,
          movedDist: 0,
          offsetX: sm.x - px,
          offsetY: sm.y - py,
          lastX: px,
          lastY: py,
          lastTime: now,
          vx: 0,
          vy: 0,
          stackTarget: null
        };
        return true;
      }

      if (hit.type === 'snowball') {
        const b = hit.item;
        b.state = 'held';
        b.vx = 0;
        b.vy = 0;
        const idx = this.snowballs.indexOf(b);
        if (idx >= 0) {
          this.snowballs.splice(idx, 1);
          this.snowballs.push(b);
        }
        this.dragState = {
          type: 'snowball',
          item: b,
          offsetX: b.x - px,
          offsetY: b.y - py,
          lastX: px,
          lastY: py,
          lastTime: now,
          vx: 0,
          vy: 0,
          stackTarget: this._findStackTarget(b)
        };
        return true;
      }

      if (hit.type === 'drift') {
        // Yerdeki kardan avuçlayıp taze bir kartopu oluştur!
        const scooped = this._scoopSnow(px, 6.5, 4);
        const initialR = Math.min(18, Math.max(MIN_SNOWBALL_R, 10 + scooped * 0.12));
        const ball = {
          id: this.nextId++,
          x: px,
          y: Math.min(py, this.height - initialR),
          r: initialR,
          vx: 0,
          vy: 0,
          rollAngle: Math.random() * Math.PI * 2,
          state: 'held' // 'held' | 'flying' | 'resting'
        };
        this.snowballs.push(ball);
        if (this.snowballs.length > MAX_SNOWBALLS) {
          this.snowballs.shift();
        }
        this._spawnPowder(px, py, 0, -50, 6);

        this.dragState = {
          type: 'snowball',
          item: ball,
          offsetX: 0,
          offsetY: 0,
          lastX: px,
          lastY: py,
          lastTime: now,
          vx: 0,
          vy: 0,
          stackTarget: null
        };
        return true;
      }

      return false;
    }

    handlePointerUp(px, py, activeWindows = []) {
      if (!this.dragState) return { interactive: false, cursor: 'default' };
      const ds = this.dragState;
      this.dragState = null;

      if (ds.type === 'snowman') {
        const sm = ds.item;
        sm.dragTilt = 0;

        // Sürüklemeden tek tıklama (tap) yapıldıysa -> tüm kardan adamlar şapka/beresini fırlatıp selam verir!
        if ((ds.movedDist || 0) < 6) {
          sm.grounded = ds.wasGrounded;
          this.triggerHatAnim(sm, 'salute', true);
        } else {
          const groundAnchor = this._groundedAnchorY(sm.x);
          // Alt kar bölgesine yakın bırakıldıysa zemine otursun; başka bir yere bırakıldıysa tam orada kalsın!
          if (Math.abs(sm.y - groundAnchor) <= 46 || sm.y >= groundAnchor - 10) {
            sm.grounded = true;
            sm.y = groundAnchor;
          } else {
            sm.grounded = false;
            sm.walkState = 'idle';
            sm.walkTargetX = null;
          }
          // Bir kardan adamı başka bir kardan adamın yakınına bıraktıysanız hemen selamlaşsınlar!
          for (const other of this.snowmen) {
            if (other === sm) continue;
            const dist = Math.hypot(other.x - sm.x, other.y - sm.y);
            if (dist <= 240) {
              sm.greetCooldown = 0;
              other.greetCooldown = 0;
              this._triggerGreetingPair(sm, other);
              break;
            }
          }
          this._notifyLayoutChange();
        }
      } else if (ds.type === 'snowball') {
        const b = ds.item;
        const speed = Math.hypot(ds.vx, ds.vy);

        // 1) Büyük kartoplarını üst üste koyma kontrolü -> Otomatik Kardan Adam!
        const stackTarget = this._findStackTarget(b);
        if (stackTarget && speed < 520) {
          this._buildSnowmanFromStack(stackTarget, b);
        } else if (speed > 210) {
          // 2) Hızlı fırlatma!
          b.state = 'flying';
          b.vx = Math.max(-1650, Math.min(1650, ds.vx * 0.92));
          b.vy = Math.max(-1500, Math.min(1100, ds.vy * 0.92));
        } else {
          // 3) Yavaşça bırakma -> yere doğal düşüp bütün kalsın (yuvarlamak / üst üste koymak için)
          b.state = 'flying';
          b.vx = ds.vx * 0.28;
          b.vy = Math.max(0, ds.vy * 0.25);
        }
      }

      const hit = this.hitTest(px, py, activeWindows);
      this.hoverState = hit;
      return {
        interactive: Boolean(hit),
        cursor: hit ? 'grab' : 'default'
      };
    }

    _findStackTarget(topBall) {
      if (topBall.r < STACK_TOP_MIN_R) return null;

      let best = null;
      let bestDist = Infinity;

      for (const other of this.snowballs) {
        if (other === topBall || other.state === 'flying') continue;
        if (other.r < STACK_BASE_MIN_R) continue;
        // Üstteki top alttakinden aşırı büyük olmasın
        if (topBall.r > other.r * 1.18) continue;

        const dx = Math.abs(topBall.x - other.x);
        const dy = other.y - topBall.y; // pozitifse topBall üstte!
        if (dx <= other.r * 1.25 && dy >= other.r * 0.25 && dy <= (other.r + topBall.r) * 1.65) {
          const score = dx + Math.abs(dy - (other.r + topBall.r * 0.85));
          if (score < bestDist) {
            bestDist = score;
            best = other;
          }
        }
      }
      return best;
    }

    _buildSnowmanFromStack(baseBall, topBall) {
      // İki kartopunu kaldır
      this.snowballs = this.snowballs.filter((b) => b !== baseBall && b !== topBall);

      // Kartoplarının boyutuna göre uygun gerçekçi 3B kardan adam seç
      const combinedR = baseBall.r + topBall.r;
      let key;
      if (combinedR < 52) {
        key = 'small';
      } else {
        const choices = ['santa', 'cool', 'classic', 'beanie', 'small'];
        key = choices[this.nextBuiltCatalogIdx % choices.length];
        this.nextBuiltCatalogIdx++;
      }

      const sizeScale = Math.max(0.68, Math.min(1.18, combinedR / 62));
      const anchorX = baseBall.x;
      const baseBottomY = baseBall.y + baseBall.r;
      const groundAnchor = this._groundedAnchorY(anchorX);
      const isGrounded = Math.abs(baseBottomY - groundAnchor) <= 46 || baseBottomY >= groundAnchor - 12;

      const snowman = this._makeSnowman(
        key,
        anchorX,
        isGrounded ? groundAnchor : baseBottomY,
        sizeScale,
        isGrounded,
        Math.random() * Math.PI * 2,
        1.0 // Zıplamalı büyüme animasyonu!
      );

      this.snowmen.push(snowman);
      if (this.snowmen.length > MAX_SNOWMEN) {
        this.snowmen.shift();
      }

      // Sihirli kış kıvılcım ve kar patlaması efekti!
      this._spawnMagicBurst(anchorX, baseBall.y - topBall.r * 0.4, 42);

      if (this.onSnowmanCreated) {
        this.onSnowmanCreated(snowman);
      }
      this._notifyLayoutChange();
    }

    _spawnPowder(x, y, baseVx, baseVy, count) {
      for (let i = 0; i < count; i++) {
        this.burstParticles.push({
          x: x + (Math.random() - 0.5) * 8,
          y: y + (Math.random() - 0.5) * 8,
          vx: baseVx + (Math.random() - 0.5) * 160,
          vy: baseVy + (Math.random() - 0.5) * 140,
          r: 1.6 + Math.random() * 3.2,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.55,
          sparkle: false
        });
      }
      if (this.burstParticles.length > 420) {
        this.burstParticles.splice(0, this.burstParticles.length - 420);
      }
    }

    _spawnMagicBurst(x, y, count) {
      for (let i = 0; i < count; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 220;
        this.burstParticles.push({
          x: x + (Math.random() - 0.5) * 20,
          y: y + (Math.random() - 0.5) * 30,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 60,
          r: 2.0 + Math.random() * 3.6,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.65,
          sparkle: i % 3 === 0
        });
      }
    }

    _splatSnowball(ball, addToGround = true) {
      const count = Math.min(34, Math.max(14, Math.round(ball.r * 0.85)));
      this._spawnPowder(ball.x, ball.y, ball.vx * 0.15, -Math.abs(ball.vy) * 0.25 - 60, count);
      if (addToGround) {
        // Splat olan kar tekrar alt birikintiye eklensin
        const passes = Math.max(2, Math.round(ball.r / 6));
        for (let k = 0; k < passes; k++) {
          this.addSnow(ball.x + (Math.random() - 0.5) * ball.r, ball.r * 0.3);
        }
      }
    }

    update(dt, activeWindows = []) {
      const clampedDt = Math.min(dt, 0.05);
      this.time += clampedDt;

      // 1) Alt kar birikintisi eğim yumuşatma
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

      // 2) Kardan adam canlı animasyonları (göz kırpma, zıplama, titreme, yürüme, kartopu savaşı, çarpma tepkisi)
      if (this.snowballFightEnabled && !this.partyDanceAll && this.snowmen.length >= 2) {
        this.nextAutoFightTimer -= clampedDt;
        if (this.nextAutoFightTimer <= 0) {
          this.nextAutoFightTimer = 18 + Math.random() * 18;
          const candidates = this.snowmen.filter((s) => (
            (!this.dragState || this.dragState.item !== s) && !s.dancing && s.walkState !== 'greeting'
          ));
          if (candidates.length >= 2) {
            const thrower = candidates[Math.floor(Math.random() * candidates.length)];
            this.startSnowballFightFrom(thrower.id);
          }
        }
      }

      for (const sm of this.snowmen) {
        if (sm.popAnim > 0) {
          sm.popAnim = Math.max(0, sm.popAnim - clampedDt * 2.2);
        }
        if (sm.hopAnim > 0) {
          sm.hopAnim = Math.max(0, sm.hopAnim - clampedDt * 1.45);
        }
        if (sm.throwAnim > 0) {
          sm.throwAnim = Math.max(0, sm.throwAnim - clampedDt * 2.6);
        }
        if (sm.hatAnim) {
          sm.hatAnim.timer -= clampedDt;
          if (sm.hatAnim.timer <= 0) {
            sm.hatAnim = null;
          }
        } else if (!this.dragState || this.dragState.item !== sm) {
          sm.nextAutoHatWind -= clampedDt;
          if (sm.nextAutoHatWind <= 0) {
            sm.nextAutoHatWind = 26 + Math.random() * 32;
            this.triggerHatAnim(sm, 'wind', false);
          }
        }
        if (sm.bubble) {
          sm.bubble.timer -= clampedDt;
          if (sm.bubble.timer <= 0) {
            sm.bubble = null;
          }
        }
        if (sm.pendingThrow) {
          sm.pendingThrow.delay -= clampedDt;
          if (sm.pendingThrow.delay <= 0) {
            const pt = sm.pendingThrow;
            sm.pendingThrow = null;
            const target = this.snowmen.find((o) => o.id === pt.targetId);
            if (target && (!this.dragState || this.dragState.item !== sm)) {
              this._launchSnowballAtSnowman(sm, target, pt.remainingVolleys, true);
            }
          }
        }
        if (sm.shiverAnim > 0) {
          sm.shiverAnim = Math.max(0, sm.shiverAnim - clampedDt * 1.35);
          if (Math.random() < 0.35) {
            const box = this._getSnowmanBox(sm);
            this._spawnPowder(box.anchorX + (Math.random() - 0.5) * box.w * 0.45, box.anchorY - box.h * (0.4 + Math.random() * 0.4), 0, 15, 1);
          }
        }
        if (sm.wobbleAnim > 0) {
          sm.wobbleAnim = Math.max(0, sm.wobbleAnim - clampedDt * 1.6);
        }
        if (sm.greetCooldown > 0) {
          sm.greetCooldown = Math.max(0, sm.greetCooldown - clampedDt);
        }

        // Paytak paytak yürüme (Waddle Walk) ve karşılaşma/selamlaşma mantığı
        const isHeldNow = this.dragState && this.dragState.item === sm;
        const busyDancing = sm.dancing || this.partyDanceAll;

        if (isHeldNow || busyDancing) {
          if (sm.walkState === 'walking') {
            sm.walkState = 'idle';
            sm.walkTargetX = null;
          }
        } else if (sm.walkState === 'greeting') {
          sm.greetTimer -= clampedDt;
          if (sm.greetTimer <= 0) {
            sm.walkState = 'idle';
            sm.greetDir = 0;
            sm.greetText = '';
            sm.nextWalkTimer = 5 + Math.random() * 8;
          }
        } else if (!sm.grounded) {
          if (sm.walkState === 'walking') {
            sm.walkState = 'idle';
            sm.walkTargetX = null;
          }
        } else if (this.walkEnabled && sm.canWalk) {
          if (sm.walkState === 'walking' && sm.walkTargetX !== null) {
            const diffX = sm.walkTargetX - sm.x;
            const stepDist = sm.walkSpeed * clampedDt;

            if (Math.abs(diffX) <= stepDist + 2) {
              sm.x = sm.walkTargetX;
              sm.walkState = 'idle';
              sm.walkTargetX = null;
              sm.nextWalkTimer = 6 + Math.random() * 9;
              // Hedefe ulaştığında yanında arkadaşı varsa hemen selamlaş!
              for (const other of this.snowmen) {
                if (other === sm || !other.grounded) continue;
                if (Math.abs(other.x - sm.x) <= 200 && sm.greetCooldown <= 0 && other.greetCooldown <= 0 && other.walkState !== 'greeting') {
                  this._triggerGreetingPair(sm, other);
                  break;
                }
              }
            } else {
              const dir = Math.sign(diffX);
              sm.x += dir * stepDist;
              sm.walkPhase += clampedDt * 7.8;
              sm.walkStepAcc += stepDist;

              if (sm.walkStepAcc >= 16) {
                sm.walkStepAcc = 0;
                const footY = this._groundedAnchorY(sm.x) - 4;
                this._spawnPowder(sm.x - dir * 8, footY, -dir * 26, -24, 2);
              }

              // Başka bir kardan adama yaklaşınca durup selamlaşsınlar!
              for (const other of this.snowmen) {
                if (other === sm || !other.grounded) continue;
                if (this.dragState && this.dragState.item === other) continue;
                const distToOther = Math.abs(other.x - sm.x);
                const movingTowardOther = Math.sign(other.x - sm.x) === dir;
                if (movingTowardOther && distToOther <= 190 && distToOther >= 85) {
                  if (sm.greetCooldown <= 0 && other.greetCooldown <= 0 && other.walkState !== 'greeting') {
                    this._triggerGreetingPair(sm, other);
                  } else {
                    sm.walkTargetX = this._pickWalkTargetX(sm, false);
                  }
                  break;
                }
              }
            }
          } else {
            sm.nextWalkTimer -= clampedDt;
            if (sm.nextWalkTimer <= 0) {
              sm.walkState = 'walking';
              sm.walkTargetX = this._pickWalkTargetX(sm, false);
              sm.walkStepAcc = 0;
            }
          }
        }

        // Doğal göz kırpma döngüsü
        if (sm.blinkProgress > 0) {
          sm.blinkProgress = Math.max(0, sm.blinkProgress - clampedDt * 5.8);
        } else {
          sm.blinkTimer -= clampedDt;
          if (sm.blinkTimer <= 0) {
            sm.blinkProgress = 1.0;
            sm.blinkTimer = 2.8 + Math.random() * 4.8;
          }
        }

        // Ara sıra kendi kendine minik üşüme titremesi
        sm.nextAutoShiver -= clampedDt;
        if (sm.nextAutoShiver <= 0 && !sm.dancing && !this.partyDanceAll) {
          sm.shiverAnim = 0.75;
          sm.nextAutoShiver = 24 + Math.random() * 36;
        }

        // Fare yaklaşınca kardan adam merakla hafifçe fareye doğru eğilsin
        const dxCursor = this.cursorPos.x - sm.x;
        const dyCursor = this.cursorPos.y - (sm.y - 90);
        const distCursor = Math.hypot(dxCursor, dyCursor);
        const targetLook = (distCursor < 240 && distCursor > 10)
          ? Math.max(-0.07, Math.min(0.07, (dxCursor / 240) * 0.075))
          : 0;
        sm.lookTilt += (targetLook - sm.lookTilt) * Math.min(1, clampedDt * 5.5);

        if (sm.grounded && (!this.dragState || this.dragState.item !== sm)) {
          sm.y = this._groundedAnchorY(sm.x);
        }
      }

      // 3) Kartopu fiziği (fırlatma, pencereye çarpma, zemine inme / splat)
      for (let i = this.snowballs.length - 1; i >= 0; i--) {
        const b = this.snowballs[i];
        if (b.state === 'held') continue;

        const snowH = this.getSnowHeightAt(b.x);
        const restY = this.height - Math.max(0, snowH * 0.72) - b.r * 0.85;

        if (b.state === 'resting') {
          b.y += (restY - b.y) * Math.min(1, clampedDt * 10);
          continue;
        }

        // Flying physics
        b.vy += 820 * clampedDt;
        b.vx *= Math.pow(0.88, clampedDt);
        b.x += b.vx * clampedDt;
        b.y += b.vy * clampedDt;
        b.rollAngle += (b.vx * clampedDt) / Math.max(8, b.r);

        // Hızlı uçuşta hafif kar izi
        if (Math.hypot(b.vx, b.vy) > 340 && Math.random() < 0.45) {
          this._spawnPowder(b.x, b.y, b.vx * 0.08, b.vy * 0.08, 1);
        }

        // Ekran yan duvarları
        if (b.x - b.r < 0) {
          b.x = b.r;
          if (Math.abs(b.vx) > 520) {
            this._splatSnowball(b, false);
            this.snowballs.splice(i, 1);
            continue;
          }
          b.vx = Math.abs(b.vx) * 0.45;
        } else if (b.x + b.r > this.width) {
          b.x = this.width - b.r;
          if (Math.abs(b.vx) > 520) {
            this._splatSnowball(b, false);
            this.snowballs.splice(i, 1);
            continue;
          }
          b.vx = -Math.abs(b.vx) * 0.45;
        }

        // Hızlı fırlatılan kartopu bir kardan adama çarparsa komik şaşkın sallanma + "Ah!" tepkisi!
        const speed = Math.hypot(b.vx, b.vy);
        let hitSnowman = false;
        if (speed > 190) {
          for (const sm of this.snowmen) {
            if (b.ignoreSnowmanId && sm.id === b.ignoreSnowmanId) continue;
            const box = this._getSnowmanBox(sm);
            if (b.x >= box.x + box.w * 0.14 && b.x <= box.x + box.w * 0.86 &&
                b.y >= box.y + box.h * 0.10 && b.y <= box.y + box.h * 0.94) {
              sm.wobbleAnim = 1.0;
              sm.wobbleDir = Math.sign(b.vx) || 1;
              sm.blinkProgress = 1.0;
              this.triggerHatAnim(sm, 'pop', false);
              const reaction = HIT_REACTIONS[Math.floor(Math.random() * HIT_REACTIONS.length)];
              this._showBubble(sm, reaction, 'hit', 1.9, 0);

              // Başka bir kardan adam attıysa ve karşılık hakkı kaldıysa hemen misilleme yapsın!
              if (b.fromSnowmanId && (b.fightRemainingVolleys || 0) > 0) {
                sm.pendingThrow = {
                  targetId: b.fromSnowmanId,
                  delay: 0.72 + Math.random() * 0.35,
                  remainingVolleys: b.fightRemainingVolleys - 1
                };
              }

              this._splatSnowball(b, false);
              this.snowballs.splice(i, 1);
              hitSnowman = true;
              break;
            }
          }
        }
        if (hitSnowman) continue;

        // Açık pencerelere hızlı kartopu çarparsa patlasın!
        let hitWindow = false;
        if (speed > 260 && activeWindows && activeWindows.length > 0) {
          for (const win of activeWindows) {
            if (b.x + b.r * 0.5 >= win.x && b.x - b.r * 0.5 <= win.x + win.w &&
                b.y + b.r * 0.5 >= win.y && b.y - b.r * 0.5 <= win.y + win.h) {
              this._splatSnowball(b, false);
              this.snowballs.splice(i, 1);
              hitWindow = true;
              break;
            }
          }
        }
        if (hitWindow) continue;

        // Düşen büyük kartopu başka büyük kartopunun tam üstüne indiyse otomatik kardan adam olsun!
        if (b.vy > 0 && speed < 440) {
          const stackTarget = this._findStackTarget(b);
          if (stackTarget && Math.abs(b.x - stackTarget.x) <= stackTarget.r * 0.9 &&
              b.y + b.r >= stackTarget.y - stackTarget.r) {
            this._buildSnowmanFromStack(stackTarget, b);
            continue;
          }
        }

        // Zemin çarpışması
        if (b.y >= restY) {
          b.y = restY;
          if (Math.abs(b.vy) > 420 || speed > 560) {
            // Sert fırlatma -> tatmin edici kar patlaması!
            this._splatSnowball(b, true);
            this.snowballs.splice(i, 1);
          } else if (Math.abs(b.vy) > 130) {
            // Hafif sekme ve yuvarlanma
            b.vy = -b.vy * 0.28;
            b.vx *= 0.65;
          } else {
            b.vx *= 0.72;
            b.vy = 0;
            if (Math.abs(b.vx) < 18) {
              b.vx = 0;
              b.state = 'resting';
            }
          }
        }
      }

      // 4) Patlama / kar tozu parçacıkları
      for (let i = this.burstParticles.length - 1; i >= 0; i--) {
        const p = this.burstParticles[i];
        p.life += clampedDt;
        p.vy += (p.sparkle ? 120 : 380) * clampedDt;
        p.vx *= Math.pow(0.45, clampedDt);
        p.x += p.vx * clampedDt;
        p.y += p.vy * clampedDt;
        if (p.life >= p.maxLife || p.y > this.height + 16) {
          this.burstParticles.splice(i, 1);
        }
      }
    }

    _drawSnowmen(ctx) {
      for (const sm of this.snowmen) {
        const rec = this.images[sm.key];
        if (!rec || !rec.loaded || !rec.img) continue;

        const box = this._getSnowmanBox(sm);
        const isHeld = this.dragState && this.dragState.item === sm;
        const isHovered = !this.dragState && this.hoverState && this.hoverState.item === sm;

        // Zemin temas gölgesi (havada tutulurken gölge hafifçe küçülür)
        ctx.save();
        const shadowAlpha = isHeld ? 0.14 : 0.32;
        const shadowGrad = ctx.createRadialGradient(
          box.anchorX, box.anchorY - 4, box.w * 0.08,
          box.anchorX, box.anchorY - 4, box.w * 0.42
        );
        shadowGrad.addColorStop(0, `rgba(20, 42, 82, ${shadowAlpha})`);
        shadowGrad.addColorStop(0.6, `rgba(40, 72, 120, ${(shadowAlpha * 0.4).toFixed(3)})`);
        shadowGrad.addColorStop(1, 'rgba(40, 72, 120, 0)');
        ctx.fillStyle = shadowGrad;
        ctx.beginPath();
        ctx.ellipse(box.anchorX, box.anchorY - 4, box.w * 0.42, box.h * 0.075, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Elastic pop-in animasyonu (yeni kardan adam oluşturulduğunda / görünüm değiştiğinde)
        let popScaleX = 1;
        let popScaleY = 1;
        if (sm.popAnim > 0) {
          const p = 1 - sm.popAnim;
          const elastic = 1 + Math.sin(p * Math.PI * 2.5) * 0.22 * sm.popAnim;
          popScaleX = elastic;
          popScaleY = 2 - elastic;
        }

        // Mutlu zıplama (parabolik sıçrama + yumuşak iniş esnemesi)
        let hopOffsetY = 0;
        let hopSquashX = 1;
        let hopSquashY = 1;
        let hopTilt = 0;
        if (sm.hopAnim > 0) {
          const p = 1 - sm.hopAnim; // 0 -> 1
          hopOffsetY = -Math.sin(p * Math.PI) * Math.min(58, box.h * 0.28);
          hopTilt = Math.sin(p * Math.PI * 2) * 0.14;
          const stretch = Math.sin(p * Math.PI) * 0.09;
          hopSquashX = 1 - stretch * 0.6;
          hopSquashY = 1 + stretch;
        }

        // Kar Dansı (sağ tıkla veya 2027 havai fişek kutlamasında otomatik!)
        const isDancing = sm.dancing || this.partyDanceAll;
        let danceY = 0;
        let danceTilt = 0;
        let danceSquash = 1;
        if (isDancing && !isHeld) {
          const beat = this.time * 6.2 + sm.swayPhase;
          danceY = -Math.abs(Math.sin(beat)) * 14;
          danceTilt = Math.sin(beat * 0.5) * 0.11;
          danceSquash = 1 + Math.sin(beat * 2) * 0.035;
        }

        // Paytak yürüme salınımı & selamlaşma eğilmesi
        let waddleTilt = 0;
        let waddleBobY = 0;
        let waddleSquash = 1;
        if (sm.walkState === 'walking' && !isHeld) {
          waddleTilt = Math.sin(sm.walkPhase) * 0.135;
          waddleBobY = -Math.abs(Math.sin(sm.walkPhase)) * 7.5;
          waddleSquash = 1 + Math.cos(sm.walkPhase * 2) * 0.03;
        } else if (sm.walkState === 'greeting' && !isHeld) {
          const dur = sm.greetDuration || 2.5;
          const gProg = 1 - Math.max(0, sm.greetTimer) / dur;
          // İki kez neşeli selam eğilmesi + hafif sevinç sekmesi!
          waddleTilt = sm.greetDir * Math.abs(Math.sin(gProg * Math.PI * 2)) * 0.19;
          waddleBobY = -Math.abs(Math.sin(gProg * Math.PI * 3)) * 10;
        }

        // Üşüme titremesi
        const shiverX = sm.shiverAnim > 0 ? Math.sin(this.time * 62 + sm.id) * 3.2 * sm.shiverAnim : 0;

        // Kartopu çarpma şaşkın sallanması ve atış hamlesi
        const wobbleTilt = sm.wobbleAnim > 0
          ? Math.sin(sm.wobbleAnim * Math.PI * 4) * 0.22 * sm.wobbleAnim * sm.wobbleDir
          : 0;
        const throwTilt = sm.throwAnim > 0
          ? Math.sin(sm.throwAnim * Math.PI) * 0.22 * sm.throwDir
          : 0;

        const idleTilt = Math.sin(this.time * sm.swaySpeed + sm.swayPhase) * sm.swayAmp;
        const tilt = isHeld
          ? sm.dragTilt
          : (idleTilt + sm.lookTilt + hopTilt + danceTilt + waddleTilt + wobbleTilt + throwTilt);
        const breathe = 1 + Math.sin(this.time * (sm.swaySpeed * 0.8) + sm.swayPhase) * 0.005;

        ctx.save();
        ctx.translate(box.anchorX + shiverX, box.anchorY + hopOffsetY + danceY + waddleBobY);
        ctx.rotate(tilt);
        ctx.scale(
          (1 / breathe) * popScaleX * hopSquashX * (1 / danceSquash) * (1 / waddleSquash),
          breathe * popScaleY * hopSquashY * danceSquash * waddleSquash
        );

        if (isHeld) {
          ctx.shadowColor = 'rgba(125, 211, 252, 0.55)';
          ctx.shadowBlur = 20;
          ctx.shadowOffsetY = 8;
        } else if (isHovered) {
          ctx.shadowColor = 'rgba(186, 230, 253, 0.48)';
          ctx.shadowBlur = 16;
          ctx.shadowOffsetY = 4;
        } else {
          ctx.shadowColor = 'rgba(15, 32, 65, 0.22)';
          ctx.shadowBlur = 14;
          ctx.shadowOffsetY = 4;
        }

        // Şapka hareketsizken gerçek alın gölgeli tek parça 3B görseli çiz;
        // yalnızca şapka kalkarken/uçuşurken ayrı gövde + şapka katmanına geç!
        const useLayeredHat = Boolean(sm.hatAnim) && rec.bodyLoaded && rec.hatLoaded && rec.bodyImg && rec.hatImg;

        if (useLayeredHat) {
          ctx.drawImage(rec.bodyImg, -box.w / 2, -box.h, box.w, box.h);
        } else {
          ctx.drawImage(rec.img, -box.w / 2, -box.h, box.w, box.h);
        }

        // Doğal göz kırpma (veya güneş gözlüklü modelde cam parıltısı!)
        if (sm.blinkProgress > 0.08) {
          const eyes = SNOWMAN_EYES[sm.key];
          if (eyes) {
            const closeAmt = Math.sin(sm.blinkProgress * Math.PI); // 0 -> 1 -> 0
            if (closeAmt > 0.15) {
              ctx.save();
              ctx.shadowColor = 'transparent';
              ctx.shadowBlur = 0;
              ctx.shadowOffsetX = 0;
              ctx.shadowOffsetY = 0;
              const er = box.w * eyes.r;
              for (const [exFrac, eyFrac] of [[eyes.lx, eyes.ly], [eyes.rx, eyes.ry]]) {
                const ex = -box.w / 2 + box.w * exFrac;
                const ey = -box.h + box.h * eyFrac;
                ctx.fillStyle = '#edf5ff';
                ctx.beginPath();
                ctx.ellipse(ex, ey, er * 1.12, er * 1.05 * closeAmt, 0, 0, Math.PI * 2);
                ctx.fill();
                if (closeAmt > 0.55) {
                  ctx.strokeStyle = 'rgba(40, 56, 82, 0.85)';
                  ctx.lineWidth = Math.max(1.2, box.w * 0.01);
                  ctx.lineCap = 'round';
                  ctx.beginPath();
                  ctx.arc(ex, ey + er * 0.18, er * 0.68, Math.PI * 1.15, Math.PI * 1.85);
                  ctx.stroke();
                }
              }
              ctx.restore();
            }
          } else if (sm.key === 'cool') {
            // Güneş gözlüğü camında havalı parıltı yıldızı!
            const shine = Math.sin(sm.blinkProgress * Math.PI);
            if (shine > 0.2) {
              ctx.save();
              ctx.shadowColor = 'transparent';
              ctx.shadowBlur = 0;
              ctx.shadowOffsetX = 0;
              ctx.shadowOffsetY = 0;
              const sx = -box.w / 2 + box.w * 0.58;
              const sy = -box.h + box.h * 0.22;
              const sr = box.w * 0.055 * shine;
              ctx.strokeStyle = `rgba(255, 255, 255, ${(shine * 0.95).toFixed(2)})`;
              ctx.lineWidth = 1.6;
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(sx - sr, sy);
              ctx.lineTo(sx + sr, sy);
              ctx.moveTo(sx, sy - sr);
              ctx.lineTo(sx, sy + sr);
              ctx.stroke();
              ctx.restore();
            }
          }
        }

        // 2) Ayrı 3B silindir şapka katmanı (selam verme, rüzgârda uçuşma ve şaşkın zıplama!)
        if (useLayeredHat) {
          let hatDx = 0;
          let hatDy = 0;
          let hatRot = 0;

          if (sm.hatAnim) {
            const ha = sm.hatAnim;
            const p = 1 - Math.max(0, ha.timer) / ha.duration;
            if (ha.mode === 'salute') {
              const arc = Math.sin(p * Math.PI);
              const hold = Math.pow(arc, 0.72);
              hatDx = hold * box.w * 0.13 * ha.dir;
              hatDy = -hold * box.h * 0.155;
              hatRot = hold * 0.38 * ha.dir;
            } else if (ha.mode === 'wind') {
              const lift = Math.sin(p * Math.PI);
              hatDx = lift * box.w * 0.24 * ha.dir + Math.sin(p * Math.PI * 4) * 5 * lift;
              hatDy = -lift * box.h * 0.23;
              hatRot = lift * 0.48 * ha.dir + Math.sin(p * Math.PI * 5) * 0.18 * lift;
            } else if (ha.mode === 'pop') {
              const bounce = Math.sin(p * Math.PI);
              hatDx = bounce * box.w * 0.08 * ha.dir;
              hatDy = -bounce * box.h * 0.20;
              hatRot = Math.sin(p * Math.PI * 2) * 0.32 * ha.dir;
            }
          }

          ctx.save();
          const pivX = -box.w / 2 + box.w * rec.hatPivotX;
          const pivY = -box.h + box.h * rec.hatPivotY;
          ctx.translate(pivX + hatDx, pivY + hatDy);
          ctx.rotate(hatRot);
          ctx.translate(-pivX, -pivY);
          ctx.drawImage(rec.hatImg, -box.w / 2, -box.h, box.w, box.h);
          ctx.restore();
        }

        if (this.ambientFlash.intensity > 0.02) {
          ctx.shadowBlur = 0;
          ctx.globalCompositeOperation = 'source-atop';
          ctx.fillStyle = `rgba(${this.ambientFlash.r}, ${this.ambientFlash.g}, ${this.ambientFlash.b}, ${(this.ambientFlash.intensity * 0.22).toFixed(3)})`;
          ctx.fillRect(-box.w / 2, -box.h, box.w, box.h);
        }

        ctx.restore();

        // Tepki / atış / selamlaşma balonu (öncelik: anlık tepki/atış balonu, yoksa selamlaşma)
        if (sm.bubble && sm.bubble.text) {
          const b = sm.bubble;
          const elapsed = b.duration - b.timer;
          if (elapsed >= (b.delay || 0)) {
            const fadeIn = Math.min(1, (elapsed - (b.delay || 0)) / 0.16);
            const fadeOut = Math.min(1, b.timer / 0.3);
            const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
            const popLift = b.style === 'hit' ? -Math.sin(Math.min(1, elapsed * 4) * Math.PI) * 8 : Math.sin(elapsed * 4) * 3;
            this._drawSpeechPill(ctx, box.anchorX, box.anchorY - box.h - 24 + popLift, b.text, alpha, b.style);
          }
        } else if (sm.walkState === 'greeting' && sm.greetText) {
          const dur = sm.greetDuration || 2.5;
          const elapsed = dur - sm.greetTimer;
          if (elapsed >= (sm.greetDelay || 0)) {
            const fadeIn = Math.min(1, (elapsed - (sm.greetDelay || 0)) / 0.22);
            const fadeOut = Math.min(1, sm.greetTimer / 0.35);
            const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
            const floatY = Math.sin(elapsed * 4) * 3;
            this._drawSpeechPill(ctx, box.anchorX, box.anchorY - box.h - 22 + floatY, sm.greetText, alpha, 'greet');
          }
        }
      }
    }

    _drawSpeechPill(ctx, cx, cy, text, alpha, style = 'greet') {
      if (alpha <= 0.02) return;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
      const padX = 12;
      const textW = ctx.measureText(text).width;
      const w = textW + padX * 2;
      const h = 28;
      const x = Math.max(8, Math.min(this.width - w - 8, cx - w / 2));
      const y = Math.max(8, cy - h / 2);
      const r = 12;

      const bgColor = style === 'hit'
        ? 'rgba(72, 16, 28, 0.88)'
        : (style === 'play' ? 'rgba(18, 34, 62, 0.88)' : 'rgba(12, 26, 52, 0.84)');
      const borderColor = style === 'hit'
        ? 'rgba(253, 164, 175, 0.85)'
        : (style === 'play' ? 'rgba(253, 224, 71, 0.78)' : 'rgba(186, 230, 253, 0.65)');
      const textColor = style === 'hit' ? '#ffe4e6' : (style === 'play' ? '#fef9c3' : '#f0f9ff');

      ctx.shadowColor = 'rgba(0, 0, 0, 0.34)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 3;

      ctx.fillStyle = bgColor;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
      ctx.fill();

      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const arrowX = Math.max(x + 12, Math.min(x + w - 12, cx));
      ctx.fillStyle = bgColor;
      ctx.beginPath();
      ctx.moveTo(arrowX - 5, y + h - 0.5);
      ctx.lineTo(arrowX + 5, y + h - 0.5);
      ctx.lineTo(arrowX, y + h + 6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, x + w / 2, y + h / 2 + 0.5);
      ctx.restore();
    }

    _drawSnowballs(ctx) {
      const stackTarget = this.dragState && this.dragState.type === 'snowball'
        ? this.dragState.stackTarget
        : null;

      for (const b of this.snowballs) {
        const isHeld = this.dragState && this.dragState.item === b;
        const isHovered = !this.dragState && this.hoverState && this.hoverState.item === b;

        // Alt gölge
        if (b.state === 'resting') {
          ctx.save();
          const sg = ctx.createRadialGradient(b.x, b.y + b.r * 0.85, b.r * 0.1, b.x, b.y + b.r * 0.85, b.r * 0.95);
          sg.addColorStop(0, 'rgba(25, 50, 92, 0.34)');
          sg.addColorStop(1, 'rgba(25, 50, 92, 0)');
          ctx.fillStyle = sg;
          ctx.beginPath();
          ctx.ellipse(b.x, b.y + b.r * 0.88, b.r * 0.95, b.r * 0.28, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // 3B gölgeli gerçekçi kartopu gövdesi
        ctx.save();
        if (isHeld || isHovered) {
          ctx.shadowColor = 'rgba(125, 211, 252, 0.55)';
          ctx.shadowBlur = 14;
        }

        const grad = ctx.createRadialGradient(
          b.x - b.r * 0.32, b.y - b.r * 0.32, b.r * 0.12,
          b.x, b.y, b.r
        );
        grad.addColorStop(0, '#ffffff');
        grad.addColorStop(0.55, '#f2f8ff');
        grad.addColorStop(0.86, '#cfe1f5');
        grad.addColorStop(1, '#aac6e6');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.fill();

        // Yuvarlanmayı hissettiren hafif dönen kar dokusu lekeleri
        ctx.save();
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
        ctx.clip();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rollAngle);
        ctx.fillStyle = 'rgba(195, 218, 244, 0.32)';
        ctx.beginPath();
        ctx.arc(b.r * 0.28, b.r * 0.18, b.r * 0.22, 0, Math.PI * 2);
        ctx.arc(-b.r * 0.32, -b.r * 0.12, b.r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
        ctx.beginPath();
        ctx.arc(-b.r * 0.25, -b.r * 0.28, b.r * 0.18, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // İnce kenar parıltısı
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.r - 0.5, 0, Math.PI * 2);
        ctx.stroke();

        ctx.restore();

        // Üst üste koyma hedef halkası (kullanıcı ikinci büyük kartopunu üstüne getirince parlar!)
        if (stackTarget === b) {
          const pulse = 0.65 + 0.35 * Math.sin(this.time * 8);
          ctx.save();
          ctx.strokeStyle = `rgba(125, 211, 252, ${pulse.toFixed(2)})`;
          ctx.lineWidth = 2.5;
          ctx.setLineDash([6, 5]);
          ctx.shadowColor = 'rgba(56, 189, 248, 0.85)';
          ctx.shadowBlur = 12;
          ctx.beginPath();
          ctx.arc(b.x, b.y - b.r * 1.18, Math.max(16, b.r * 0.72), 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    _drawBurstParticles(ctx) {
      if (!this.burstParticles.length) return;
      ctx.save();
      for (const p of this.burstParticles) {
        const fade = Math.max(0, 1 - p.life / p.maxLife);
        if (p.sparkle) {
          ctx.fillStyle = `rgba(254, 240, 138, ${(fade * 0.95).toFixed(2)})`;
          ctx.shadowColor = 'rgba(250, 204, 21, 0.85)';
          ctx.shadowBlur = 8;
        } else {
          ctx.fillStyle = `rgba(245, 250, 255, ${(fade * 0.92).toFixed(2)})`;
          ctx.shadowBlur = 0;
        }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r * (0.5 + 0.5 * fade), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawLiveAccumulatedDrift(ctx) {
      const len = this.liveDrift.length;
      if (len < 2) return;

      let maxH = 0;
      for (let i = 0; i < len; i++) {
        if (this.liveDrift[i] > maxH) maxH = this.liveDrift[i];
      }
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

      if (this.ambientFlash.intensity > 0.02) {
        const flashGrad = ctx.createLinearGradient(0, minY, 0, this.height);
        const aTop = (this.ambientFlash.intensity * 0.28).toFixed(3);
        const aBot = (this.ambientFlash.intensity * 0.05).toFixed(3);
        flashGrad.addColorStop(0, `rgba(${this.ambientFlash.r}, ${this.ambientFlash.g}, ${this.ambientFlash.b}, ${aTop})`);
        flashGrad.addColorStop(1, `rgba(${this.ambientFlash.r}, ${this.ambientFlash.g}, ${this.ambientFlash.b}, ${aBot})`);
        ctx.fillStyle = flashGrad;
        ctx.fill();
      }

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

      // 1) Gerçekçi 3B kardan adamlar
      this._drawSnowmen(ctx);

      // 2) Canlı biriken alt kar örtüsü
      this._drawLiveAccumulatedDrift(ctx);

      // 3) Kartopları (yuvarlanan, fırlatılan ve üst üste konulan)
      this._drawSnowballs(ctx);

      // 4) Kar patlaması & sihirli kardan adam oluşum kıvılcımları
      this._drawBurstParticles(ctx);
    }
  }

  window.SnowdriftAndMen = SnowdriftAndMen;
})();
