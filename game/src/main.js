// Lantern Kart Cup — an original top-down kart racer at a night-market festival.
// Six karts, three laps, item boxes (chili boost, soap bubbles, lantern shield),
// rival drivers with their own racing lines, and a finish line to cross first.
// Everything is drawn with canvas 2D at runtime: no images, fonts or libraries.
'use strict';

const cv = document.getElementById('game');
const ctx = cv.getContext('2d');
const W = 1200, H = 800;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
function angDiff(a, b) { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }
let seed = 20261222;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }

// ---------- track: a closed Catmull-Rom loop through the festival grounds ----------
const CTRL = [
  [300, 620], [210, 470], [250, 300], [420, 210], [560, 300], [700, 190],
  [900, 180], [1010, 300], [940, 450], [1010, 590], [860, 680], [620, 640], [470, 700],
];
const SAMPLES = 520, TRACK_W = 104;
const line = [];
for (let i = 0; i < SAMPLES; i++) {
  const t = (i / SAMPLES) * CTRL.length, k = Math.floor(t), f = t - k;
  const p = (j) => CTRL[(k + j + CTRL.length) % CTRL.length];
  const [x0, y0] = p(-1), [x1, y1] = p(0), [x2, y2] = p(1), [x3, y3] = p(2);
  const cr = (a, b, c, d) => 0.5 * ((2 * b) + (-a + c) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (-a + 3 * b - 3 * c + d) * f * f * f);
  line.push({ x: cr(x0, x1, x2, x3), y: cr(y0, y1, y2, y3) });
}
for (let i = 0; i < SAMPLES; i++) {
  const a = line[(i - 1 + SAMPLES) % SAMPLES], b = line[(i + 1) % SAMPLES];
  line[i].ang = Math.atan2(b.y - a.y, b.x - a.x);
}
const at = (idx, lane = 0) => {
  const p = line[((Math.round(idx) % SAMPLES) + SAMPLES) % SAMPLES];
  return { x: p.x - Math.sin(p.ang) * lane, y: p.y + Math.cos(p.ang) * lane, ang: p.ang };
};
function nearest(x, y, hint) {
  let best = hint, bd = 1e18;
  for (let o = -70; o <= 70; o++) {
    const i = ((hint + o) % SAMPLES + SAMPLES) % SAMPLES, p = line[i];
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return { idx: best, dist: Math.sqrt(bd) };
}

// ---------- racers ----------
const RACERS = [
  { name: 'YOU', color: '#e63946', dark: '#8f1d2c', skin: '#f2c49b', skill: 1 },
  { name: 'Sari', color: '#f4b942', dark: '#9a6b14', skin: '#c68642', skill: 0.985 },
  { name: 'Bimo', color: '#2a9d8f', dark: '#14554d', skin: '#8d5524', skill: 0.975 },
  { name: 'Tania', color: '#9b5de5', dark: '#53297f', skin: '#ffdbac', skill: 0.965 },
  { name: 'Rudi', color: '#4361ee', dark: '#22337f', skin: '#e0ac69', skill: 0.955 },
  { name: 'Dewi', color: '#ef7aa0', dark: '#93385a', skin: '#f1c27d', skill: 0.945 },
];
const LAPS = 3;
let karts = [], boxes = [], bubbles = [], confetti = [], sparks = [];
let state = 'title'; // title | count | race | done
let countT = 0, raceT = 0, msg = '', msgT = 0, paused = false, muted = false, shotMode = false;
let finishOrder = [];

function makeKart(def, slot) {
  // grid: two columns behind the finish line (sample 0 area is index ~40)
  const back = 26 + Math.floor(slot / 2) * 17, lane = slot % 2 ? 24 : -24;
  const s = at(START - back, lane);
  return { ...def, x: s.x, y: s.y, ang: s.ang, speed: 0, idx: ((START - back) % SAMPLES + SAMPLES) % SAMPLES,
    prog: -back, lap: 1, item: null, boost: 0, shield: 0, spin: 0, lane, laneT: 2 + slot,
    finished: false, finishT: 0, wob: rnd() * TAU };
}
const START = 40;
function resetRace() {
  seed = 20261222;
  karts = RACERS.map((d, i) => makeKart(d, i));
  boxes = [];
  for (const base of [110, 215, 330, 445]) for (const lane of [-28, 0, 28])
    boxes.push({ ...at(base, lane), idx: base, lane, taken: 0, bob: rnd() * TAU });
  bubbles = []; confetti = []; sparks = []; finishOrder = [];
  raceT = 0; msg = ''; msgT = 0;
}
resetRace();

// ---------- sound: tiny WebAudio blips ----------
let AC = null;
function beep(freq, dur = 0.12, type = 'square', vol = 0.05, slide = 0) {
  if (muted) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* audio is optional */ }
}
const sfx = {
  count: (go) => beep(go ? 880 : 440, go ? 0.4 : 0.15, 'square', 0.06),
  item: () => { beep(660, 0.09); setTimeout(() => beep(990, 0.12), 70); },
  boost: () => beep(300, 0.35, 'sawtooth', 0.045, 700),
  bubble: () => beep(900, 0.18, 'sine', 0.06, -500),
  hit: () => beep(160, 0.25, 'triangle', 0.07, -80),
  lap: () => { beep(784, 0.12); setTimeout(() => beep(1046, 0.18), 110); },
  fanfare: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.28, 'triangle', 0.07), i * 140)),
};

