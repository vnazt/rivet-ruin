// Rivet & Ruin — the builder: the player's design, and the tools that edit it.
// The design is a list of parts (beams, wheels, rockets, balloons, bombs,
// pins) with a running cost. The live world is built from it when a test
// starts, so a collapse never destroys the design — Stop restores it whole.
import { GRID, SNAP_RADIUS, MAX_BEAM, MIN_BEAM, TOOLBAR_H, VIEW_W, VIEW_H } from './config.js';
import { MATERIALS, PART_DEFS } from './materials.js';

// TOOL_LIST is the toolbar, left to right: build tools, then edit tools.
export const TOOL_LIST = [
  { id: 'beam', name: 'Wood beam', key: '1', mat: 'wood' },
  { id: 'steel', name: 'Steel beam', key: '2', mat: 'steel' },
  { id: 'rope', name: 'Rope', key: '3', mat: 'rope' },
  { id: 'wheel', name: 'Wheel', key: '4' },
  { id: 'motor', name: 'Motor wheel', key: '5' },
  { id: 'rocket', name: 'Rocket', key: '6' },
  { id: 'balloon', name: 'Balloon', key: '7' },
  { id: 'bomb', name: 'Bomb', key: '8' },
  { id: 'pin', name: 'Anchor pin', key: '9' },
  { id: 'erase', name: 'Eraser', key: '0' },
  { id: 'grab', name: 'Grab', key: 'G' },
];

export function toolById(id) {
  return TOOL_LIST.find((t) => t.id === id) ?? TOOL_LIST[0];
}

// toolbarLayout returns the screen rects of every toolbar button, so the
// renderer draws them and the input handler hit-tests the same numbers.
export function toolbarLayout() {
  const buttons = [];
  const w = 62;
  const gap = 6;
  let x = 10;
  for (const tool of TOOL_LIST) {
    buttons.push({ id: tool.id, kind: 'tool', x, y: VIEW_H - TOOLBAR_H + 6, w, h: TOOLBAR_H - 12 });
    x += w + gap;
  }
  const actions = [
    { id: 'play', label: '▶ TEST', w: 92 },
    { id: 'stop', label: '■ BUILD', w: 92 },
    { id: 'undo', label: '↩ UNDO', w: 78 },
    { id: 'clear', label: '✕ CLEAR', w: 78 },
  ];
  x = VIEW_W - 10;
  for (const a of [...actions].reverse()) {
    x -= a.w;
    buttons.push({ id: a.id, kind: 'action', label: a.label, x, y: VIEW_H - TOOLBAR_H + 6, w: a.w, h: TOOLBAR_H - 12 });
    x -= gap;
  }
  return buttons;
}

export function toolbarHit(sx, sy) {
  if (sy >= VIEW_H - TOOLBAR_H && sy <= VIEW_H) {
    for (const b of toolbarLayout()) {
      if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) return b;
    }
  }
  return null;
}

// snapPoint pulls a raw world point onto the nearest node (anchor, beam end,
// part centre) inside SNAP_RADIUS, and otherwise onto the build grid.
export function snapPoint(x, y, builder, level) {
  let best = null;
  let bestD = SNAP_RADIUS;
  const consider = (px, py) => {
    const d = Math.hypot(px - x, py - y);
    if (d < bestD) {
      bestD = d;
      best = { x: px, y: py };
    }
  };
  for (const [ax, ay] of level.anchors) consider(ax, ay);
  for (const part of builder.parts) {
    if (part.type === 'beam') {
      consider(part.ax, part.ay);
      consider(part.bx, part.by);
    } else {
      consider(part.x, part.y);
    }
  }
  if (best) return best;
  return { x: Math.round(x / GRID) * GRID, y: Math.round(y / GRID) * GRID };
}

export class Builder {
  constructor(level) {
    this.level = level;
    this.parts = [];
    this.cost = 0;
    this.undoStack = [];
    this.redoStack = [];
  }

  snapshot() {
    this.undoStack.push(JSON.stringify({ parts: this.parts, cost: this.cost }));
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack = [];
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(JSON.stringify({ parts: this.parts, cost: this.cost }));
    const prev = JSON.parse(this.undoStack.pop());
    this.parts = prev.parts;
    this.cost = prev.cost;
    return true;
  }

  clear() {
    if (!this.parts.length) return false;
    this.snapshot();
    this.parts = [];
    this.cost = 0;
    return true;
  }

  partCost(part) {
    if (part.type === 'beam') {
      const len = Math.hypot(part.bx - part.ax, part.by - part.ay);
      return len * MATERIALS[part.mat].costPerPx;
    }
    return PART_DEFS[part.type].cost;
  }

  canAfford(extra) {
    return this.cost + extra <= this.level.budget;
  }

