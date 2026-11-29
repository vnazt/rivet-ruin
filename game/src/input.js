// Rivet & Ruin — the single source of input state. The game loop reads the
// mouse and the keyboard from here and nowhere else: pointer position in CSS
// pixels, just-pressed edges, and the set of keys currently held down.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;

export function createInput(canvas) {
  const mouse = {
    x: 0,
    y: 0,
    down: false,
    justDown: false,
    justUp: false,
    wheel: 0,
  };
  const keys = new Set();
  const pressed = new Set();

  function toLocal(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  canvas.addEventListener('pointerdown', (e) => {
    const p = toLocal(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.down = true;
    mouse.justDown = true;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = toLocal(e);
    mouse.x = p.x;
    mouse.y = p.y;
  });
  canvas.addEventListener('pointerup', (e) => {
    const p = toLocal(e);
    mouse.x = p.x;
    mouse.y = p.y;
    mouse.down = false;
    mouse.justUp = true;
  });
  canvas.addEventListener('pointercancel', () => {
    mouse.down = false;
    mouse.justUp = true;
  });
  canvas.addEventListener('wheel', (e) => {
    mouse.wheel += e.deltaY;
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    keys.add(e.code);
    pressed.add(e.code);
    if (e.code === 'Space') e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });
  window.addEventListener('blur', () => {
    keys.clear();
    mouse.down = false;
  });

  return {
    mouse,
    keys,
    isDown(code) {
      return keys.has(code);
    },
    // wasPressed reports a key pressed since the last call, then consumes it.
    wasPressed(code) {
      if (pressed.has(code)) {
        pressed.delete(code);
        return true;
      }
      return false;
    },
    // takeActions drains the edge flags for this frame; call once per frame.
    takeActions() {
      let actions = 0;
      if (pressed.has('Space') || pressed.has('Enter')) actions |= ACTION_CONFIRM;
      if (pressed.has('KeyP') || pressed.has('Escape')) actions |= ACTION_PAUSE;
      pressed.clear();
      return actions;
    },
    endFrame() {
      mouse.justDown = false;
      mouse.justUp = false;
      mouse.wheel = 0;
    },
  };
}
