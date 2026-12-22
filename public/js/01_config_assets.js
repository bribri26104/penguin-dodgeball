/**
 * =============================================================================
 * 펭귄 피구 (Penguin Dodgeball) - 파트 2: 설정, 오디오, PNG 투명화 슬라이서, 공용 상태
 * - 4대 펭귄 종족(황제·쇠푸른·마카로니·아델리) 스탯 및 필살기 정의
 * - 3종 경기장(체육관·남극·바닷가) 2.5D 원근·외야 경계 좌표
 * - 3종 V360W 스타일 스월 패널 피구공
 * - Web Audio API 효과음 엔진
 * - PNG 스프라이트(펭귄 4종 + 심판 1종) 흰 배·머리 보호 투명화 슬라이서
 * - 오프라인/토너먼트/실시간 1:1 온라인 공용 상태 객체
 * =============================================================================
 */

// =============================================================================
// 1. 종족 팀, 경기장, 피구공, 외야 배치, 난이도 상수
// =============================================================================
const SPECIES_TEAMS = [
  {
    id: 'emperor',
    name: '황제펭귄',
    icon: '👑',
    file: '황제펭귄 스프라이트 시트.png',
    trait: '파워 +6% · 균형형',
    specialName: '불꽃슛',
    specialDesc: '중앙선 2단 폭발 가속 & 초강력 밀림',
    specialColor: '#f97316',
    specialGlow: '#fde047',
    bodyColor: '#273449',
    neckColor: '#fb923c',
    accent: '#f59e0b',
    stats: { speed: 1.0, throwPower: 1.06, catchWindow: 0.30, slideBoost: 1.0 }
  },
  {
    id: 'little',
    name: '쇠푸른펭귄',
    icon: '💨',
    file: '쇠푸른펭귄 스프라이트 시트.png',
    trait: '스피드 +8% · 추천: 균형배치',
    specialName: '슈퍼 스타 패스',
    specialDesc: '동서남북 초고속 별빛 연계 후 강슛',
    specialColor: '#38bdf8',
    specialGlow: '#fef08a',
    bodyColor: '#4e6c88',
    neckColor: '#cbd5e1',
    accent: '#38bdf8',
    stats: { speed: 1.08, throwPower: 0.98, catchWindow: 0.30, slideBoost: 1.04 }
  },
  {
    id: 'macaroni',
    name: '마카로니펭귄',
    icon: '🔥',
    file: '마카로니펭귄 스프라이트 시트.png',
    trait: '투구속도 +10% · 공격형',
    specialName: '번개슛',
    specialDesc: '지그재그 변칙 궤적 & 연쇄 감전 경직',
    specialColor: '#facc15',
    specialGlow: '#67e8f9',
    bodyColor: '#1f2937',
    neckColor: '#facc15',
    accent: '#ef4444',
    stats: { speed: 1.02, throwPower: 1.10, catchWindow: 0.29, slideBoost: 1.0 }
  },
  {
    id: 'adelie',
    name: '아델리펭귄',
    icon: '🧤',
    file: '아델리펭귄 스프라이트 시트.png',
    trait: '캐치·슬라이딩 특화',
    specialName: '고공 다이빙 슛',
    specialDesc: '2.3배 도약 + 과녁 조준 + 빙결 스파이크',
    specialColor: '#22d3ee',
    specialGlow: '#e0f2fe',
    bodyColor: '#18181b',
    neckColor: '#ffffff',
    accent: '#a855f7',
    stats: { speed: 1.03, throwPower: 1.0, catchWindow: 0.36, slideBoost: 1.12 }
  }
];

const STADIUMS = [
  {
    id: 'gym',
    name: '체육관',
    icon: '🏫',
    file: '체육관 피구경기장.png',
    courtTopRatio: 0.485,
    courtBottomRatio: 0.842,
    backHalfW: 0.258,
    frontHalfW: 0.376,
    outInnerX: 1.085,
    outOuterX: 1.215,
    outOuterFrontX: 1.245,
    outTopY: -0.075,
    outTopOuterY: -0.14,
    outBottomY: 1.08,
    outBottomOuterY: 1.16,
    weather: 'none'
  },
  {
    id: 'antarctica',
    name: '남극',
    icon: '🧊',
    file: '남극 피구경기장.png',
    courtTopRatio: 0.482,
    courtBottomRatio: 0.845,
    backHalfW: 0.255,
    frontHalfW: 0.375,
    outInnerX: 1.095,
    outOuterX: 1.225,
    outOuterFrontX: 1.255,
    outTopY: -0.075,
    outTopOuterY: -0.135,
    outBottomY: 1.085,
    outBottomOuterY: 1.16,
    weather: 'snow'
  },
  {
    id: 'beach',
    name: '바닷가',
    icon: '🏖️',
    file: '바닷가 피구경기장.png',
    courtTopRatio: 0.482,
    courtBottomRatio: 0.845,
    backHalfW: 0.255,
    frontHalfW: 0.375,
    outInnerX: 1.095,
    outOuterX: 1.225,
    outOuterFrontX: 1.255,
    outTopY: -0.075,
    outTopOuterY: -0.135,
    outBottomY: 1.085,
    outBottomOuterY: 1.16,
    weather: 'sun'
  }
];