  // addBeam places a beam between two world points. Returns { ok, reason }.
  addBeam(x1, y1, x2, y2, mat) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    if (len < MIN_BEAM) return { ok: false, reason: 'Too short — drag further' };
    if (len > MAX_BEAM) return { ok: false, reason: 'Too long — one beam spans 170 px at most' };
    const cost = len * MATERIALS[mat].costPerPx;
    if (!this.canAfford(cost)) return { ok: false, reason: 'Over budget' };
    this.snapshot();
    this.parts.push({ type: 'beam', ax: x1, ay: y1, bx: x2, by: y2, mat });
    this.cost += cost;
    return { ok: true };
  }

  // addPart places a one-click part (wheel, rocket, balloon, bomb, pin).
  addPart(type, x, y) {
    const def = PART_DEFS[type];
    if (!def) return { ok: false, reason: 'Unknown part' };
    if (!this.canAfford(def.cost)) return { ok: false, reason: 'Over budget' };
    this.snapshot();
    this.parts.push({ type, x, y });
    this.cost += def.cost;
    return { ok: true };
  }

  // eraseAt removes the nearest part within 18 px of the point.
  eraseAt(x, y) {
    let best = -1;
    let bestD = 18;
    this.parts.forEach((part, i) => {
      let d = Infinity;
      if (part.type === 'beam') {
        d = Math.min(
          Math.hypot(part.ax - x, part.ay - y),
          Math.hypot(part.bx - x, part.by - y),
          Math.hypot((part.ax + part.bx) / 2 - x, (part.ay + part.by) / 2 - y),
        );
      } else {
        d = Math.hypot(part.x - x, part.y - y);
      }
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best < 0) return false;
    this.snapshot();
    this.cost -= this.partCost(this.parts[best]);
    this.parts.splice(best, 1);
    return true;
  }

  // buildWorld instantiates the design into a fresh physics world. Terrain
  // and anchors are already in the world; this adds the player's parts.
  buildWorld(world) {
    const nodeAt = new Map();
    const key = (x, y) => `${Math.round(x)},${Math.round(y)}`;
    // node() reuses a particle that already sits at this point — an anchor
    // above all — so a beam snapped to an anchor is really attached to it.
    const node = (x, y) => {
      const k = key(x, y);
      if (!nodeAt.has(k)) {
        let found = null;
        for (const p of world.particles) {
          if (Math.abs(p.x - x) <= 3 && Math.abs(p.y - y) <= 3) {
            found = p;
            break;
          }
        }
        nodeAt.set(k, found ?? world.addParticle(x, y, { r: 4, mass: 1, kind: 'node' }));
      }
      return nodeAt.get(k);
    };
    // nearest finds the particle a part attaches to. Structural joints
    // (anchors, nodes, bodies) win over loose parts: a rocket placed on a
    // vehicle must push the vehicle, not a wheel sitting beside it.
    const nearest = (x, y, maxD) => {
      const groups = [
        ['anchor', 'node', 'body'],
        ['wheel', 'rocket', 'balloon', 'bomb'],
      ];
      for (const group of groups) {
        let best = null;
        let bestD = maxD;
        for (const p of world.particles) {
          if (!group.includes(p.kind)) continue;
          const d = Math.hypot(p.x - x, p.y - y);
          if (d < bestD) {
            bestD = d;
            best = p;
          }
        }
        if (best) return best;
      }
      return null;
    };

    for (const part of this.parts) {
      if (part.type === 'beam') {
        const a = node(part.ax, part.ay);
        const b = node(part.bx, part.by);
        if (a && b && a !== b) world.addBeam(a, b, part.mat);
      }
    }
    for (const part of this.parts) {
      if (part.type === 'wheel') {
        world.addWheel(part.x, part.y, PART_DEFS.wheel.radius, false);
      } else if (part.type === 'motor') {
        world.addWheel(part.x, part.y, PART_DEFS.motor.radius, true);
      } else if (part.type === 'rocket') {
        const host = nearest(part.x, part.y, 40) ?? node(part.x, part.y);
        const rocket = world.addRocket(part.x, part.y + 14, host);
        if (rocket && host !== rocket.p) world.addBeam(rocket.p, host, 'steel');
      } else if (part.type === 'balloon') {
        const host = nearest(part.x, part.y + 70, 60) ?? node(part.x, part.y + 70);
        world.addBalloon(part.x, part.y, host);
      } else if (part.type === 'bomb') {
        // A bomb is a satchel charge: it sticks to the nearest joint so it
        // blows where it was placed instead of rolling away.
        const bomb = world.addBomb(part.x, part.y);
        if (bomb) {
          const host = nearest(part.x, part.y, 45);
          if (host && host !== bomb.p) world.addBeam(bomb.p, host, 'steel');
        }
      } else if (part.type === 'pin') {
        const target = nearest(part.x, part.y, 24);
        if (target) {
          target.pinned = true;
          target.invMass = 0;
          target.kind = 'pin';
        }
      }
    }
  }
}

