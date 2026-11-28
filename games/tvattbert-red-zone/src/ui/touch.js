// Touch controls for phones/tablets: virtual joystick (move / drive), drag-to-look, action buttons.
// Everything feeds the same Input object the keyboard/mouse use.
const $ = id => document.getElementById(id);

export class Touch {
  constructor(game) {
    this.g = game; const inp = game.input;
    inp.axis = { x: 0, y: 0 };
    inp.touch = true;
    const root = document.createElement('div'); root.id = 'touch'; document.body.appendChild(root);
    root.innerHTML = `
      <div id="t-move"></div><div id="t-look"></div>
      <div id="t-stick" class="hidden"><div id="t-knob"></div></div>
      <div class="t-top">
        <button data-key="Tab" class="t-small">🎒</button><button data-key="KeyM" class="t-small">🗺</button><button data-act="pause" class="t-small">⏸</button>
      </div>
      <div id="t-foot" class="t-cluster">
        <button data-act="fire" class="t-big" id="t-fire">🔫</button>
        <button data-act="aim" id="t-aim">◎</button>
        <button data-key="Space">⤒</button>
        <button data-act="crouch" id="t-crouch">⤓</button>
        <button data-key="KeyR">R</button>
        <button data-act="use" id="t-use">✋</button>
        <button data-act="weapon">⇄</button>
        <button data-key="KeyH">✚</button>
        <button data-key="KeyF">🔦</button>
      </div>
      <div id="t-drive" class="t-cluster hidden">
        <button data-key="Handbrake" class="t-big">⛔</button>
        <button data-key="KeyE">🚪</button>
        <button data-key="KeyV">🎥</button>
        <button data-key="KeyG">📯</button>
      </div>`;
    this.root = root;
    const press = code => { if (!inp.keys.has(code)) inp.pressed.add(code); inp.keys.add(code); };
    const release = code => inp.keys.delete(code);
    // ---- buttons
    for (const b of root.querySelectorAll('button')) {
      const key = b.dataset.key, act = b.dataset.act;
      const down = e => {
        if (e.cancelable) e.preventDefault(); e.stopPropagation(); b.classList.add('on');
        if (game.state !== 'playing' && act !== 'pause') return;
        if (key === 'Tab' || key === 'KeyM') { window.dispatchEvent(new KeyboardEvent('keydown', { code: key })); return; }
        if (key) press(key);
        if (act === 'fire') { inp.mouse.left = true; inp.mouse.leftPressed = true; }
        if (act === 'aim') { this.aim = !this.aim; inp.mouse.right = this.aim; b.classList.toggle('toggled', this.aim); }
        if (act === 'crouch') { this.crouch = !this.crouch; if (this.crouch) inp.keys.add('KeyC'); else inp.keys.delete('KeyC'); b.classList.toggle('toggled', this.crouch); }
        if (act === 'use') press('KeyE');
        if (act === 'weapon') inp.mouse.wheel += 1;
        if (act === 'pause') game.pause && game.pause();
      };
      const up = e => {
        if (e.cancelable) e.preventDefault(); b.classList.remove('on');
        if (key) release(key);
        if (act === 'fire') inp.mouse.left = false;
        if (act === 'use') release('KeyE');
      };
      b.addEventListener('touchstart', down, { passive: false }); b.addEventListener('touchend', up, { passive: false }); b.addEventListener('touchcancel', up, { passive: false });
      b.addEventListener('mousedown', down); b.addEventListener('mouseup', up);
    }
    // ---- joystick (left half)
    const stick = $('t-stick'), knob = $('t-knob'), R = 56;
    let sid = null, sx = 0, sy = 0;
    const move = $('t-move');
    move.addEventListener('touchstart', e => {
      if (e.cancelable) e.preventDefault(); const t = e.changedTouches[0]; if (sid !== null) return;
      sid = t.identifier; sx = t.clientX; sy = t.clientY;
      stick.style.left = `${sx - 70}px`; stick.style.top = `${sy - 70}px`; stick.classList.remove('hidden'); knob.style.transform = 'translate(0,0)';
    }, { passive: false });
    const stickMove = e => {
      for (const t of e.changedTouches) if (t.identifier === sid) {
        if (e.cancelable) e.preventDefault();
        let dx = t.clientX - sx, dy = t.clientY - sy; const L = Math.hypot(dx, dy);
        if (L > R) { dx *= R / L; dy *= R / L; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        inp.axis.x = dx / R; inp.axis.y = dy / R;
      }
    };
    const stickEnd = e => { for (const t of e.changedTouches) if (t.identifier === sid) { sid = null; inp.axis.x = inp.axis.y = 0; stick.classList.add('hidden'); } };
    move.addEventListener('touchmove', stickMove, { passive: false }); move.addEventListener('touchend', stickEnd); move.addEventListener('touchcancel', stickEnd);
    // ---- look (right side)
    const look = $('t-look'); const last = new Map();
    look.addEventListener('touchstart', e => { if (e.cancelable) e.preventDefault(); for (const t of e.changedTouches) last.set(t.identifier, [t.clientX, t.clientY]); }, { passive: false });
    look.addEventListener('touchmove', e => {
      if (e.cancelable) e.preventDefault();
      for (const t of e.changedTouches) { const l = last.get(t.identifier); if (!l) continue; inp.mouse.dx += (t.clientX - l[0]) * 2.4; inp.mouse.dy += (t.clientY - l[1]) * 2.4; last.set(t.identifier, [t.clientX, t.clientY]); }
    }, { passive: false });
    const lookEnd = e => { for (const t of e.changedTouches) last.delete(t.identifier); };
    look.addEventListener('touchend', lookEnd); look.addEventListener('touchcancel', lookEnd);
  }
  update() {
    const g = this.g, driving = !!g.driving, show = g.state === 'playing' && !g.uiOpen;
    this.root.classList.toggle('hidden', !show);
    $('t-foot').classList.toggle('hidden', driving); $('t-drive').classList.toggle('hidden', !driving);
    $('t-use').classList.toggle('ready', !!(g.interact && g.interact.current));
    $('t-fire').classList.toggle('dim', !!(g.weapons && g.weapons.def.melee));
  }
}