const BALL_STYLES = [
  {
    id: 'classic',
    name: '옐로우·블루',
    baseLight: '#fef08a',
    baseMid: '#facc15',
    baseDark: '#ca8a04',
    panelLight: '#2563eb',
    panelDark: '#1e3a8a',
    seam: 'rgba(15, 23, 42, 0.45)',
    trail: 'rgba(250, 204, 21, 0.42)'
  },
  {
    id: 'fire',
    name: '레드·화이트',
    baseLight: '#ffffff',
    baseMid: '#f1f5f9',
    baseDark: '#cbd5e1',
    panelLight: '#ef4444',
    panelDark: '#991b1b',
    seam: 'rgba(127, 29, 29, 0.45)',
    trail: 'rgba(248, 113, 113, 0.42)'
  },
  {
    id: 'aurora',
    name: '민트·퍼플',
    baseLight: '#ccfbf1',
    baseMid: '#2dd4bf',
    baseDark: '#0f766e',
    panelLight: '#8b5cf6',
    panelDark: '#4c1d95',
    seam: 'rgba(46, 16, 101, 0.45)',
    trail: 'rgba(45, 212, 191, 0.42)'
  }
];

const FORMATIONS = [
  { id: 'balanced',  name: '상·하·좌·우 균형 (기본)' },
  { id: 'topbottom', name: '상·하 수비 우선' },
  { id: 'sides',     name: '좌·우 사이드' }
];

const DIFFICULTIES = {
  easy:   { label: 'AI 쉬움',   catchProb: 0.22, throwDelay: [1.05, 1.75], speedMul: 0.84, dodgeSkill: 0.45, gaugeMul: 0.72 },
  normal: { label: 'AI 보통',   catchProb: 0.45, throwDelay: [0.62, 1.15], speedMul: 0.96, dodgeSkill: 0.72, gaugeMul: 0.88 },
  hard:   { label: 'AI 어려움', catchProb: 0.70, throwDelay: [0.35, 0.72], speedMul: 1.07, dodgeSkill: 0.92, gaugeMul: 1.00 }
};

const COURT = {
  inMinY: 0.05,
  inMaxY: 0.95,
  gravity: 3.8
};

const STATE_ROW_MAP = {
  idle: 0,
  walk: 0,
  jump: 1,
  catch: 2,
  throw: 3,
  hit: 4,
  slide: 5
};

const PENGUIN_NICKNAMES = ['에이스 1호', '윙어 2호', '윙어 3호', '수호신 4호', '특급 선외야'];

