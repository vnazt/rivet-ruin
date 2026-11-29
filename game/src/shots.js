// Rivet & Ruin — the screenshot scenes behind ?shot=cover|build|flight|
// demolition. Each one plays the real rules forward from a fresh world for a
// fixed number of steps, building its scene with the same place-part calls
// the player uses, so the frame is what a short game really looks like and
// the same seed always gives the same frame.
import { VIEW_W, VIEW_H, STEP } from './config.js';
import { PhysicsWorld } from './physics.js';
import { LEVELS, levelById, buildTower } from './levels.js';
import { Builder } from './tools.js';

const COVER_STEPS = 115;
const FLIGHT_STEPS = 40;
const DEMOLITION_STEPS = 120;

// frameCamera centres the view on a focus point, clamped to the level.
export function frameCamera(level, fx, fy) {
  const maxX = Math.max(0, level.worldW - VIEW_W);
  const maxY = Math.max(0, level.worldH - VIEW_H);
  return {
    x: Math.max(0, Math.min(maxX, fx - VIEW_W / 2)),
    y: Math.max(0, Math.min(maxY, fy - VIEW_H / 2)),
  };
}

// startSim builds a fresh live world for a level: terrain, anchors, the
// level's actors (cart, tower, wrecking ball) first, then the player's design
// — a design part can attach to a tower joint that way, and a bomb sticks to
// the tower instead of rolling away from it.
export function startSim(level, builder, seed) {
  const world = new PhysicsWorld(seed);
  for (const [x1, y1, x2, y2] of level.terrain) world.addTerrain(x1, y1, x2, y2);
  for (const [x, y] of level.anchors) world.addAnchor(x, y);
  const ctx = { tower: null, ball: null, bombsUsed: 0 };
  if (level.tower) ctx.tower = buildTower(world, level.tower.x, level.tower.y);
  if (level.id === 'demolition') ctx.ball = spawnWreckingBall(world);
  builder.buildWorld(world);
  if (level.cartStart) world.spawnCart(level.cartStart.x, level.cartStart.y);
  for (const rocket of world.rockets) rocket.burning = true;
  world.running = true;
  return { world, ctx };
}

// spawnWreckingBall hangs a heavy steel ball from the crane jib on a rope,
// pulled back so the blast flings it up and it comes back down through the
// tower on a taut rope just as the blasted lattice falls — the staged frame
// catches it crashing through the collapse, not short of the tower.
export function spawnWreckingBall(world) {
  const anchor = world.anchors.find((a) => a.x === 340 && a.y === 110) ?? world.addAnchor(340, 110);
  const ball = world.addParticle(175, 260, { r: 20, mass: 6, kind: 'wheel' });
  if (!ball) return null;
  const wheel = { p: ball, r: 20, motor: false, angle: 0, spin: 0 };
  world.wheels.push(wheel);
  const rope = world.addRope(anchor, ball);
  return { p: ball, wheel, rope };
}

// buildFlightRig builds the flight shot's vehicle on the gorge bridge deck:
// a steel triangle chassis, two balloons and two rockets. No wheels: a
// flying rig carries only what lifts it.
export function buildFlightRig(builder) {
  builder.addBeam(620, 320, 690, 320, 'steel');
  builder.addBeam(620, 320, 655, 290, 'steel');
  builder.addBeam(690, 320, 655, 290, 'steel');
  builder.addPart('balloon', 635, 240, {});
  builder.addPart('balloon', 675, 240, {});
  builder.addPart('rocket', 640, 335, {});
  builder.addPart('rocket', 670, 335, {});
}

function baseView(level, builder, world, ctx) {
  return {
    world,
    level,
    builder,
    tool: 'beam',
    mode: 'sim',
    screen: 'play',
    camera: { x: 0, y: 0 },
    time: world.time,
    progress: 0,
    message: '',
    popup: null,
    shake: 0,
    levels: LEVELS,
    stars: {},
    hoverCard: -1,
    starsEarned: 0,
    endText: '',
    ghost: null,
    ctx,
  };
}

// stageShot(name, seed) sets up the named scene and returns the view to
// draw plus diagnostics (cart position, beams broken, win progress) so a
// test can check the scene shows what it should.
export function stageShot(name, seed = 1337) {
  if (name === 'build') return stageBuild(seed);
  if (name === 'flight') return stageFlight(seed);
  if (name === 'demolition') return stageDemolition(seed);
  return stageCover(seed);
}

// freeBuilder returns a Builder for staging: same place-part calls as the
// player, but no budget cap — a staged scene is a photograph, not a wallet.
export function freeBuilder(level) {
  return new Builder({ ...level, budget: Infinity });
}

// buildCoverTruss builds the cover shot's bridge: the reference deck plus a
// top chord, verticals and diagonal bracing — a truss, not a flat deck. It is
// taller than the deck alone, so when the bombs blow the break reads at a
// glance: big dangling sections instead of a thin sagging line. One diagonal
// is steel, the rest wood.
export function buildCoverTruss(builder) {
  // Deck: the reference deck, unchanged.
  builder.addBeam(430, 360, 535, 360, 'wood');
  builder.addBeam(535, 360, 640, 362, 'wood');
  builder.addBeam(640, 362, 745, 360, 'wood');
  builder.addBeam(745, 360, 850, 360, 'wood');
  // Top chord, 60 px above the deck.
  builder.addBeam(430, 300, 535, 300, 'wood');
  builder.addBeam(535, 300, 640, 300, 'wood');
  builder.addBeam(640, 300, 745, 300, 'wood');
  builder.addBeam(745, 300, 850, 300, 'wood');
  // Verticals.
  builder.addBeam(535, 360, 535, 300, 'wood');
  builder.addBeam(640, 362, 640, 300, 'wood');
  builder.addBeam(745, 360, 745, 300, 'wood');
  // Diagonals.
  builder.addBeam(430, 360, 535, 300, 'wood');
  builder.addBeam(535, 360, 640, 300, 'steel');
  builder.addBeam(640, 362, 745, 300, 'wood');
  builder.addBeam(745, 360, 850, 300, 'wood');
}

