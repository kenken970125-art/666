(() => {
  'use strict';

  const LOGICAL_W = 480;
  const LOGICAL_H = 720;
  const WAVE_ASSAULT_SECONDS = 22;
  const MAX_WAVES = 3;
  const MAX_HP = 3;
  const HIGH_SCORE_KEY = 'neon_aegis_highscore';
  const MUTE_KEY = 'neon_aegis_muted';

  const COLORS = {
    bg: '#050711',
    grid: 'rgba(0, 240, 255, 0.08)',
    cyan: '#00f0ff',
    magenta: '#ff2e93',
    amber: '#ffb800',
    purple: '#a855f7',
    green: '#38ff9c',
    white: '#ffffff',
  };

  const BOSS_CONFIGS = {
    1: { name: 'CRIMSON WARDEN', radius: 38, hp: 58, color: COLORS.magenta, points: 1600, laserW: 34 },
    2: { name: 'AMBER VORTEX', radius: 42, hp: 88, color: COLORS.amber, points: 2600, laserW: 38 },
    3: { name: 'OMEGA AEGIS', radius: 48, hp: 130, color: COLORS.purple, points: 4500, laserW: 40 },
  };

  const WEAPONS = ['pulse', 'spread', 'rail', 'homing'];

  // --- Safe localStorage helpers ---
  function readStorage(key, fallback) {
    try {
      const val = window.localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {
      // Ignore storage errors in restricted environments
    }
  }

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function distSq(ax, ay, bx, by) {
    const dx = ax - bx;
    const dy = ay - by;
    return dx * dx + dy * dy;
  }

  // --- Web Audio API Synthesizer ---
  class SoundFX {
    constructor() {
      this.ctx = null;
      this.muted = readStorage(MUTE_KEY, '0') === '1';
      this.noiseBuffer = null;
    }

    unlock() {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.noiseBuffer = this.createNoiseBuffer();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }

    createNoiseBuffer() {
      if (!this.ctx) return null;
      const length = Math.floor(this.ctx.sampleRate * 0.4);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      return buffer;
    }

    toggleMute() {
      this.muted = !this.muted;
      writeStorage(MUTE_KEY, this.muted ? '1' : '0');
      return this.muted;
    }

    playTone({ type = 'sine', startFreq, endFreq, duration = 0.1, volume = 0.12, delay = 0 }) {
      if (this.muted || !this.ctx) return;
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(startFreq, now);
      if (endFreq !== undefined) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(volume, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.01);
    }

    shoot(weapon = 'pulse', overdrive = false) {
      if (weapon === 'rail') {
        this.playTone({
          type: 'sawtooth',
          startFreq: overdrive ? 1150 : 960,
          endFreq: 130,
          duration: 0.14,
          volume: 0.08,
        });
      } else if (weapon === 'spread') {
        this.playTone({
          type: 'square',
          startFreq: 560,
          endFreq: 190,
          duration: 0.08,
          volume: 0.055,
        });
      } else if (weapon === 'homing') {
        this.playTone({
          type: 'sine',
          startFreq: 520,
          endFreq: 920,
          duration: 0.09,
          volume: 0.06,
        });
      } else {
        this.playTone({
          type: overdrive ? 'sawtooth' : 'triangle',
          startFreq: overdrive ? 980 : 760,
          endFreq: 220,
          duration: 0.075,
          volume: 0.06,
        });
      }
    }

    hit() {
      this.playTone({
        type: 'square',
        startFreq: 340,
        endFreq: 160,
        duration: 0.05,
        volume: 0.05,
      });
    }

    explode(big = false) {
      if (this.muted || !this.ctx) return;
      const duration = big ? 0.36 : 0.18;
      if (this.noiseBuffer) {
        const now = this.ctx.currentTime;
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(big ? 1100 : 1600, now);
        filter.frequency.exponentialRampToValueAtTime(140, now + duration);

        const gain = this.ctx.createGain();
        gain.gain.setValueAtTime(big ? 0.22 : 0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

        src.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        src.start(now);
        src.stop(now + duration + 0.01);
      }
      this.playTone({
        type: 'sine',
        startFreq: big ? 130 : 180,
        endFreq: 42,
        duration,
        volume: big ? 0.2 : 0.1,
      });
    }

    playerHit() {
      this.playTone({
        type: 'sawtooth',
        startFreq: 240,
        endFreq: 55,
        duration: 0.28,
        volume: 0.16,
      });
    }

    powerup() {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, idx) => {
        this.playTone({
          type: 'triangle',
          startFreq: freq,
          duration: 0.1,
          volume: 0.08,
          delay: idx * 0.045,
        });
      });
    }

    heal() {
      [440, 554.37, 659.25, 880].forEach((freq, idx) => {
        this.playTone({
          type: 'sine',
          startFreq: freq,
          duration: 0.12,
          volume: 0.09,
          delay: idx * 0.05,
        });
      });
    }

    bossWarning() {
      [0, 0.26].forEach((delay) => {
        this.playTone({
          type: 'sawtooth',
          startFreq: 520,
          endFreq: 260,
          duration: 0.22,
          volume: 0.11,
          delay,
        });
      });
    }

    laserBeam() {
      this.playTone({
        type: 'sawtooth',
        startFreq: 180,
        endFreq: 680,
        duration: 0.22,
        volume: 0.12,
      });
      this.playTone({
        type: 'triangle',
        startFreq: 320,
        endFreq: 210,
        duration: 1.7,
        volume: 0.08,
        delay: 0.08,
      });
      this.playTone({
        type: 'sine',
        startFreq: 110,
        endFreq: 85,
        duration: 1.7,
        volume: 0.11,
        delay: 0.08,
      });
    }

    levelUp() {
      [440, 554.37, 659.25, 880].forEach((freq, idx) => {
        this.playTone({
          type: 'sine',
          startFreq: freq,
          duration: 0.14,
          volume: 0.09,
          delay: idx * 0.06,
        });
      });
    }

    victory() {
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, idx) => {
        this.playTone({
          type: 'triangle',
          startFreq: freq,
          duration: 0.18,
          volume: 0.1,
          delay: idx * 0.08,
        });
      });
    }

    gameover() {
      [392, 311.13, 261.63, 174.61].forEach((freq, idx) => {
        this.playTone({
          type: 'sawtooth',
          startFreq: freq,
          duration: 0.2,
          volume: 0.09,
          delay: idx * 0.11,
        });
      });
    }

    eventAlert(positive = false) {
      if (positive) {
        [587.33, 783.99, 1046.5].forEach((freq, idx) => {
          this.playTone({
            type: 'triangle',
            startFreq: freq,
            duration: 0.12,
            volume: 0.08,
            delay: idx * 0.06,
          });
        });
      } else {
        [440, 330, 440].forEach((freq, idx) => {
          this.playTone({
            type: 'square',
            startFreq: freq,
            duration: 0.1,
            volume: 0.065,
            delay: idx * 0.1,
          });
        });
      }
    }
  }

  // --- DOM References ---
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const ui = {
    hudScore: document.getElementById('hud-score'),
    hudLevel: document.getElementById('hud-level'),
    hudTimer: document.getElementById('hud-timer'),
    hudHp: document.getElementById('hud-hp'),
    btnLaser: document.getElementById('btn-laser'),
    laserLabel: document.getElementById('laser-label'),
    btnAutofire: document.getElementById('btn-autofire'),
    weaponPills: Array.from(document.querySelectorAll('.weapon-pill')),
    btnPause: document.getElementById('btn-pause'),
    iconPause: document.getElementById('icon-pause'),
    iconPlay: document.getElementById('icon-play'),
    btnMute: document.getElementById('btn-mute'),
    iconSoundOn: document.getElementById('icon-sound-on'),
    iconSoundOff: document.getElementById('icon-sound-off'),
    screenStart: document.getElementById('screen-start'),
    screenPause: document.getElementById('screen-pause'),
    screenGameover: document.getElementById('screen-gameover'),
    startHighscore: document.getElementById('start-highscore'),
    endEyebrow: document.getElementById('end-eyebrow'),
    endTitle: document.getElementById('end-title'),
    endSubtitle: document.getElementById('end-subtitle'),
    endScore: document.getElementById('end-score'),
    endHighscore: document.getElementById('end-highscore'),
    endStats: document.getElementById('end-stats'),
    newRecordBadge: document.getElementById('new-record-badge'),
    btnStart: document.getElementById('btn-start'),
    btnResume: document.getElementById('btn-resume'),
    btnPauseRestart: document.getElementById('btn-pause-restart'),
    btnRestart: document.getElementById('btn-restart'),
  };

  const sound = new SoundFX();

  // --- Game State ---
  const state = {
    mode: 'MENU', // MENU | PLAYING | PAUSED | GAMEOVER
    score: 0,
    highScore: parseInt(readStorage(HIGH_SCORE_KEY, '0'), 10) || 0,
    wave: 1,
    waveTimer: 0,
    waveTransitionTimer: 0,
    boss: null,
    bossesDefeated: 0,
    bossTimeElapsed: 0,
    activeEvent: null,
    eventCooldown: 6.5,
    lastEventType: '',
    kills: 0,
    combo: 1,
    maxCombo: 1,
    comboTimer: 0,
    autoFire: false,
    autoFireTouchedOnce: false,
    spawnTimer: 0.4,
    gridOffset: 0,
    shakeTimer: 0,
    bannerText: '',
    bannerTimer: 0,
    lastFrameTime: 0,
    renderScaleX: 1,
    renderScaleY: 1,
  };

  const player = {
    x: LOGICAL_W / 2,
    y: LOGICAL_H - 92,
    radius: 14,
    speed: 330,
    hp: MAX_HP,
    invuln: 0,
    fireCooldown: 0,
    overdriveTimer: 0,
    overclockTimer: 0,
    weapon: 'pulse',
    laserEnergy: 100,
    laserActive: 0,
    laserTickTimer: 0,
  };

  const input = {
    keys: new Set(),
    mouseDown: false,
    mouseTarget: null,
    touchId: null,
    touchLast: null,
  };

  let bullets = [];
  let enemyBullets = [];
  let enemies = [];
  let asteroids = [];
  let hazards = [];
  let edgeAlerts = [];
  let gravityWell = null;
  let supplyShip = null;
  let pickups = [];
  let particles = [];
  let popups = [];
  let stars = createStarfield(48);

  function createStarfield(count) {
    const list = [];
    for (let i = 0; i < count; i++) {
      list.push({
        x: Math.random() * LOGICAL_W,
        y: Math.random() * LOGICAL_H,
        speed: randRange(18, 65),
        size: randRange(1, 2.2),
        alpha: randRange(0.2, 0.7),
      });
    }
    return list;
  }

  // --- Canvas High-DPI Sizing ---
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    state.renderScaleX = targetW / LOGICAL_W;
    state.renderScaleY = targetH / LOGICAL_H;
  }

  function clientToLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp(((clientX - rect.left) / rect.width) * LOGICAL_W, 0, LOGICAL_W),
      y: clamp(((clientY - rect.top) / rect.height) * LOGICAL_H, 0, LOGICAL_H),
    };
  }

  // --- HUD & Overlay Updates ---
  function formatTime(seconds) {
    const s = Math.max(0, Math.ceil(seconds));
    const mins = Math.floor(s / 60);
    const secs = s % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }

  function renderHpBar() {
    ui.hudHp.innerHTML = '';
    for (let i = 0; i < MAX_HP; i++) {
      const pip = document.createElement('span');
      pip.className = i < player.hp ? 'hp-pip' : 'hp-pip lost';
      ui.hudHp.appendChild(pip);
    }
    ui.hudHp.setAttribute('aria-label', `剩餘生命值 ${player.hp}`);
  }

  function updateHud() {
    ui.hudScore.textContent = String(state.score);
    ui.hudLevel.textContent = `W${state.wave}`;

    if (state.boss) {
      ui.hudTimer.textContent = 'BOSS';
      ui.hudTimer.classList.add('is-boss');
    } else if (state.waveTransitionTimer > 0) {
      ui.hudTimer.textContent = 'CLEAR';
      ui.hudTimer.classList.remove('is-boss');
    } else {
      ui.hudTimer.textContent = formatTime(WAVE_ASSAULT_SECONDS - state.waveTimer);
      ui.hudTimer.classList.remove('is-boss');
    }
  }

  function syncMuteUI() {
    ui.iconSoundOn.classList.toggle('hidden', sound.muted);
    ui.iconSoundOff.classList.toggle('hidden', !sound.muted);
    ui.btnMute.classList.toggle('is-muted', sound.muted);
    ui.btnMute.setAttribute('aria-pressed', String(sound.muted));
  }

  function syncAutofireUI() {
    ui.btnAutofire.classList.toggle('is-active', state.autoFire);
    ui.btnAutofire.setAttribute('aria-pressed', String(state.autoFire));
  }

  function setWeapon(weaponName) {
    if (!WEAPONS.includes(weaponName)) return;
    player.weapon = weaponName;
    for (const pill of ui.weaponPills) {
      pill.classList.toggle('is-active', pill.dataset.weapon === weaponName);
    }
  }

  function syncLaserUI() {
    const firing = player.laserActive > 0;
    const ready = !firing && player.laserEnergy >= 100;
    const playing = state.mode === 'PLAYING';
    ui.btnLaser.disabled = !(playing && (ready || firing));
    ui.btnLaser.classList.toggle('is-ready', playing && ready);
    ui.btnLaser.classList.toggle('is-firing', playing && firing);
    ui.laserLabel.textContent = firing ? 'FIRE' : `${Math.floor(player.laserEnergy)}%`;
  }

  function syncPauseUI() {
    const isPlaying = state.mode === 'PLAYING';
    const isPaused = state.mode === 'PAUSED';
    ui.btnPause.disabled = !(isPlaying || isPaused);
    ui.iconPause.classList.toggle('hidden', isPaused);
    ui.iconPlay.classList.toggle('hidden', !isPaused);
    syncLaserUI();
  }

  function setOverlay(mode) {
    ui.screenStart.classList.toggle('active', mode === 'MENU');
    ui.screenStart.setAttribute('aria-hidden', String(mode !== 'MENU'));

    ui.screenPause.classList.toggle('active', mode === 'PAUSED');
    ui.screenPause.setAttribute('aria-hidden', String(mode !== 'PAUSED'));

    ui.screenGameover.classList.toggle('active', mode === 'GAMEOVER');
    ui.screenGameover.setAttribute('aria-hidden', String(mode !== 'GAMEOVER'));
  }

  // --- Game Lifecycle ---
  function startNewGame() {
    sound.unlock();
    state.mode = 'PLAYING';
    state.score = 0;
    state.wave = 1;
    state.waveTimer = 0;
    state.waveTransitionTimer = 0;
    state.boss = null;
    state.bossTimeElapsed = 0;
    hazards = [];
    edgeAlerts = [];
    gravityWell = null;
    state.bossesDefeated = 0;
    state.bossTimeElapsed = 0;
    state.activeEvent = null;
    state.eventCooldown = 5.0;
    state.lastEventType = '';
    state.kills = 0;
    state.combo = 1;
    state.maxCombo = 1;
    state.comboTimer = 0;
    state.spawnTimer = 0.45;
    state.shakeTimer = 0;
    state.bannerText = 'WAVE 1 // 攔截開始';
    state.bannerTimer = 2.0;

    player.x = LOGICAL_W / 2;
    player.y = LOGICAL_H - 92;
    player.hp = MAX_HP;
    player.invuln = 0;
    player.fireCooldown = 0;
    player.overdriveTimer = 0;
    player.overclockTimer = 0;
    player.laserEnergy = 100;
    player.laserActive = 0;
    player.laserTickTimer = 0;

    bullets = [];
    enemyBullets = [];
    enemies = [];
    asteroids = [];
    hazards = [];
    edgeAlerts = [];
    gravityWell = null;
    supplyShip = null;
    pickups = [];
    particles = [];
    popups = [];

    renderHpBar();
    updateHud();
    syncPauseUI();
    setOverlay('PLAYING');
  }

  function togglePause() {
    if (state.mode === 'PLAYING') {
      state.mode = 'PAUSED';
      syncPauseUI();
      setOverlay('PAUSED');
    } else if (state.mode === 'PAUSED') {
      state.mode = 'PLAYING';
      state.lastFrameTime = performance.now();
      syncPauseUI();
      setOverlay('PLAYING');
    }
  }

  function finishGame(victory) {
    state.mode = 'GAMEOVER';
    const isNewRecord = state.score > state.highScore;
    if (isNewRecord) {
      state.highScore = state.score;
      writeStorage(HIGH_SCORE_KEY, state.highScore);
      ui.startHighscore.textContent = String(state.highScore);
    }

    if (victory) {
      sound.victory();
      ui.endEyebrow.textContent = 'MISSION ACCOMPLISHED';
      ui.endTitle.textContent = '防衛成功！';
      ui.endSubtitle.textContent = '已擊敗全部 3 隻關卡 Boss，完成扇區防衛！';
    } else {
      sound.gameover();
      ui.endEyebrow.textContent = 'CONNECTION LOST';
      ui.endTitle.textContent = '防衛失敗';
      ui.endSubtitle.textContent = state.boss
        ? `於第 ${state.wave} 波 Boss 戰（${state.boss.name}）中護盾歸零。`
        : `護盾於第 ${state.wave} 波歸零。`;
    }

    ui.endScore.textContent = String(state.score);
    ui.endHighscore.textContent = String(state.highScore);
    ui.endStats.textContent = `擊毀敵機 ${state.kills} 架 · 擊敗 Boss ${state.bossesDefeated}/3 · 最高連擊 ×${state.maxCombo}`;
    ui.newRecordBadge.classList.toggle('hidden', !isNewRecord || state.score === 0);

    syncPauseUI();
    setOverlay('GAMEOVER');
  }

  // --- Spawning & Entities ---
  function spawnEnemy(forcedKind = null) {
    let kind = forcedKind;
    if (!kind) {
      const roll = Math.random();
      if (state.wave === 1) {
        kind = roll < 0.72 ? 'drone' : 'sweeper';
      } else if (state.wave === 2) {
        if (roll < 0.45) kind = 'drone';
        else if (roll < 0.78) kind = 'sweeper';
        else kind = 'shooter';
      } else {
        if (roll < 0.32) kind = 'drone';
        else if (roll < 0.62) kind = 'sweeper';
        else if (roll < 0.85) kind = 'shooter';
        else kind = 'heavy';
      }
    }

    const specs = {
      drone: { radius: 15, hp: 1, speed: randRange(135, 195), points: 100, color: COLORS.magenta },
      sweeper: { radius: 16, hp: 2, speed: randRange(115, 160), points: 150, color: COLORS.amber },
      shooter: { radius: 18, hp: 2, speed: randRange(85, 120), points: 220, color: COLORS.purple },
      heavy: { radius: 24, hp: 4, speed: randRange(68, 95), points: 350, color: '#ff5252' },
      elite: { radius: 20, hp: 10, speed: 62, points: 600, color: '#ff2e93' },
    };

    const cfg = specs[kind];
    const x = randRange(cfg.radius + 16, LOGICAL_W - cfg.radius - 16);
    enemies.push({
      kind,
      x,
      baseX: x,
      y: -cfg.radius - 10,
      radius: cfg.radius,
      hp: cfg.hp,
      maxHp: cfg.hp,
      speed: cfg.speed + (state.wave - 1) * 14,
      points: cfg.points,
      color: cfg.color,
      age: 0,
      phase: randRange(0, Math.PI * 2),
      shootTimer: randRange(0.9, 1.8),
      flashTimer: 0,
    });
  }

  function spawnBoss(wave) {
    const cfg = BOSS_CONFIGS[wave];
    state.boss = {
      wave,
      name: cfg.name,
      x: LOGICAL_W / 2,
      y: -cfg.radius - 20,
      targetY: 118,
      radius: cfg.radius,
      hp: cfg.hp,
      maxHp: cfg.hp,
      color: cfg.color,
      points: cfg.points,
      age: 0,
      attackTimer: 1.1,
      patternStep: 0,
      flashTimer: 0,
      entering: true,
      enraged: false,
      laserState: 'idle',
      laserTimer: 0,
      laserWidth: cfg.laserW,
      lasers: [],
      laserModeCount: 0,
    };
    state.bannerText = `WARNING // W${wave} BOSS: ${cfg.name}`;
    state.bannerTimer = 2.6;
    sound.bossWarning();
  }

  function spawnParticles(x, y, color, count = 12, speedMax = 210) {
    for (let i = 0; i < count; i++) {
      const angle = randRange(0, Math.PI * 2);
      const speed = randRange(45, speedMax);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: randRange(0.25, 0.55),
        maxLife: 0.55,
        size: randRange(2, 4.2),
        color,
      });
    }
  }

  function addPopup(x, y, text, color = COLORS.cyan) {
    popups.push({
      x,
      y,
      text,
      color,
      life: 0.85,
    });
  }

  function createBullet(opts) {
    return {
      x: opts.x,
      y: opts.y,
      vx: opts.vx || 0,
      vy: opts.vy || -600,
      radius: opts.radius || 4,
      color: opts.color || COLORS.cyan,
      dmg: opts.dmg || 1,
      pierce: Boolean(opts.pierce),
      kind: opts.kind || 'bolt',
      hitTargets: opts.pierce ? new Set() : null,
    };
  }

  function firePlayerLaser() {
    const overdrive = player.overdriveTimer > 0;
    const rateMult = player.overclockTimer > 0 ? 0.62 : 1;
    const weapon = player.weapon;

    if (weapon === 'spread') {
      const angles = overdrive ? [-0.34, -0.17, 0, 0.17, 0.34] : [-0.21, 0, 0.21];
      const speed = 585;
      angles.forEach((a) => {
        bullets.push(
          createBullet({
            x: player.x,
            y: player.y - 16,
            vx: Math.sin(a) * speed,
            vy: -Math.cos(a) * speed,
            radius: 4.2,
            color: overdrive ? '#ffe066' : '#ff94c8',
            dmg: 1,
            kind: 'spread',
          })
        );
      });
      player.fireCooldown = 0.23 * rateMult;
    } else if (weapon === 'rail') {
      const offsets = overdrive ? [-10, 10] : [0];
      offsets.forEach((dx) => {
        bullets.push(
          createBullet({
            x: player.x + dx,
            y: player.y - 20,
            vx: 0,
            vy: -980,
            radius: 5.5,
            color: COLORS.green,
            dmg: 3,
            pierce: true,
            kind: 'rail',
          })
        );
      });
      player.fireCooldown = 0.36 * rateMult;
    } else if (weapon === 'homing') {
      const angles = overdrive ? [-0.42, 0, 0.42] : [-0.32, 0.32];
      const speed = 440;
      angles.forEach((a) => {
        bullets.push(
          createBullet({
            x: player.x + Math.sin(a) * 14,
            y: player.y - 14,
            vx: Math.sin(a) * speed,
            vy: -Math.cos(a) * speed,
            radius: 4.5,
            color: '#d8b4fe',
            dmg: 1.5,
            kind: 'homing',
          })
        );
      });
      player.fireCooldown = 0.28 * rateMult;
    } else {
      if (overdrive) {
        bullets.push(
          createBullet({ x: player.x - 10, y: player.y - 16, vx: -18, vy: -650, color: '#7dffea' }),
          createBullet({ x: player.x + 10, y: player.y - 16, vx: 18, vy: -650, color: '#7dffea' })
        );
        player.fireCooldown = 0.12 * rateMult;
      } else {
        bullets.push(
          createBullet({ x: player.x, y: player.y - 18, vx: 0, vy: -620, color: COLORS.cyan })
        );
        player.fireCooldown = 0.15 * rateMult;
      }
    }

    sound.shoot(weapon, overdrive);
  }

  function damagePlayer() {
    if (player.invuln > 0 || state.mode !== 'PLAYING') return;
    player.hp = Math.max(0, player.hp - 1);
    player.invuln = 1.5;
    state.combo = 1;
    state.comboTimer = 0;
    state.shakeTimer = 0.25;
    renderHpBar();
    spawnParticles(player.x, player.y, COLORS.magenta, 20, 260);
    sound.playerHit();

    if (player.hp <= 0) {
      finishGame(false);
    }
  }

  function pointHitsBeam(px, py, sx, sy, angle, halfWidth, targetRadius) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const vx = px - sx;
    const vy = py - sy;
    const proj = vx * dx + vy * dy;
    if (proj < 0 || proj > 920) return false;
    const perp = Math.abs(vx * -dy + vy * dx);
    return perp <= halfWidth + targetRadius - 4;
  }

  function startBossLasers(boss) {
    const modeIdx = boss.laserModeCount;
    boss.laserModeCount += 1;
    boss.lasers = [];
    const baseDown = Math.PI / 2;

    if (boss.wave === 1) {
      if (boss.enraged && modeIdx % 2 === 1) {
        // Tracking sweep laser
        const sweepDir = player.x < boss.x ? 1 : -1;
        boss.lasers.push({
          offsetX: 0,
          offsetY: 16,
          angle: baseDown - sweepDir * 0.42,
          sweepRate: sweepDir * 0.95,
          width: boss.laserWidth + 6,
          color: '#ff2e93',
        });
        boss.laserTimer = 0.78;
        boss.laserFireDuration = 0.85;
      } else {
        // Twin wing lasers
        [-58, 58].forEach((ox) => {
          boss.lasers.push({
            offsetX: ox,
            offsetY: 18,
            angle: baseDown,
            sweepRate: 0,
            width: boss.laserWidth,
            color: '#ff2e93',
          });
        });
        boss.laserTimer = 0.78;
        boss.laserFireDuration = 0.68;
      }
    } else if (boss.wave === 2) {
      if (modeIdx % 2 === 0) {
        // Triple angled plasma fan lasers
        const angles = boss.enraged ? [-0.42, -0.14, 0.14, 0.42] : [-0.36, 0, 0.36];
        angles.forEach((off) => {
          boss.lasers.push({
            offsetX: 0,
            offsetY: 16,
            angle: baseDown + off,
            sweepRate: 0,
            width: boss.laserWidth - 4,
            color: COLORS.amber,
          });
        });
        boss.laserTimer = 0.8;
        boss.laserFireDuration = 0.72;
      } else {
        // Twin inward/outward sweep
        const dir = modeIdx % 4 === 1 ? 1 : -1;
        boss.lasers.push(
          { offsetX: -36, offsetY: 16, angle: baseDown - 0.32, sweepRate: dir * 0.72, width: boss.laserWidth, color: '#ffe066' },
          { offsetX: 36, offsetY: 16, angle: baseDown + 0.32, sweepRate: -dir * 0.72, width: boss.laserWidth, color: '#ffe066' }
        );
        boss.laserTimer = 0.76;
        boss.laserFireDuration = 0.85;
      }
    } else {
      // Wave 3 OMEGA AEGIS: Multi-beam fan + Pincer + Twin Rapid
      const sub = modeIdx % 3;
      if (sub === 0) {
        const angles = boss.enraged
          ? [-0.56, -0.28, 0, 0.28, 0.56]
          : [-0.44, -0.22, 0, 0.22, 0.44];
        angles.forEach((off) => {
          boss.lasers.push({
            offsetX: 0,
            offsetY: 18,
            angle: baseDown + off,
            sweepRate: 0,
            width: boss.enraged ? 34 : 30,
            color: '#ff2e93',
          });
        });
        boss.laserTimer = 0.78;
        boss.laserFireDuration = 0.75;
      } else if (sub === 1) {
        // Dual sweeping pincer lasers
        boss.lasers.push(
          { offsetX: -48, offsetY: 16, angle: baseDown - 0.5, sweepRate: 0.92, width: 38, color: COLORS.purple },
          { offsetX: 48, offsetY: 16, angle: baseDown + 0.5, sweepRate: -0.92, width: 38, color: COLORS.purple }
        );
        boss.laserTimer = 0.74;
        boss.laserFireDuration = 0.9;
      } else {
        // Triple rapid beams + aimed side sweep
        [-84, 0, 84].forEach((ox) => {
          boss.lasers.push({
            offsetX: ox,
            offsetY: 18,
            angle: baseDown,
            sweepRate: 0,
            width: 34,
            color: '#ff5252',
          });
        });
        boss.laserTimer = 0.68;
        boss.laserFireDuration = 0.68;
      }
    }

    boss.laserState = 'charging';
    boss.attackTimer = boss.laserTimer + boss.laserFireDuration + (boss.enraged ? 0.35 : 0.55);
  }

  function fireBossPattern(boss) {
    const angleToPlayer = Math.atan2(player.y - boss.y, player.x - boss.x);
    const step = boss.patternStep;
    boss.patternStep += 1;

    if (boss.wave === 1) {
      if (step % 3 === 2 && boss.laserState === 'idle') {
        startBossLasers(boss);
        return;
      }
      if (step % 2 === 0) {
        const offsets = boss.enraged ? [-0.36, -0.18, 0, 0.18, 0.36] : [-0.26, 0, 0.26];
        const speed = boss.enraged ? 260 : 225;
        offsets.forEach((off) => {
          enemyBullets.push({
            x: boss.x,
            y: boss.y + 18,
            vx: Math.cos(angleToPlayer + off) * speed,
            vy: Math.sin(angleToPlayer + off) * speed,
            radius: 5,
            color: boss.color,
          });
        });
      } else {
        [-32, 0, 32].forEach((dx, idx) => {
          if (!boss.enraged && idx === 1) return;
          enemyBullets.push({
            x: boss.x + dx,
            y: boss.y + 22,
            vx: 0,
            vy: boss.enraged ? 310 : 270,
            radius: 5.5,
            color: '#ff70b8',
          });
        });
      }
      boss.attackTimer = boss.enraged ? 0.78 : 1.0;
    } else if (boss.wave === 2) {
      if (step % 2 === 1 && boss.laserState === 'idle') {
        startBossLasers(boss);
        return;
      }
      if (step % 4 === 0) {
        const count = boss.enraged ? 14 : 10;
        const dir = step % 8 === 0 ? 1 : -1;
        const baseSpin = boss.age * 1.3 * dir;
        const speed = boss.enraged ? 225 : 195;
        for (let i = 0; i < count; i++) {
          const a = baseSpin + (i * Math.PI * 2) / count;
          enemyBullets.push({
            x: boss.x,
            y: boss.y,
            vx: Math.cos(a) * speed,
            vy: Math.sin(a) * speed,
            radius: 5,
            color: COLORS.amber,
          });
        }
      } else {
        const offsets = boss.enraged ? [-0.36, -0.18, 0, 0.18, 0.36] : [-0.24, 0, 0.24];
        offsets.forEach((off) => {
          enemyBullets.push({
            x: boss.x,
            y: boss.y + 20,
            vx: Math.cos(angleToPlayer + off) * 270,
            vy: Math.sin(angleToPlayer + off) * 270,
            radius: 5.5,
            color: '#ffe066',
          });
        });
      }
      boss.attackTimer = boss.enraged ? 0.8 : 1.05;
    } else {
      // Wave 3 Final Boss: OMEGA AEGIS
      if (step % 2 === 1 && boss.laserState === 'idle') {
        startBossLasers(boss);
        return;
      }
      const mode = Math.floor(step / 2) % 3;
      if (mode === 0) {
        const offsets = boss.enraged
          ? [-0.54, -0.36, -0.18, 0, 0.18, 0.36, 0.54]
          : [-0.42, -0.21, 0, 0.21, 0.42];
        offsets.forEach((off) => {
          enemyBullets.push({
            x: boss.x,
            y: boss.y + 22,
            vx: Math.cos(angleToPlayer + off) * 265,
            vy: Math.sin(angleToPlayer + off) * 265,
            radius: 5.5,
            color: COLORS.purple,
          });
        });
      } else if (mode === 1) {
        const count = boss.enraged ? 16 : 12;
        const spin = boss.age * 1.55;
        for (let i = 0; i < count; i++) {
          const a = spin + (i * Math.PI * 2) / count;
          enemyBullets.push({
            x: boss.x,
            y: boss.y,
            vx: Math.cos(a) * 220,
            vy: Math.sin(a) * 220,
            radius: 5,
            color: '#ff5252',
          });
        }
      } else {
        [-34, 0, 34].forEach((dx) => {
          enemyBullets.push({
            x: boss.x + dx,
            y: boss.y + 18,
            vx: Math.cos(angleToPlayer) * 295,
            vy: Math.sin(angleToPlayer) * 295,
            radius: 5.5,
            color: COLORS.magenta,
          });
        });
        if (boss.enraged && enemies.length < 2) {
          spawnEnemy(Math.random() < 0.5 ? 'shooter' : 'drone');
        }
      }
      boss.attackTimer = boss.enraged ? 0.72 : 0.92;
    }
  }

  function handleBossDefeated(boss) {
    state.bossesDefeated += 1;
    state.kills += 1;
    state.score += boss.points;
    state.shakeTimer = 0.45;
    sound.explode(true);

    // Clear active enemy bullets into harmless particles
    for (const eb of enemyBullets) {
      spawnParticles(eb.x, eb.y, eb.color, 3, 80);
    }
    enemyBullets = [];

    // Multi-burst explosion
    spawnParticles(boss.x, boss.y, boss.color, 36, 300);
    spawnParticles(boss.x, boss.y, COLORS.white, 16, 220);
    addPopup(boss.x, boss.y, `+${boss.points}`, COLORS.amber);

    state.boss = null;
    state.bossTimeElapsed = 0;
    hazards = [];
    edgeAlerts = [];
    gravityWell = null;

    if (boss.wave >= MAX_WAVES) {
      state.score += 3000;
      updateHud();
      finishGame(true);
      return;
    }

    // Reward pickup after clearing Boss 1 or 2
    pickups.push({
      x: clamp(boss.x, 40, LOGICAL_W - 40),
      y: boss.y,
      vy: 105,
      radius: 12,
      kind: player.hp < MAX_HP ? 'shield' : 'overdrive',
    });

    state.waveTransitionTimer = 2.2;
    state.bannerText = `BOSS 擊破！+${boss.points}`;
    state.bannerTimer = 2.0;
  }

  function triggerHyperLaser() {
    if (state.mode !== 'PLAYING' || player.laserActive > 0 || player.laserEnergy < 100) return;
    player.laserEnergy = 0;
    player.laserActive = 1.8;
    player.laserTickTimer = 0;
    state.shakeTimer = 0.25;
    sound.laserBeam();
    addPopup(player.x, player.y - 32, 'HYPER LASER!', '#7dffea');
    syncLaserUI();
  }

  function damageBoss(boss, amount, impactX, impactY, energyGain = 0) {
    boss.hp -= amount;
    boss.flashTimer = 0.06;
    if (energyGain > 0 && player.laserActive <= 0) {
      player.laserEnergy = Math.min(100, player.laserEnergy + energyGain);
    }
    spawnParticles(impactX, impactY, COLORS.white, 4, 95);
    sound.hit();

    if (!boss.enraged && boss.hp <= boss.maxHp * 0.5 && boss.hp > 0) {
      boss.enraged = true;
      state.bannerText = `${boss.name} // 核心暴走！`;
      state.bannerTimer = 1.6;
      spawnParticles(boss.x, boss.y, COLORS.white, 16, 220);
    }

    if (boss.hp <= 0) {
      handleBossDefeated(boss);
      return true;
    }
    return false;
  }

  function destroyEnemy(e, index) {
    state.kills += 1;
    state.combo = Math.min(5, state.combo + 1);
    state.maxCombo = Math.max(state.maxCombo, state.combo);
    state.comboTimer = 3.2;

    if (player.laserActive <= 0) {
      player.laserEnergy = Math.min(100, player.laserEnergy + 8);
    }

    const gained = e.points * state.combo;
    state.score += gained;
    addPopup(e.x, e.y, `+${gained}${state.combo > 1 ? ` ×${state.combo}` : ''}`, e.color);
    spawnParticles(e.x, e.y, e.color, e.kind === 'heavy' ? 24 : 14, e.kind === 'heavy' ? 260 : 190);
    sound.explode(e.kind === 'heavy');

    if (Math.random() < 0.13) {
      pickups.push({ x: e.x, y: e.y, vy: 115, radius: 11, kind: 'overdrive' });
    }
    if (e.kind === 'elite') {
      pickups.push({
        x: clamp(e.x, 30, LOGICAL_W - 30),
        y: e.y,
        vy: 105,
        radius: 12,
        kind: player.hp < MAX_HP ? 'shield' : 'laser',
      });
    }
    enemies.splice(index, 1);
  }

  const RANDOM_EVENTS = {
    METEOR_STORM: { label: '隕石風暴', color: COLORS.amber, duration: 6.5, positive: false },
    OVERCHARGE_SURGE: { label: '能量過載潮', color: '#7dffea', duration: 6.5, positive: true },
    ORBITAL_SCANNER: { label: '軌道雷射掃描', color: '#ff5252', duration: 5.5, positive: false },
    SUPPLY_CONVOY: { label: '補給空投艇', color: COLORS.green, duration: 7.0, positive: true },
    SWARM_RUSH: { label: '無人機蜂群突襲', color: COLORS.magenta, duration: 4.5, positive: false },
    GRAVITY_WELL: { label: '重力奇點漩渦', color: COLORS.purple, duration: 6.0, positive: false },
    CROSSFIRE_BARRAGE: { label: '側翼交叉火力網', color: '#ff6b6b', duration: 5.5, positive: false },
    WEAPON_OVERCLOCK: { label: '全武器超頻核心', color: '#ffe066', duration: 7.0, positive: true },
    ELITE_HUNTER: { label: '菁英獵殺者降臨', color: COLORS.magenta, duration: 7.5, positive: false },
  };

  function spawnOrbitalLane() {
    const width = 62;
    const x = randRange(width / 2 + 16, LOGICAL_W - width / 2 - 16);
    hazards.push({
      x,
      width,
      warnTimer: 1.35,
      fireTimer: 0.75,
      hitCooldown: 0,
    });
  }

  function spawnAsteroid() {
    const radius = randRange(15, 22);
    asteroids.push({
      x: randRange(radius + 14, LOGICAL_W - radius - 14),
      y: -radius - 12,
      vx: randRange(-55, 55),
      vy: randRange(175, 250),
      radius,
      hp: 2,
      maxHp: 2,
      rot: randRange(0, Math.PI * 2),
      rotSpeed: randRange(-3.2, 3.2),
      points: 180,
      flashTimer: 0,
    });
  }

  function triggerRandomEvent(pool = Object.keys(RANDOM_EVENTS)) {
    const candidates = pool.filter((k) => k !== state.lastEventType);
    const chosen = candidates[Math.floor(Math.random() * candidates.length)] || pool[0];
    const cfg = RANDOM_EVENTS[chosen];
    state.lastEventType = chosen;
    state.activeEvent = {
      type: chosen,
      label: cfg.label,
      color: cfg.color,
      timer: cfg.duration,
      duration: cfg.duration,
      subTimer: 0.25,
      phaseFired: false,
    };

    state.bannerText = `EVENT // ${cfg.label}`;
    state.bannerTimer = 2.0;
    sound.eventAlert(cfg.positive);

    if (chosen === 'OVERCHARGE_SURGE') {
      player.overdriveTimer = Math.max(player.overdriveTimer, 6.5);
      if (player.laserActive <= 0) {
        player.laserEnergy = Math.min(100, player.laserEnergy + 35);
      }
      addPopup(player.x, player.y - 26, 'SURGE +35% LASER', '#7dffea');
    } else if (chosen === 'ORBITAL_SCANNER') {
      spawnOrbitalLane();
      spawnOrbitalLane();
    } else if (chosen === 'SUPPLY_CONVOY') {
      const fromLeft = Math.random() < 0.5;
      supplyShip = {
        x: fromLeft ? -28 : LOGICAL_W + 28,
        y: randRange(145, 225),
        vx: fromLeft ? 92 : -92,
        radius: 22,
        hp: 5,
        maxHp: 5,
        flashTimer: 0,
      };
    } else if (chosen === 'SWARM_RUSH') {
      const count = 5;
      const spacing = (LOGICAL_W - 100) / (count - 1);
      for (let i = 0; i < count; i++) {
        const sx = 50 + i * spacing;
        const offsetY = Math.abs(i - 2) * 26;
        enemies.push({
          kind: 'drone',
          x: sx,
          baseX: sx,
          y: -24 - offsetY,
          radius: 15,
          hp: 1,
          maxHp: 1,
          speed: 205 + (state.wave - 1) * 12,
          points: 120,
          color: COLORS.magenta,
          age: 0,
          phase: 0,
          shootTimer: 99,
          flashTimer: 0,
        });
      }
    } else if (chosen === 'GRAVITY_WELL') {
      gravityWell = {
        x: randRange(130, LOGICAL_W - 130),
        y: randRange(165, 260),
        radius: 26,
        pulseTimer: 1.4,
      };
    } else if (chosen === 'CROSSFIRE_BARRAGE') {
      state.activeEvent.subTimer = 0.2;
    } else if (chosen === 'WEAPON_OVERCLOCK') {
      player.overclockTimer = 7.0;
      player.overdriveTimer = Math.max(player.overdriveTimer, 7.0);
      state.score += 200;
      addPopup(player.x, player.y - 26, 'OVERCLOCK +200', '#ffe066');
    } else if (chosen === 'ELITE_HUNTER') {
      spawnEnemy('elite');
    }
  }

  function canBulletHit(b, target) {
    return !b.hitTargets || !b.hitTargets.has(target);
  }

  function consumeOrMarkBullet(b, target, bulletIndex) {
    if (b.pierce && b.hitTargets) {
      b.hitTargets.add(target);
    } else {
      bullets.splice(bulletIndex, 1);
    }
  }

  function steerHomingBullet(b, dt) {
    let best = null;
    let bestDist = Infinity;
    const checkTarget = (t) => {
      if (!t) return;
      const d = distSq(b.x, b.y, t.x, t.y);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    };
    if (state.boss && !state.boss.entering) checkTarget(state.boss);
    for (const e of enemies) checkTarget(e);
    for (const a of asteroids) checkTarget(a);
    checkTarget(supplyShip);
    if (!best) return;

    const speed = Math.hypot(b.vx, b.vy);
    const curA = Math.atan2(b.vy, b.vx);
    const targetA = Math.atan2(best.y - b.y, best.x - b.x);
    let diff = targetA - curA;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    const maxTurn = 5.4 * dt;
    const nextA = curA + clamp(diff, -maxTurn, maxTurn);
    b.vx = Math.cos(nextA) * speed;
    b.vy = Math.sin(nextA) * speed;
  }

  function updateRandomEvents(dt) {
    // Schedule random events
    if (state.activeEvent) {
      const ev = state.activeEvent;
      ev.timer -= dt;
      if (ev.type === 'METEOR_STORM') {
        ev.subTimer -= dt;
        if (ev.subTimer <= 0) {
          spawnAsteroid();
          ev.subTimer = 0.44;
        }
      } else if (ev.type === 'ORBITAL_SCANNER' && !ev.phaseFired && ev.timer <= ev.duration * 0.52) {
        ev.phaseFired = true;
        spawnOrbitalLane();
      } else if (ev.type === 'OVERCHARGE_SURGE' && player.laserActive <= 0) {
        player.laserEnergy = Math.min(100, player.laserEnergy + 5.5 * dt);
      } else if (ev.type === 'CROSSFIRE_BARRAGE') {
        ev.subTimer -= dt;
        if (ev.subTimer <= 0) {
          const fromLeft = Math.random() < 0.5;
          const yPos = randRange(150, LOGICAL_H - 130);
          edgeAlerts.push({
            side: fromLeft ? 'left' : 'right',
            y: yPos,
            timer: 0.55,
          });
          ev.subTimer = 0.85;
        }
      }

      if (ev.timer <= 0) {
        state.activeEvent = null;
        gravityWell = null;
      }
    } else if (state.waveTransitionTimer <= 0) {
      if (!state.boss) {
        if (state.waveTimer < WAVE_ASSAULT_SECONDS - 4.0) {
          state.eventCooldown -= dt;
          if (state.eventCooldown <= 0) {
            triggerRandomEvent();
            state.eventCooldown = randRange(7.5, 10.5);
          }
        }
      } else if (!state.boss.entering) {
        state.bossTimeElapsed += dt;
        if (state.bossTimeElapsed >= 12) {
          state.bossTimeElapsed = 0;
          triggerRandomEvent(['SUPPLY_CONVOY', 'OVERCHARGE_SURGE', 'WEAPON_OVERCLOCK']);
        }
      }
    }

    // Update crossfire edge alerts
    for (let i = edgeAlerts.length - 1; i >= 0; i--) {
      const al = edgeAlerts[i];
      al.timer -= dt;
      if (al.timer <= 0) {
        const fromLeft = al.side === 'left';
        enemyBullets.push({
          x: fromLeft ? -8 : LOGICAL_W + 8,
          y: al.y,
          vx: fromLeft ? 235 : -235,
          vy: 0,
          radius: 5.5,
          color: '#ff6b6b',
        });
        edgeAlerts.splice(i, 1);
      }
    }

    // Update Gravity Well
    if (gravityWell) {
      const dx = gravityWell.x - player.x;
      const dy = gravityWell.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 12 && dist < 340) {
        const pull = 78 * dt;
        player.x = clamp(player.x + (dx / dist) * pull, 22, LOGICAL_W - 22);
        player.y = clamp(player.y + (dy / dist) * pull, 48, LOGICAL_H - 26);
      }
      gravityWell.pulseTimer -= dt;
      if (gravityWell.pulseTimer <= 0) {
        gravityWell.pulseTimer = 1.85;
        for (let k = 0; k < 6; k++) {
          const a = (k * Math.PI * 2) / 6 + performance.now() * 0.001;
          enemyBullets.push({
            x: gravityWell.x,
            y: gravityWell.y,
            vx: Math.cos(a) * 145,
            vy: Math.sin(a) * 145,
            radius: 4.5,
            color: COLORS.purple,
          });
        }
      }
    }

    // Update orbital scanner hazards
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      if (h.warnTimer > 0) {
        h.warnTimer -= dt;
      } else {
        h.fireTimer -= dt;
        h.hitCooldown = Math.max(0, h.hitCooldown - dt);
        if (
          h.hitCooldown <= 0 &&
          Math.abs(player.x - h.x) <= h.width * 0.45 + player.radius - 3
        ) {
          h.hitCooldown = 0.5;
          damagePlayer();
        }
        if (h.fireTimer <= 0) {
          hazards.splice(i, 1);
        }
      }
    }

    // Update asteroids
    for (let i = asteroids.length - 1; i >= 0; i--) {
      const a = asteroids[i];
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.rot += a.rotSpeed * dt;
      if (a.flashTimer > 0) a.flashTimer = Math.max(0, a.flashTimer - dt);

      if (a.y > LOGICAL_H + a.radius + 20 || a.x < -40 || a.x > LOGICAL_W + 40) {
        asteroids.splice(i, 1);
        continue;
      }

      if (distSq(a.x, a.y, player.x, player.y) < (a.radius + player.radius - 3) ** 2) {
        asteroids.splice(i, 1);
        damagePlayer();
        continue;
      }

      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (!canBulletHit(b, a)) continue;
        if (distSq(b.x, b.y, a.x, a.y) < (b.radius + a.radius) ** 2) {
          consumeOrMarkBullet(b, a, j);
          a.hp -= b.dmg;
          a.flashTimer = 0.07;
          if (a.hp <= 0) {
            state.kills += 1;
            state.score += a.points;
            if (player.laserActive <= 0) {
              player.laserEnergy = Math.min(100, player.laserEnergy + 6);
            }
            addPopup(a.x, a.y, `+${a.points}`, COLORS.amber);
            spawnParticles(a.x, a.y, COLORS.amber, 14, 210);
            sound.explode(false);
            asteroids.splice(i, 1);
            break;
          } else {
            spawnParticles(b.x, b.y, COLORS.white, 4, 90);
            sound.hit();
          }
        }
      }
    }

    // Update Supply Convoy
    if (supplyShip) {
      supplyShip.x += supplyShip.vx * dt;
      if (supplyShip.flashTimer > 0) supplyShip.flashTimer = Math.max(0, supplyShip.flashTimer - dt);

      if (supplyShip.x < -50 || supplyShip.x > LOGICAL_W + 50) {
        supplyShip = null;
      } else {
        for (let j = bullets.length - 1; j >= 0; j--) {
          const b = bullets[j];
          if (!canBulletHit(b, supplyShip)) continue;
          if (distSq(b.x, b.y, supplyShip.x, supplyShip.y) < (b.radius + supplyShip.radius) ** 2) {
            consumeOrMarkBullet(b, supplyShip, j);
            supplyShip.hp -= b.dmg;
            supplyShip.flashTimer = 0.07;
            spawnParticles(b.x, b.y, COLORS.white, 4, 90);
            sound.hit();
            if (supplyShip.hp <= 0) {
              destroySupplyShip();
              break;
            }
          }
        }
      }
    }
  }

  function destroySupplyShip() {
    if (!supplyShip) return;
    const sx = clamp(supplyShip.x, 36, LOGICAL_W - 36);
    const sy = supplyShip.y;
    state.score += 400;
    addPopup(sx, sy, 'SUPPLY +400', COLORS.green);
    spawnParticles(sx, sy, COLORS.green, 22, 230);
    sound.explode(true);

    pickups.push(
      { x: clamp(sx - 18, 28, LOGICAL_W - 28), y: sy, vy: 105, radius: 12, kind: player.hp < MAX_HP ? 'shield' : 'overdrive' },
      { x: clamp(sx + 18, 28, LOGICAL_W - 28), y: sy, vy: 115, radius: 11, kind: 'laser' }
    );
    supplyShip = null;
    if (state.activeEvent && state.activeEvent.type === 'SUPPLY_CONVOY') {
      state.activeEvent = null;
    }
  }

  function updateHyperLaser(dt) {
    if (player.laserActive <= 0) {
      player.laserEnergy = Math.min(100, player.laserEnergy + 5.5 * dt);
      return;
    }

    player.laserActive = Math.max(0, player.laserActive - dt);
    player.laserTickTimer -= dt;
    if (player.laserTickTimer > 0) return;
    player.laserTickTimer = 0.075;

    const beamHalfW = 18;
    // Vaporize enemy bullets inside beam
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const eb = enemyBullets[i];
      if (eb.y < player.y && Math.abs(eb.x - player.x) <= beamHalfW + eb.radius) {
        spawnParticles(eb.x, eb.y, COLORS.cyan, 3, 90);
        enemyBullets.splice(i, 1);
      }
    }

    // Pierce normal enemies inside beam
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      if (e.y < player.y && Math.abs(e.x - player.x) <= beamHalfW + e.radius) {
        e.hp -= 1;
        e.flashTimer = 0.06;
        if (e.hp <= 0) {
          destroyEnemy(e, i);
        } else {
          spawnParticles(player.x, e.y, '#7dffea', 3, 110);
        }
      }
    }

    // Pierce asteroids & supply ship inside beam
    for (let i = asteroids.length - 1; i >= 0; i--) {
      const a = asteroids[i];
      if (a.y < player.y && Math.abs(a.x - player.x) <= beamHalfW + a.radius) {
        state.score += a.points;
        addPopup(a.x, a.y, `+${a.points}`, COLORS.amber);
        spawnParticles(a.x, a.y, COLORS.amber, 12, 200);
        sound.explode(false);
        asteroids.splice(i, 1);
      }
    }
    if (supplyShip && supplyShip.y < player.y && Math.abs(supplyShip.x - player.x) <= beamHalfW + supplyShip.radius) {
      supplyShip.hp -= 1;
      supplyShip.flashTimer = 0.06;
      if (supplyShip.hp <= 0) {
        destroySupplyShip();
      }
    }

    // Continuous ticks against Boss
    const boss = state.boss;
    if (boss && !boss.entering && Math.abs(boss.x - player.x) <= beamHalfW + boss.radius) {
      state.score += 15;
      damageBoss(boss, 1, player.x, boss.y + boss.radius * 0.45, 0);
    }
  }

  function updateBoss(dt) {
    const boss = state.boss;
    if (!boss) return;

    boss.age += dt;
    if (boss.flashTimer > 0) boss.flashTimer = Math.max(0, boss.flashTimer - dt);

    if (boss.entering) {
      boss.y += 110 * dt;
      if (boss.y >= boss.targetY) {
        boss.y = boss.targetY;
        boss.entering = false;
      }
      return;
    }

    // Patrol movement (slows down when Boss locks on laser)
    const speedFactor =
      ((boss.enraged ? 1.45 : 1.0) + (boss.wave - 1) * 0.15) *
      (boss.laserState === 'idle' ? 1 : 0.22);
    const ampX = LOGICAL_W / 2 - boss.radius - 28;
    boss.x = LOGICAL_W / 2 + Math.sin(boss.age * 1.15 * speedFactor) * ampX;
    boss.y = boss.targetY + Math.sin(boss.age * 2.3) * 14;

    // Boss Lock-On Laser State Machine
    if (boss.laserState === 'charging') {
      boss.laserTimer -= dt;
      if (boss.laserTimer <= 0) {
        boss.laserState = 'firing';
        boss.laserTimer = boss.laserFireDuration || 0.72;
        state.shakeTimer = 0.24;
        sound.laserBeam();
      }
    } else if (boss.laserState === 'firing') {
      boss.laserTimer -= dt;
      for (const b of boss.lasers) {
        b.angle += b.sweepRate * dt;
        const sx = boss.x + b.offsetX;
        const sy = boss.y + b.offsetY;
        if (pointHitsBeam(player.x, player.y, sx, sy, b.angle, b.width * 0.43, player.radius)) {
          damagePlayer();
        }
      }
      if (boss.laserTimer <= 0) {
        boss.laserState = 'idle';
        boss.lasers = [];
      }
    }

    // Boss attacks
    boss.attackTimer -= dt;
    if (boss.attackTimer <= 0 && boss.laserState === 'idle') {
      fireBossPattern(boss);
    }

    // Player collision with Boss
    if (distSq(boss.x, boss.y, player.x, player.y) < (boss.radius + player.radius - 4) ** 2) {
      damagePlayer();
    }

    // Player bullets hitting Boss
    for (let j = bullets.length - 1; j >= 0; j--) {
      const b = bullets[j];
      if (!canBulletHit(b, boss)) continue;
      if (distSq(b.x, b.y, boss.x, boss.y) < (b.radius + boss.radius) ** 2) {
        consumeOrMarkBullet(b, boss, j);
        if (damageBoss(boss, b.dmg, b.x, b.y, 1.2)) {
          return;
        }
      }
    }
  }

  // --- Update Simulation ---
  function update(dt) {
    // Background always gently animates
    state.gridOffset = (state.gridOffset + 75 * dt) % 40;
    for (const s of stars) {
      s.y += s.speed * dt;
      if (s.y > LOGICAL_H) {
        s.y = -4;
        s.x = Math.random() * LOGICAL_W;
      }
    }

    if (state.mode !== 'PLAYING') return;

    if (state.shakeTimer > 0) state.shakeTimer = Math.max(0, state.shakeTimer - dt);
    if (state.bannerTimer > 0) state.bannerTimer = Math.max(0, state.bannerTimer - dt);
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);
    if (player.overdriveTimer > 0) player.overdriveTimer = Math.max(0, player.overdriveTimer - dt);
    if (player.overclockTimer > 0) player.overclockTimer = Math.max(0, player.overclockTimer - dt);

    if (state.combo > 1) {
      state.comboTimer -= dt;
      if (state.comboTimer <= 0) state.combo = 1;
    }

    // Wave / Boss progression
    if (state.waveTransitionTimer > 0) {
      state.waveTransitionTimer -= dt;
      if (state.waveTransitionTimer <= 0) {
        state.waveTransitionTimer = 0;
        state.wave += 1;
        state.waveTimer = 0;
        state.spawnTimer = 0.5;
        state.score += 500;
        state.bannerText = `WAVE ${state.wave} // 敵勢升級 (+500)`;
        state.bannerTimer = 2.0;
        sound.levelUp();
      }
    } else if (!state.boss) {
      state.waveTimer += dt;
      if (state.waveTimer >= WAVE_ASSAULT_SECONDS) {
        spawnBoss(state.wave);
      } else {
        state.spawnTimer -= dt;
        if (state.spawnTimer <= 0) {
          spawnEnemy();
          const baseInterval = state.wave === 1 ? 0.92 : state.wave === 2 ? 0.72 : 0.56;
          state.spawnTimer = randRange(baseInterval * 0.75, baseInterval * 1.15);
        }
      }
    }

    // Player movement (Keyboard)
    let moveX = 0;
    let moveY = 0;
    if (input.keys.has('ArrowLeft') || input.keys.has('KeyA')) moveX -= 1;
    if (input.keys.has('ArrowRight') || input.keys.has('KeyD')) moveX += 1;
    if (input.keys.has('ArrowUp') || input.keys.has('KeyW')) moveY -= 1;
    if (input.keys.has('ArrowDown') || input.keys.has('KeyS')) moveY += 1;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY);
      player.x += (moveX / len) * player.speed * dt;
      player.y += (moveY / len) * player.speed * dt;
    } else if (input.mouseDown && input.mouseTarget) {
      const dx = input.mouseTarget.x - player.x;
      const dy = input.mouseTarget.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 4) {
        const step = Math.min(dist, player.speed * 1.35 * dt);
        player.x += (dx / dist) * step;
        player.y += (dy / dist) * step;
      }
    }

    player.x = clamp(player.x, 22, LOGICAL_W - 22);
    player.y = clamp(player.y, 48, LOGICAL_H - 26);

    // Shooting
    player.fireCooldown = Math.max(0, player.fireCooldown - dt);
    const wantsFire = state.autoFire || input.keys.has('Space') || input.mouseDown;
    if (wantsFire && player.fireCooldown <= 0) {
      firePlayerLaser();
    }

    // Update bullets
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      if (b.kind === 'homing') {
        steerHomingBullet(b, dt);
      }
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -24 || b.y > LOGICAL_H + 24 || b.x < -24 || b.x > LOGICAL_W + 24) {
        bullets.splice(i, 1);
      }
    }

    // Update enemy bullets
    for (let i = enemyBullets.length - 1; i >= 0; i--) {
      const eb = enemyBullets[i];
      eb.x += eb.vx * dt;
      eb.y += eb.vy * dt;
      if (eb.y > LOGICAL_H + 20 || eb.y < -20 || eb.x < -20 || eb.x > LOGICAL_W + 20) {
        enemyBullets.splice(i, 1);
        continue;
      }
      if (distSq(eb.x, eb.y, player.x, player.y) < (eb.radius + player.radius - 2) ** 2) {
        enemyBullets.splice(i, 1);
        damagePlayer();
      }
    }

    // Update Boss & Hyper Laser
    updateBoss(dt);
    if (state.mode !== 'PLAYING') return;

    updateRandomEvents(dt);
    if (state.mode !== 'PLAYING') return;

    updateHyperLaser(dt);
    if (state.mode !== 'PLAYING') return;

    // Update enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.age += dt;
      if (e.flashTimer > 0) e.flashTimer = Math.max(0, e.flashTimer - dt);

      e.y += e.speed * dt;
      if (e.kind === 'sweeper') {
        e.x = clamp(e.baseX + Math.sin(e.age * 3.4 + e.phase) * 58, e.radius + 8, LOGICAL_W - e.radius - 8);
      } else if (e.kind === 'elite') {
        e.x = clamp(e.baseX + Math.sin(e.age * 2.6 + e.phase) * 125, e.radius + 14, LOGICAL_W - e.radius - 14);
        e.y = Math.min(180, e.y);
        e.shootTimer -= dt;
        if (e.shootTimer <= 0) {
          const angle = Math.atan2(player.y - e.y, player.x - e.x);
          [-0.16, 0.16].forEach((offset) => {
            enemyBullets.push({
              x: e.x,
              y: e.y + 14,
              vx: Math.cos(angle + offset) * 265,
              vy: Math.sin(angle + offset) * 265,
              radius: 5,
              color: '#ff2e93',
            });
          });
          e.shootTimer = 1.05;
        }
      } else if (e.kind === 'shooter' || e.kind === 'heavy') {
        e.shootTimer -= dt;
        if (e.shootTimer <= 0 && e.y > 30 && e.y < LOGICAL_H * 0.65) {
          const angle = Math.atan2(player.y - e.y, player.x - e.x);
          const shotSpeed = e.kind === 'heavy' ? 235 : 205;
          if (e.kind === 'heavy') {
            [-0.22, 0, 0.22].forEach((offset) => {
              enemyBullets.push({
                x: e.x,
                y: e.y + e.radius * 0.5,
                vx: Math.cos(angle + offset) * shotSpeed,
                vy: Math.sin(angle + offset) * shotSpeed,
                radius: 5,
                color: '#ff6b6b',
              });
            });
            e.shootTimer = 1.9;
          } else {
            enemyBullets.push({
              x: e.x,
              y: e.y + e.radius * 0.6,
              vx: Math.cos(angle) * shotSpeed,
              vy: Math.sin(angle) * shotSpeed,
              radius: 4.5,
              color: COLORS.magenta,
            });
            e.shootTimer = 1.7;
          }
        }
      }

      if (e.y > LOGICAL_H + e.radius + 20) {
        enemies.splice(i, 1);
        continue;
      }

      if (distSq(e.x, e.y, player.x, player.y) < (e.radius + player.radius - 3) ** 2) {
        enemies.splice(i, 1);
        damagePlayer();
        continue;
      }

      let destroyed = false;
      for (let j = bullets.length - 1; j >= 0; j--) {
        const b = bullets[j];
        if (!canBulletHit(b, e)) continue;
        if (distSq(b.x, b.y, e.x, e.y) < (b.radius + e.radius) ** 2) {
          consumeOrMarkBullet(b, e, j);
          e.hp -= b.dmg;
          e.flashTimer = 0.08;
          if (e.hp <= 0) {
            destroyed = true;
            destroyEnemy(e, i);
            break;
          } else {
            spawnParticles(b.x, b.y, COLORS.white, 4, 90);
            sound.hit();
          }
        }
      }
      if (destroyed) continue;
    }

    // Update pickups
    for (let i = pickups.length - 1; i >= 0; i--) {
      const p = pickups[i];
      p.y += p.vy * dt;
      if (p.y > LOGICAL_H + 20) {
        pickups.splice(i, 1);
        continue;
      }
      if (distSq(p.x, p.y, player.x, player.y) < (p.radius + player.radius + 4) ** 2) {
        pickups.splice(i, 1);
        if (p.kind === 'shield') {
          player.hp = Math.min(MAX_HP, player.hp + 1);
          renderHpBar();
          state.score += 200;
          addPopup(player.x, player.y - 24, 'SHIELD +1', COLORS.green);
          spawnParticles(player.x, player.y, COLORS.green, 16, 170);
          sound.heal();
        } else if (p.kind === 'laser') {
          player.laserEnergy = Math.min(100, player.laserEnergy + 45);
          state.score += 150;
          addPopup(player.x, player.y - 24, 'LASER +45%', COLORS.cyan);
          spawnParticles(player.x, player.y, COLORS.cyan, 14, 170);
          sound.powerup();
        } else {
          player.overdriveTimer = 7.0;
          state.score += 150;
          addPopup(player.x, player.y - 24, 'OVERDRIVE +150', '#7dffea');
          spawnParticles(player.x, player.y, '#7dffea', 14, 170);
          sound.powerup();
        }
      }
    }

    // Update particles & popups
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vx *= 0.96;
      pt.vy *= 0.96;
      pt.life -= dt;
      if (pt.life <= 0) particles.splice(i, 1);
    }

    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.y -= 38 * dt;
      pop.life -= dt;
      if (pop.life <= 0) popups.splice(i, 1);
    }

    updateHud();
    syncLaserUI();
  }

  // --- Rendering ---
  function drawBackground() {
    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= LOGICAL_W; x += 40) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, LOGICAL_H);
    }
    for (let y = state.gridOffset; y <= LOGICAL_H; y += 40) {
      ctx.moveTo(0, y);
      ctx.lineTo(LOGICAL_W, y);
    }
    ctx.stroke();

    for (const s of stars) {
      ctx.fillStyle = `rgba(180, 235, 255, ${s.alpha})`;
      ctx.fillRect(s.x, s.y, s.size, s.size);
    }
  }

  function drawPlayer() {
    if (player.invuln > 0 && Math.floor(player.invuln * 16) % 2 === 0) {
      return;
    }

    ctx.save();
    ctx.translate(player.x, player.y);

    const flameLen = 10 + Math.random() * 8;
    ctx.fillStyle = player.overdriveTimer > 0 ? '#7dffea' : COLORS.amber;
    ctx.beginPath();
    ctx.moveTo(-5, 13);
    ctx.lineTo(0, 13 + flameLen);
    ctx.lineTo(5, 13);
    ctx.closePath();
    ctx.fill();

    ctx.shadowColor = COLORS.cyan;
    ctx.shadowBlur = 14;
    ctx.strokeStyle = player.overdriveTimer > 0 ? '#7dffea' : COLORS.cyan;
    ctx.fillStyle = 'rgba(0, 240, 255, 0.16)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(16, 14);
    ctx.lineTo(0, 8);
    ctx.lineTo(-16, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = COLORS.white;
    ctx.beginPath();
    ctx.arc(0, -1, 3.2, 0, Math.PI * 2);
    ctx.fill();

    if (player.invuln > 0) {
      ctx.strokeStyle = 'rgba(255, 46, 147, 0.7)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 23, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawHyperLaser() {
    const startY = player.y - 18;
    let endY = 0;
    const boss = state.boss;
    if (boss && !boss.entering && Math.abs(boss.x - player.x) <= 18 + boss.radius) {
      endY = Math.max(0, boss.y + boss.radius * 0.45);
    }

    const pulse = Math.sin(performance.now() * 0.045);
    const outerW = 30 + pulse * 5;
    const midW = 16 + pulse * 2;
    const coreW = 6 + pulse * 1.5;

    ctx.save();
    ctx.shadowColor = COLORS.cyan;
    ctx.shadowBlur = 24;

    ctx.fillStyle = 'rgba(0, 240, 255, 0.28)';
    ctx.fillRect(player.x - outerW / 2, endY, outerW, startY - endY);

    ctx.fillStyle = 'rgba(0, 240, 255, 0.72)';
    ctx.fillRect(player.x - midW / 2, endY, midW, startY - endY);

    ctx.fillStyle = COLORS.white;
    ctx.fillRect(player.x - coreW / 2, endY, coreW, startY - endY);

    // Emitter flare
    ctx.beginPath();
    ctx.arc(player.x, startY, 12 + pulse * 3, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.white;
    ctx.fill();

    // Impact flare when hitting Boss
    if (endY > 0) {
      ctx.beginPath();
      ctx.arc(player.x, endY, 18 + pulse * 4, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(125, 255, 234, 0.85)';
      ctx.fill();
    }
    ctx.restore();
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    const stroke = e.flashTimer > 0 ? COLORS.white : e.color;
    ctx.shadowColor = e.color;
    ctx.shadowBlur = 12;
    ctx.strokeStyle = stroke;
    ctx.fillStyle = e.flashTimer > 0 ? 'rgba(255,255,255,0.4)' : 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 2.2;

    ctx.beginPath();
    if (e.kind === 'drone') {
      ctx.moveTo(0, e.radius);
      ctx.lineTo(e.radius, -e.radius * 0.8);
      ctx.lineTo(-e.radius, -e.radius * 0.8);
      ctx.closePath();
    } else if (e.kind === 'sweeper') {
      ctx.moveTo(0, -e.radius);
      ctx.lineTo(e.radius, 0);
      ctx.lineTo(0, e.radius);
      ctx.lineTo(-e.radius, 0);
      ctx.closePath();
    } else if (e.kind === 'shooter') {
      for (let i = 0; i < 5; i++) {
        const a = (i * Math.PI * 2) / 5 - Math.PI / 2;
        const px = Math.cos(a) * e.radius;
        const py = Math.sin(a) * e.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else {
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        const px = Math.cos(a) * e.radius;
        const py = Math.sin(a) * e.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
    ctx.fill();
    ctx.stroke();

    if (e.maxHp > 1) {
      const barW = e.radius * 1.4;
      const ratio = e.hp / e.maxHp;
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(-barW / 2, -e.radius - 9, barW, 3);
      ctx.fillStyle = e.color;
      ctx.fillRect(-barW / 2, -e.radius - 9, barW * ratio, 3);
    }

    ctx.restore();
  }

  function drawBoss(boss) {
    // Boss Multi-Beam Laser / Telegraph
    if (boss.laserState !== 'idle' && boss.lasers.length > 0) {
      const len = 920;
      for (const b of boss.lasers) {
        const sx = boss.x + b.offsetX;
        const sy = boss.y + b.offsetY;
        const bw = b.width;
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(b.angle - Math.PI / 2);

        if (boss.laserState === 'charging') {
          const blink = Math.floor(boss.laserTimer * 18) % 2 === 0;
          ctx.fillStyle = blink ? 'rgba(255, 46, 147, 0.22)' : 'rgba(255, 46, 147, 0.08)';
          ctx.fillRect(-bw / 2, 0, bw, len);
          ctx.strokeStyle = b.color || '#ff2e93';
          ctx.setLineDash([10, 8]);
          ctx.lineWidth = 1.6;
          ctx.strokeRect(-bw / 2, 0, bw, len);
          ctx.setLineDash([]);
          if (b.sweepRate !== 0) {
            ctx.fillStyle = '#ffe066';
            ctx.font = 'bold 11px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(b.sweepRate > 0 ? '<< SWEEP' : 'SWEEP >>', 0, 95);
          }
        } else {
          ctx.shadowColor = b.color || '#ff2e93';
          ctx.shadowBlur = 22;
          ctx.fillStyle = 'rgba(255, 46, 147, 0.36)';
          ctx.fillRect(-bw / 2, 0, bw, len);
          ctx.fillStyle = b.color || '#ff2e93';
          ctx.fillRect(-bw * 0.34, 0, bw * 0.68, len);
          ctx.fillStyle = 'rgba(255, 235, 245, 0.94)';
          ctx.fillRect(-bw * 0.16, 0, bw * 0.32, len);
        }
        ctx.restore();
      }
    }

    ctx.save();
    ctx.translate(boss.x, boss.y);

    const activeColor = boss.enraged ? '#ff5252' : boss.color;
    const stroke = boss.flashTimer > 0 ? COLORS.white : activeColor;
    ctx.shadowColor = activeColor;
    ctx.shadowBlur = boss.enraged ? 22 : 16;
    ctx.strokeStyle = stroke;
    ctx.fillStyle = boss.flashTimer > 0 ? 'rgba(255,255,255,0.35)' : 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 2.8;

    if (boss.wave === 1) {
      // Swept Crimson Warden
      ctx.beginPath();
      ctx.moveTo(0, boss.radius);
      ctx.lineTo(boss.radius * 1.1, 4);
      ctx.lineTo(boss.radius * 0.75, -boss.radius * 0.75);
      ctx.lineTo(0, -boss.radius * 0.45);
      ctx.lineTo(-boss.radius * 0.75, -boss.radius * 0.75);
      ctx.lineTo(-boss.radius * 1.1, 4);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (boss.wave === 2) {
      // Counter-rotating Amber Vortex
      ctx.save();
      ctx.rotate(boss.age * 0.9);
      ctx.strokeRect(-boss.radius * 0.65, -boss.radius * 0.65, boss.radius * 1.3, boss.radius * 1.3);
      ctx.restore();

      ctx.save();
      ctx.rotate(-boss.age * 1.2);
      ctx.beginPath();
      ctx.moveTo(0, -boss.radius);
      ctx.lineTo(boss.radius, 0);
      ctx.lineTo(0, boss.radius);
      ctx.lineTo(-boss.radius, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else {
      // Omega Aegis Dreadnought
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6;
        const px = Math.cos(a) * boss.radius;
        const py = Math.sin(a) * boss.radius;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Rotating outer ring segments
      ctx.save();
      ctx.rotate(boss.age * 1.3);
      ctx.lineWidth = 2.2;
      for (let i = 0; i < 3; i++) {
        const startA = (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(0, 0, boss.radius + 9, startA, startA + 1.15);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Pulsing inner core
    ctx.fillStyle = boss.enraged ? COLORS.white : activeColor;
    ctx.beginPath();
    ctx.arc(0, 0, 7 + Math.sin(boss.age * 8) * 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Top Boss Health Bar on Canvas
    const barW = 300;
    const barH = 10;
    const barX = (LOGICAL_W - barW) / 2;
    const barY = 36;
    const ratio = clamp(boss.hp / boss.maxHp, 0, 1);

    ctx.save();
    ctx.fillStyle = 'rgba(7, 9, 19, 0.8)';
    ctx.fillRect(barX - 4, barY - 18, barW + 8, 34);

    ctx.fillStyle = boss.enraged ? '#ff5252' : boss.color;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `W${boss.wave} BOSS · ${boss.name}${boss.enraged ? ' [ENRAGED]' : ''}`,
      LOGICAL_W / 2,
      barY - 5
    );

    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.fillRect(barX, barY, barW, barH);

    ctx.shadowColor = activeColor;
    ctx.shadowBlur = 10;
    ctx.fillStyle = activeColor;
    ctx.fillRect(barX, barY, barW * ratio, barH);

    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.strokeRect(barX, barY, barW, barH);
    ctx.restore();
  }

  function drawRandomEvents() {
    // Orbital Scanner lanes
    for (const h of hazards) {
      ctx.save();
      if (h.warnTimer > 0) {
        const blink = Math.floor(h.warnTimer * 12) % 2 === 0;
        ctx.fillStyle = blink ? 'rgba(255, 82, 82, 0.16)' : 'rgba(255, 82, 82, 0.06)';
        ctx.fillRect(h.x - h.width / 2, 0, h.width, LOGICAL_H);
        ctx.strokeStyle = 'rgba(255, 82, 82, 0.7)';
        ctx.setLineDash([10, 8]);
        ctx.lineWidth = 1.6;
        ctx.strokeRect(h.x - h.width / 2, 0, h.width, LOGICAL_H);
        ctx.setLineDash([]);
        ctx.fillStyle = '#ff6b6b';
        ctx.font = 'bold 11px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('LOCKING', h.x, 70);
      } else {
        ctx.shadowColor = '#ff5252';
        ctx.shadowBlur = 20;
        ctx.fillStyle = 'rgba(255, 82, 82, 0.35)';
        ctx.fillRect(h.x - h.width / 2, 0, h.width, LOGICAL_H);
        ctx.fillStyle = 'rgba(255, 220, 220, 0.9)';
        ctx.fillRect(h.x - h.width * 0.18, 0, h.width * 0.36, LOGICAL_H);
      }
      ctx.restore();
    }

    // Asteroids
    for (const a of asteroids) {
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.rotate(a.rot);
      ctx.shadowColor = COLORS.amber;
      ctx.shadowBlur = 10;
      ctx.strokeStyle = a.flashTimer > 0 ? COLORS.white : COLORS.amber;
      ctx.fillStyle = a.flashTimer > 0 ? 'rgba(255,255,255,0.4)' : 'rgba(255, 184, 0, 0.12)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      const sides = 7;
      for (let i = 0; i < sides; i++) {
        const ang = (i * Math.PI * 2) / sides;
        const r = a.radius * (i % 2 === 0 ? 1 : 0.72);
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Supply Convoy
    if (supplyShip) {
      const s = supplyShip;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.shadowColor = COLORS.green;
      ctx.shadowBlur = 14;
      ctx.strokeStyle = s.flashTimer > 0 ? COLORS.white : COLORS.green;
      ctx.fillStyle = s.flashTimer > 0 ? 'rgba(255,255,255,0.4)' : 'rgba(56, 255, 156, 0.16)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-s.radius, 0);
      ctx.lineTo(-s.radius * 0.45, -12);
      ctx.lineTo(s.radius * 0.45, -12);
      ctx.lineTo(s.radius, 0);
      ctx.lineTo(s.radius * 0.45, 12);
      ctx.lineTo(-s.radius * 0.45, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.fillStyle = COLORS.white;
      ctx.font = 'bold 9px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('SUPPLY', 0, 3);

      const barW = 36;
      ctx.fillStyle = 'rgba(255,255,255,0.2)';
      ctx.fillRect(-barW / 2, -20, barW, 3);
      ctx.fillStyle = COLORS.green;
      ctx.fillRect(-barW / 2, -20, barW * (s.hp / s.maxHp), 3);
      ctx.restore();
    }

    // Gravity Well
    if (gravityWell) {
      const g = gravityWell;
      const t = performance.now() * 0.003;
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.55)';
      ctx.lineWidth = 1.6;
      for (let r = 1; r <= 3; r++) {
        ctx.beginPath();
        ctx.arc(0, 0, g.radius * r + Math.sin(t + r) * 4, t * r, t * r + Math.PI * 1.4);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(168, 85, 247, 0.35)';
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Crossfire Edge Alerts
    for (const al of edgeAlerts) {
      const x = al.side === 'left' ? 10 : LOGICAL_W - 10;
      ctx.save();
      ctx.fillStyle = '#ff6b6b';
      ctx.shadowColor = '#ff6b6b';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(x, al.y, 7 + Math.sin(al.timer * 24) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Active Event status pill
    if (state.activeEvent && state.mode === 'PLAYING') {
      const ev = state.activeEvent;
      const yPos = state.boss ? 62 : 12;
      const pillW = 190;
      const pillX = (LOGICAL_W - pillW) / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(7, 9, 19, 0.78)';
      ctx.fillRect(pillX, yPos, pillW, 20);
      ctx.strokeStyle = ev.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(pillX, yPos, pillW, 20);
      ctx.fillStyle = ev.color;
      ctx.fillRect(pillX + 2, yPos + 16, (pillW - 4) * clamp(ev.timer / ev.duration, 0, 1), 2.5);
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(`EVENT · ${ev.label} ${ev.timer.toFixed(1)}s`, LOGICAL_W / 2, yPos + 11.5);
      ctx.restore();
    }
  }

  function render() {
    ctx.save();
    ctx.setTransform(state.renderScaleX, 0, 0, state.renderScaleY, 0, 0);

    if (state.shakeTimer > 0) {
      const mag = 6 * (state.shakeTimer / 0.25);
      ctx.translate(randRange(-mag, mag), randRange(-mag, mag));
    }

    drawBackground();

    // Pickups
    for (const p of pickups) {
      const color = p.kind === 'shield' ? COLORS.green : p.kind === 'laser' ? COLORS.cyan : '#7dffea';
      const fill = p.kind === 'shield' ? 'rgba(56, 255, 156, 0.22)' : 'rgba(125, 255, 234, 0.22)';
      const tag = p.kind === 'shield' ? '+1' : p.kind === 'laser' ? '⚡' : '2X';
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.strokeStyle = color;
      ctx.fillStyle = fill;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = COLORS.white;
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, 0, 0.5);
      ctx.restore();
    }

    // Player bullets
    for (const b of bullets) {
      ctx.save();
      ctx.shadowColor = b.color;
      ctx.shadowBlur = b.kind === 'rail' ? 16 : 10;
      ctx.fillStyle = b.color;
      if (b.kind === 'rail') {
        ctx.fillRect(b.x - 2.5, b.y - 18, 5, 34);
        ctx.fillStyle = COLORS.white;
        ctx.fillRect(b.x - 1, b.y - 16, 2, 30);
      } else if (b.kind === 'homing') {
        const a = Math.atan2(b.vy, b.vx);
        ctx.translate(b.x, b.y);
        ctx.rotate(a + Math.PI / 2);
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(4.5, 6);
        ctx.lineTo(-4.5, 6);
        ctx.closePath();
        ctx.fill();
      } else if (b.kind === 'spread') {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(b.x - 2, b.y - 9, 4, 16);
      }
      ctx.restore();
    }

    // Enemy bullets
    for (const eb of enemyBullets) {
      ctx.save();
      ctx.shadowColor = eb.color;
      ctx.shadowBlur = 10;
      ctx.fillStyle = eb.color;
      ctx.beginPath();
      ctx.arc(eb.x, eb.y, eb.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Enemies, Random Events & Boss
    drawRandomEvents();
    for (const e of enemies) {
      drawEnemy(e);
    }
    if (state.boss) {
      drawBoss(state.boss);
    }

    // Player & Hyper Laser
    if (state.mode !== 'MENU') {
      if (player.laserActive > 0) {
        drawHyperLaser();
      }
      drawPlayer();
    }

    // Particles
    for (const pt of particles) {
      ctx.save();
      ctx.globalAlpha = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x - pt.size / 2, pt.y - pt.size / 2, pt.size, pt.size);
      ctx.restore();
    }

    // Score popups
    for (const pop of popups) {
      ctx.save();
      ctx.globalAlpha = clamp(pop.life / 0.85, 0, 1);
      ctx.fillStyle = pop.color;
      ctx.font = 'bold 13px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    // In-canvas combo, overdrive & laser charge bar
    if (state.mode === 'PLAYING') {
      if (state.combo > 1) {
        ctx.fillStyle = COLORS.amber;
        ctx.font = 'bold 13px monospace';
        ctx.textAlign = 'left';
        ctx.fillText(`COMBO ×${state.combo}`, 14, 18);
      }
      if (player.overclockTimer > 0) {
        ctx.fillStyle = '#ffe066';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`OVERCLOCK ${player.overclockTimer.toFixed(1)}s`, LOGICAL_W - 14, 18);
      } else if (player.overdriveTimer > 0) {
        ctx.fillStyle = '#7dffea';
        ctx.font = 'bold 12px monospace';
        ctx.textAlign = 'right';
        ctx.fillText(`DUAL LASER ${player.overdriveTimer.toFixed(1)}s`, LOGICAL_W - 14, 18);
      }

      const lBarW = 128;
      const lBarH = 6;
      const lBarX = 14;
      const lBarY = LOGICAL_H - 16;
      const isReady = player.laserEnergy >= 100 && player.laserActive <= 0;
      const fillRatio = player.laserActive > 0 ? player.laserActive / 1.8 : player.laserEnergy / 100;

      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(lBarX, lBarY, lBarW, lBarH);
      ctx.fillStyle = player.laserActive > 0 ? COLORS.white : isReady ? '#7dffea' : COLORS.cyan;
      ctx.fillRect(lBarX, lBarY, lBarW * clamp(fillRatio, 0, 1), lBarH);
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'left';
      ctx.fillStyle = isReady ? '#7dffea' : 'rgba(207, 224, 255, 0.85)';
      ctx.fillText(
        player.laserActive > 0 ? 'HYPER LASER ACTIVE' : isReady ? 'LASER READY [E]' : `LASER ${Math.floor(player.laserEnergy)}%`,
        lBarX,
        lBarY - 5
      );
      ctx.restore();
    }

    // Wave / Boss banner
    if (state.bannerTimer > 0 && state.mode === 'PLAYING') {
      ctx.save();
      ctx.globalAlpha = Math.min(1, state.bannerTimer);
      const isWarn = state.bannerText.startsWith('WARNING');
      const isEvent = state.bannerText.startsWith('EVENT');
      ctx.fillStyle = isWarn
        ? 'rgba(255, 46, 147, 0.2)'
        : isEvent
        ? 'rgba(255, 184, 0, 0.16)'
        : 'rgba(0, 240, 255, 0.14)';
      ctx.fillRect(30, 180, LOGICAL_W - 60, 44);
      ctx.strokeStyle = isWarn ? COLORS.magenta : isEvent ? COLORS.amber : COLORS.cyan;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(30, 180, LOGICAL_W - 60, 44);
      ctx.fillStyle = COLORS.white;
      ctx.font = 'bold 14px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(state.bannerText, LOGICAL_W / 2, 202);
      ctx.restore();
    }

    ctx.restore();
  }

  // --- Main Loop ---
  function gameLoop(now) {
    if (!state.lastFrameTime) state.lastFrameTime = now;
    const dt = Math.min(0.05, Math.max(0, (now - state.lastFrameTime) / 1000));
    state.lastFrameTime = now;

    update(dt);
    render();
    window.requestAnimationFrame(gameLoop);
  }

  // --- Event Listeners ---
  function handleKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (state.mode === 'PLAYING' || state.mode === 'PAUSED') {
        e.preventDefault();
        togglePause();
      }
      return;
    }

    if (e.code === 'KeyM') {
      sound.toggleMute();
      syncMuteUI();
      return;
    }

    if (e.code === 'KeyF') {
      state.autoFire = !state.autoFire;
      syncAutofireUI();
      return;
    }

    if (e.code === 'KeyE' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
      if (state.mode === 'PLAYING') {
        e.preventDefault();
        triggerHyperLaser();
      }
      return;
    }

    if (e.code === 'Digit1') { setWeapon('pulse'); return; }
    if (e.code === 'Digit2') { setWeapon('spread'); return; }
    if (e.code === 'Digit3') { setWeapon('rail'); return; }
    if (e.code === 'Digit4') { setWeapon('homing'); return; }
    if (e.code === 'KeyQ') {
      const idx = (WEAPONS.indexOf(player.weapon) + 1) % WEAPONS.length;
      setWeapon(WEAPONS[idx]);
      return;
    }

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      if (state.mode === 'PLAYING') e.preventDefault();
    }

    input.keys.add(e.code);
  }

  function handleKeyUp(e) {
    input.keys.delete(e.code);
  }

  canvas.addEventListener('contextmenu', (e) => {
    if (state.mode === 'PLAYING') e.preventDefault();
  });

  canvas.addEventListener('pointerdown', (e) => {
    sound.unlock();
    if (state.mode !== 'PLAYING') return;
    if (e.pointerType !== 'touch' && e.button === 2) {
      triggerHyperLaser();
      return;
    }
    canvas.setPointerCapture(e.pointerId);

    if (e.pointerType === 'touch') {
      input.touchId = e.pointerId;
      input.touchLast = clientToLogical(e.clientX, e.clientY);
      if (!state.autoFireTouchedOnce) {
        state.autoFireTouchedOnce = true;
        state.autoFire = true;
        syncAutofireUI();
      }
    } else {
      input.mouseDown = true;
      input.mouseTarget = clientToLogical(e.clientX, e.clientY);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (state.mode !== 'PLAYING') return;
    if (e.pointerType === 'touch' && input.touchId === e.pointerId && input.touchLast) {
      const current = clientToLogical(e.clientX, e.clientY);
      player.x = clamp(player.x + (current.x - input.touchLast.x), 22, LOGICAL_W - 22);
      player.y = clamp(player.y + (current.y - input.touchLast.y), 48, LOGICAL_H - 26);
      input.touchLast = current;
    } else if (e.pointerType !== 'touch' && input.mouseDown) {
      input.mouseTarget = clientToLogical(e.clientX, e.clientY);
    }
  });

  function releasePointer(e) {
    if (e.pointerId === input.touchId) {
      input.touchId = null;
      input.touchLast = null;
    } else {
      input.mouseDown = false;
      input.mouseTarget = null;
    }
  }

  canvas.addEventListener('pointerup', releasePointer);
  canvas.addEventListener('pointercancel', releasePointer);

  ui.btnStart.addEventListener('click', startNewGame);
  ui.btnRestart.addEventListener('click', startNewGame);
  ui.btnPauseRestart.addEventListener('click', startNewGame);
  ui.btnResume.addEventListener('click', togglePause);
  ui.btnPause.addEventListener('click', togglePause);

  ui.btnMute.addEventListener('click', () => {
    sound.unlock();
    sound.toggleMute();
    syncMuteUI();
  });

  ui.btnAutofire.addEventListener('click', () => {
    sound.unlock();
    state.autoFire = !state.autoFire;
    state.autoFireTouchedOnce = true;
    syncAutofireUI();
  });

  ui.btnLaser.addEventListener('click', () => {
    sound.unlock();
    triggerHyperLaser();
  });

  for (const pill of ui.weaponPills) {
    pill.addEventListener('click', () => {
      sound.unlock();
      setWeapon(pill.dataset.weapon);
    });
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  window.addEventListener('blur', () => {
    input.keys.clear();
    input.mouseDown = false;
  });
  window.addEventListener('resize', resizeCanvas);

  // --- Initialization ---
  ui.startHighscore.textContent = String(state.highScore);
  renderHpBar();
  updateHud();
  syncMuteUI();
  syncAutofireUI();
  syncPauseUI();
  setOverlay('MENU');
  resizeCanvas();
  window.requestAnimationFrame(gameLoop);
})();