// =============================================================================
// 2. PROCEDURAL WEB AUDIO ENGINE (필살기 · 토너먼트 팡파레 포함)
// =============================================================================
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  init() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (AudioCtx) this.ctx = new AudioCtx();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    } catch {
      // 오디오 초기화 실패 시 조용히 무시
    }
  }

  playTone(freq, endFreq, duration, type = 'sine', vol = 0.14, delay = 0) {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
      }
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // 오디오 노드 예외 무시
    }
  }

  playNoise(duration, vol = 0.12, filterFreq = 900, delay = 0) {
    if (this.muted || !this.ctx) return;
    try {
      const now = this.ctx.currentTime + delay;
      const bufferSize = Math.max(64, Math.floor(this.ctx.sampleRate * duration));
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = filterFreq;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
    } catch {
      // 노이즈 재생 예외 무시
    }
  }

  whistle() {
    this.init();
    this.playTone(2550, 2750, 0.14, 'sine', 0.11, 0);
    this.playTone(2750, 2520, 0.26, 'sine', 0.11, 0.15);
  }

  throwBall(isChance = false, isSpike = false) {
    this.init();
    if (isChance) {
      this.playTone(340, 85, 0.25, 'sawtooth', 0.20);
      this.playTone(720, 160, 0.20, 'triangle', 0.16);
      this.playNoise(0.18, 0.16, 1250);
    } else if (isSpike) {
      this.playTone(580, 150, 0.18, 'sawtooth', 0.15);
      this.playNoise(0.12, 0.12, 1600);
    } else {
      this.playTone(420, 180, 0.13, 'triangle', 0.13);
      this.playNoise(0.08, 0.07, 1400);
    }
  }

  passBall() {
    this.init();
    this.playTone(380, 620, 0.14, 'sine', 0.12);
  }

  catchBall(strong = false) {
    this.init();
    this.playTone(523, 784, 0.12, 'triangle', strong ? 0.20 : 0.15, 0);
    this.playTone(784, strong ? 1318 : 1046, 0.18, 'sine', strong ? 0.20 : 0.15, 0.07);
    if (strong) this.playNoise(0.14, 0.15, 650);
  }

  hit(heavy = false) {
    this.init();
    this.playTone(heavy ? 135 : 185, 42, heavy ? 0.30 : 0.18, 'square', heavy ? 0.22 : 0.14);
    this.playNoise(heavy ? 0.24 : 0.12, heavy ? 0.22 : 0.12, 520);
  }

  slide() {
    this.init();
    this.playNoise(0.24, 0.13, 1900);
    this.playTone(330, 210, 0.17, 'sine', 0.08);
  }

  jump(high = false) {
    this.init();
    this.playTone(high ? 300 : 250, high ? 920 : 520, high ? 0.28 : 0.12, 'sine', high ? 0.16 : 0.11);
  }

  bounce() {
    this.init();
    this.playTone(215, 105, 0.08, 'sine', 0.08);
  }

  cutin() {
    this.init();
    this.playTone(220, 660, 0.22, 'sawtooth', 0.14, 0);
    this.playTone(440, 880, 0.26, 'triangle', 0.16, 0.08);
    this.playNoise(0.22, 0.14, 1500, 0.04);
  }

  specialFlame() {
    this.init();
    this.playTone(180, 55, 0.38, 'sawtooth', 0.22, 0);
    this.playNoise(0.38, 0.22, 420, 0);
    this.playTone(520, 180, 0.22, 'triangle', 0.14, 0.1);
  }

  specialLightning() {
    this.init();
    this.playTone(1400, 320, 0.12, 'sawtooth', 0.16, 0);
    this.playTone(1850, 420, 0.14, 'square', 0.13, 0.07);
    this.playNoise(0.22, 0.18, 2800, 0);
  }

  specialStarChime(step = 0) {
    this.init();
    const notes = [659, 784, 987, 1175, 1318, 1568];
    const freq = notes[step % notes.length];
    this.playTone(freq, freq * 1.15, 0.14, 'sine', 0.14, 0);
    this.playTone(freq * 1.5, freq * 1.5, 0.10, 'triangle', 0.09, 0.03);
  }

  specialIceDive() {
    this.init();
    this.playTone(950, 180, 0.26, 'sawtooth', 0.18, 0);
    this.playNoise(0.28, 0.20, 2200, 0.05);
  }

  nearMiss() {
    this.init();
    this.playTone(620, 920, 0.09, 'sine', 0.09);
  }

  victory(won = true) {
    this.init();
    const notes = won ? [523, 659, 784, 1046] : [392, 349, 311, 261];
    notes.forEach((n, i) => this.playTone(n, n, 0.18, 'triangle', 0.15, i * 0.14));
  }

  championFanfare() {
    this.init();
    const seq = [
      { f: 523, d: 0.13, t: 0.00 },
      { f: 659, d: 0.13, t: 0.12 },
      { f: 784, d: 0.13, t: 0.24 },
      { f: 1046, d: 0.24, t: 0.36 },
      { f: 784, d: 0.12, t: 0.62 },
      { f: 1046, d: 0.45, t: 0.76 }
    ];
    seq.forEach(n => {
      this.playTone(n.f, n.f, n.d, 'triangle', 0.17, n.t);
      this.playTone(n.f * 0.5, n.f * 0.5, n.d, 'sine', 0.10, n.t);
    });
  }
}

const sfx = new SoundFX();

// =============================================================================
// 3. PNG 에셋 로더 & 흰 배·머리 보호 자동 슬라이서
// =============================================================================
const assets = {
  sprites: {},
  stadiums: {},
  referee: { status: 'pending', rows: null, file: '심판 스프라이트 시트.png' }
};

SPECIES_TEAMS.forEach(t => {
  assets.sprites[t.id] = { status: 'pending', frames: null, file: t.file, name: t.name };
});
STADIUMS.forEach(s => {
  assets.stadiums[s.id] = { status: 'pending', img: null, file: s.file, name: s.name };
});

let toastTimer = null;
function showToast(msg, duration = 2600) {
  const box = document.getElementById('toast-box');
  if (!box) return;
  box.textContent = msg;
  box.classList.remove('hidden');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.classList.add('hidden'), duration);
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('load failed: ' + src));
    img.src = src;
  });
}

