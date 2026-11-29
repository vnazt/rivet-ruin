// Rivet & Ruin — everything the eye sees, drawn on one canvas.
// Parallax dusk sky and mountains, textured materials (wood grain, riveted
// steel, wavy rope), beams that glow yellow then red as they strain, debris
// and smoke, screen shake, slow-mo, the HUD, the toolbar, and the title,
// mission-select, pause, win and lose screens. System fonts only; no images,
// no network. Cosmetic randomness comes from a hash, never Math.random, so a
// staged shot renders the same frame every time.
import { VIEW_W, VIEW_H, TOOLBAR_H, PALETTE } from './config.js';
import { TOOL_LIST, toolbarLayout } from './tools.js';
import { MATERIALS, PART_DEFS } from './materials.js';

// hash(n) is a deterministic stand-in for random in all cosmetic drawing.
export function hash(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerpColor(c1, c2, t) {
  const a = parseInt(c1.slice(1), 16);
  const b = parseInt(c2.slice(1), 16);
  const r = Math.round(((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t);
  const g = Math.round(((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t);
  const bl = Math.round((a & 255) + ((b & 255) - (a & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// selectLayout returns the four mission-card rects on the select screen.
export function selectLayout() {
  const cards = [];
  const w = 290;
  const h = 250;
  const gap = 16;
  const total = w * 4 + gap * 3;
  let x = (VIEW_W - total) / 2;
  for (let i = 0; i < 4; i++) {
    cards.push({ x, y: 150, w, h });
    x += w + gap;
  }
  return cards;
}

// winLayout returns the two button rects on the win/lose overlay.
export function winLayout() {
  return [
    { id: 'replay', x: VIEW_W / 2 - 220, y: 320, w: 200, h: 46 },
    { id: 'missions', x: VIEW_W / 2 + 20, y: 320, w: 200, h: 46 },
  ];
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let dpr = 1;
  let scale = 1;
  let ox = 0;
  let oy = 0;

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || VIEW_W;
    const h = canvas.clientHeight || VIEW_H;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    // Letterbox: fit the 1280x480 logical view inside the window, centred.
    scale = Math.min(canvas.width / VIEW_W, canvas.height / VIEW_H);
    ox = (canvas.width - VIEW_W * scale) / 2;
    oy = (canvas.height - VIEW_H * scale) / 2;
  }

  // transform reports the current mapping, so input code can turn a pointer
  // position into logical screen pixels (and from there into world pixels).
  function transform() {
    return { scale, ox, oy, dpr };
  }

  function drawSky(view) {
    const camY = view.camera.y;
    const high = clamp(camY / 700, 0, 1);
    const g = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    g.addColorStop(0, lerpColor(PALETTE.skyTop, '#101a3a', high * 0.7));
    g.addColorStop(0.55, lerpColor(PALETTE.skyMid, '#3a3a6e', high * 0.5));
    g.addColorStop(1, PALETTE.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    // Sun, low and warm.
    ctx.fillStyle = PALETTE.sun;
    ctx.beginPath();
    ctx.arc(VIEW_W - 180, 92 - camY * 0.05, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,217,160,0.25)';
    ctx.beginPath();
    ctx.arc(VIEW_W - 180, 92 - camY * 0.05, 52, 0, Math.PI * 2);
    ctx.fill();
    // Clouds: slow, seeded blobs that drift with the camera.
    ctx.fillStyle = 'rgba(232,226,212,0.16)';
    for (let i = 0; i < 7; i++) {
      const cx = ((hash(i * 3 + 1) * 1600 - view.camera.x * 0.15) % 1500 + 1500) % 1500 - 100;
      const cy = 40 + hash(i * 7 + 2) * 130 - camY * 0.08;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 70 + hash(i) * 50, 14 + hash(i + 9) * 8, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    drawRidge(view, 0.25, PALETTE.mountainFar, 150, 60);
    drawRidge(view, 0.5, PALETTE.mountainNear, 110, 40);
  }

  function drawRidge(view, par, color, base, amp) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(-10, VIEW_H);
    for (let sx = -10; sx <= VIEW_W + 10; sx += 40) {
      const wx = sx + view.camera.x * par;
      const y = base + Math.sin(wx * 0.008) * amp * 0.5 + hash(Math.floor(wx / 90)) * amp;
      ctx.lineTo(sx, y + 90);
    }
    ctx.lineTo(VIEW_W + 10, VIEW_H);
    ctx.closePath();
    ctx.fill();
  }

  function drawTerrain(view) {
    const world = view.world;
    for (const t of world.terrain) {
      const top = t.y1 === t.y2;
      ctx.beginPath();
      ctx.moveTo(t.x1, t.y1);
      ctx.lineTo(t.x2, t.y2);
      ctx.lineTo(t.x2, VIEW_H + view.camera.y + 40);
      ctx.lineTo(t.x1, VIEW_H + view.camera.y + 40);
      ctx.closePath();
      ctx.fillStyle = PALETTE.ground;
      ctx.fill();
      // Rock speckles, seeded by segment so they never move.
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      const seed = Math.round(t.x1 * 0.7 + t.y1);
      for (let i = 0; i < 14; i++) {
        const u = hash(seed + i);
        const x = t.x1 + (t.x2 - t.x1) * u;
        const y = t.y1 + (t.y2 - t.y1) * u + 8 + hash(seed + i + 50) * 30;
        ctx.fillRect(x, y, 3 + hash(i + seed) * 4, 2 + hash(i + seed + 3) * 3);
      }
      if (top) {
        ctx.strokeStyle = PALETTE.grass;
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(t.x1, t.y1);
        ctx.lineTo(t.x2, t.y2);
        ctx.stroke();
      }
      ctx.strokeStyle = PALETTE.groundDark;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(t.x1, t.y1);
      ctx.lineTo(t.x2, t.y2);
      ctx.stroke();
    }
    // The gorge water: dark, still, and fatal to carts.
    if (view.level.id === 'gorge') {
      ctx.fillStyle = '#20344a';
      ctx.fillRect(430, 402, 420, 42);
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      for (let i = 0; i < 10; i++) {
        const x = 440 + hash(i * 5) * 400;
        ctx.fillRect(x, 408 + hash(i * 11) * 8, 26, 2);
      }
    }
  }

  function drawAnchors(view) {
    for (const a of view.world.anchors) {
      ctx.fillStyle = '#3a3f4a';
      ctx.beginPath();
      ctx.arc(a.x, a.y, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.hub;
      ctx.beginPath();
      ctx.arc(a.x, a.y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#20242c';
      for (let i = 0; i < 4; i++) {
        const ang = (i * Math.PI) / 2 + Math.PI / 4;
        ctx.beginPath();
        ctx.arc(a.x + Math.cos(ang) * 8, a.y + Math.sin(ang) * 8, 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawFlag(view) {
    const flag = view.level.flag;
    if (!flag) return;
    const t = view.time;
    ctx.strokeStyle = '#e8e2d4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(flag.x, flag.y + 44);
    ctx.lineTo(flag.x, flag.y - 34);
    ctx.stroke();
    // The ring shows the win zone; the flag waves with time.
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = 'rgba(224,90,78,0.7)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(flag.x, flag.y, flag.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = PALETTE.flag;
    ctx.beginPath();
    ctx.moveTo(flag.x, flag.y - 34);
    const wave = Math.sin(t * 3) * 4;
    ctx.quadraticCurveTo(flag.x + 18, flag.y - 30 + wave, flag.x + 34, flag.y - 26 + wave);
    ctx.quadraticCurveTo(flag.x + 18, flag.y - 20 + wave, flag.x, flag.y - 14);
    ctx.closePath();
    ctx.fill();
  }

  function strainColor(beam) {
    // Heat is the worse of the live strain and the accumulated fatigue, so
    // a beam that has been sagging too long glows amber, then red, before
    // it lets go — the warning is the damage itself, not decoration. The
    // halo is drawn wide on purpose: at screenshot scale a thin glow does
    // not read, and a beam about to snap must read at a glance.
    const ratio = clamp(Math.max(beam.strain / beam.mat.breakStrain, beam.damage ?? 0), 0, 1);
    if (ratio < 0.45) return null;
    if (ratio < 0.75) return `rgba(232,161,60,${0.45 + ratio * 0.4})`;
    return `rgba(224,90,78,${0.5 + ratio * 0.45})`;
  }

  // drawCracks marks a fatigued beam as damaged: dark zigzag splits across
  // the beam at deterministic spots, more of them as the damage grows. The
  // positions come from hash(beam.id), so a staged shot renders the same
  // cracks every time.
  function drawCracks(beam) {
    const d = beam.damage ?? 0;
    if (d < 0.3) return;
    const a = beam.a;
    const b = beam.b;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const n = d < 0.6 ? 2 : d < 0.85 ? 3 : 4;
    ctx.strokeStyle = 'rgba(20,16,12,0.95)';
    ctx.lineWidth = 3;
    for (let i = 0; i < n; i++) {
      const u = 0.2 + hash(beam.id * 7 + i * 13) * 0.6;
      const cx = a.x + dx * u;
      const cy = a.y + dy * u;
      const w = beam.mat.width / 2 + 5;
      const jog = (hash(beam.id * 3 + i * 29) - 0.5) * 8;
      ctx.beginPath();
      ctx.moveTo(cx - nx * w, cy - ny * w);
      ctx.lineTo(cx + jog * 0.4, cy + (hash(beam.id * 11 + i) - 0.5) * 6);
      ctx.lineTo(cx + nx * w, cy + ny * w);
      ctx.stroke();
    }
  }

  function drawBeam(beam) {
    if (beam.broken) return;
    const a = beam.a;
    const b = beam.b;
    const mat = beam.mat;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    // Strain glow first, so the beam reads as loaded before it snaps.
    // A fatigued beam glows from its damage even when its live strain is
    // low: the halo is wide so it reads at screenshot scale.
    const glow = strainColor(beam);
    if (glow) {
      ctx.strokeStyle = glow;
      ctx.lineWidth = mat.width + 14;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.strokeStyle = mat.dark;
    ctx.lineWidth = mat.width + 2;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    ctx.strokeStyle = mat.color;
    ctx.lineWidth = mat.width;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
    // A fatigued beam runs hot: tint it red in proportion to its damage,
    // so a bridge about to give way reads as red-hot at a glance, not
    // just as a halo around an unchanged beam.
    const dmg = beam.damage ?? 0;
    if (dmg > 0.3) {
      ctx.strokeStyle = `rgba(224,60,40,${(dmg - 0.3) * 0.9})`;
      ctx.lineWidth = mat.width;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    if (mat.id === 'wood') {
      // Wood grain: one darker line along the beam, offset to one side.
      ctx.strokeStyle = mat.dark;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.x + nx * 2, a.y + ny * 2);
      ctx.lineTo(b.x + nx * 2, b.y + ny * 2);
      ctx.stroke();
      ctx.strokeStyle = mat.light;
      ctx.beginPath();
      ctx.moveTo(a.x - nx * 1.5, a.y - ny * 1.5);
      ctx.lineTo(b.x - nx * 1.5, b.y - ny * 1.5);
      ctx.stroke();
    }
    if (mat.id === 'steel') {
      // Rivets every 16 px along the beam.
      ctx.fillStyle = mat.light;
      const n = Math.floor(len / 16);
      for (let i = 1; i <= n; i++) {
        const u = i / (n + 1);
        ctx.beginPath();
        ctx.arc(a.x + dx * u, a.y + dy * u, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Joint bolts at both ends.
    ctx.fillStyle = '#20242c';
    ctx.beginPath();
    ctx.arc(a.x, a.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2.6, 0, Math.PI * 2);
    ctx.fill();
    // Fatigue cracks, so a beam that is about to give way reads as damaged.
    drawCracks(beam);
  }

  function drawRope(rope) {
    if (rope.broken) return;
    const a = rope.a;
    const b = rope.b;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const slack = len < rope.rest * 0.97;
    ctx.strokeStyle = MATERIALS.rope.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (slack) {
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2 + (rope.rest - len) * 0.5 + 6;
      ctx.moveTo(a.x, a.y);
      ctx.quadraticCurveTo(mx, my, b.x, b.y);
    } else {
      // A taut rope is never perfectly straight: a faint wave along it.
      ctx.moveTo(a.x, a.y);
      const steps = Math.max(2, Math.floor(len / 12));
      for (let i = 1; i <= steps; i++) {
        const u = i / steps;
        const px = a.x + (b.x - a.x) * u;
        const py = a.y + (b.y - a.y) * u + Math.sin(u * 12) * 1.2;
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
  }

  function drawWheel(wheel, view) {
    const p = wheel.p;
    ctx.fillStyle = PALETTE.rubber;
    ctx.beginPath();
    ctx.arc(p.x, p.y, wheel.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#3a3f4a';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = wheel.motor ? PALETTE.uiAccent : PALETTE.hub;
    ctx.beginPath();
    ctx.arc(p.x, p.y, wheel.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e8e2d4';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 3; i++) {
      const ang = wheel.angle + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x + Math.cos(ang) * wheel.r * 0.85, p.y + Math.sin(ang) * wheel.r * 0.85);
      ctx.stroke();
    }
    void view;
  }

  function drawRocket(rocket, view) {
    const p = rocket.p;
    const burning = rocket.burning && rocket.fuel > 0;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.fillStyle = '#c94f43';
    roundRect(ctx, -6, -14, 12, 26, 4);
    ctx.fill();
    ctx.fillStyle = '#f2e3c6';
    ctx.beginPath();
    ctx.moveTo(-6, -14);
    ctx.lineTo(0, -24);
    ctx.lineTo(6, -14);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8a2f28';
    ctx.fillRect(-9, 6, 4, 8);
    ctx.fillRect(5, 6, 4, 8);
    if (burning) {
      const flick = 14 + hash(Math.floor(view.time * 30)) * 14;
      ctx.fillStyle = 'rgba(255,180,60,0.9)';
      ctx.beginPath();
      ctx.moveTo(-5, 12);
      ctx.lineTo(0, 12 + flick);
      ctx.lineTo(5, 12);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,240,180,0.9)';
      ctx.beginPath();
      ctx.moveTo(-3, 12);
      ctx.lineTo(0, 12 + flick * 0.6);
      ctx.lineTo(3, 12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  function drawBalloon(balloon) {
    const p = balloon.p;
    if (balloon.popped) return;
    ctx.strokeStyle = '#8a6f3d';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(p.x - 10, p.y + 22);
    ctx.lineTo(p.x - 6, p.y + 34);
    ctx.moveTo(p.x + 10, p.y + 22);
    ctx.lineTo(p.x + 6, p.y + 34);
    ctx.stroke();
    ctx.fillStyle = '#6b4a2f';
    ctx.fillRect(p.x - 7, p.y + 34, 14, 8);
    ctx.fillStyle = PALETTE.balloonRed;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 24, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = PALETTE.balloonCream;
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, 24, 28, 0, -0.5, 0.5);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(p.x - 8, p.y - 12, 6, 9, -0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawBomb(bomb, view) {
    const p = bomb.p;
    if (bomb.exploded) return;
    ctx.fillStyle = '#1c1e24';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.25)';
    ctx.beginPath();
    ctx.arc(p.x - 3, p.y - 3, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#c9a86a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - 9);
    ctx.quadraticCurveTo(p.x + 5, p.y - 14, p.x + 8, p.y - 11);
    ctx.stroke();
    if (bomb.fuse < 0.6) {
      const s = 2 + hash(Math.floor(view.time * 24)) * 3;
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.arc(p.x + 8, p.y - 11, s, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawCart(view) {
    const cart = view.world.cart;
    if (!cart) return;
    const bA = cart.body[0];
    const bB = cart.body[1];
    const cx = (bA.x + bB.x) / 2;
    const cy = (bA.y + bB.y) / 2;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#a9743f';
    ctx.fillRect(-26, -26, 52, 24);
    ctx.strokeStyle = '#7d5228';
    ctx.lineWidth = 2;
    ctx.strokeRect(-26, -26, 52, 24);
    ctx.beginPath();
    ctx.moveTo(-26, -26);
    ctx.lineTo(26, -2);
    ctx.moveTo(26, -26);
    ctx.lineTo(-26, -2);
    ctx.stroke();
    ctx.fillStyle = '#e8a13c';
    ctx.font = 'bold 11px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('R&R', 0, -8);
    ctx.restore();
  }

  function drawFx(view) {
    for (const f of view.world.fx) {
      const a = clamp(f.life / f.maxLife, 0, 1);
      if (f.kind === 'chip') {
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot);
        ctx.fillStyle = `rgba(169,116,63,${a})`;
        ctx.fillRect(-f.size / 2, -f.size / 4, f.size, f.size / 2);
        ctx.restore();
      } else if (f.kind === 'smoke') {
        ctx.fillStyle = `rgba(200,200,200,${a * 0.4})`;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (f.kind === 'spark') {
        ctx.strokeStyle = `rgba(255,200,80,${a})`;
        ctx.lineWidth = f.size * 0.5;
        ctx.beginPath();
        ctx.moveTo(f.x, f.y);
        ctx.lineTo(f.x - f.vx * 0.03, f.y - f.vy * 0.03);
        ctx.stroke();
      }
    }
  }

  function drawGrid(view) {
    ctx.strokeStyle = 'rgba(232,226,212,0.07)';
    ctx.lineWidth = 1;
    const startX = Math.floor(view.camera.x / 40) * 40;
    const startY = Math.floor(view.camera.y / 40) * 40;
    for (let x = startX; x < view.camera.x + VIEW_W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, view.camera.y);
      ctx.lineTo(x, view.camera.y + VIEW_H);
      ctx.stroke();
    }
    for (let y = startY; y < view.camera.y + VIEW_H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(view.camera.x, y);
      ctx.lineTo(view.camera.x + VIEW_W, y);
      ctx.stroke();
    }
  }

  function drawGhost(view) {
    const g = view.ghost;
    if (!g) return;
    ctx.setLineDash([6, 4]);
    ctx.strokeStyle = g.valid ? 'rgba(127,199,106,0.9)' : 'rgba(224,90,78,0.9)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(g.x1, g.y1);
    ctx.lineTo(g.x2, g.y2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = g.valid ? '#7fc76a' : '#e05a4e';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const label = `$${Math.round(g.cost)} · ${Math.round(g.len)} px`;
    ctx.fillText(label, (g.x1 + g.x2) / 2 + 8, (g.y1 + g.y2) / 2 - 8);
    ctx.fillStyle = '#e8e2d4';
    ctx.beginPath();
    ctx.arc(g.x1, g.y1, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawDesign(view) {
    // In build mode the design itself is the picture: beams and parts as
    // placed, plus the cart and flag that are already on the level.
    for (const part of view.builder.parts) {
      if (part.type === 'beam') {
        const mat = MATERIALS[part.mat];
        ctx.strokeStyle = mat.dark;
        ctx.lineWidth = mat.width + 2;
        ctx.beginPath();
        ctx.moveTo(part.ax, part.ay);
        ctx.lineTo(part.bx, part.by);
        ctx.stroke();
        ctx.strokeStyle = mat.color;
        ctx.lineWidth = mat.width;
        ctx.beginPath();
        ctx.moveTo(part.ax, part.ay);
        ctx.lineTo(part.bx, part.by);
        ctx.stroke();
      }
    }
    for (const part of view.builder.parts) {
      if (part.type === 'wheel' || part.type === 'motor') {
        const def = PART_DEFS[part.type];
        ctx.fillStyle = PALETTE.rubber;
        ctx.beginPath();
        ctx.arc(part.x, part.y, def.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = part.type === 'motor' ? PALETTE.uiAccent : PALETTE.hub;
        ctx.beginPath();
        ctx.arc(part.x, part.y, def.radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (part.type === 'rocket') {
        ctx.fillStyle = '#c94f43';
        roundRect(ctx, part.x - 6, part.y - 14, 12, 26, 4);
        ctx.fill();
        ctx.fillStyle = '#f2e3c6';
        ctx.beginPath();
        ctx.moveTo(part.x - 6, part.y - 14);
        ctx.lineTo(part.x, part.y - 24);
        ctx.lineTo(part.x + 6, part.y - 14);
        ctx.closePath();
        ctx.fill();
      } else if (part.type === 'balloon') {
        ctx.fillStyle = PALETTE.balloonRed;
        ctx.beginPath();
        ctx.ellipse(part.x, part.y, 24, 28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.balloonCream;
        ctx.beginPath();
        ctx.ellipse(part.x, part.y, 24, 28, 0, -0.5, 0.5);
        ctx.fill();
      } else if (part.type === 'bomb') {
        ctx.fillStyle = '#1c1e24';
        ctx.beginPath();
        ctx.arc(part.x, part.y, 9, 0, Math.PI * 2);
        ctx.fill();
      } else if (part.type === 'pin') {
        ctx.fillStyle = PALETTE.hub;
        ctx.beginPath();
        ctx.arc(part.x, part.y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  function drawToolIcon(tool, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = '#e8e2d4';
    ctx.fillStyle = '#e8e2d4';
    ctx.lineWidth = 2;
    if (tool.id === 'beam' || tool.id === 'steel') {
      ctx.strokeStyle = tool.id === 'steel' ? '#c3d0de' : '#d9a868';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(-12, 10);
      ctx.lineTo(12, -10);
      ctx.stroke();
      ctx.fillStyle = '#20242c';
      ctx.beginPath();
      ctx.arc(-12, 10, 3, 0, Math.PI * 2);
      ctx.arc(12, -10, 3, 0, Math.PI * 2);
      ctx.fill();
    } else if (tool.id === 'rope') {
      ctx.strokeStyle = '#c9a86a';
      ctx.beginPath();
      ctx.moveTo(-12, 8);
      ctx.quadraticCurveTo(0, -12, 12, 8);
      ctx.stroke();
    } else if (tool.id === 'wheel' || tool.id === 'motor') {
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = tool.id === 'motor' ? '#e8a13c' : '#d8b25a';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    } else if (tool.id === 'rocket') {
      ctx.fillStyle = '#c94f43';
      ctx.beginPath();
      ctx.moveTo(0, -13);
      ctx.lineTo(6, 6);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#ffd94d';
      ctx.beginPath();
      ctx.moveTo(-3, 6);
      ctx.lineTo(0, 13);
      ctx.lineTo(3, 6);
      ctx.closePath();
      ctx.fill();
    } else if (tool.id === 'balloon') {
      ctx.fillStyle = '#c94f43';
      ctx.beginPath();
      ctx.arc(0, -4, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e8e2d4';
      ctx.beginPath();
      ctx.moveTo(0, 5);
      ctx.lineTo(0, 13);
      ctx.stroke();
    } else if (tool.id === 'bomb') {
      ctx.beginPath();
      ctx.arc(0, 2, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#c9a86a';
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.quadraticCurveTo(5, -11, 8, -8);
      ctx.stroke();
    } else if (tool.id === 'pin') {
      ctx.fillStyle = '#d8b25a';
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#e8e2d4';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.stroke();
    } else if (tool.id === 'erase') {
      ctx.strokeStyle = '#e05a4e';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-9, -9);
      ctx.lineTo(9, 9);
      ctx.moveTo(9, -9);
      ctx.lineTo(-9, 9);
      ctx.stroke();
    } else if (tool.id === 'grab') {
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawToolbar(view) {
    ctx.fillStyle = PALETTE.ui;
    ctx.fillRect(0, VIEW_H - TOOLBAR_H, VIEW_W, TOOLBAR_H);
    ctx.fillStyle = PALETTE.uiLine;
    ctx.fillRect(0, VIEW_H - TOOLBAR_H, VIEW_W, 1);
    const buttons = toolbarLayout();
    for (const b of buttons) {
      if (b.kind === 'tool') {
        const tool = TOOL_LIST.find((t) => t.id === b.id);
        const selected = view.tool === b.id;
        ctx.fillStyle = selected ? '#3a4150' : PALETTE.uiPanel;
        roundRect(ctx, b.x, b.y, b.w, b.h, 6);
        ctx.fill();
        if (selected) {
          ctx.strokeStyle = PALETTE.uiAccent;
          ctx.lineWidth = 2;
          roundRect(ctx, b.x, b.y, b.w, b.h, 6);
          ctx.stroke();
        }
        drawToolIcon(tool, b.x + b.w / 2, b.y + 16);
        ctx.fillStyle = selected ? PALETTE.uiText : PALETTE.uiDim;
        ctx.font = '10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(tool.name, b.x + b.w / 2, b.y + b.h - 6);
      } else {
        const active = (b.id === 'play' && view.mode === 'build') || (b.id === 'stop' && view.mode === 'sim');
        ctx.fillStyle = active ? '#4a5a3a' : PALETTE.uiPanel;
        if (b.id === 'play' && view.mode === 'build') ctx.fillStyle = '#3d5a2e';
        if (b.id === 'stop' && view.mode === 'sim') ctx.fillStyle = '#5a3a2e';
        roundRect(ctx, b.x, b.y, b.w, b.h, 6);
        ctx.fill();
        ctx.strokeStyle = PALETTE.uiLine;
        ctx.lineWidth = 1;
        roundRect(ctx, b.x, b.y, b.w, b.h, 6);
        ctx.stroke();
        ctx.fillStyle = PALETTE.uiText;
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 4);
      }
    }
  }

  function drawHUD(view) {
    const level = view.level;
    // Mission banner, top left.
    ctx.fillStyle = 'rgba(28,32,39,0.88)';
    roundRect(ctx, 10, 10, 430, 56, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.uiAccent;
    ctx.fillRect(10, 10, 5, 56);
    ctx.fillStyle = PALETTE.uiText;
    ctx.font = 'bold 16px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(level.name, 26, 32);
    ctx.fillStyle = PALETTE.uiDim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(level.goal, 26, 52);
    // Progress bar under the banner.
    const prog = view.progress ?? 0;
    ctx.fillStyle = '#3a4150';
    ctx.fillRect(26, 60, 200, 5);
    ctx.fillStyle = PALETTE.uiAccent;
    ctx.fillRect(26, 60, 200 * clamp(prog, 0, 1), 5);
    // Budget and timer, top right.
    const budget = level.budget;
    const budgetText = Number.isFinite(budget)
      ? `BUDGET $${Math.round(view.builder.cost)} / $${budget}`
      : `BUDGET $${Math.round(view.builder.cost)} / ∞`;
    ctx.fillStyle = 'rgba(28,32,39,0.88)';
    roundRect(ctx, VIEW_W - 300, 10, 290, 56, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.uiText;
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(budgetText, VIEW_W - 20, 32);
    if (Number.isFinite(budget)) {
      ctx.fillStyle = '#3a4150';
      ctx.fillRect(VIEW_W - 280, 40, 260, 6);
      ctx.fillStyle = view.builder.cost > budget * 0.9 ? PALETTE.uiBad : PALETTE.uiGood;
      ctx.fillRect(VIEW_W - 280, 40, 260 * clamp(view.builder.cost / budget, 0, 1), 6);
    }
    ctx.fillStyle = PALETTE.uiDim;
    ctx.font = '12px system-ui, sans-serif';
    const mins = Math.floor(view.time / 60);
    const secs = Math.floor(view.time % 60);
    ctx.fillText(`${mins}:${String(secs).padStart(2, '0')}  ·  ${view.mode === 'sim' ? 'TESTING' : 'BUILDING'}`, VIEW_W - 20, 58);
    // Flash message, centre top.
    if (view.message) {
      ctx.fillStyle = 'rgba(28,32,39,0.92)';
      const w = ctx.measureText(view.message).width + 28;
      roundRect(ctx, VIEW_W / 2 - w / 2, 76, w, 26, 6);
      ctx.fill();
      ctx.fillStyle = PALETTE.uiText;
      ctx.font = '12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(view.message, VIEW_W / 2, 94);
    }
    // Score popup (demolition shot, win moments).
    if (view.popup) {
      ctx.save();
      ctx.globalAlpha = clamp(view.popup.alpha, 0, 1);
      ctx.translate(view.popup.x, view.popup.y);
      ctx.fillStyle = 'rgba(28,32,39,0.92)';
      roundRect(ctx, -110, -24, 220, 48, 8);
      ctx.fill();
      ctx.strokeStyle = PALETTE.uiAccent;
      ctx.lineWidth = 2;
      roundRect(ctx, -110, -24, 220, 48, 8);
      ctx.stroke();
      ctx.fillStyle = PALETTE.uiAccent;
      ctx.font = 'bold 20px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(view.popup.text, 0, 4);
      ctx.restore();
    }
  }

  function drawTitle(view) {
    ctx.fillStyle = 'rgba(16,18,26,0.45)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = PALETTE.uiText;
    ctx.font = 'bold 74px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('RIVET & RUIN', VIEW_W / 2, 168);
    ctx.fillStyle = PALETTE.uiAccent;
    ctx.font = 'italic 20px Georgia, serif';
    ctx.fillText('A physics sandbox of bridges, balloons and bad decisions', VIEW_W / 2, 204);
    const blink = Math.sin(view.time * 3) > -0.2;
    if (blink) {
      ctx.fillStyle = PALETTE.uiText;
      ctx.font = 'bold 16px system-ui, sans-serif';
      ctx.fillText('CLICK OR PRESS SPACE TO CHOOSE A MISSION', VIEW_W / 2, 268);
    }
    ctx.fillStyle = PALETTE.uiDim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText('Build · Test · Break · Rebuild — mouse and keyboard, no download', VIEW_W / 2, 440);
  }

  function drawSelect(view) {
    ctx.fillStyle = 'rgba(16,18,26,0.72)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = PALETTE.uiText;
    ctx.font = 'bold 40px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('CHOOSE A MISSION', VIEW_W / 2, 92);
    ctx.fillStyle = PALETTE.uiDim;
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText('Every mission is winnable — and breakable. Pick one and build.', VIEW_W / 2, 120);
    const cards = selectLayout();
    view.levels.forEach((level, i) => {
      const c = cards[i];
      const hover = view.hoverCard === i;
      ctx.fillStyle = hover ? '#2e3440' : PALETTE.uiPanel;
      roundRect(ctx, c.x, c.y, c.w, c.h, 10);
      ctx.fill();
      ctx.strokeStyle = hover ? PALETTE.uiAccent : PALETTE.uiLine;
      ctx.lineWidth = hover ? 2 : 1;
      roundRect(ctx, c.x, c.y, c.w, c.h, 10);
      ctx.stroke();
      ctx.fillStyle = PALETTE.uiAccent;
      ctx.font = 'bold 15px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillText(level.name, c.x + 16, c.y + 34);
      ctx.fillStyle = PALETTE.uiText;
      ctx.font = '13px system-ui, sans-serif';
      wrapText(level.tagline, c.x + 16, c.y + 60, c.w - 32, 17);
      ctx.fillStyle = PALETTE.uiDim;
      ctx.font = '12px system-ui, sans-serif';
      wrapText(level.goal, c.x + 16, c.y + 118, c.w - 32, 16);
      ctx.fillStyle = PALETTE.uiText;
      ctx.font = 'bold 12px system-ui, sans-serif';
      const budget = Number.isFinite(level.budget) ? `$${level.budget} budget` : 'No budget';
      ctx.fillText(budget, c.x + 16, c.y + c.h - 44);
      const stars = view.stars?.[level.id] ?? 0;
      ctx.fillStyle = stars ? PALETTE.uiAccent : PALETTE.uiDim;
      ctx.font = '16px Georgia, serif';
      ctx.fillText(stars ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : 'Not yet won', c.x + 16, c.y + c.h - 18);
    });
  }

  function wrapText(text, x, y, maxW, lh) {
    const words = text.split(' ');
    let line = '';
    let yy = y;
    for (const word of words) {
      const test = line ? line + ' ' + word : word;
      if (ctx.measureText(test).width > maxW && line) {
        ctx.fillText(line, x, yy);
        line = word;
        yy += lh;
      } else {
        line = test;
      }
    }
    if (line) ctx.fillText(line, x, yy);
  }

  function drawOverlay(view) {
    if (view.screen !== 'win' && view.screen !== 'lose' && view.screen !== 'paused') return;
    ctx.fillStyle = 'rgba(16,18,26,0.66)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = PALETTE.uiPanel;
    roundRect(ctx, VIEW_W / 2 - 260, 84, 520, 280, 12);
    ctx.fill();
    ctx.strokeStyle = PALETTE.uiAccent;
    ctx.lineWidth = 2;
    roundRect(ctx, VIEW_W / 2 - 260, 84, 520, 280, 12);
    ctx.stroke();
    ctx.textAlign = 'center';
    if (view.screen === 'paused') {
      ctx.fillStyle = PALETTE.uiText;
      ctx.font = 'bold 32px Georgia, serif';
      ctx.fillText('PAUSED', VIEW_W / 2, 150);
      ctx.fillStyle = PALETTE.uiDim;
      ctx.font = '14px system-ui, sans-serif';
      ctx.fillText('Press P or Space to keep building.', VIEW_W / 2, 190);
      return;
    }
    const won = view.screen === 'win';
    ctx.fillStyle = won ? PALETTE.uiGood : PALETTE.uiBad;
    ctx.font = 'bold 34px Georgia, serif';
    ctx.fillText(won ? 'MISSION COMPLETE' : 'MISSION FAILED', VIEW_W / 2, 140);
    if (won) {
      ctx.fillStyle = PALETTE.uiAccent;
      ctx.font = '34px Georgia, serif';
      ctx.fillText('★'.repeat(view.starsEarned || 1) + '☆'.repeat(3 - (view.starsEarned || 1)), VIEW_W / 2, 188);
    }
    ctx.fillStyle = PALETTE.uiText;
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText(view.endText ?? '', VIEW_W / 2, 224);
    ctx.fillStyle = PALETTE.uiDim;
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`Cost $${Math.round(view.builder.cost)}  ·  Time ${Math.round(view.time)}s  ·  Beams broken ${view.world.brokenCount}`, VIEW_W / 2, 252);
    for (const b of winLayout()) {
      ctx.fillStyle = '#3a4150';
      roundRect(ctx, b.x, b.y, b.w, b.h, 8);
      ctx.fill();
      ctx.strokeStyle = PALETTE.uiLine;
      roundRect(ctx, b.x, b.y, b.w, b.h, 8);
      ctx.stroke();
      ctx.fillStyle = PALETTE.uiText;
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.fillText(b.id === 'replay' ? '↻  REPLAY' : 'MISSIONS', b.x + b.w / 2, b.y + 29);
    }
  }

  // draw paints one frame. view carries everything: world, level, builder,
  // tool, mode, screen, camera, time, and the transient bits (shake, popup).
  function draw(view) {
    resize();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#14161c';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    drawSky(view);
    const shake = view.shake ?? 0;
    const shx = shake ? (hash(Math.floor(view.time * 60) * 3 + 1) - 0.5) * shake * 2 : 0;
    const shy = shake ? (hash(Math.floor(view.time * 60) * 7 + 2) - 0.5) * shake * 2 : 0;
    ctx.save();
    ctx.translate(-view.camera.x + shx, -view.camera.y + shy);
    drawTerrain(view);
    drawAnchors(view);
    drawFlag(view);
    if (view.mode === 'build' && view.screen === 'play') {
      drawGrid(view);
      // The level's own actors (cart, tower, wrecking ball) stand in the
      // world while the player builds around them.
      for (const beam of view.world.beams) drawBeam(beam);
      for (const rope of view.world.ropes) drawRope(rope);
      for (const wheel of view.world.wheels) drawWheel(wheel, view);
      drawCart(view);
      drawDesign(view);
      drawGhost(view);
    } else {
      const world = view.world;
      for (const beam of world.beams) drawBeam(beam);
      for (const rope of world.ropes) drawRope(rope);
      for (const wheel of world.wheels) drawWheel(wheel, view);
      for (const rocket of world.rockets) drawRocket(rocket, view);
      for (const balloon of world.balloons) drawBalloon(balloon);
      for (const bomb of world.bombs) drawBomb(bomb, view);
      drawCart(view);
      drawFx(view);
    }
    ctx.restore();
    if (view.screen === 'title') {
      drawTitle(view);
    } else if (view.screen === 'select') {
      drawSelect(view);
    } else {
      drawHUD(view);
      drawToolbar(view);
      drawOverlay(view);
    }
  }

  return { draw, resize, transform };
}