function stageCover(seed) {
  const level = levelById('gorge');
  // The truss + two bombs costs $451, inside the level's $500 budget: the
  // staging uses the same Builder and the same budget cap as the player, so
  // the HUD reads honestly and the shot is a build a player could make.
  const builder = new Builder(level);
  buildCoverTruss(builder);
  // Two bombs strapped under the mid-span, one each side of centre, blow the
  // bridge wide open: the deck breaks mid-span and the cart is left crossing
  // the wreckage.
  builder.addPart('bomb', 600, 380, {});
  builder.addPart('bomb', 680, 380, {});
  const { world, ctx } = startSim(level, builder, seed);
  for (let i = 0; i < COVER_STEPS; i++) world.stepPhysics();
  const view = baseView(level, builder, world, ctx);
  view.time = world.time;
  view.progress = level.checkWin(world, ctx).progress;
  view.camera = frameCamera(level, world.cart ? world.cart.root.x : 640, 300);
  const info = {
    shot: 'cover',
    steps: COVER_STEPS,
    cartX: world.cart ? Math.round(world.cart.root.x) : -1,
    cartY: world.cart ? Math.round(world.cart.root.y) : -1,
    broken: world.brokenCount,
    progress: Math.round(view.progress * 100) / 100,
  };
  return { view, info };
}

function stageBuild(seed) {
  const level = levelById('gorge');
  const builder = new Builder(level);
  builder.addBeam(430, 360, 500, 360, 'wood');
  builder.addBeam(500, 360, 570, 362, 'wood');
  builder.addBeam(570, 362, 640, 364, 'wood');
  builder.addBeam(500, 360, 570, 340, 'wood');
  const world = new PhysicsWorld(seed);
  for (const [x1, y1, x2, y2] of level.terrain) world.addTerrain(x1, y1, x2, y2);
  for (const [x, y] of level.anchors) world.addAnchor(x, y);
  if (level.cartStart) world.spawnCart(level.cartStart.x, level.cartStart.y);
  const view = baseView(level, builder, world, { tower: null, ball: null, bombsUsed: 0 });
  view.mode = 'build';
  view.tool = 'beam';
  view.ghost = { x1: 640, y1: 364, x2: 710, y2: 362, mat: 'wood', len: 70, cost: 12, valid: true };
  view.message = 'Drag from a glowing joint to place a beam';
  const info = { shot: 'build', parts: builder.parts.length, cost: Math.round(builder.cost) };
  return { view, info };
}

function stageFlight(seed) {
  const level = levelById('gorge');
  const builder = freeBuilder(level);
  level.reference(builder);
  buildFlightRig(builder);
  const { world, ctx } = startSim(level, builder, seed);
  for (let i = 0; i < FLIGHT_STEPS; i++) world.stepPhysics();
  // Focus on the rig itself: balloons and chassis nodes above the deck.
  let cx = 0;
  let cy = 0;
  let n = 0;
  for (const p of world.particles) {
    if (p.pinned || p.kind === 'anchor') continue;
    if (p.x > 600 && p.x < 710 && p.y < 335) {
      cx += p.x;
      cy += p.y;
      n++;
    }
  }
  if (n) {
    cx /= n;
    cy /= n;
  } else {
    cx = 640;
    cy = 240;
  }
  // The staged rig costs more than the level's budget; the view shows the
  // builder's own (uncapped) level so the HUD reads honestly.
  const view = baseView(builder.level, builder, world, ctx);
  view.time = world.time;
  view.camera = frameCamera(level, cx, cy);
  const info = {
    shot: 'flight',
    steps: FLIGHT_STEPS,
    rigX: Math.round(cx),
    rigY: Math.round(cy),
    rocketsBurning: world.rockets.filter((r) => r.fuel > 0).length,
    broken: world.brokenCount,
  };
  return { view, info };
}

function stageDemolition(seed) {
  const level = levelById('demolition');
  const builder = new Builder(level);
  level.reference(builder);
  const { world, ctx } = startSim(level, builder, seed);
  for (let i = 0; i < DEMOLITION_STEPS; i++) world.stepPhysics();
  const win = level.checkWin(world, ctx);
  const view = baseView(level, builder, world, ctx);
  view.time = world.time;
  view.progress = win.progress;
  view.camera = frameCamera(level, 640, 300);
  view.popup = {
    x: 640,
    y: 150,
    text: `TOWER DOWN ${Math.round(win.progress * 100)}%`,
    alpha: 1,
  };
  const info = {
    shot: 'demolition',
    steps: DEMOLITION_STEPS,
    progress: Math.round(win.progress * 100) / 100,
    broken: world.brokenCount,
    explosions: world.explosions,
    fx: world.fx.length,
  };
  return { view, info };
}

export { STEP };
