// Rivet & Ruin — shared constants: sizes, physics tuning, costs, palette.
// Every other module reads its numbers from here, so tuning the game means
// editing this one file and nothing else.
export const VIEW_W = 1280; // logical viewport width (screenshots are 1280x480)
export const VIEW_H = 480; // logical viewport height
export const STEP = 1 / 60; // fixed simulation step, seconds
export const SUBSTEPS = 4; // physics substeps inside one STEP
export const ITERATIONS = 8; // constraint solver passes per substep
export const GRAVITY = 1500; // px / s^2, pulls the world down
export const DAMPING = 0.999; // Verlet velocity damping per substep
export const GRID = 10; // build grid, pixels
export const SNAP_RADIUS = 22; // px: snap to an existing node inside this
export const MAX_BEAM = 170; // px: longest single beam
export const MIN_BEAM = 24; // px: shortest single beam
export const MAX_PARTICLES = 700; // hard cap, keeps chaotic scenes stable
export const TOOLBAR_H = 56; // bottom toolbar height, px
export const ROCKET_THRUST = 3600; // px / s^2 of thrust on the host particle
export const ROCKET_FUEL = 4.0; // seconds of burn per rocket
export const BALLOON_LIFT = 2.2; // lift as a multiple of gravity
export const BOMB_RADIUS = 135; // px, blast radius
export const BOMB_FUSE = 1.5; // seconds from sim start to detonation
export const BOMB_KICK = 30; // px, position nudge at the blast centre

// Structural fatigue: a beam that belongs to a span pinned at both ends and
// sags too far below where it was built is being bent past its design
// deflection. It takes damage while it sags and heals when the load lifts;
// at damage 1 it snaps, like a beam that broke from strain. Wood gives
// way sooner than steel. Thresholds are in px of midpoint drop; rates in
// damage per px of excess sag per second; recovery in damage per second.
// Measured (verify/probe-sag.mjs): a good triangulated truss sustains
// ~10-12 px of sag (brief spike 16 px), a flat deck sags past 20 px after
// ~4.7 s and keeps going to 50 px — so 20 px separates them cleanly.
export const FATIGUE = {
  wood: { threshold: 20, rate: 0.15 },
  steel: { threshold: 30, rate: 0.075 },
  recovery: 0.5,
};

// Build costs. Beams and ropes charge per pixel of length; parts are flat.
export const COST = {
  wood: 1 / 6,
  steel: 1 / 2,
  rope: 1 / 12,
  wheel: 40,
  motor: 95,
  rocket: 120,
  balloon: 60,
  bomb: 80,
  pin: 10,
};

// The palette: a dusk industrial yard — warm sky, cold steel, amber UI.
export const PALETTE = {
  skyTop: '#2b3a67',
  skyMid: '#7d6a8e',
  skyLow: '#e08a4c',
  sun: '#ffd9a0',
  mountainFar: '#5a5470',
  mountainNear: '#3e3a55',
  ground: '#6b4a2f',
  groundDark: '#4a3220',
  grass: '#7fae5a',
  wood: '#a9743f',
  woodDark: '#7d5228',
  woodLight: '#d9a868',
  steel: '#8b98a8',
  steelDark: '#5d6b7d',
  steelLight: '#c3d0de',
  rope: '#c9a86a',
  ropeDark: '#8a6f3d',
  rubber: '#22242a',
  hub: '#d8b25a',
  balloonRed: '#c94f43',
  balloonCream: '#f2e3c6',
  ui: '#1c2027',
  uiPanel: '#262b34',
  uiLine: '#3a4150',
  uiText: '#e8e2d4',
  uiDim: '#9aa3b2',
  uiAccent: '#e8a13c',
  uiGood: '#7fc76a',
  uiBad: '#e05a4e',
  flag: '#e05a4e',
};
