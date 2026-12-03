// Keyboard and mouse input. Arrows / WASD drive; Enter starts; R restarts; the
// mouse picks a car on the title screen. Exposes a single polled state.

export function makeInput() {
  const keys = new Set();
  const state = {
    throttle: 0, brake: 0, steer: 0,
    enterPressed: false, restartPressed: false, respawnPressed: false,
    nitroHeld: false, camToggle: false,
    clickX: -1, clickY: -1, clickConsumed: true,
  };

  function refresh() {
    const up = keys.has('ArrowUp') || keys.has('KeyW');
    const down = keys.has('ArrowDown') || keys.has('KeyS');
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    state.throttle = up ? 1 : 0;
    state.brake = down ? 1 : 0;
    state.steer = (left ? -1 : 0) + (right ? 1 : 0);
  }

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (e.code === 'Enter') state.enterPressed = true;
    if (e.code === 'KeyR') { state.restartPressed = true; state.respawnPressed = true; }
    if (e.code === 'KeyC') state.camToggle = true;
    if (e.code === 'Space') state.nitroHeld = true;
    keys.add(e.code);
    refresh();
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
    if (e.code === 'Space') state.nitroHeld = false;
    refresh();
  });
  window.addEventListener('blur', () => { keys.clear(); refresh(); });
  window.addEventListener('mousedown', (e) => {
    state.clickX = e.clientX;
    state.clickY = e.clientY;
    state.clickConsumed = false;
  });

  return state;
}

/** Consume a click (canvas coordinates) once, or return null. */
export function takeClick(input, canvas) {
  if (input.clickConsumed || input.clickX < 0) return null;
  input.clickConsumed = true;
  const rect = canvas.getBoundingClientRect();
  return { x: input.clickX - rect.left, y: input.clickY - rect.top };
}
