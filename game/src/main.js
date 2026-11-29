// Rivet & Ruin — boot and the one game loop. Input is read every frame, the
// world advances in fixed 1/60 s steps, and the renderer paints what is
// there. Screens: title, mission select, play, and the win / lose / pause
// overlays. ?shot=<name>&seed=<n> stages a screenshot scene instead of
// running the loop, paints it twice and sets window.__shotReady.
import { VIEW_W, VIEW_H, STEP } from './config.js';
import { PhysicsWorld } from './physics.js';
import { LEVELS, levelById, buildTower } from './levels.js';
import { Builder, ToolController, TOOL_LIST, toolById, toolbarHit } from './tools.js';
import { createInput, ACTION_CONFIRM, ACTION_PAUSE } from './input.js';
import { createRenderer, selectLayout, winLayout } from './render.js';
import { createAudio } from './audio.js';
import { stageShot, startSim, spawnWreckingBall } from './shots.js';

const MAX_FRAME = 0.25;
const STARS_KEY = 'rivet-and-ruin-stars';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 1337;

const canvas = document.getElementById('game');
const status = document.getElementById('status');

function readStars() {
  try {
    return JSON.parse(window.localStorage.getItem(STARS_KEY) ?? '{}');
  } catch {
    return {};
  }
}

function saveStars(stars) {
  try {
    window.localStorage.setItem(STARS_KEY, JSON.stringify(stars));
  } catch {
    // Storage can be off: stars then last this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, seed);
  const renderer = createRenderer(canvas);
  let painted = 0;
  function paint() {
    renderer.draw(scene.view);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else {
      window.__shotReady = true;
      window.__shotInfo = scene.info;
    }
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const renderer = createRenderer(canvas);
  const input = createInput(canvas);
  const audio = createAudio();
  const stars = readStars();

  const game = {
    screen: 'title',
    level: LEVELS[0],
    builder: new Builder(LEVELS[0]),
    world: null,
    mode: 'build',
    tool: 'beam',
    camera: { x: 0, y: 0 },
    time: 0,
    simTime: 0,
    shake: 0,
    slowmo: 1,
    slowmoUntil: 0,
    popup: null,
    popupUntil: 0,
    starsEarned: 0,
    endText: '',
    hoverCard: -1,
    towerCtx: null,
    tools: null,
    demo: null,
    demoTimer: 0,
    creakAt: 0,
  };

  // toWorld turns logical screen pixels into world coordinates.
  function toWorld(sx, sy) {
    const t = renderer.transform();
    const lx = (sx * t.dpr - t.ox) / t.scale;
    const ly = (sy * t.dpr - t.oy) / t.scale;
    return { x: lx + game.camera.x, y: ly + game.camera.y };
  }

  function announce(message) {
    status.textContent = message;
  }

  // buildStaticWorld is the level at rest: terrain, anchors, cart, tower and
  // wrecking ball, none of it simulated — the backdrop the player builds on.
  function buildStaticWorld(level) {
    const world = new PhysicsWorld(seed);
    for (const [x1, y1, x2, y2] of level.terrain) world.addTerrain(x1, y1, x2, y2);
    for (const [x, y] of level.anchors) world.addAnchor(x, y);
    if (level.cartStart) world.spawnCart(level.cartStart.x, level.cartStart.y);
    const ctx = { tower: null, ball: null, bombsUsed: 0 };
    if (level.tower) ctx.tower = buildTower(world, level.tower.x, level.tower.y);
    if (level.id === 'demolition') ctx.ball = spawnWreckingBall(world);
    return { world, ctx };
  }

  function startLevel(level) {
    game.level = level;
    game.builder = new Builder(level);
    const { world, ctx } = buildStaticWorld(level);
    game.world = world;
    game.towerCtx = ctx;
    game.mode = 'build';
    game.screen = 'play';
    game.simTime = 0;
    game.popup = null;
    game.starsEarned = 0;
    game.endText = '';
    game.camera = { x: 0, y: Math.max(0, level.worldH - VIEW_H) };
    game.tools = new ToolController(game.builder, input, toWorld);
    game.tools.setTool('beam');
    announce(`${level.name}. ${level.goal}`);
  }

  function startTest() {
    if (game.mode === 'sim' || game.screen !== 'play') return;
    const { world, ctx } = startSim(game.level, game.builder, Date.now() >>> 0);
    game.world = world;
    game.towerCtx = ctx;
    game.towerCtx.bombsUsed = game.builder.parts.filter((p) => p.type === 'bomb').length;
    game.mode = 'sim';
    game.simTime = 0;
    game.shake = 0;
    if (world.rockets.length) audio.launch();
    announce('Testing. Watch it hold — or break.');
  }

  function stopTest() {
    if (game.mode !== 'sim') return;
    const { world, ctx } = buildStaticWorld(game.level);
    game.world = world;
    game.towerCtx = ctx;
    game.mode = 'build';
    game.simTime = 0;
    game.popup = null;
    announce('Back to building. Your design is intact.');
  }

  function focusPoint() {
    const world = game.world;
    if (!world) return { x: 640, y: 240 };
    if (world.cart) return { x: world.cart.root.x, y: world.cart.root.y };
    let cx = 0;
    let cy = 0;
    let n = 0;
    for (const p of world.particles) {
      if (p.pinned || p.kind === 'anchor') continue;
      cx += p.x;
      cy += p.y;
      n++;
    }
    if (!n) return { x: 640, y: 240 };
    return { x: cx / n, y: cy / n };
  }

  function updateCamera() {
    const level = game.level;
    const maxX = Math.max(0, level.worldW - VIEW_W);
    const maxY = Math.max(0, level.worldH - VIEW_H);
    let tx = game.camera.x;
    let ty = game.camera.y;
    if (game.mode === 'sim' && game.screen === 'play') {
      const f = focusPoint();
      tx = f.x - VIEW_W / 2;
      ty = f.y - VIEW_H / 2;
    }
    if (input.isDown('ArrowLeft')) tx -= 14;
    if (input.isDown('ArrowRight')) tx += 14;
    if (input.isDown('ArrowUp')) ty -= 14;
    if (input.isDown('ArrowDown')) ty += 14;
    game.camera.x += (Math.max(0, Math.min(maxX, tx)) - game.camera.x) * 0.12;
    game.camera.y += (Math.max(0, Math.min(maxY, ty)) - game.camera.y) * 0.12;
  }

  function handleEvents(events) {
    for (const e of events) {
      if (e.type === 'snap') {
        audio.snap();
        game.shake = Math.max(game.shake, 4);
        game.slowmo = 0.35;
        game.slowmoUntil = performance.now() + 450;
      } else if (e.type === 'thud') {
        audio.thud(e.power);
      } else if (e.type === 'explode') {
        audio.boom();
        game.shake = 14;
        game.slowmo = 0.4;
        game.slowmoUntil = performance.now() + 500;
      }
    }
    // The loudest beam creaks before it lets go — by live strain, or by
    // the fatigue it has taken from sagging too long.
    let maxRatio = 0;
    let maxDamage = 0;
    for (const b of game.world.beams) {
      if (!b.broken) {
        maxRatio = Math.max(maxRatio, b.strain / b.mat.breakStrain);
        maxDamage = Math.max(maxDamage, b.damage ?? 0);
      }
    }
    if ((maxRatio > 0.6 || maxDamage > 0.5) && performance.now() > game.creakAt) {
      audio.creak();
      game.creakAt = performance.now() + 500;
    }
  }

  function checkEnd() {
    const level = game.level;
    const ctx = game.towerCtx;
    const win = level.checkWin(game.world, ctx);
    if (win.won) {
      const starsEarned = level.stars(game.builder.cost, game.simTime, ctx);
      game.starsEarned = starsEarned;
      game.screen = 'win';
      game.endText = level.id === 'demolition'
        ? `The tower is down — ${Math.round(win.progress * 100)}% destroyed.`
        : level.id === 'skyhook'
          ? `The flag ring is yours, with ${Math.round(game.simTime)}s on the clock.`
          : 'The cart rolled onto the far cliff. The gorge is yours.';
      if (starsEarned > (stars[level.id] ?? 0)) {
        stars[level.id] = starsEarned;
        saveStars(stars);
      }
      audio.win();
      announce(`Mission complete. ${starsEarned} stars.`);
      return;
    }
    if (level.checkLose(game.world, ctx)) {
      game.screen = 'lose';
      game.endText = level.id === 'gorge'
        ? 'The cart is in the drink. Brace the bridge and try again.'
        : level.id === 'skyhook'
          ? 'Out of time — the flag is still up there.'
          : 'The tower still stands. More bombs, or a harder swing.';
      audio.lose();
      announce('Mission failed. Press replay to try again.');
    }
  }

  function stepTitleDemo() {
    if (!game.demo) {
      const level = LEVELS[0];
      const builder = new Builder(level);
      level.reference(builder);
      const { world } = startSim(level, builder, 42);
      game.demo = { world, builder, level };
      game.demoTimer = 0;
    }
    game.demo.world.stepPhysics();
    game.demoTimer += STEP;
    if (game.demoTimer > 7 || (game.demo.world.cart && game.demo.world.cart.root.y > 465)) {
      game.demo = null;
    }
  }

  function view() {
    const demoWorld = game.screen === 'title' && game.demo ? game.demo.world : game.world;
    const demoLevel = game.screen === 'title' ? LEVELS[0] : game.level;
    const demoBuilder = game.screen === 'title' && game.demo ? game.demo.builder : game.builder;
    return {
      world: demoWorld,
      level: demoLevel,
      builder: demoBuilder,
      tool: game.tool,
      mode: game.screen === 'title' ? 'sim' : game.mode,
      screen: game.screen,
      camera: game.screen === 'title' ? { x: 0, y: 0 } : game.camera,
      time: game.time,
      progress: game.screen === 'play' && game.mode === 'sim' && game.world
        ? game.level.checkWin(game.world, game.towerCtx).progress
        : 0,
      message: game.tools?.message ?? '',
      popup: game.popup && performance.now() < game.popupUntil ? game.popup : null,
      shake: game.shake,
      levels: LEVELS,
      stars,
      hoverCard: game.hoverCard,
      starsEarned: game.starsEarned,
      endText: game.endText,
      ghost: game.tools?.ghost ?? null,
    };
  }

  function handlePointer() {
    const m = input.mouse;
    if (!m.justDown) return;
    const t = renderer.transform();
    const sx = (m.x * t.dpr - t.ox) / t.scale;
    const sy = (m.y * t.dpr - t.oy) / t.scale;
    if (game.screen === 'title') {
      game.screen = 'select';
      audio.ensure();
      audio.click();
      m.justDown = false;
      return;
    }
    if (game.screen === 'select') {
      const cards = selectLayout();
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        if (sx >= c.x && sx <= c.x + c.w && sy >= c.y && sy <= c.y + c.h) {
          audio.click();
          startLevel(LEVELS[i]);
          m.justDown = false;
          return;
        }
      }
      return;
    }
    if (game.screen === 'win' || game.screen === 'lose') {
      for (const b of winLayout()) {
        if (sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h) {
          audio.click();
          if (b.id === 'replay') startLevel(game.level);
          else game.screen = 'select';
          m.justDown = false;
          return;
        }
      }
      return;
    }
    if (game.screen === 'play') {
      const hit = toolbarHit(sx, sy);
      if (hit) {
        audio.click();
        if (hit.kind === 'tool') {
          game.tool = hit.id;
          game.tools.setTool(hit.id);
        } else if (hit.id === 'play') startTest();
        else if (hit.id === 'stop') stopTest();
        else if (hit.id === 'undo') game.builder.undo();
        else if (hit.id === 'clear') game.builder.clear();
        m.justDown = false;
      }
    }
  }

  function handleKeys() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM) {
      if (game.screen === 'title') game.screen = 'select';
      else if (game.screen === 'play') {
        if (game.mode === 'build') startTest();
        else stopTest();
      } else if (game.screen === 'paused') game.screen = 'play';
    }
    if (actions & ACTION_PAUSE) {
      if (game.screen === 'play') game.screen = 'paused';
      else if (game.screen === 'paused') game.screen = 'play';
    }
    if (game.screen !== 'play') return;
    for (const tool of TOOL_LIST) {
      if (input.wasPressed(`Digit${tool.key}`) || (tool.key === 'G' && input.wasPressed('KeyG'))) {
        game.tool = tool.id;
        game.tools.setTool(tool.id);
        audio.click();
      }
    }
    if (input.wasPressed('KeyM')) audio.toggleMute();
    if ((input.isDown('ControlLeft') || input.isDown('ControlRight')) && input.wasPressed('KeyZ')) {
      game.builder.undo();
    }
    if (input.wasPressed('KeyU')) game.builder.undo();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    game.time += dt;
    if (performance.now() > game.slowmoUntil) game.slowmo = 1;
    game.shake *= 0.88;
    if (game.shake < 0.2) game.shake = 0;

    handlePointer();
    handleKeys();

    if (game.screen === 'title') {
      stepTitleDemo();
    } else if (game.screen === 'play' && game.mode === 'build') {
      game.tools.update('build', game.world, now);
      updateCamera();
    } else if (game.screen === 'play' && game.mode === 'sim') {
      game.tools.update('sim', game.world, now);
      accumulator += dt * game.slowmo;
      while (accumulator >= STEP) {
        game.world.stepPhysics();
        game.simTime += STEP;
        handleEvents(game.world.takeEvents());
        accumulator -= STEP;
        if (game.screen !== 'play') break;
        checkEnd();
        if (game.screen !== 'play') break;
      }
      updateCamera();
      const win = game.level.checkWin(game.world, game.towerCtx);
      if (win.won && win.progress >= 0.6 && game.level.id === 'demolition' && !game.popup) {
        game.popup = { x: 640, y: 150, text: `TOWER DOWN ${Math.round(win.progress * 100)}%`, alpha: 1 };
        game.popupUntil = performance.now() + 2500;
      }
    }
    if (game.screen === 'select') {
      const t = renderer.transform();
      const m = input.mouse;
      const sx = (m.x * t.dpr - t.ox) / t.scale;
      const sy = (m.y * t.dpr - t.oy) / t.scale;
      const cards = selectLayout();
      game.hoverCard = -1;
      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        if (sx >= c.x && sx <= c.x + c.w && sy >= c.y && sy <= c.y + c.h) game.hoverCard = i;
      }
    }

    renderer.draw(view());
    input.endFrame();
  }

  // A standing world behind the title and select screens, so the renderer
  // always has terrain to draw even before any mission is picked.
  const standing = buildStaticWorld(LEVELS[0]);
  game.world = standing.world;
  game.towerCtx = standing.ctx;

  let last = performance.now();
  let accumulator = 0;
  announce('Rivet and Ruin. Press Space or click to choose a mission.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