// ---------- input ----------
const keys = {};
let mouse = { x: 0, y: 0, down: false };
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  if (e.key === ' ') useItem(karts[0]);
  if (e.key.toLowerCase() === 'm') muted = !muted;
  if (e.key.toLowerCase() === 'p' && state === 'race') paused = !paused;
  if (e.key === 'Enter' && (state === 'title' || state === 'done')) startRace();
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
function canvasPos(e) {
  const r = cv.getBoundingClientRect();
  return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
}
cv.addEventListener('pointermove', (e) => { mouse = { ...canvasPos(e), down: mouse.down }; });
cv.addEventListener('pointerdown', (e) => {
  mouse = { ...canvasPos(e), down: true };
  if (state === 'title' || state === 'done') { startRace(); return; }
  if (mouse.x > W - 150 && mouse.y > H - 110 && karts[0].item) useItem(karts[0]);
});
addEventListener('pointerup', () => { mouse.down = false; });

function startRace() {
  if (shotMode) return;
  resetRace(); state = 'count'; countT = 3.6; paused = false;
}

// ---------- items: chili boost, soap bubbles, lantern shield ----------
const ITEMS = ['chili', 'bubbles', 'shield'];
function grantItem(k) {
  const pos = positionOf(k);
  const roll = rnd();
  k.item = pos <= 2 ? (roll < 0.45 ? 'shield' : roll < 0.8 ? 'bubbles' : 'chili')
    : (roll < 0.55 ? 'chili' : roll < 0.85 ? 'bubbles' : 'shield');
  if (k === karts[0]) { sfx.item(); flash('Got ' + itemName(k.item) + '!  Space to use'); }
}
function itemName(i) { return { chili: '🌶 Chili Boost', bubbles: '🫧 Soap Bubbles', shield: '🏮 Lantern Shield' }[i] || ''; }
function useItem(k) {
  if (state !== 'race' || !k.item || k.finished) return;
  const it = k.item; k.item = null;
  if (it === 'chili') { k.boost = 1.6; if (k === karts[0]) sfx.boost(); }
  if (it === 'shield') { k.shield = 6; if (k === karts[0]) beep(520, 0.2, 'sine', 0.06, 300); }
  if (it === 'bubbles') {
    for (let i = 0; i < 3; i++)
      bubbles.push({ x: k.x + Math.cos(k.ang) * 26, y: k.y + Math.sin(k.ang) * 26,
        vx: Math.cos(k.ang + (i - 1) * 0.16) * 330, vy: Math.sin(k.ang + (i - 1) * 0.16) * 330,
        life: 1.5, owner: k, r: 9 + i * 2 });
    if (k === karts[0]) sfx.bubble();
  }
}
function flash(t) { msg = t; msgT = 2.2; }
function ranking() { return [...karts].sort((a, b) => (b.finished - a.finished) || (b.prog - a.prog)); }
function positionOf(k) { return ranking().indexOf(k) + 1; }

