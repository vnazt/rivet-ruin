// Rivet & Ruin — the four levels: three missions with a goal, a budget and a
// star rating, plus an open sandbox. Each level owns its terrain, its anchor
// points, its win/lose rules, and a reference design the staged screenshots
// build with the same place-part calls the player uses.
import { COST } from './config.js';

// buildReferenceBridge lays a plain wooden deck across the gorge: four long
// pin-jointed beams, no triangulation. It holds just long enough for the
// cart to reach mid-span, then folds under it. It is the cover shot's
// collapsing bridge and the title screen's backdrop.
export function buildReferenceBridge(builder) {
  const deck = [
    [430, 360, 535, 360],
    [535, 360, 640, 362],
    [640, 362, 745, 360],
    [745, 360, 850, 360],
  ];
  for (const [x1, y1, x2, y2] of deck) builder.addBeam(x1, y1, x2, y2, 'wood');
}

// buildSkyRig builds the sky-hook reference vehicle on the launch pad: a
// small steel chassis with two balloons above it and two rockets below.
export function buildSkyRig(builder) {
  builder.addBeam(270, 1080, 340, 1080, 'steel');
  builder.addBeam(270, 1080, 305, 1050, 'steel');
  builder.addBeam(340, 1080, 305, 1050, 'steel');
  builder.addPart('balloon', 270, 1000, {});
  builder.addPart('balloon', 340, 1000, {});
  builder.addPart('rocket', 285, 1095, {});
  builder.addPart('rocket', 325, 1095, {});
}

// buildDemolitionRig places two bombs against the tower's base columns.
export function buildDemolitionRig(builder) {
  builder.addPart('bomb', 538, 336, {});
  builder.addPart('bomb', 678, 336, {});
}

// buildTower stacks a wooden lattice tower on the demolition yard. The beams
// it returns are the tower: the win check counts how many of them are gone.
export function buildTower(world, baseX, baseY) {
  const beams = [];
  const cols = 3;
  const rows = 5;
  const cw = 60;
  const ch = 52;
  const nodes = [];
  for (let r = 0; r <= rows; r++) {
    nodes[r] = [];
    for (let c = 0; c <= cols; c++) {
      const p = world.addParticle(baseX + c * cw, baseY - r * ch, { r: 4, mass: 1, kind: 'node' });
      nodes[r][c] = p;
    }
  }
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c < cols; c++) beams.push(world.addBeam(nodes[r][c], nodes[r][c + 1], 'wood'));
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c <= cols; c++) beams.push(world.addBeam(nodes[r][c], nodes[r + 1][c], 'wood'));
  }
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      beams.push(world.addBeam(nodes[r][c], nodes[r + 1][c + 1], 'wood'));
      beams.push(world.addBeam(nodes[r][c + 1], nodes[r + 1][c], 'wood'));
    }
  }
  // Each beam remembers where it started: a beam counts as destroyed when it
  // has broken or its middle has moved far from where it was built.
  for (const b of beams) {
    b.origX = b.midX;
    b.origY = b.midY;
  }
  return { beams, top: nodes[rows][1] };
}