// 웹 서버 배포 시 public/assets/ 경로를 우선 탐색하고, 실패 시 현재 경로 탐색
async function loadAssetImageWithFallback(filename) {
  const candidates = [
    'assets/' + encodeURI(filename),
    encodeURI(filename)
  ];
  let lastErr = null;
  for (const url of candidates) {
    try {
      return await loadImageElement(url);
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Asset not found: ' + filename);
}

function cropStadiumBlackBars(img) {
  try {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || img.width;
    c.height = img.naturalHeight || img.height;
    const cx = c.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0);
    const w = c.width, h = c.height;
    const data = cx.getImageData(0, 0, w, h).data;

    let leftCrop = 0;
    const maxScan = Math.floor(w * 0.12);
    for (let x = 0; x < maxScan; x++) {
      let darkCount = 0;
      const samples = 24;
      for (let s = 0; s < samples; s++) {
        const y = Math.floor(((s + 0.5) / samples) * h);
        const idx = (y * w + x) * 4;
        if (data[idx] < 18 && data[idx + 1] < 18 && data[idx + 2] < 18) darkCount++;
      }
      if (darkCount >= samples * 0.85) leftCrop = x + 1;
      else break;
    }

    if (leftCrop > 0 && leftCrop < maxScan) {
      const cropped = document.createElement('canvas');
      cropped.width = w - leftCrop;
      cropped.height = h;
      cropped.getContext('2d').drawImage(c, leftCrop, 0, w - leftCrop, h, 0, 0, w - leftCrop, h);
      return cropped;
    }
    return c;
  } catch {
    return img;
  }
}

/**
 * 실제 연회색 격자선(픽셀 50% 이상 연회색)만 정밀 제거하고,
 * 외곽 테두리 플러드필로 순백색 배경만 투명화하여 펭귄의 흰 배·눈·머리 끝을 100% 보호합니다.
 */
function cleanSheetPixels(data, w, h) {
  const isLightGridPixel = (idx) => {
    const r = data[idx], g = data[idx + 1], b = data[idx + 2];
    const maxC = Math.max(r, g, b), minC = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum > 175 && lum < 248 && (maxC - minC) < 18;
  };

  // 가로 격자선 정리
  const gridRows = [];
  for (let y = 0; y < h; y++) {
    let grayCnt = 0;
    let total = 0;
    for (let x = 0; x < w; x += 4) {
      total++;
      if (isLightGridPixel((y * w + x) * 4)) grayCnt++;
    }
    if (grayCnt > total * 0.50) gridRows.push(y);
  }
  for (const y of gridRows) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      if (isLightGridPixel(idx)) {
        data[idx] = 255; data[idx + 1] = 255; data[idx + 2] = 255;
      }
    }
  }

  // 세로 격자선 정리
  const gridCols = [];
  for (let x = 0; x < w; x++) {
    let grayCnt = 0;
    let total = 0;
    for (let y = 0; y < h; y += 4) {
      total++;
      if (isLightGridPixel((y * w + x) * 4)) grayCnt++;
    }
    if (grayCnt > total * 0.50) gridCols.push(x);
  }
  for (const x of gridCols) {
    for (let y = 0; y < h; y++) {
      const idx = (y * w + x) * 4;
      if (isLightGridPixel(idx)) {
        data[idx] = 255; data[idx + 1] = 255; data[idx + 2] = 255;
      }
    }
  }

  // 고속 Int32Array 외곽 플러드필 (순백색 근처만 제거)
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0, tail = 0;

  const isBgColor = (pIdx) => {
    const i = pIdx * 4;
    if (data[i + 3] < 20) return true;
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const minC = Math.min(r, g, b);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum > 234 && minC > 224;
  };

  const enqueue = (x, y) => {
    const pIdx = y * w + x;
    if (visited[pIdx] || !isBgColor(pIdx)) return;
    visited[pIdx] = 1;
    queue[tail++] = pIdx;
  };

  for (let x = 0; x < w; x++) { enqueue(x, 0); enqueue(x, h - 1); }
  for (let y = 0; y < h; y++) { enqueue(0, y); enqueue(w - 1, y); }

  while (head < tail) {
    const pIdx = queue[head++];
    data[pIdx * 4 + 3] = 0;
    const x = pIdx % w;
    const y = (pIdx - x) / w;
    if (x > 0) enqueue(x - 1, y);
    if (x < w - 1) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y < h - 1) enqueue(x, y + 1);
  }

  // 외곽선 바로 바깥 1px 흰 잔상 제거
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const pIdx = y * w + x;
      const i = pIdx * 4;
      if (data[i + 3] === 0) continue;
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const minC = Math.min(r, g, b);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      if (lum > 224 && minC > 212) {
        const adjTransparent =
          data[(pIdx - 1) * 4 + 3] === 0 ||
          data[(pIdx + 1) * 4 + 3] === 0 ||
          data[(pIdx - w) * 4 + 3] === 0 ||
          data[(pIdx + w) * 4 + 3] === 0;
        if (adjTransparent) data[i + 3] = 0;
      }
    }
  }
}

function extractCellFrame(srcCanvas, data, fullW, fullH, rx0, ry0, rx1, ry1, scaleRef) {
  let minX = rx1, maxX = rx0, minY = ry1, maxY = ry0;
  let found = false;
  for (let y = ry0; y < ry1; y++) {
    for (let x = rx0; x < rx1; x++) {
      if (data[(y * fullW + x) * 4 + 3] > 28) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        found = true;
      }
    }
  }
  if (!found) {
    const empty = document.createElement('canvas');
    empty.width = 4; empty.height = 4;
    return { canvas: empty, w: 4, h: 4, scaleRef };
  }
  const pad = 3;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(fullW - 1, maxX + pad);
  maxY = Math.min(fullH - 1, maxY + pad);
  const fw = Math.max(4, maxX - minX + 1);
  const fh = Math.max(4, maxY - minY + 1);

  const fc = document.createElement('canvas');
  fc.width = fw;
  fc.height = fh;
  fc.getContext('2d').drawImage(srcCanvas, minX, minY, fw, fh, 0, 0, fw, fh);
  return { canvas: fc, w: fw, h: fh, scaleRef };
}

