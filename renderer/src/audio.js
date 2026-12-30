(() => {
  class FireworkAudio {
    constructor() {
      this.enabled = true;
      this.ctx = null;
      this.masterGain = null;
      this.noiseBuffer = null;
      this.brownNoiseBuffer = null;
    }

    setEnabled(enabled) {
      this.enabled = Boolean(enabled);
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(this.enabled ? 0.85 : 0.0, this.ctx.currentTime, 0.05);
      }
    }

    _ensureContext() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        // Master compressor + gain (çoklu havai fişek patlamalarında cızırtı/clipping önler)
        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -10;
        compressor.knee.value = 18;
        compressor.ratio.value = 6;
        compressor.attack.value = 0.004;
        compressor.release.value = 0.22;

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.enabled ? 0.85 : 0.0;

        compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.bus = compressor;

        this._buildNoiseBuffers();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    _buildNoiseBuffers() {
      const sr = this.ctx.sampleRate;
      const len = sr * 2.5;

      const white = this.ctx.createBuffer(1, len, sr);
      const wData = white.getChannelData(0);
      for (let i = 0; i < len; i++) {
        wData[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = white;

      // Derin patlama ve uzak gökyüzü yankısı için kahverengi/pembe ağırlıklı gürültü
      const brown = this.ctx.createBuffer(1, len, sr);
      const bData = brown.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < len; i++) {
        const whiteSample = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.035 * whiteSample) / 1.035;
        bData[i] = Math.max(-1, Math.min(1, lastOut * 4.2));
      }
      this.brownNoiseBuffer = brown;
    }

    _createPanner(pan) {
      if (this.ctx.createStereoPanner) {
        const panner = this.ctx.createStereoPanner();
        panner.pan.value = Math.max(-0.85, Math.min(0.85, pan));
        panner.connect(this.bus);
        return panner;
      }
      return this.bus;
    }

    playLaunch(pan = 0) {
      const ctx = this._ensureContext();
      if (!ctx || !this.noiseBuffer) return;

      const now = ctx.currentTime;
      const dur = 0.55 + Math.random() * 0.35;
      const dest = this._createPanner(pan);

      // Roket fırlama hışırtısı + ince yükselen ıslık
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.2;
      bp.frequency.setValueAtTime(650 + Math.random() * 200, now);
      bp.frequency.exponentialRampToValueAtTime(2400 + Math.random() * 700, now + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(dest);

      src.start(now, Math.random() * 0.5, dur);
    }

    playExplosion(scale = 1.0, pan = 0) {
      const ctx = this._ensureContext();
      if (!ctx || !this.noiseBuffer || !this.brownNoiseBuffer) return;

      const now = ctx.currentTime;
      const dest = this._createPanner(pan);
      const vol = Math.max(0.4, Math.min(1.25, scale));

      // 1) Keskin şok dalgası patlama anı (ilk 45ms crack)
      const crackSrc = ctx.createBufferSource();
      crackSrc.buffer = this.noiseBuffer;
      const crackFilter = ctx.createBiquadFilter();
      crackFilter.type = 'bandpass';
      crackFilter.frequency.setValueAtTime(1400 + Math.random() * 500, now);
      crackFilter.Q.value = 0.9;
      const crackGain = ctx.createGain();
      crackGain.gain.setValueAtTime(0.55 * vol, now);
      crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
      crackSrc.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(dest);
      crackSrc.start(now, Math.random() * 0.5, 0.09);

      // 2) Göğüste hissedilen derin bas patlama darbesi (sub-bass thump)
      const subOsc = ctx.createOscillator();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(92 + Math.random() * 18, now);
      subOsc.frequency.exponentialRampToValueAtTime(24, now + 0.34);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.62 * vol, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.40);
      subOsc.connect(subGain);
      subGain.connect(dest);
      subOsc.start(now);
      subOsc.stop(now + 0.42);

      // 3) Açık hava havai fişek gök gürültüsü & yankı kuyruğu (1.1 - 1.9 sn)
      const tailDur = (1.15 + Math.random() * 0.75) * Math.min(1.25, scale);
      const boomSrc = ctx.createBufferSource();
      boomSrc.buffer = this.brownNoiseBuffer;

      const lowpass = ctx.createBiquadFilter();
      lowpass.type = 'lowpass';
      lowpass.frequency.setValueAtTime(520 + Math.random() * 220, now);
      lowpass.frequency.exponentialRampToValueAtTime(95, now + tailDur);

      const boomGain = ctx.createGain();
      boomGain.gain.setValueAtTime(0.01, now);
      boomGain.gain.linearRampToValueAtTime(0.88 * vol, now + 0.018);
      boomGain.gain.exponentialRampToValueAtTime(0.18 * vol, now + 0.28);
      boomGain.gain.exponentialRampToValueAtTime(0.001, now + tailDur);

      boomSrc.connect(lowpass);
      lowpass.connect(boomGain);
      boomGain.connect(dest);
      boomSrc.start(now, Math.random() * 0.4, tailDur);
    }

    playCrackle(pan = 0, count = 14) {
      const ctx = this._ensureContext();
      if (!ctx || !this.noiseBuffer) return;

      const now = ctx.currentTime;
      const dest = this._createPanner(pan);

      // Altın simli (brocade) havai fişek çıtırtı kümesi
      for (let i = 0; i < count; i++) {
        const delay = 0.16 + Math.random() * 0.95;
        const startT = now + delay;
        const popDur = 0.022 + Math.random() * 0.028;

        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;

        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(2600 + Math.random() * 2800, startT);
        hp.Q.value = 1.6;

        const gain = ctx.createGain();
        const peak = 0.14 + Math.random() * 0.16;
        gain.gain.setValueAtTime(0.001, startT);
        gain.gain.linearRampToValueAtTime(peak, startT + 0.003);
        gain.gain.exponentialRampToValueAtTime(0.001, startT + popDur);

        src.connect(hp);
        hp.connect(gain);
        gain.connect(dest);
        src.start(startT, Math.random() * 1.2, popDur + 0.01);
      }
    }

    playCountdownTick(secondsLeft) {
      const ctx = this._ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      // Son 3 saniyede biraz daha parlak ve heyecanlı kristal tını
      const freq = secondsLeft <= 3 ? 880 : 660;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.98, now + 0.18);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.bus);
      osc.start(now);
      osc.stop(now + 0.24);
    }

    playMidnightChime() {
      const ctx = this._ensureContext();
      if (!ctx) return;

      const now = ctx.currentTime;
      // Sıcak kutlama akoru (C5 - E5 - G5 - C6)
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, idx) => {
        const t = now + idx * 0.06;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);

        gain.gain.setValueAtTime(0.001, t);
        gain.gain.linearRampToValueAtTime(0.18, t + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 1.45);

        osc.connect(gain);
        gain.connect(this.bus);
        osc.start(t);
        osc.stop(t + 1.5);
      });
    }
  }

  window.FireworkAudio = FireworkAudio;
})();
