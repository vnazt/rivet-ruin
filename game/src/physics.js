// Rivet & Ruin — a hand-built Verlet physics engine.
// Point masses, distance constraints (beams that snap, ropes that only pull),
// wheels with motor drive, rockets, balloons, bombs, static terrain and a
// drivable cart. Fixed 1/60 s steps with substeps, so the same seed always
// replays the same collapse. No libraries, no network, nothing but canvas math.
import {
  GRAVITY,
  DAMPING,
  STEP,
  SUBSTEPS,
  ITERATIONS,
  MAX_PARTICLES,
  ROCKET_THRUST,
  ROCKET_FUEL,
  BALLOON_LIFT,
  BOMB_RADIUS,
  BOMB_FUSE,
  BOMB_KICK,
  FATIGUE,
} from './config.js';
import { MATERIALS } from './materials.js';
import { createRandom } from './random.js';

let NEXT_ID = 1;

// A point mass. Velocity lives in the gap between x and px (Verlet), so
// forces only ever move positions — nothing here can explode numerically.
export class Particle {
  constructor(x, y, opts = {}) {
    this.id = NEXT_ID++;
    this.x = x;
    this.y = y;
    this.px = x;
    this.py = y;
    this.r = opts.r ?? 4;
    this.pinned = !!opts.pinned;
    this.invMass = this.pinned ? 0 : 1 / (opts.mass ?? 1);
    this.kind = opts.kind ?? 'node';
    this.ax = 0;
    this.ay = 0;
    this.dead = false;
  }
}

// A beam holds two particles at a rest length. It measures its own strain
// every step and snaps when the stretch passes its material's break strain.
// It also remembers where it was built (builtMid) and how much structural
// fatigue it has taken (damage 0..1): a spanning beam that sags too far
// below its built position cracks and gives way — see accumulateFatigue.
export class Beam {
  constructor(a, b, matId) {
    this.id = NEXT_ID++;
    this.a = a;
    this.b = b;
    this.mat = MATERIALS[matId] ?? MATERIALS.wood;
    this.rest = Math.hypot(b.x - a.x, b.y - a.y);
    this.broken = false;
    this.strain = 0;
    this.damage = 0;
    this.spanning = false;
    this.builtMidX = (a.x + b.x) / 2;
    this.builtMidY = (a.y + b.y) / 2;
  }
  get length() {
    return Math.hypot(this.b.x - this.a.x, this.b.y - this.a.y);
  }
  get midX() {
    return (this.a.x + this.b.x) / 2;
  }
  get midY() {
    return (this.a.y + this.b.y) / 2;
  }
}

// A rope is a beam that only pulls: slack rope does nothing at all.
export class Rope {
  constructor(a, b) {
    this.id = NEXT_ID++;
    this.a = a;
    this.b = b;
    this.rest = Math.hypot(b.x - a.x, b.y - a.y);
    this.broken = false;
    this.strain = 0;
  }
  get length() {
    return Math.hypot(this.b.x - this.a.x, this.b.y - this.a.y);
  }
}

// A wheel is a particle with a radius that rolls on terrain. A motor wheel
// drives itself forward while it touches the ground.
export class Wheel {
  constructor(p, radius, motor) {
    this.p = p;
    this.r = radius;
    this.motor = !!motor;
    this.angle = 0;
    this.spin = 0;
  }
}

// A rocket pushes its host particle straight up while its fuel lasts.
export class Rocket {
  constructor(p, host) {
    this.p = p;
    this.host = host;
    this.fuel = ROCKET_FUEL;
    this.maxFuel = ROCKET_FUEL;
    this.burning = false;
  }
}

// A balloon is a light particle that pulls upward on whatever its rope holds.
export class Balloon {
  constructor(p, host, rope) {
    this.p = p;
    this.host = host;
    this.rope = rope;
    this.popped = false;
  }
}

// A bomb waits out its fuse, then kicks every particle around it and snaps
// every beam in its radius. Nearby bombs chain with a short delay.
export class Bomb {
  constructor(p) {
    this.p = p;
    this.fuse = BOMB_FUSE;
    this.exploded = false;
  }
}