function findSegments1D(counts, minGap = 6, minWidth = 14) {
  const segs = [];
  let inSeg = false;
  let start = 0;
  let gap = 0;
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] > 0) {
      if (!inSeg) { inSeg = true; start = i; }
      gap = 0;
    } else if (inSeg) {
      gap++;
      if (gap >= minGap) {
        const end = i - gap;
        if (end - start >= minWidth) segs.push([start, end]);
        inSeg = false;
      }
    }
  }
  if (inSeg && counts.length - 1 - start >= minWidth) {
    segs.push([start, counts.length - 1]);
  }
  return segs;
}

function sliceSpriteSheet(img) {
  const maxW = 1600;
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  const scale = origW > maxW ? maxW / origW : 1;
  const w = Math.round(origW * scale);
  const h = Math.round(origH * scale);

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0, w, h);

  const imgData = cx.getImageData(0, 0, w, h);
  cleanSheetPixels(imgData.data, w, h);
  cx.putImageData(imgData, 0, 0);

  const xStart = Math.floor(w * 0.165);
  const rowCounts = new Int32Array(h);
  for (let y = 0; y < h; y++) {
    let cnt = 0;
    for (let x = xStart; x < w; x += 2) {
      if (imgData.data[(y * w + x) * 4 + 3] > 28) cnt++;
    }
    rowCounts[y] = cnt;
  }

  let rowSegs = findSegments1D(rowCounts, 6, Math.floor(h * 0.05));
  if (rowSegs.length !== 6) {
    rowSegs = [];
    for (let r = 0; r < 6; r++) {
      rowSegs.push([Math.floor((r / 6) * h), Math.floor(((r + 1) / 6) * h) - 1]);
    }
  }

  const frames = [];
  let uprightHeightSum = 0;
  let uprightCount = 0;

  for (let r = 0; r < 6; r++) {
    const [ry0, ry1] = rowSegs[r];
    const colCounts = new Int32Array(w);
    for (let x = xStart; x < w; x++) {
      let cnt = 0;
      for (let y = ry0; y <= ry1; y++) {
        if (imgData.data[(y * w + x) * 4 + 3] > 28) cnt++;
      }
      colCounts[x] = cnt;
    }

    let colSegs = findSegments1D(colCounts, 6, Math.floor(w * 0.03));
    if (colSegs.length !== 5) {
      colSegs = [];
      const span = w - xStart;
      for (let k = 0; k < 5; k++) {
        colSegs.push([xStart + Math.floor((k / 5) * span), xStart + Math.floor(((k + 1) / 5) * span) - 1]);
      }
    }

    const rowFrames = [];
    for (let k = 0; k < 5; k++) {
      const [cx0, cx1] = colSegs[k];
      const fr = extractCellFrame(c, imgData.data, w, h, cx0, ry0, cx1 + 1, ry1 + 1, 100);
      rowFrames.push(fr);
      if (r === 0 && fr.h > 10) {
        uprightHeightSum += fr.h;
        uprightCount++;
      }
    }
    frames.push(rowFrames);
  }

  const refScale = uprightCount > 0 ? uprightHeightSum / uprightCount : h / 7.5;
  for (const row of frames) {
    for (const fr of row) fr.scaleRef = refScale;
  }
  return frames;
}

function sliceRefereeSpriteSheet(img) {
  const maxW = 1600;
  const origW = img.naturalWidth || img.width;
  const origH = img.naturalHeight || img.height;
  const scale = origW > maxW ? maxW / origW : 1;
  const w = Math.round(origW * scale);
  const h = Math.round(origH * scale);

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const cx = c.getContext('2d', { willReadFrequently: true });
  cx.drawImage(img, 0, 0, w, h);

  const imgData = cx.getImageData(0, 0, w, h);
  cleanSheetPixels(imgData.data, w, h);
  cx.putImageData(imgData, 0, 0);

  const xStart = Math.floor(w * 0.16);
  const rowCounts = new Int32Array(h);
  for (let y = 0; y < h; y++) {
    let cnt = 0;
    for (let x = xStart; x < w; x += 2) {
      if (imgData.data[(y * w + x) * 4 + 3] > 28) cnt++;
    }
    rowCounts[y] = cnt;
  }

  let rowSegs = findSegments1D(rowCounts, 10, Math.floor(h * 0.15));
  if (rowSegs.length !== 2) {
    rowSegs = [
      [0, Math.floor(h * 0.48)],
      [Math.floor(h * 0.50), h - 1]
    ];
  }

  const expectedCols = [5, 6];
  const rows = [];
  let standH = 0, standCnt = 0;

  for (let r = 0; r < 2; r++) {
    const [ry0, ry1] = rowSegs[r];
    const colCounts = new Int32Array(w);
    for (let x = xStart; x < w; x++) {
      let cnt = 0;
      for (let y = ry0; y <= ry1; y++) {
        if (imgData.data[(y * w + x) * 4 + 3] > 28) cnt++;
      }
      colCounts[x] = cnt;
    }
    let colSegs = findSegments1D(colCounts, 6, Math.floor(w * 0.04));
    if (colSegs.length < 2) {
      colSegs = [];
      const cols = expectedCols[r];
      const span = w - xStart;
      for (let k = 0; k < cols; k++) {
        colSegs.push([xStart + Math.floor((k / cols) * span), xStart + Math.floor(((k + 1) / cols) * span) - 1]);
      }
    }

    const rFrames = [];
    for (const [cx0, cx1] of colSegs) {
      const fr = extractCellFrame(c, imgData.data, w, h, cx0, ry0, cx1 + 1, ry1 + 1, 100);
      rFrames.push(fr);
      if (r === 0 && fr.h > 10) { standH += fr.h; standCnt++; }
    }
    rows.push(rFrames);
  }

  const refScale = standCnt > 0 ? standH / standCnt : h * 0.42;
  for (const r of rows) for (const fr of r) fr.scaleRef = refScale;
  return rows;
}

