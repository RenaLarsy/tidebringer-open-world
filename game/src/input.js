// AURORA POST — keyboard + mouse input.
// WASD/arrows move · Shift sprint · E interact · F lantern flare · G owl fetch
// M map · Q/Tab quest log · H help · P/Esc pause · 1/2/3 sled/iceboat/balloon
// Mouse: click ground = waypoint route, click panels/buttons/stations.
export function createInput(canvas, handlers) {
  const keys = new Set();
  const input = { x: 0, y: 0, sprint: false };
  function refresh() {
    input.x = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    input.y = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    input.sprint = keys.has('shift');
  }
  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['tab', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (e.repeat) return;
    keys.add(k); refresh();
    if (k === 'e' || k === 'enter' || k === ' ') handlers.interact();
    else if (k === 'f') handlers.flare();
    else if (k === 'g') handlers.owlFetch();
    else if (k === 'm') handlers.togglePanel('map');
    else if (k === 'q' || k === 'tab') handlers.togglePanel('log');
    else if (k === 'h') handlers.togglePanel('help');
    else if (k === 'p' || k === 'escape') handlers.pause();
    else if (k === '1') handlers.mount('sled');
    else if (k === '2') handlers.mount('iceboat');
    else if (k === '3') handlers.mount('balloon');
    else if (k === 'c') handlers.cocoa();
    else handlers.anyKey(k);
  });
  window.addEventListener('keyup', (e) => { keys.delete(e.key.toLowerCase()); refresh(); });
  canvas.addEventListener('pointerdown', (e) => {
    const rect = canvas.getBoundingClientRect();
    handlers.click(e.clientX - rect.left, e.clientY - rect.top, rect.width, rect.height);
  });
  return input;
}