export const LEVELS = [
  {
    id: 'gorge',
    name: 'SPAN THE GORGE',
    tagline: 'Bridge the gap. Get the cart across.',
    goal: 'Build a bridge, then drive the cart to the red flag.',
    budget: 500,
    worldW: 1280,
    worldH: 480,
    terrain: [
      [0, 360, 430, 360],
      [430, 360, 430, 420],
      [430, 420, 850, 420],
      [850, 420, 850, 360],
      [850, 360, 1280, 360],
    ],
    anchors: [
      [430, 360],
      [400, 360],
      [850, 360],
      [880, 360],
    ],
    cartStart: { x: 110, y: 334 },
    flag: { x: 1060, y: 320, r: 70 },
    hint: 'Triangles hold. A flat deck sags — brace it, or pay for steel.',
    checkWin(world) {
      if (!world.cart) return { won: false, progress: 0 };
      const root = world.cart.root;
      const progress = Math.max(0, Math.min(1, (root.x - 110) / (1060 - 110)));
      const won = root.x > 1000 && root.y < 380;
      return { won, progress };
    },
    checkLose(world) {
      if (!world.cart) return false;
      // The cart is in the drink when its lowest part — a wheel, not just
      // the body — drops below the deck line: a cart sitting on the gorge
      // floor after its bridge snapped must fail at once, not hang until
      // the clock runs out.
      const lowest = Math.max(world.cart.root.y, ...world.cart.wheels.map((w) => w.p.y));
      return lowest > 398 || world.time > 60;
    },
    stars(cost) {
      if (cost <= 150) return 3;
      if (cost <= 230) return 2;
      return 1;
    },
    reference: buildReferenceBridge,
  },
  {
    id: 'skyhook',
    name: 'SKY HOOK',
    tagline: 'Rockets and balloons. Reach the high flag.',
    goal: 'Lift any part of your vehicle into the flag ring, high above the yard.',
    budget: 600,
    worldW: 1280,
    worldH: 1200,
    terrain: [
      [0, 1120, 380, 1120],
      [380, 1120, 380, 1200],
      [380, 1200, 900, 1200],
      [900, 1200, 900, 1120],
      [900, 1120, 1280, 1120],
    ],
    anchors: [
      [300, 1120],
      [340, 1120],
    ],
    cartStart: null,
    flag: { x: 320, y: 220, r: 90 },
    hint: 'Balloons lift, rockets push. Tie them to the same frame.',
    checkWin(world) {
      for (const p of world.particles) {
        if (p.pinned || p.kind === 'anchor') continue;
        const d = Math.hypot(p.x - 320, p.y - 220);
        if (d < 90) return { won: true, progress: 1 };
      }
      let best = 0;
      for (const p of world.particles) {
        if (p.pinned || p.kind === 'anchor') continue;
        best = Math.max(best, 1120 - p.y);
      }
      return { won: false, progress: Math.max(0, Math.min(1, best / 900)) };
    },
    checkLose(world) {
      return world.time > 75;
    },
    stars(cost, time) {
      if (time <= 25) return 3;
      if (time <= 45) return 2;
      void cost;
      return 1;
    },
    reference: buildSkyRig,
  },
  {
    id: 'demolition',
    name: 'DEMOLITION',
    tagline: 'Bring the tower down. Any way you like.',
    goal: 'Destroy 60% of the tower — bombs, the wrecking ball, or both.',
    budget: 400,
    worldW: 1280,
    worldH: 480,
    terrain: [
      [0, 360, 1280, 360],
      [150, 360, 150, 110],
      [150, 110, 430, 110],
    ],
    anchors: [
      [150, 360],
      [430, 110],
    ],
    cartStart: null,
    flag: null,
    tower: { x: 520, y: 360 },
    hint: 'Bombs blow 1.5 s after the test starts. Grab the ball and swing it.',
    checkWin(world, ctx) {
      if (!ctx.tower) return { won: false, progress: 0 };
      const total = ctx.tower.beams.length;
      let gone = 0;
      for (const b of ctx.tower.beams) {
        const moved = Math.hypot(b.midX - (b.origX ?? b.midX), b.midY - (b.origY ?? b.midY));
        if (b.broken || moved > 60) gone++;
      }
      const progress = total ? gone / total : 0;
      return { won: progress >= 0.6, progress };
    },
    checkLose(world, ctx) {
      if (!ctx.tower) return false;
      const spent = world.bombs.every((b) => b.exploded);
      const ballRest = ctx.ball ? Math.hypot(ctx.ball.p.x - ctx.ball.p.px, ctx.ball.p.y - ctx.ball.p.py) < 0.4 : true;
      return spent && ballRest && world.time > 12;
    },
    stars(cost, time, ctx) {
      const used = ctx && ctx.bombsUsed ? ctx.bombsUsed : 0;
      void cost;
      void time;
      if (used <= 2) return 3;
      if (used <= 3) return 2;
      return 1;
    },
    reference: buildDemolitionRig,
  },
  {
    id: 'sandbox',
    name: 'FREE SANDBOX',
    tagline: 'An open yard. Every part. No budget, no clock.',
    goal: 'Build anything. Break it. Build it better.',
    budget: Infinity,
    worldW: 1600,
    worldH: 600,
    terrain: [
      [0, 520, 500, 520],
      [500, 520, 700, 470],
      [700, 470, 900, 520],
      [900, 520, 1600, 520],
      [300, 520, 300, 380],
      [300, 380, 420, 380],
    ],
    anchors: [
      [300, 520],
      [300, 380],
      [420, 380],
      [700, 470],
    ],
    cartStart: { x: 120, y: 494 },
    flag: null,
    hint: 'Try a catapult: a long beam, a pin at one end, a bomb at the other.',
    checkWin() {
      return { won: false, progress: 0 };
    },
    checkLose() {
      return false;
    },
    stars() {
      return 0;
    },
    reference(builder) {
      builder.addBeam(300, 520, 420, 380, 'wood');
      builder.addBeam(420, 380, 540, 520, 'wood');
      builder.addBeam(300, 520, 540, 520, 'wood');
      builder.addPart('wheel', 360, 500, {});
      builder.addPart('balloon', 420, 320, {});
    },
  },
];

export function levelById(id) {
  return LEVELS.find((l) => l.id === id) ?? LEVELS[0];
}

// starLabel turns a star count into the text the win screen shows.
export function starLabel(n) {
  if (n >= 3) return '★★★';
  if (n === 2) return '★★☆';
  if (n === 1) return '★☆☆';
  return '☆☆☆';
}

export { COST };