// ToolController turns pointer input into build actions. It owns the drag
// state (a beam being drawn, a part being placed) and the ghost preview the
// renderer draws. One controller per game; the game loop calls update() every
// frame while the build screen is up.
export class ToolController {
  constructor(builder, input, toWorld) {
    this.builder = builder;
    this.input = input;
    this.toWorld = toWorld; // (sx, sy) -> { x, y } world coords
    this.tool = 'beam';
    this.dragStart = null;
    this.dragCurrent = null;
    this.ghost = null;
    this.message = '';
    this.messageUntil = 0;
    this.grabbed = null; // particle held by the Grab tool during a test
  }

  setTool(id) {
    this.tool = id;
    this.dragStart = null;
    this.dragCurrent = null;
    this.ghost = null;
  }

  flash(message) {
    this.message = message;
    this.messageUntil = performance.now() + 1800;
  }

  // update runs once per frame. In build mode it places parts; in sim mode
  // only the Grab tool does anything (it drags live particles by a spring).
  update(mode, world, now) {
    const input = this.input;
    const m = input.mouse;
    if (mode === 'sim') {
      this.updateGrab(world, m);
      return;
    }
    if (this.message && now > this.messageUntil) this.message = '';
    if (m.justDown) {
      const w = this.toWorld(m.x, m.y);
      if (this.tool === 'beam' || this.tool === 'steel' || this.tool === 'rope') {
        this.dragStart = snapPoint(w.x, w.y, this.builder, this.builder.level);
        this.dragCurrent = this.dragStart;
      } else if (this.tool === 'erase') {
        if (this.builder.eraseAt(w.x, w.y)) this.flash('Part removed');
      } else if (this.tool === 'grab') {
        this.grabbed = null;
      } else {
        const snapped = snapPoint(w.x, w.y, this.builder, this.builder.level);
        const res = this.builder.addPart(this.tool, snapped.x, snapped.y);
        if (!res.ok) this.flash(res.reason);
        else this.flash(`${toolById(this.tool).name} placed`);
      }
    }
    if (m.down && this.dragStart) {
      const w = this.toWorld(m.x, m.y);
      this.dragCurrent = snapPoint(w.x, w.y, this.builder, this.builder.level);
      const mat = this.tool === 'rope' ? 'rope' : this.tool === 'steel' ? 'steel' : 'wood';
      const len = Math.hypot(this.dragCurrent.x - this.dragStart.x, this.dragCurrent.y - this.dragStart.y);
      const cost = len * MATERIALS[mat].costPerPx;
      this.ghost = {
        x1: this.dragStart.x,
        y1: this.dragStart.y,
        x2: this.dragCurrent.x,
        y2: this.dragCurrent.y,
        mat,
        len,
        cost,
        valid: len >= MIN_BEAM && len <= MAX_BEAM && this.builder.canAfford(cost),
      };
    }
    if (m.justUp && this.dragStart) {
      const mat = this.tool === 'rope' ? 'rope' : this.tool === 'steel' ? 'steel' : 'wood';
      const res = this.builder.addBeam(this.dragStart.x, this.dragStart.y, this.dragCurrent.x, this.dragCurrent.y, mat);
      if (!res.ok) this.flash(res.reason);
      this.dragStart = null;
      this.dragCurrent = null;
      this.ghost = null;
    }
    if (!m.down) {
      this.dragStart = null;
      this.dragCurrent = null;
      if (this.tool !== 'beam' && this.tool !== 'steel' && this.tool !== 'rope') this.ghost = null;
    }
  }

  // updateGrab drags a live particle toward the pointer with a spring, so the
  // player can swing the wrecking ball or nudge a stuck vehicle mid-test.
  updateGrab(world, m) {
    if (this.tool !== 'grab' || !world) return;
    if (m.justDown) {
      const w = this.toWorld(m.x, m.y);
      let best = null;
      let bestD = 30;
      for (const p of world.particles) {
        if (p.pinned) continue;
        const d = Math.hypot(p.x - w.x, p.y - w.y);
        if (d < bestD) {
          bestD = d;
          best = p;
        }
      }
      this.grabbed = best;
    }
    if (!m.down) this.grabbed = null;
    if (this.grabbed) {
      const w = this.toWorld(m.x, m.y);
      const p = this.grabbed;
      p.x += (w.x - p.x) * 0.25;
      p.y += (w.y - p.y) * 0.25;
    }
  }
}