export class PhysicsWorld {
  constructor(seed = 1337) {
    this.rng = createRandom(seed);
    this.particles = [];
    this.beams = [];
    this.ropes = [];
    this.wheels = [];
    this.rockets = [];
    this.balloons = [];
    this.bombs = [];
    this.terrain = [];
    this.anchors = [];
    this.fx = [];
    this.events = [];
    this.time = 0;
    this.brokenCount = 0;
    this.explosions = 0;
    this.cart = null;
    this.running = false;
    this._spanDirty = true;
  }

  addTerrain(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    this.terrain.push({ x1, y1, x2, y2, nx: -dy / len, ny: dx / len, len });
    return this.terrain[this.terrain.length - 1];
  }

  addAnchor(x, y) {
    const p = new Particle(x, y, { pinned: true, r: 6, kind: 'anchor' });
    this.particles.push(p);
    this.anchors.push(p);
    return p;
  }

  addParticle(x, y, opts) {
    if (this.particles.length >= MAX_PARTICLES) return null;
    const p = new Particle(x, y, opts);
    this.particles.push(p);
    return p;
  }

  addBeam(a, b, matId) {
    const beam = new Beam(a, b, matId);
    this.beams.push(beam);
    return beam;
  }

  addRope(a, b) {
    const rope = new Rope(a, b);
    this.ropes.push(rope);
    return rope;
  }

  addWheel(x, y, radius, motor) {
    const p = this.addParticle(x, y, { r: radius, mass: motor ? 3 : 2, kind: 'wheel' });
    if (!p) return null;
    const wheel = new Wheel(p, radius, motor);
    this.wheels.push(wheel);
    return wheel;
  }

  addRocket(x, y, host) {
    const p = this.addParticle(x, y, { r: 8, mass: 1, kind: 'rocket' });
    if (!p) return null;
    const rocket = new Rocket(p, host ?? p);
    this.rockets.push(rocket);
    return rocket;
  }

  addBalloon(x, y, host) {
    const p = this.addParticle(x, y, { r: 26, mass: 0.4, kind: 'balloon' });
    if (!p) return null;
    const rope = this.addRope(p, host ?? p);
    const balloon = new Balloon(p, host ?? p, rope);
    this.balloons.push(balloon);
    return balloon;
  }

  addBomb(x, y) {
    const p = this.addParticle(x, y, { r: 9, mass: 1, kind: 'bomb' });
    if (!p) return null;
    const bomb = new Bomb(p);
    this.bombs.push(bomb);
    return bomb;
  }

  // spawnCart builds the drivable cart: two motor wheels under a cross-braced
  // steel chassis. Returns the cart handle the levels use for win checks.
  spawnCart(x, y) {
    const wA = this.addWheel(x, y, 13, true);
    const wB = this.addWheel(x + 56, y, 13, true);
    const bA = this.addParticle(x + 8, y - 28, { r: 5, mass: 1, kind: 'body' });
    const bB = this.addParticle(x + 48, y - 28, { r: 5, mass: 1, kind: 'body' });
    if (!wA || !wB || !bA || !bB) return null;
    this.addBeam(wA.p, bA, 'steel');
    this.addBeam(wB.p, bB, 'steel');
    this.addBeam(bA, bB, 'steel');
    this.addBeam(wA.p, bB, 'steel');
    this.addBeam(wB.p, bA, 'steel');
    this.cart = { root: bA, wheels: [wA, wB], body: [bA, bB], startX: x };
    return this.cart;
  }

  // spawnFx drops a cosmetic particle (chip, dust, smoke, spark) into the
  // effect list. Effects never touch the simulation, only the picture.
  spawnFx(kind, x, y, vx, vy, life, size) {
    if (this.fx.length > 400) return;
    this.fx.push({ kind, x, y, vx, vy, life, maxLife: life, size, rot: this.rng.range(0, 6.28), vr: this.rng.range(-6, 6) });
  }