// ---------- simulation ----------
function stepKart(k, dt, steer, throttle) {
  const near = nearest(k.x, k.y, k.idx);
  const off = near.dist > TRACK_W / 2 - 6;
  let top = (k === karts[0] ? 252 : 246 * k.skill) * (off ? 0.52 : 1);
  if (k.boost > 0) { top += 120; k.boost -= dt; }
  if (k.spin > 0) { k.spin -= dt; top = 40; k.ang += dt * 9; }
  k.shield = Math.max(0, k.shield - dt);
  if (throttle > 0) k.speed += (top - k.speed) * Math.min(1, dt * (k.boost > 0 ? 2.4 : 1.15));
  else if (throttle < 0) k.speed = Math.max(-70, k.speed - 260 * dt);
  else k.speed *= Math.pow(0.35, dt);
  k.speed = clamp(k.speed, -70, top + 60);
  const grip = clamp(Math.abs(k.speed) / 130, 0, 1);
  k.ang += steer * 2.55 * grip * dt * (k.speed < 0 ? -1 : 1);
  k.x += Math.cos(k.ang) * k.speed * dt;
  k.y += Math.sin(k.ang) * k.speed * dt;
  k.x = clamp(k.x, 24, W - 24); k.y = clamp(k.y, 24, H - 24);
  // progress along the loop, unwrapped
  let d = near.idx - k.idx;
  if (d > SAMPLES / 2) d -= SAMPLES; if (d < -SAMPLES / 2) d += SAMPLES;
  if (Math.abs(d) < 90) k.prog += d;
  k.idx = near.idx;
  const newLap = clamp(Math.floor(k.prog / SAMPLES) + 1, 1, LAPS + 1);
  if (newLap > k.lap && !k.finished) {
    k.lap = newLap;
    if (k.lap > LAPS) {
      k.finished = true; k.finishT = raceT; finishOrder.push(k);
      if (k === karts[0]) finishRace();
    } else if (k === karts[0]) { flash(k.lap === LAPS ? 'FINAL LAP!' : 'Lap ' + k.lap + ' / ' + LAPS); sfx.lap(); }
  }
  // item boxes
  if (!k.item && !k.finished) for (const b of boxes) {
    if (b.taken <= 0 && (b.x - k.x) ** 2 + (b.y - k.y) ** 2 < 30 ** 2) { b.taken = 6; grantItem(k); break; }
  }
  if (k.boost > 0 && rnd() < 0.8)
    sparks.push({ x: k.x - Math.cos(k.ang) * 24, y: k.y - Math.sin(k.ang) * 24,
      vx: -Math.cos(k.ang) * 60 + (rnd() - 0.5) * 40, vy: -Math.sin(k.ang) * 60 + (rnd() - 0.5) * 40,
      life: 0.4, c: rnd() < 0.5 ? '#ff7b00' : '#ffd166' });
}
function aiDrive(k, dt) {
  k.laneT -= dt;
  if (k.laneT <= 0) { k.laneT = 2.5 + rnd() * 3; k.lane = (rnd() - 0.5) * 56; }
  // gentle rubber-banding keeps the pack honest but beatable
  const gap = k.prog - karts[0].prog;
  const pace = clamp(1 - gap / 2600, 0.93, 1.045);
  const look = 26 + Math.abs(k.speed) * 0.11;
  const tgt = at(k.idx + look, k.lane);
  const want = Math.atan2(tgt.y - k.y, tgt.x - k.x);
  const steer = clamp(angDiff(want, k.ang) * 2.2, -1, 1);
  const curve = Math.abs(angDiff(line[(k.idx + 42) % SAMPLES].ang, line[k.idx].ang));
  const throttle = curve > 0.85 && k.speed > 175 * pace ? 0.25 : 1;
  const saved = k.skill; k.skill = saved * pace;
  stepKart(k, dt, steer, throttle);
  k.skill = saved;
  if (k.item && rnd() < dt * 0.35) useItem(k);
}
function playerDrive(dt) {
  const k = karts[0];
  let steer = (keys['arrowleft'] || keys['a'] ? -1 : 0) + (keys['arrowright'] || keys['d'] ? 1 : 0);
  let throttle = (keys['arrowup'] || keys['w'] ? 1 : 0) + (keys['arrowdown'] || keys['s'] ? -1 : 0);
  if (mouse.down && state === 'race') {
    const want = Math.atan2(mouse.y - k.y, mouse.x - k.x);
    steer = clamp(angDiff(want, k.ang) * 2.4, -1, 1);
    throttle = 1;
  }
  stepKart(k, dt, steer, throttle);
}
function finishRace() {
  state = 'done';
  const pos = finishOrder.indexOf(karts[0]) + 1;
  sfx.fanfare();
  for (let i = 0; i < 160; i++)
    confetti.push({ x: rnd() * W, y: -20 - rnd() * 240, vx: (rnd() - 0.5) * 60, vy: 90 + rnd() * 130,
      r: rnd() * TAU, c: ['#e63946', '#f4b942', '#2a9d8f', '#9b5de5', '#ef7aa0'][i % 5], s: 5 + rnd() * 6 });
  flash(pos === 1 ? '🏆 You crossed the finish FIRST!' : 'Finished ' + pos + ordinal(pos) + ' of 6');
}
const ordinal = (n) => ['th', 'st', 'nd', 'rd'][n] || 'th';

