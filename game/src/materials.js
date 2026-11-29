// Rivet & Ruin — every buildable material and part, in one table.
// A beam's strength is its break strain: how far past its rest length it can
// stretch before it snaps. A rope only pulls (never pushes) and breaks far
// later. Parts are flat-cost; beams and ropes charge per pixel of length.
import { COST } from './config.js';

export const MATERIALS = {
  wood: {
    id: 'wood',
    name: 'Wood beam',
    blurb: 'Cheap, light, snaps under load',
    costPerPx: COST.wood,
    breakStrain: 0.05,
    width: 7,
    color: '#a9743f',
    dark: '#7d5228',
    light: '#d9a868',
    mass: 1,
  },
  steel: {
    id: 'steel',
    name: 'Steel beam',
    blurb: 'Heavy, pricey, holds three times the strain',
    costPerPx: COST.steel,
    breakStrain: 0.15,
    width: 6,
    color: '#8b98a8',
    dark: '#5d6b7d',
    light: '#c3d0de',
    mass: 2,
  },
  rope: {
    id: 'rope',
    name: 'Rope',
    blurb: 'Pulls only, never pushes — great for hanging loads',
    costPerPx: COST.rope,
    breakStrain: 0.35,
    width: 2,
    color: '#c9a86a',
    dark: '#8a6f3d',
    light: '#e8d5a0',
    mass: 0.2,
    tensionOnly: true,
  },
};

// PART_DEFS: everything that is placed with one click instead of dragged.
export const PART_DEFS = {
  wheel: {
    id: 'wheel',
    name: 'Wheel',
    blurb: 'Rolls free on the ground',
    cost: COST.wheel,
    radius: 13,
    mass: 2,
    motor: false,
    color: '#22242a',
  },
  motor: {
    id: 'motor',
    name: 'Motor wheel',
    blurb: 'Drives forward while the test runs',
    cost: COST.motor,
    radius: 13,
    mass: 3,
    motor: true,
    color: '#2a2d38',
  },
  rocket: {
    id: 'rocket',
    name: 'Rocket',
    blurb: '4 s of thrust, straight up',
    cost: COST.rocket,
    radius: 8,
    mass: 1,
    color: '#c94f43',
  },
  balloon: {
    id: 'balloon',
    name: 'Balloon',
    blurb: 'Lifts whatever it is tied to',
    cost: COST.balloon,
    radius: 26,
    mass: 0.4,
    color: '#c94f43',
  },
  bomb: {
    id: 'bomb',
    name: 'Bomb',
    blurb: 'Blows 1.5 s after the test starts',
    cost: COST.bomb,
    radius: 9,
    mass: 1,
    color: '#1c1e24',
  },
  pin: {
    id: 'pin',
    name: 'Anchor pin',
    blurb: 'Pins a joint to the world',
    cost: COST.pin,
    radius: 5,
    mass: 0,
    color: '#d8b25a',
  },
};