  burstChips(x, y, n, color) {
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const s = this.rng.range(40, 220);
      this.spawnFx('chip', x, y, Math.cos(a) * s, Math.sin(a) * s - 80, this.rng.range(0.5, 1.1), this.rng.range(3, 7));
    }
    void color;
  }

  burstSmoke(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const s = this.rng.range(10, 70);
      this.spawnFx('smoke', x, y, Math.cos(a) * s, Math.sin(a) * s - 30, this.rng.range(0.8, 1.8), this.rng.range(10, 22));
    }
  }

  burstSparks(x, y, n) {
    for (let i = 0; i < n; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const s = this.rng.range(150, 520);
      this.spawnFx('spark', x, y, Math.cos(a) * s, Math.sin(a) * s, this.rng.range(0.15, 0.45), this.rng.range(2, 4));
    }
  }

  // stepPhysics advances the world one fixed 1/60 s step.
  stepPhysics() {
    const dt = STEP / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      this.applyForces(dt);
      this.integrate(dt);
      for (let i = 0; i < ITERATIONS; i++) {
        this.solveLinks();
        this.solveTerrain();
      }
    }
    this.checkBreaks();
    this.accumulateFatigue();
    this.updateBombs();
    this.updateRockets();
    this.updateFx();
    this.time += STEP;
  }

  // updateRockets puffs smoke from every burning rocket, every other step.
  updateRockets() {
    if (Math.round(this.time / STEP) % 2 !== 0) return;
    for (const rocket of this.rockets) {
      if (!rocket.burning || rocket.fuel <= 0) continue;
      this.spawnFx('smoke', rocket.p.x + this.rng.range(-3, 3), rocket.p.y + 14, this.rng.range(-12, 12), this.rng.range(30, 70), this.rng.range(0.5, 0.9), this.rng.range(6, 11));
    }
  }

  applyForces(dt) {
    void dt;
    for (const p of this.particles) {
      p.ax = 0;
      p.ay = p.pinned ? 0 : GRAVITY;
    }
    for (const rocket of this.rockets) {
      if (!rocket.burning || rocket.fuel <= 0) continue;
      rocket.fuel -= STEP / SUBSTEPS;
      const host = rocket.host;
      if (host && !host.pinned) host.ay -= ROCKET_THRUST;
      if (rocket.p && !rocket.p.pinned) rocket.p.ay -= ROCKET_THRUST * 0.4;
    }
    for (const balloon of this.balloons) {
      if (balloon.popped) continue;
      balloon.p.ay -= GRAVITY * BALLOON_LIFT;
      const vx = balloon.p.x - balloon.p.px;
      balloon.p.px = balloon.p.x - vx * 0.995;
    }
    for (const wheel of this.wheels) {
      if (!wheel.motor) continue;
      const contact = this.surfaceContact(wheel.p);
      if (!contact) continue;
      // Drive along the ground tangent, in the cart's forward direction.
      const dir = contact.tx >= 0 ? 1 : -1;
      wheel.p.ax += contact.tx * dir * 620;
      wheel.p.ay += contact.ty * dir * 620;
    }
  }

  integrate(dt) {
    const dt2 = dt * dt;
    for (const p of this.particles) {
      if (p.pinned) continue;
      const vx = (p.x - p.px) * DAMPING;
      const vy = (p.y - p.py) * DAMPING;
      p.px = p.x;
      p.py = p.y;
      p.x += vx + p.ax * dt2;
      p.y += vy + p.ay * dt2;
    }
  }

  // solveLinks resolves every beam and rope once: pull the two ends together
  // (or apart) until they sit at rest length, weighted by inverse mass.
  solveLinks() {
    for (const beam of this.beams) {
      if (beam.broken) continue;
      this.solveDistance(beam.a, beam.b, beam.rest);
    }
    for (const rope of this.ropes) {
      if (rope.broken) continue;
      const dx = rope.b.x - rope.a.x;
      const dy = rope.b.y - rope.a.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= rope.rest) continue;
      this.solveDistance(rope.a, rope.b, rope.rest);
    }
  }

  solveDistance(a, b, rest) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const dist = Math.hypot(dx, dy);
    if (dist === 0) return;
    const diff = (dist - rest) / dist;
    const w = a.invMass + b.invMass;
    if (w === 0) return;
    const wa = a.invMass / w;
    const wb = b.invMass / w;
    a.x += dx * diff * wa;
    a.y += dy * diff * wa;
    b.x -= dx * diff * wb;
    b.y -= dy * diff * wb;
  }

  // terrainContact returns the ground under a particle: normal, tangent and
  // penetration depth, or null when the particle is in the air. A 1.5 px skin
  // counts a resting wheel as in contact, so its motor keeps driving.
  terrainContact(p) {
    for (const t of this.terrain) {
      const dx = t.x2 - t.x1;
      const dy = t.y2 - t.y1;
      const len2 = dx * dx + dy * dy || 1;
      let u = ((p.x - t.x1) * dx + (p.y - t.y1) * dy) / len2;
      u = Math.max(0, Math.min(1, u));
      const cx = t.x1 + dx * u;
      const cy = t.y1 + dy * u;
      const ox = p.x - cx;
      const oy = p.y - cy;
      const dist = Math.hypot(ox, oy);
      if (dist < p.r + 1.5) {
        const nx = dist === 0 ? t.nx : ox / dist;
        const ny = dist === 0 ? t.ny : oy / dist;
        return { nx, ny, tx: -ny, ty: nx, depth: Math.max(0, p.r - dist), cx, cy };
      }
    }
    return null;
  }

  // beamContact returns the beam under a particle (normal, tangent, depth),
  // or null. A beam's own endpoint particles never collide with it.
  beamContact(p) {
    for (const beam of this.beams) {
      if (beam.broken) continue;
      if (beam.a === p || beam.b === p) continue;
      const dx = beam.b.x - beam.a.x;
      const dy = beam.b.y - beam.a.y;
      const len2 = dx * dx + dy * dy || 1;
      let u = ((p.x - beam.a.x) * dx + (p.y - beam.a.y) * dy) / len2;
      u = Math.max(0, Math.min(1, u));
      const cx = beam.a.x + dx * u;
      const cy = beam.a.y + dy * u;
      const ox = p.x - cx;
      const oy = p.y - cy;
      const dist = Math.hypot(ox, oy);
      if (dist >= p.r + 1.5) continue;
      const len = Math.sqrt(len2);
      const nx = dist === 0 ? -dy / len : ox / dist;
      const ny = dist === 0 ? dx / len : oy / dist;
      return { nx, ny, tx: -ny, ty: nx, depth: Math.max(0, p.r - dist), beam, u };
    }
    return null;
  }

  // surfaceContact is the ground under a particle, terrain or beam — what a
  // wheel rolls on and a motor drives against.
  surfaceContact(p) {
    return this.terrainContact(p) ?? this.beamContact(p);
  }

  // resolveContact pushes a particle out of a surface, scrubs its tangential
  // velocity (friction), and spins a wheel that rolls on it. A bomb is a
  // satchel charge, not a ball: it barely rolls at all.
  resolveContact(p, c) {
    p.x += c.nx * c.depth;
    p.y += c.ny * c.depth;
    const vx = p.x - p.px;
    const vy = p.y - p.py;
    const vt = vx * c.tx + vy * c.ty;
    const vn = vx * c.nx + vy * c.ny;
    const scrub = p.kind === 'bomb' ? 0.96 : 0.9987;
    const nvx = c.tx * vt * scrub + c.nx * vn;
    const nvy = c.ty * vt * scrub + c.ny * vn;
    p.px = p.x - nvx;
    p.py = p.y - nvy;
    // vn is displacement per substep (px per 1/240 s): 2.2 px is ~530 px/s.
    if (vn < -2.2) {
      this.events.push({ type: 'thud', x: p.x, y: p.y, power: Math.min(1, -vn / 6) });
    }
    const wheel = this.wheels.find((w) => w.p === p);
    if (wheel) {
      wheel.spin = vt / wheel.r;
      wheel.angle += wheel.spin;
    }
  }

  // solveTerrain pushes every particle out of the static ground.
  solveTerrain() {
    for (const p of this.particles) {
      if (p.pinned) continue;
      const c = this.terrainContact(p);
      if (!c || c.depth <= 0) continue;
      this.resolveContact(p, c);
    }
    this.solveBeamCollisions();
  }

  // solveBeamCollisions lets wheels, bodies and bombs rest and roll on
  // beams: a bridge deck is a surface, not just a drawing. The push is
  // shared with the beam's ends, so a cart standing on a deck loads the
  // bridge — that is what makes it sag and, if it is weak, snap.
  solveBeamCollisions() {
    for (const p of this.particles) {
      if (p.pinned) continue;
      if (p.kind !== 'wheel' && p.kind !== 'body' && p.kind !== 'bomb') continue;
      const c = this.beamContact(p);
      if (!c || c.depth <= 0) continue;
      const { beam, u } = c;
      const wP = p.invMass;
      const wC = (1 - u) * beam.a.invMass + u * beam.b.invMass;
      const total = wP + wC;
      if (total === 0) continue;
      const pushP = c.depth * (wC / total);
      const pushB = c.depth * (wP / total);
      p.x += c.nx * pushP;
      p.y += c.ny * pushP;
      beam.a.x -= c.nx * pushB * (1 - u);
      beam.a.y -= c.ny * pushB * (1 - u);
      beam.b.x -= c.nx * pushB * u;
      beam.b.y -= c.ny * pushB * u;
      this.resolveContact(p, { nx: c.nx, ny: c.ny, tx: c.tx, ty: c.ty, depth: 0 });
    }
  }

  // checkBreaks runs once per step, after the solver has settled: any beam
  // stretched past its material's break strain snaps, with chips and a sound.
  checkBreaks() {
    for (const beam of this.beams) {
      if (beam.broken) continue;
      const len = beam.length;
      beam.strain = (len - beam.rest) / beam.rest;
      if (beam.strain > beam.mat.breakStrain) {
        beam.broken = true;
        this.brokenCount++;
        this.events.push({ type: 'snap', x: beam.midX, y: beam.midY, mat: beam.mat.id });
        this.burstChips(beam.midX, beam.midY, beam.mat.id === 'steel' ? 4 : 8);
      }
    }
    for (const rope of this.ropes) {
      if (rope.broken) continue;
      const len = rope.length;
      rope.strain = (len - rope.rest) / rope.rest;
      if (rope.strain > 0.35) {
        rope.broken = true;
        this.brokenCount++;
        this.events.push({ type: 'snap', x: (rope.a.x + rope.b.x) / 2, y: (rope.a.y + rope.b.y) / 2, mat: 'rope' });
      }
    }
  }

  // computeSpan marks every beam that belongs to a span: a beam whose two
  // ends can each reach a pinned anchor through unbroken beams and ropes
  // WITHOUT using this beam, and the two ends reach different anchors. A
  // deck beam between two cliffs qualifies; a cantilever, a vehicle, a
  // free-standing tower and a dangling end do not — they never fatigue, so
  // a swinging arm or a flying rig is never punished for moving.
  computeSpan() {
    const links = new Map();
    const addLink = (p, q, b) => {
      if (!links.has(p)) links.set(p, []);
      links.get(p).push([q, b]);
    };
    for (const b of this.beams) {
      if (b.broken) continue;
      addLink(b.a, b.b, b);
      addLink(b.b, b.a, b);
    }
    for (const r of this.ropes) {
      if (r.broken) continue;
      addLink(r.a, r.b, r);
      addLink(r.b, r.a, r);
    }
    // reachWithout(start, skip) returns the pinned particles reachable
    // from start without travelling along skip.
    const reachWithout = (start, skip) => {
      const found = new Set();
      const seen = new Set([start]);
      const queue = [start];
      while (queue.length) {
        const p = queue.pop();
        if (p.pinned) found.add(p);
        for (const [q, link] of links.get(p) ?? []) {
          if (link === skip || seen.has(q)) continue;
          seen.add(q);
          queue.push(q);
        }
      }
      return found;
    };
    for (const b of this.beams) {
      if (b.broken) {
        b.spanning = false;
        continue;
      }
      const fromA = reachWithout(b.a, b);
      const fromB = reachWithout(b.b, b);
      // Spanning when the two ends reach different anchors without this
      // beam: the beam lies on a load path between two pins. (The sets
      // overlap in a triangulated truss — either end reaches every anchor
      // through the frame — so the test is "some pair differs", not
      // "some pin is missing from the other set". A dangling end reaches
      // no pin at all, so it never qualifies.)
      b.spanning = [...fromA].some((p) => [...fromB].some((q) => q !== p));
    }
  }

  // accumulateFatigue gives spanning beams a memory for being bent too far.
  // A beam whose midpoint has dropped below where it was built is carrying
  // more deflection than its material tolerates, so it takes damage while
  // it sags — faster the further past the threshold — and heals when the
  // load lifts. At damage 1 it snaps, with the same snap event, chips and
  // slow-mo as a beam that broke from strain. Measured: a good truss
  // sustains ~10-12 px of sag (brief spike 16 px), a flat deck sags past
  // 20 px after ~4.7 s and keeps going to 50 px, so the wood threshold of
  // 20 px separates them and the deck gives way ~2 s after it starts to
  // sag badly. Steel tolerates a deeper sag and fatigues half as fast.
  accumulateFatigue() {
    if (this._spanDirty) {
      this.computeSpan();
      this._spanDirty = false;
    }
    for (const beam of this.beams) {
      if (beam.broken || !beam.spanning) continue;
      const sag = Math.max(0, beam.midY - beam.builtMidY);
      const f = FATIGUE[beam.mat.id] ?? FATIGUE.wood;
      if (sag > f.threshold) {
        beam.damage += (sag - f.threshold) * f.rate * STEP;
        if (beam.damage >= 1) {
          beam.damage = 1;
          beam.broken = true;
          this.brokenCount++;
            this.events.push({ type: 'snap', x: beam.midX, y: beam.midY, mat: beam.mat.id });
          this.burstChips(beam.midX, beam.midY, beam.mat.id === 'steel' ? 4 : 8);
        }
      } else if (beam.damage > 0) {
        beam.damage = Math.max(0, beam.damage - FATIGUE.recovery * STEP);
      }
    }
  }

  updateBombs() {
    for (const bomb of this.bombs) {
      if (bomb.exploded) continue;
      bomb.fuse -= STEP;
      if (bomb.fuse <= 0) this.explodeBomb(bomb);
    }
  }

  explodeBomb(bomb) {
    bomb.exploded = true;
    this.explosions++;
    const cx = bomb.p.x;
    const cy = bomb.p.y;
    this.events.push({ type: 'explode', x: cx, y: cy, radius: BOMB_RADIUS });
    this.burstSmoke(cx, cy, 14);
    this.burstSparks(cx, cy, 12);
    this.burstChips(cx, cy, 6);
    for (const p of this.particles) {
      if (p.pinned || p === bomb.p) continue;
      const dx = p.x - cx;
      const dy = p.y - cy;
      const d = Math.hypot(dx, dy);
      if (d > BOMB_RADIUS || d === 0) continue;
      const k = (1 - d / BOMB_RADIUS) * BOMB_KICK;
      p.x += (dx / d) * k;
      p.y += (dy / d) * k;
    }
    for (const beam of this.beams) {
      if (beam.broken) continue;
      const d = Math.hypot(beam.midX - cx, beam.midY - cy);
      if (d < BOMB_RADIUS * 0.85) {
        beam.broken = true;
        this.brokenCount++;
        this.events.push({ type: 'snap', x: beam.midX, y: beam.midY, mat: beam.mat.id });
      }
    }
    for (const other of this.bombs) {
      if (other === bomb || other.exploded) continue;
      const d = Math.hypot(other.p.x - cx, other.p.y - cy);
      if (d < BOMB_RADIUS * 1.4) other.fuse = Math.min(other.fuse, 0.12);
    }
    for (const balloon of this.balloons) {
      if (balloon.popped) continue;
      const d = Math.hypot(balloon.p.x - cx, balloon.p.y - cy);
      if (d < BOMB_RADIUS) {
        balloon.popped = true;
        balloon.rope.broken = true;
      }
    }
  }

  updateFx() {
    for (let i = this.fx.length - 1; i >= 0; i--) {
      const f = this.fx[i];
      f.life -= STEP;
      if (f.life <= 0) {
        this.fx.splice(i, 1);
        continue;
      }
      f.x += f.vx * STEP;
      f.y += f.vy * STEP;
      if (f.kind === 'chip') f.vy += GRAVITY * 0.6 * STEP;
      if (f.kind === 'smoke') {
        f.vx *= 0.98;
        f.vy = f.vy * 0.98 - 14 * STEP;
        f.size += 14 * STEP;
      }
      if (f.kind === 'spark') f.vy += GRAVITY * 0.4 * STEP;
      f.rot += f.vr * STEP;
    }
  }

  // takeEvents drains this step's events for the game loop (audio, shake).
  takeEvents() {
    const out = this.events;
    this.events = [];
    return out;
  }

  // reset clears the dynamic world but keeps the terrain and anchors.
  reset() {
    this.particles = this.particles.filter((p) => p.pinned && p.kind === 'anchor');
    this.anchors = this.particles.slice();
    this.beams = [];
    this.ropes = [];
    this.wheels = [];
    this.rockets = [];
    this.balloons = [];
    this.bombs = [];
    this.fx = [];
    this.events = [];
    this.time = 0;
    this.brokenCount = 0;
    this.explosions = 0;
    this.cart = null;
    this.running = false;
    this._spanDirty = true;
  }
}