async function tryAutoLoadAssets() {
  let taintedDetected = false;

  for (const s of STADIUMS) {
    try {
      const img = await loadAssetImageWithFallback(s.file);
      assets.stadiums[s.id].img = cropStadiumBlackBars(img);
      assets.stadiums[s.id].status = 'loaded';
    } catch {
      assets.stadiums[s.id].status = 'fallback';
    }
  }

  for (const t of SPECIES_TEAMS) {
    try {
      const img = await loadAssetImageWithFallback(t.file);
      assets.sprites[t.id].frames = sliceSpriteSheet(img);
      assets.sprites[t.id].status = 'loaded';
    } catch (err) {
      if (err && (err.name === 'SecurityError' || String(err).includes('tainted') || String(err).includes('SecurityError'))) {
        assets.sprites[t.id].status = 'tainted';
        taintedDetected = true;
      } else {
        assets.sprites[t.id].status = 'fallback';
      }
    }
  }

  try {
    const img = await loadAssetImageWithFallback(assets.referee.file);
    assets.referee.rows = sliceRefereeSpriteSheet(img);
    assets.referee.status = 'loaded';
  } catch (err) {
    if (err && (err.name === 'SecurityError' || String(err).includes('tainted'))) {
      assets.referee.status = 'tainted';
      taintedDetected = true;
    } else {
      assets.referee.status = 'fallback';
    }
  }

  renderAssetStatusUI();
  if (taintedDetected) {
    showToast('로컬 보안 제한 감지! 상단 [📁 PNG]로 폴더를 연결하면 투명 적용됩니다.', 3800);
  }
}