function update(dt) {
  if (msgT > 0) msgT -= dt;
  for (const b of boxes) b.taken = Math.max(0, b.taken - dt);
  for (const s of sparks) { s.life -= dt; s.x += s.vx * dt; s.y += s.vy * dt; }
  sparks = sparks.filter((s) => s.life > 0);
  for (const c of confetti) { c.x += c.vx * dt; c.y += c.vy * dt; c.r += dt * 5; if (c.y > H + 20) c.y = -20; }
  if (state === 'count') {
    const before = Math.ceil(countT);
    countT -= dt;
    if (Math.ceil(countT) !== before && countT > 0) sfx.count(false);
    if (countT <= 0) { state = 'race'; flash('GO!'); sfx.count(true); }
    return;
  }
  if (state !== 'race' || paused) return;
  raceT += dt;
  playerDrive(dt);
  for (let i = 1; i < karts.length; i++) if (!karts[i].finished || karts[i].speed > 30) aiDrive(karts[i], dt);
  // kart-to-kart bumps
  for (let i = 0; i < karts.length; i++) for (let j = i + 1; j < karts.length; j++) {
    const a = karts[i], b = karts[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
    if (d2 > 0.01 && d2 < 34 ** 2) {
      const d = Math.sqrt(d2), push = (34 - d) / 2;
      a.x -= dx / d * push; a.y -= dy / d * push; b.x += dx / d * push; b.y += dy / d * push;
      const avg = (a.speed + b.speed) / 2; a.speed = lerp(a.speed, avg, 0.4); b.speed = lerp(b.speed, avg, 0.4);
    }
  }
  // soap bubbles
  for (const bb of bubbles) {
    bb.x += bb.vx * dt; bb.y += bb.vy * dt; bb.life -= dt;
    for (const k of karts) {
      if (k === bb.owner || k.finished) continue;
      if ((k.x - bb.x) ** 2 + (k.y - bb.y) ** 2 < 26 ** 2) {
        bb.life = 0;
        if (k.shield > 0) { k.shield = 0; if (k === karts[0]) flash('🏮 Shield popped the bubbles!'); }
        else { k.spin = 1.1; k.speed *= 0.3; if (k === karts[0]) { flash('🫧 Slippery! You spun out'); sfx.hit(); } }
      }
    }
  }
  bubbles = bubbles.filter((b) => b.life > 0);
}

// ---------- scenery: festival ground, stalls, lantern strings ----------
const stalls = [];
{
  let s2 = 777; const r2 = () => { s2 = (s2 * 1664525 + 1013904223) >>> 0; return s2 / 4294967296; };
  const cols = ['#e63946', '#f4b942', '#2a9d8f', '#9b5de5', '#ef7aa0', '#4361ee'];
  for (let i = 0; i < 90; i++) {
    const x = 40 + r2() * (W - 80), y = 40 + r2() * (H - 80);
    let md = 1e9; for (let j = 0; j < SAMPLES; j += 4) md = Math.min(md, (line[j].x - x) ** 2 + (line[j].y - y) ** 2);
    if (md > 105 ** 2) stalls.push({ x, y, c: cols[i % 6], r: r2() * TAU, s: 0.8 + r2() * 0.5, tent: r2() < 0.55 });
  }
}
function drawGround(t) {
  const g = ctx.createRadialGradient(W / 2, H / 2, 120, W / 2, H / 2, 780);
  g.addColorStop(0, '#1d5c46'); g.addColorStop(0.6, '#14402f'); g.addColorStop(1, '#0a2a20');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // mown stripes
  ctx.save(); ctx.globalAlpha = 0.05; ctx.fillStyle = '#ffffff';
  for (let x = 0; x < W; x += 96) ctx.fillRect(x, 0, 48, H);
  ctx.restore();
  for (const s of stalls) {
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.r); ctx.scale(s.s, s.s);
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.fillRect(-21, -13, 46, 34);
    if (s.tent) {
      ctx.fillStyle = s.c; ctx.beginPath(); ctx.moveTo(-24, 14); ctx.lineTo(0, -20); ctx.lineTo(24, 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.beginPath(); ctx.moveTo(-12, 14); ctx.lineTo(0, -20); ctx.lineTo(12, 14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = s.c; ctx.fillRect(-3, -26, 6, 8);
    } else {
      ctx.fillStyle = '#5b3a29'; ctx.fillRect(-22, -12, 44, 26);
      ctx.fillStyle = s.c; ctx.fillRect(-24, -16, 48, 10);
      ctx.fillStyle = '#ffe9b8';
      for (let i = -18; i <= 18; i += 9) { ctx.beginPath(); ctx.arc(i, 4, 3.2, 0, TAU); ctx.fill(); }
    }
    ctx.restore();
  }
  // lantern strings swaying over the grounds
  for (let row = 0; row < 4; row++) {
    const y0 = 70 + row * 215;
    ctx.strokeStyle = 'rgba(255,230,170,.25)'; ctx.lineWidth = 1.5; ctx.beginPath();
    for (let x = 0; x <= W; x += 30) ctx.lineTo(x, y0 + Math.sin(x / 140 + row) * 16);
    ctx.stroke();
    for (let x = 26; x < W; x += 52) {
      const y = y0 + Math.sin(x / 140 + row) * 16 + 9;
      const hue = ['#ff5d5d', '#ffb703', '#ff8fab', '#8ecae6'][(x / 52 + row) % 4 | 0];
      const glow = ctx.createRadialGradient(x, y, 1, x, y, 17);
      glow.addColorStop(0, hue); glow.addColorStop(1, 'rgba(255,180,80,0)');
      ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(x, y, 17, 0, TAU); ctx.fill();
      ctx.fillStyle = hue; ctx.beginPath(); ctx.ellipse(x, y, 5.5, 7, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.ellipse(x - 1.6, y - 2.4, 1.8, 2.6, 0, 0, TAU); ctx.fill();
    }
  }
}
function pathTrack(width, style) {
  ctx.strokeStyle = style; ctx.lineWidth = width; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.beginPath();
  line.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath(); ctx.stroke();
}
function drawTrack(t) {
  pathTrack(TRACK_W + 26, 'rgba(0,0,0,.35)');
  // red/white kerbs
  for (let i = 0; i < SAMPLES; i += 8) {
    ctx.strokeStyle = (i / 8) % 2 ? '#e63946' : '#f8f4e8'; ctx.lineWidth = TRACK_W + 14;
    ctx.beginPath();
    for (let j = 0; j <= 8; j++) { const p = line[(i + j) % SAMPLES]; j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y); }
    ctx.stroke();
  }
  pathTrack(TRACK_W, '#3b4252');
  pathTrack(TRACK_W - 10, '#454e63');
  // centre dashes
  ctx.strokeStyle = 'rgba(255,240,200,.55)'; ctx.lineWidth = 4; ctx.setLineDash([16, 22]);
  ctx.beginPath(); line.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
  ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
  // start/finish chequer band + banner poles
  const s = at(START), nx = -Math.sin(s.ang), ny = Math.cos(s.ang);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) {
    ctx.fillStyle = (r + c) % 2 ? '#14161c' : '#f8f4e8';
    const off = -TRACK_W / 2 + (c + 0.5) * TRACK_W / 8, along = (r - 1) * 11;
    ctx.save();
    ctx.translate(s.x + nx * off + Math.cos(s.ang) * along, s.y + ny * off + Math.sin(s.ang) * along);
    ctx.rotate(s.ang); ctx.fillRect(-5.5, -TRACK_W / 16, 11, TRACK_W / 8); ctx.restore();
  }
  for (const side of [-1, 1]) {
    const px = s.x + nx * side * (TRACK_W / 2 + 16), py = s.y + ny * side * (TRACK_W / 2 + 16);
    ctx.fillStyle = '#6b4226'; ctx.fillRect(px - 4, py - 34, 8, 44);
    ctx.fillStyle = '#ffb703'; ctx.beginPath(); ctx.ellipse(px, py - 42, 9, 12, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e63946'; ctx.fillRect(px - 9, py - 46, 18, 4);
  }
  // grid slots
  ctx.strokeStyle = 'rgba(255,255,255,.5)'; ctx.lineWidth = 2.5;
  for (let slot = 0; slot < 6; slot++) {
    const back = 26 + Math.floor(slot / 2) * 17, lane = slot % 2 ? 24 : -24;
    const gpos = at(START - back, lane);
    ctx.save(); ctx.translate(gpos.x, gpos.y); ctx.rotate(gpos.ang);
    ctx.strokeRect(-17, -13, 34, 26); ctx.restore();
  }
}
function drawBoxes(t) {
  for (const b of boxes) {
    if (b.taken > 0) continue;
    const bob = Math.sin(t * 3 + b.bob) * 3;
    ctx.save(); ctx.translate(b.x, b.y + bob); ctx.rotate(Math.sin(t * 2 + b.bob) * 0.18);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 30);
    glow.addColorStop(0, 'rgba(255,209,102,.85)'); glow.addColorStop(1, 'rgba(255,209,102,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 30, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff3d6'; ctx.strokeStyle = '#f4b942'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-15, -15, 30, 30, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e63946'; ctx.font = 'bold 21px Trebuchet MS'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1);
    ctx.restore();
  }
}
function drawKart(k, t) {
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(3, 6, 22, 15, k.ang, 0, TAU); ctx.fill();
  if (k.shield > 0) {
    ctx.strokeStyle = 'rgba(255,183,3,.9)'; ctx.lineWidth = 3;
    ctx.fillStyle = 'rgba(255,183,3,.14)';
    ctx.beginPath(); ctx.arc(0, 0, 30 + Math.sin(t * 6) * 2.5, 0, TAU); ctx.fill(); ctx.stroke();
  }
  ctx.rotate(k.ang);
  // wheels
  ctx.fillStyle = '#191c22';
  for (const [wx, wy] of [[13, -14], [13, 14], [-13, -14], [-13, 14]]) {
    ctx.beginPath(); ctx.roundRect(wx - 7, wy - 4.5, 14, 9, 3); ctx.fill();
    ctx.fillStyle = '#cfd6e4'; ctx.beginPath(); ctx.arc(wx, wy, 2.6, 0, TAU); ctx.fill(); ctx.fillStyle = '#191c22';
  }
  // body
  const bg = ctx.createLinearGradient(-20, 0, 22, 0);
  bg.addColorStop(0, k.dark); bg.addColorStop(0.55, k.color); bg.addColorStop(1, k.color);
  ctx.fillStyle = bg; ctx.beginPath();
  ctx.moveTo(23, 0); ctx.quadraticCurveTo(20, -13, 6, -14); ctx.lineTo(-16, -13);
  ctx.quadraticCurveTo(-22, 0, -16, 13); ctx.lineTo(6, 14); ctx.quadraticCurveTo(20, 13, 23, 0);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.fillRect(2, -3, 19, 6); // nose stripe
  ctx.fillStyle = k.dark; ctx.fillRect(-21, -15, 7, 30); // rear wing
  ctx.fillStyle = '#fff'; ctx.fillRect(-21, -15, 7, 5); ctx.fillRect(-21, 10, 7, 5);
  // seat + driver
  ctx.fillStyle = '#23262e'; ctx.beginPath(); ctx.ellipse(-6, 0, 10, 9.5, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = k.color; ctx.beginPath(); ctx.ellipse(-5, 0, 7.5, 7, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = k.skin; ctx.beginPath(); ctx.arc(-3, 0, 6.4, 0, TAU); ctx.fill();
  ctx.fillStyle = k.dark; ctx.beginPath(); ctx.arc(-4.5, 0, 6.4, Math.PI * 0.55, Math.PI * 1.45); ctx.fill(); // helmet back
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(-1.5, -2.4, 1.5, 0, TAU); ctx.arc(-1.5, 2.4, 1.5, 0, TAU); ctx.fill();
  ctx.fillStyle = '#14161c'; ctx.beginPath(); ctx.arc(-0.8, -2.4, 0.8, 0, TAU); ctx.arc(-0.8, 2.4, 0.8, 0, TAU); ctx.fill();
  // steering wheel + arms
  ctx.strokeStyle = '#14161c'; ctx.lineWidth = 2.6;
  ctx.beginPath(); ctx.arc(6, 0, 5, 0, TAU); ctx.stroke();
  if (k.boost > 0) {
    const fl = 16 + Math.sin(t * 40 + k.wob) * 7;
    const fg = ctx.createLinearGradient(-20, 0, -20 - fl - 14, 0);
    fg.addColorStop(0, '#fff3b0'); fg.addColorStop(0.4, '#ff7b00'); fg.addColorStop(1, 'rgba(230,57,70,0)');
    ctx.fillStyle = fg; ctx.beginPath();
    ctx.moveTo(-20, -6); ctx.lineTo(-20 - fl - 16, 0); ctx.lineTo(-20, 6); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // name tag
  ctx.font = 'bold 13px Trebuchet MS'; ctx.textAlign = 'center';
  const label = k.name + (k === karts[0] ? ' ▼' : '');
  const wdt = ctx.measureText(label).width + 14;
  ctx.fillStyle = k === karts[0] ? 'rgba(230,57,70,.92)' : 'rgba(10,25,35,.72)';
  ctx.beginPath(); ctx.roundRect(k.x - wdt / 2, k.y - 44, wdt, 19, 9); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(label, k.x, k.y - 34);
}

// ---------- HUD ----------
function panel(x, y, w, h, r = 14) {
  ctx.fillStyle = 'rgba(8,28,40,.82)'; ctx.strokeStyle = 'rgba(244,185,66,.85)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); ctx.stroke();
}
const fmtTime = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0') + '.' + Math.floor((s % 1) * 10);
function drawHUD(t) {
  const me = karts[0], pos = positionOf(me);
  // position tower
  panel(16, 16, 158, 40 + 6 * 27);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 15px Trebuchet MS';
  ctx.fillText('🏮 LANTERN CUP', 30, 38);
  ranking().forEach((k, i) => {
    const y = 70 + i * 27;
    if (k === me) { ctx.fillStyle = 'rgba(230,57,70,.35)'; ctx.beginPath(); ctx.roundRect(24, y - 12, 142, 24, 7); ctx.fill(); }
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(40, y, 8, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 14px Trebuchet MS';
    ctx.fillText((i + 1) + '. ' + k.name, 54, y);
    ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.font = '12px Trebuchet MS'; ctx.textAlign = 'right';
    ctx.fillText(k.finished ? '🏁' : 'L' + Math.min(k.lap, LAPS), 162, y); ctx.textAlign = 'left';
  });
  // lap + position + clock
  panel(W / 2 - 215, 14, 430, 64);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff'; ctx.font = 'bold 30px Trebuchet MS';
  ctx.fillText('LAP ' + Math.min(me.lap, LAPS) + ' / ' + LAPS, W / 2 - 118, 47);
  ctx.fillStyle = pos === 1 ? '#ffd166' : '#fff';
  ctx.fillText(pos + ordinal(pos) + ' / 6', W / 2 + 38, 47);
  ctx.fillStyle = 'rgba(255,255,255,.8)'; ctx.font = 'bold 19px Trebuchet MS';
  ctx.fillText('⏱ ' + fmtTime(raceT), W / 2 + 148, 47);
  // progress bar through the race
  ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.roundRect(W / 2 - 215, 84, 430, 9, 5); ctx.fill();
  for (const k of karts) {
    const f = clamp(k.prog / (LAPS * SAMPLES), 0, 1);
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(W / 2 - 215 + f * 430, 88.5, k === me ? 7 : 5, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#0b1e2a'; ctx.lineWidth = 1.5; ctx.stroke();
  }
  ctx.fillStyle = '#fff'; ctx.font = '13px Trebuchet MS'; ctx.fillText('🏁', W / 2 + 228, 89);
  // item slot + speed
  panel(W - 176, H - 104, 160, 88);
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 13px Trebuchet MS'; ctx.fillText('ITEM  [Space]', W - 96, H - 88);
  ctx.font = '34px Trebuchet MS';
  ctx.fillText(me.item ? { chili: '🌶️', bubbles: '🫧', shield: '🏮' }[me.item] : '—', W - 96, H - 56);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Trebuchet MS';
  ctx.fillText(me.item ? itemName(me.item).slice(2) : 'grab a ? box', W - 96, H - 28);
  panel(16, H - 76, 150, 60);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 27px Trebuchet MS';
  ctx.fillText(Math.round(Math.abs(me.speed) * 0.62) + '', 66, H - 45);
  ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.font = 'bold 13px Trebuchet MS';
  ctx.fillText('km/h', 118, H - 45);
  if (me.boost > 0) { ctx.fillStyle = '#ff7b00'; ctx.font = 'bold 15px Trebuchet MS'; ctx.fillText('🔥 BOOST!', 91, H - 86); }
  if (msgT > 0 && msg) {
    ctx.font = 'bold 27px Trebuchet MS';
    const wdt = ctx.measureText(msg).width + 44;
    panel(W / 2 - wdt / 2, H - 92, wdt, 48, 24);
    ctx.fillStyle = '#ffe9b8'; ctx.fillText(msg, W / 2, H - 67);
  }
  if (paused) bigText('⏸ PAUSED', 'press P to keep racing');
}
function bigText(main, sub) {
  ctx.fillStyle = 'rgba(5,18,28,.45)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 74px Trebuchet MS';
  ctx.lineWidth = 10; ctx.strokeStyle = 'rgba(10,25,35,.9)';
  ctx.strokeText(main, W / 2, H / 2 - 30);
  ctx.fillStyle = '#ffd166'; ctx.fillText(main, W / 2, H / 2 - 30);
  if (sub) { ctx.font = 'bold 24px Trebuchet MS'; ctx.fillStyle = '#fff8e7'; ctx.fillText(sub, W / 2, H / 2 + 34); }
}
function drawTitle(t) {
  ctx.fillStyle = 'rgba(5,18,28,.38)'; ctx.fillRect(0, 0, W, H);
  panel(W / 2 - 360, 118, 720, 300, 22);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '52px Trebuchet MS'; ctx.fillText('🏮', W / 2 - 300, 182); ctx.fillText('🏮', W / 2 + 300, 182);
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 62px Trebuchet MS';
  ctx.fillText('LANTERN KART CUP', W / 2, 186);
  ctx.fillStyle = '#fff8e7'; ctx.font = 'bold 23px Trebuchet MS';
  ctx.fillText('Six karts. Three laps around the night market. Cross the finish first!', W / 2, 238);
  ctx.font = '20px Trebuchet MS'; ctx.fillStyle = 'rgba(255,248,231,.92)';
  ctx.fillText('🌶 Chili Boost   ·   🫧 Soap Bubbles   ·   🏮 Lantern Shield', W / 2, 282);
  ctx.fillText('Drive through the glowing ? boxes to pick up an item.', W / 2, 314);
  const pulse = 1 + Math.sin(t * 4) * 0.035;
  ctx.save(); ctx.translate(W / 2, 372); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.roundRect(-170, -27, 340, 54, 27); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 27px Trebuchet MS';
  ctx.fillText('▶  START RACE', 0, 1); ctx.restore();
}
function drawDone(t) {
  const pos = finishOrder.indexOf(karts[0]) + 1;
  panel(W / 2 - 270, 150, 540, 360, 22);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '54px Trebuchet MS'; ctx.fillText(pos === 1 ? '🏆' : '🏁', W / 2, 205);
  ctx.fillStyle = '#ffd166'; ctx.font = 'bold 44px Trebuchet MS';
  ctx.fillText(pos === 1 ? 'YOU WIN THE CUP!' : 'FINISHED ' + pos + ordinal(pos).toUpperCase(), W / 2, 262);
  ctx.fillStyle = '#fff8e7'; ctx.font = 'bold 20px Trebuchet MS';
  ctx.fillText('Your time  ⏱ ' + fmtTime(karts[0].finishT), W / 2, 302);
  const order = [...finishOrder, ...ranking().filter((k) => !k.finished)];
  order.forEach((k, i) => {
    const y = 344 + i * 30;
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(W / 2 - 150, y, 9, 0, TAU); ctx.fill();
    ctx.fillStyle = k === karts[0] ? '#ffd166' : '#fff'; ctx.font = 'bold 19px Trebuchet MS'; ctx.textAlign = 'left';
    ctx.fillText((i + 1) + '.  ' + k.name + (k.finished && i > 0 ? '   +' + (k.finishT - finishOrder[0].finishT).toFixed(1) + 's' : ''), W / 2 - 128, y);
    ctx.textAlign = 'center';
  });
  const pulse = 1 + Math.sin(t * 4) * 0.035;
  ctx.save(); ctx.translate(W / 2, 478); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e63946'; ctx.beginPath(); ctx.roundRect(-150, -24, 300, 48, 24); ctx.fill();
  ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 24px Trebuchet MS'; ctx.fillText('↻  RACE AGAIN', 0, 1); ctx.restore();
}
function draw(t) {
  drawGround(t);
  drawTrack(t);
  drawBoxes(t);
  for (const s of sparks) {
    ctx.globalAlpha = clamp(s.life * 2.2, 0, 1); ctx.fillStyle = s.c;
    ctx.beginPath(); ctx.arc(s.x, s.y, 4.5, 0, TAU); ctx.fill(); ctx.globalAlpha = 1;
  }
  for (const bb of bubbles) {
    ctx.strokeStyle = 'rgba(180,230,255,.95)'; ctx.lineWidth = 2;
    ctx.fillStyle = 'rgba(160,215,255,.28)';
    ctx.beginPath(); ctx.arc(bb.x, bb.y, bb.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath(); ctx.arc(bb.x - bb.r * 0.35, bb.y - bb.r * 0.35, bb.r * 0.22, 0, TAU); ctx.fill();
  }
  [...karts].sort((a, b) => a.y - b.y).forEach((k) => drawKart(k, t));
  for (const c of confetti) {
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.fillStyle = c.c;
    ctx.fillRect(-c.s / 2, -c.s / 4, c.s, c.s / 2); ctx.restore();
  }
  if (state !== 'title') drawHUD(t);
  if (state === 'title') drawTitle(t);
  if (state === 'count') bigText(countT > 0.6 ? String(Math.ceil(countT - 0.6)) : 'READY…', 'on the grid — WASD / arrows to drive');
  if (state === 'done') drawDone(t);
}

// ---------- staged scenes for the entry screenshots (?shot=…) ----------
function place(k, prog, lane, speed = 210) {
  const s = at(START + prog, lane);
  k.x = s.x; k.y = s.y; k.ang = s.ang; k.speed = speed;
  k.idx = ((START + Math.round(prog)) % SAMPLES + SAMPLES) % SAMPLES;
  k.prog = prog; k.lap = clamp(Math.floor(prog / SAMPLES) + 1, 1, LAPS);
}
function stageShot(name) {
  shotMode = true; resetRace();
  if (name === 'grid') { state = 'count'; countT = 2.6; raceT = 0; }
  if (name === 'race') {
    state = 'race'; raceT = 74.4;
    place(karts[0], SAMPLES + 235, -14); karts[0].boost = 1.2; karts[0].item = 'bubbles';
    place(karts[1], SAMPLES + 262, 16); place(karts[2], SAMPLES + 205, 22);
    place(karts[3], SAMPLES + 176, -24); place(karts[4], SAMPLES + 140, 8);
    place(karts[5], SAMPLES + 108, -8); flash('🔥 Chili boost! Chasing Sari…');
  }
  if (name === 'item') {
    state = 'race'; raceT = 41.8;
    place(karts[0], 388, 6); karts[0].item = 'chili';
    place(karts[1], 430, -18); karts[1].spin = 0.8;
    place(karts[2], 352, -22); karts[2].shield = 4;
    place(karts[3], 318, 18); place(karts[4], 282, -6); place(karts[5], 246, 24);
    for (let i = 0; i < 5; i++) {
      const bp = at(START + 404 + i * 7, -4 + i * 2);
      bubbles.push({ x: bp.x, y: bp.y, vx: 0, vy: 0, life: 9, owner: karts[0], r: 8 + i * 1.6 });
    }
    flash('🫧 Bubbles away! Got 🌶 Chili Boost');
  }
  if (name === 'finish') {
    state = 'race'; raceT = 128.6;
    place(karts[0], LAPS * SAMPLES - 4, -6, 265); karts[0].boost = 1; karts[0].lap = LAPS;
    place(karts[1], LAPS * SAMPLES - 46, 18); place(karts[2], LAPS * SAMPLES - 88, -20);
    place(karts[3], LAPS * SAMPLES - 150, 10); place(karts[4], LAPS * SAMPLES - 205, -14);
    place(karts[5], LAPS * SAMPLES - 260, 22);
    for (let i = 0; i < 130; i++)
      confetti.push({ x: rnd() * W, y: rnd() * H * 0.75, vx: 0, vy: 40, r: rnd() * TAU,
        c: ['#e63946', '#f4b942', '#2a9d8f', '#9b5de5', '#ef7aa0'][i % 5], s: 5 + rnd() * 6 });
    flash('🏁 FINAL LAP — crossing the finish FIRST!');
  }
}
const shot = new URLSearchParams(location.search).get('shot');
if (shot) stageShot(shot);

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05); last = now;
  if (!shotMode) update(dt);
  else { msgT = 9; for (const s of sparks) s.life = Math.max(s.life, 0.3); }
  draw(now / 1000);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
