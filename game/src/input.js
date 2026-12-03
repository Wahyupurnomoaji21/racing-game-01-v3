// Neon Coast GP — keyboard input. Tracks held keys, exposes a per-frame snapshot,
// and fires one-shot actions (pit, camera, reset, mute, pause) via callbacks.
export class Input {
  constructor() {
    this.keys = new Set();
    this.pressed = new Set(); // keys pressed since last poll
    this.onAction = null;     // (action: 'pit'|'camera'|'reset'|'mute'|'pause') => void
    this._down = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
      if (!e.repeat) {
        this.pressed.add(e.key.toLowerCase());
        const k = e.key.toLowerCase();
        if (k === 'p') this.emit('pit');
        if (k === 'c') this.emit('camera');
        if (k === 'r') this.emit('reset');
        if (k === 'm') this.emit('mute');
        if (k === 'escape') this.emit('pause');
        if (k === 'enter') this.emit('confirm');
      }
      this.keys.add(e.key.toLowerCase());
    };
    this._up = (e) => this.keys.delete(e.key.toLowerCase());
    this._blur = () => { this.keys.clear(); };
    window.addEventListener('keydown', this._down);
    window.addEventListener('keyup', this._up);
    window.addEventListener('blur', this._blur);
  }

  emit(action) { if (this.onAction) this.onAction(action); }

  snapshot() {
    const k = this.keys;
    const up = k.has('w') || k.has('arrowup');
    const down = k.has('s') || k.has('arrowdown');
    const left = k.has('a') || k.has('arrowleft');
    const right = k.has('d') || k.has('arrowright');
    const drift = k.has(' ');
    const nitro = k.has('shift');
    return { up, down, left, right, drift, nitro };
  }

  // True once for a key pressed since the last call (menu navigation).
  wasPressed(key) {
    const hit = this.pressed.has(key.toLowerCase());
    if (hit) this.pressed.delete(key.toLowerCase());
    return hit;
  }

  clearPressed() { this.pressed.clear(); }

  dispose() {
    window.removeEventListener('keydown', this._down);
    window.removeEventListener('keyup', this._up);
    window.removeEventListener('blur', this._blur);
  }
}