async function handleUploadedFiles(fileList) {
  if (!fileList || fileList.length === 0) return;
  let loadedCount = 0;

  for (const file of Array.from(fileList)) {
    const fname = (file.name || '').normalize('NFC');
    if (!fname.match(/\.(png|jpg|jpeg|webp)$/i)) continue;

    const url = URL.createObjectURL(file);
    try {
      const img = await loadImageElement(url);

      let matched = false;
      for (const t of SPECIES_TEAMS) {
        if (fname.includes(t.name) || fname.toLowerCase().includes(t.id)) {
          assets.sprites[t.id].frames = sliceSpriteSheet(img);
          assets.sprites[t.id].status = 'loaded';
          loadedCount++;
          matched = true;
          break;
        }
      }
      if (matched) { URL.revokeObjectURL(url); continue; }

      if (fname.includes('심판') || fname.toLowerCase().includes('referee')) {
        assets.referee.rows = sliceRefereeSpriteSheet(img);
        assets.referee.status = 'loaded';
        loadedCount++;
        URL.revokeObjectURL(url);
        continue;
      }

      for (const s of STADIUMS) {
        if (fname.includes(s.name) || fname.toLowerCase().includes(s.id)) {
          assets.stadiums[s.id].img = cropStadiumBlackBars(img);
          assets.stadiums[s.id].status = 'loaded';
          loadedCount++;
          break;
        }
      }
    } catch (err) {
      console.warn('이미지 처리 실패:', fname, err);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  renderAssetStatusUI();
  if (loadedCount > 0) {
    showToast(`✅ 이미지 ${loadedCount}개 투명화 및 자동 적용 완료!`, 2600);
  } else {
    showToast('매칭되는 파일명(황제·쇠푸른·마카로니·아델리·심판·체육관·남극·바닷가)을 찾지 못했습니다.', 3200);
  }
}

function renderAssetStatusUI() {
  const strip = document.getElementById('asset-status-strip');
  const badge = document.getElementById('asset-summary-badge');
  const quickBtn = document.getElementById('btn-quick-folder');
  if (!strip || !badge) return;

  const items = [
    ...SPECIES_TEAMS.map(t => ({ label: t.name, st: assets.sprites[t.id].status })),
    { label: '심판', st: assets.referee.status },
    ...STADIUMS.map(s => ({ label: s.name, st: assets.stadiums[s.id].status }))
  ];

  let loaded = 0;
  let anyTainted = false;
  strip.innerHTML = '';

  for (const it of items) {
    if (it.st === 'loaded') loaded++;
    if (it.st === 'tainted') anyTainted = true;
    const chip = document.createElement('span');
    const cls = it.st === 'loaded'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
      : (it.st === 'tainted'
        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
        : 'bg-slate-800 text-slate-400 border-slate-700');
    const mark = it.st === 'loaded' ? '✅' : (it.st === 'tainted' ? '🔒' : '🎨');
    chip.className = `px-2 py-0.5 rounded-md border font-bold ${cls}`;
    chip.textContent = `${mark} ${it.label}`;
    strip.appendChild(chip);
  }

  badge.textContent = `PNG ${loaded}/${items.length} 적용`;
  badge.className = loaded === items.length
    ? 'text-[11px] px-2 py-1 rounded-lg bg-emerald-500/25 border border-emerald-400/50 text-emerald-200 font-bold'
    : 'text-[11px] px-2 py-1 rounded-lg bg-slate-800 border border-slate-700 text-slate-300 font-bold';

  if (quickBtn) {
    quickBtn.textContent = loaded === items.length ? '✅ PNG' : (anyTainted ? '🔒 폴더 연결' : '📁 PNG');
  }
}

// =============================================================================
// 4. 캔버스 · 2.5D 원근 투영 & 공용 게임 상태 객체
// =============================================================================
const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const view = { w: 1120, h: 630, dpr: 1 };

const keys = {};
const justPressed = {};
const justReleased = {};

// 실시간 1:1 온라인 대전에서 게스트(오른쪽)가 호스트로 보내는 입력 상태
const remoteInput = {
  ix: 0,
  iy: 0,
  spaceDown: false,
  spacePressed: false,
  spaceReleased: false,
  jumpPressed: false,
  cPressed: false,
  fPressed: false
};

// 현재 선택된 게임 옵션
let selectedPlayerTeamIdx = 0; // 황제펭귄
let selectedAITeamIdx = 3;     // 아델리펭귄
let selectedStadiumIdx = 0;    // 체육관
let selectedBallIdx = 0;       // 옐로우·블루
let selectedFormation = 'balanced'; // 상·하·좌·우 균형 (기본)
let selectedDifficulty = 'normal';
let selectedMode = 'friendly'; // 'friendly' | 'tournament' | 'online'

// 토너먼트 우승 & 왕참치 누적 기록 (localStorage 안전 저장)
let playerRecord = { trophies: 0, tunas: 0, clearedSpecies: [] };

function loadPlayerRecord() {
  try {
    const raw = localStorage.getItem('penguin_dodgeball_record_v4');
    if (raw) {
      const parsed = JSON.parse(raw);
      playerRecord = {
        trophies: Number(parsed.trophies) || 0,
        tunas: Number(parsed.tunas) || 0,
        clearedSpecies: Array.isArray(parsed.clearedSpecies) ? parsed.clearedSpecies : []
      };
    }
  } catch {
    // 스토리지 접근 불가 환경 무시
  }
}

function savePlayerRecord() {
  try {
    localStorage.setItem('penguin_dodgeball_record_v4', JSON.stringify(playerRecord));
  } catch {
    // 스토리지 저장 불가 환경 무시
  }
}

// 3연승 싱글플레이 토너먼트 상태
const tournament = {
  active: false,
  round: 0,
  opponents: [1, 2, 3],
  stadiums: [0, 2, 1], // 체육관 -> 바닷가 -> 남극 빙판(결승)
  diffs: ['easy', 'normal', 'hard'],
  roundNames: ['1차전 (예선)', '2차전 (준결승)', '3차전 (결승전!)'],
  results: [null, null, null],
  totals: { time: 0, outs: 0, catches: 0, chanceOuts: 0, specials: 0 },
  isChampion: false
};

function getTournamentOpponents(playerIdx) {
  const others = [];
  for (let i = 0; i < SPECIES_TEAMS.length; i++) {
    if (i !== playerIdx) others.push(i);
  }
  return others;
}

function initTournamentState() {
  tournament.active = true;
  tournament.round = 0;
  tournament.opponents = getTournamentOpponents(selectedPlayerTeamIdx);
  tournament.stadiums = [0, 2, 1];
  tournament.diffs = ['easy', 'normal', 'hard'];
  tournament.results = [null, null, null];
  tournament.totals = { time: 0, outs: 0, catches: 0, chanceOuts: 0, specials: 0 };
  tournament.isChampion = false;
}

function applyCurrentTournamentRoundSettings() {
  const r = tournament.round;
  selectedAITeamIdx = tournament.opponents[r];
  selectedStadiumIdx = tournament.stadiums[r];
  selectedDifficulty = tournament.diffs[r];
}

// 실시간 온라인 1:1 대기실 & 매치 상태 (Socket.IO 클라이언트와 공유)
const onlineState = {
  connected: false,
  socketId: '',
  roomCode: 'WINTER1',
  role: 'student',       // 'student' | 'admin'
  nickname: '',
  selectedTeamIdx: -1,   // -1: 미정(랜덤 배정), 0~3: 종족 팀
  joined: false,
  roster: [],
  matches: [],
  activeMatch: null,     // 배정된 1:1 경기 객체
  mySide: 0              // 0: 호스트(왼쪽), 1: 게스트(오른쪽)
};

function isRealOnlineMatch() {
  return selectedMode === 'online' && !!onlineState.activeMatch && !onlineState.activeMatch.isVsBot;
}

function isOnlineHost() {
  return isRealOnlineMatch() && onlineState.mySide === 0;
}

function isOnlineGuest() {
  return isRealOnlineMatch() && onlineState.mySide === 1;
}

function getMyTeamIdx() {
  return isOnlineGuest() ? 1 : 0;
}

// 메인 게임 상태 객체
const game = {
  phase: 'setup', // 'setup', 'jumpball', 'playing', 'gameover'
  matchToken: 0,
  time: 0,
  hitstop: 0,
  shakeTime: 0,
  shakeIntensity: 0,
  screenFlash: { color: '#ffffff', alpha: 0 },
  penguins: [],
  ball: null,
  particles: [],
  popups: [],
  shockwaves: [],
  lightningBolts: [],
  confetti: [],
  snowflakes: [],
  banner: { text: '', subtext: '', timer: 0, maxTimer: 1, color: '#38bdf8' },
  cutin: { active: false, timer: 0, maxTimer: 0.54, teamIdx: 0, species: null, onComplete: null },
  starPass: { active: false, team: 0, timer: 0, chains: 0, maxChains: 5, lines: [], currentHolderId: null },
  diving: { active: false, penguinId: null, team: 0, phase: 'rise', timer: 0, targetX: 0.5, targetY: 0.5 },
  teams: [
    { info: SPECIES_TEAMS[0], initialOutfielderUsed: false, outsScored: 0, catches: 0, chanceOuts: 0, specialsUsed: 0, gauge: 0 },
    { info: SPECIES_TEAMS[3], initialOutfielderUsed: false, outsScored: 0, catches: 0, chanceOuts: 0, specialsUsed: 0, gauge: 0 }
  ],
  // 양 팀 조작 펭귄 ID (0: 왼쪽 팀, 1: 오른쪽 팀 - 온라인 1:1 시 게스트 조작)
  controlledIds: [null, null],
  // 양 팀 파워 차징 상태
  chargeStates: [
    { active: false, time: 0 },
    { active: false, time: 0 }
  ],
  referee: { x: 0, y: 0.44, z: 0, phase: 'stand', timer: 0 },
  // 게스트 수신 보간용 타겟 스냅샷
  guestTargetSnapshot: null
};

function getMyControlledId() {
  return game.controlledIds[getMyTeamIdx()];
}

// 배경 눈송이 초기화
for (let i = 0; i < 65; i++) {
  game.snowflakes.push({
    x: Math.random(),
    y: Math.random(),
    r: 1.5 + Math.random() * 2.6,
    vx: -0.02 + Math.random() * 0.04,
    speed: 0.07 + Math.random() * 0.11
  });
}

function resizeCanvas() {
  const wrapper = document.getElementById('canvas-wrapper');
  if (!wrapper) return;
  const rect = wrapper.getBoundingClientRect();
  const targetAspect = 16 / 9;
  let w = rect.width - 10;
  let h = rect.height - 10;
  if (w / h > targetAspect) w = h * targetAspect;
  else h = w / targetAspect;
  w = Math.max(320, Math.floor(w));
  h = Math.max(180, Math.floor(h));

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  view.w = w;
  view.h = h;
  view.dpr = dpr;
}

function getCurrentStadium() {
  return STADIUMS[selectedStadiumIdx] || STADIUMS[0];
}

function project(x, y, z = 0) {
  const st = getCurrentStadium();
  const topY = view.h * st.courtTopRatio;
  const botY = view.h * st.courtBottomRatio;
  const backHW = view.w * st.backHalfW;
  const frontHW = view.w * st.frontHalfW;

  const t = Math.max(-0.35, Math.min(1.35, y));
  const halfW = backHW + (frontHW - backHW) * t;
  const scale = halfW / frontHW;
  const sx = view.w * 0.5 + x * halfW;
  const groundY = topY + y * (botY - topY);
  const zPixels = z * (view.h * 0.25) * scale;
  return { x: sx, y: groundY - zPixels, groundY, scale };
}

function getOutfieldBounds(y = 0.5) {
  const st = getCurrentStadium();
  const ty = Math.max(0, Math.min(1, y));
  return {
    innerX: st.outInnerX,
    outerX: st.outOuterX + (st.outOuterFrontX - st.outOuterX) * ty,
    topInnerY: st.outTopY,
    topOuterY: st.outTopOuterY,
    botInnerY: st.outBottomY,
    botOuterY: st.outBottomOuterY
  };
}