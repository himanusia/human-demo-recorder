/**
 * OS-level native macOS human cursor & keyboard engine.
 * Drives the real macOS cursor and keyboard via CoreGraphics CGEvents (src/os-input.swift),
 * so the native macOS pointer (arrow / hand / I-beam), native <select> dropdowns,
 * Chrome toolbar/extension clicks, text blocking (click-and-drag), and real Cmd+C / Cmd+V
 * are 100% authentic with zero fake SVG overlays or automation tells.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, execFileSync } from 'node:child_process';
import readline from 'node:readline';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => min + Math.random() * (max - min);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Log-normal human timing (non-uniform, organic reaction times). */
export function humanDelay(medianMs, sigma = 0.28, minMs = 40, maxMs = medianMs * 2.4) {
  const u1 = Math.max(1e-6, Math.random());
  const u2 = Math.random();
  const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
  return Math.round(clamp(medianMs * Math.exp(sigma * z), minMs, maxMs));
}

function cubicBezier(t, p0, p1, p2, p3) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

function fittsEase(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// macOS virtual keycodes
export const KEY = {
  A: 0,
  C: 8,
  V: 9,
  RETURN: 36,
  TAB: 48,
  SPACE: 49,
  BACKSPACE: 51,
  ESCAPE: 53,
  LEFT: 123,
  RIGHT: 124,
  DOWN: 125,
  UP: 126,
};

export function ensureOsDriverBinary(binPath = '/tmp/hdr_os_input') {
  const swiftSrc = path.join(__dirname, 'os-input.swift');
  if (!fs.existsSync(binPath)) {
    execFileSync('swiftc', ['-O', swiftSrc, '-o', binPath], { stdio: 'inherit' });
  }
  return binPath;
}

export function setClipboard(text) {
  execFileSync('pbcopy', [], { input: String(text) });
}

export class OsHumanCursor {
  constructor({ binPath = '/tmp/hdr_os_input' } = {}) {
    this.binPath = ensureOsDriverBinary(binPath);
    this.proc = null;
    this.rl = null;
    this.waiters = [];
    this.x = 680;
    this.y = 420;
  }

  async start() {
    if (this.proc) return;
    this.proc = spawn(this.binPath, [], { stdio: ['pipe', 'pipe', 'inherit'] });
    this.rl = readline.createInterface({ input: this.proc.stdout });
    const readyP = new Promise((resolve) => {
      this.rl.once('line', () => resolve());
    });
    this.rl.on('line', (line) => {
      const w = this.waiters.shift();
      if (w) {
        try {
          w(JSON.parse(line));
        } catch {
          w({ ok: false, raw: line });
        }
      }
    });
    await readyP;
    const pos = await this._req({ op: 'pos' });
    if (pos?.ok && Number.isFinite(pos.x)) {
      this.x = pos.x;
      this.y = pos.y;
    }
  }

  async stop() {
    if (!this.proc) return;
    try {
      await this._req({ op: 'quit' });
    } catch {}
    try { this.rl?.close(); } catch {}
    try { this.proc.kill(); } catch {}
    this.proc = null;
  }

  _send(obj) {
    if (!this.proc) throw new Error('OsHumanCursor not started');
    this.proc.stdin.write(JSON.stringify(obj) + '\n');
  }

  _req(obj) {
    return new Promise((resolve) => {
      this.waiters.push(resolve);
      this._send(obj);
    });
  }

  /** Map a Playwright page viewport coordinate (vx, vy) to macOS global screen coordinates. */
  async getPageOrigin(page) {
    return await page.evaluate(() => {
      const chromeLeft = 0; // macOS Chrome viewport is flush-left even when right-side extension panel is open
      const chromeTop = Math.max(0, Math.round(window.outerHeight - window.innerHeight));
      return {
        ox: window.screenX + chromeLeft,
        oy: window.screenY + chromeTop,
        winX: window.screenX,
        winY: window.screenY,
        outerW: window.outerWidth,
        outerH: window.outerHeight,
        innerW: window.innerWidth,
        innerH: window.innerHeight,
      };
    });
  }

  async locatorScreenBox(locator) {
    const page = locator.page();
    await locator.waitFor({ state: 'visible', timeout: 15000 });
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await sleep(humanDelay(80, 0.25, 45, 160));
    let [box, orig] = await Promise.all([locator.boundingBox(), this.getPageOrigin(page)]);
    if (!box) return null;
    // Keep target comfortably away from top/bottom window edges (and macOS Dock zone)
    if (box.y < 60 || box.y + box.height > orig.innerH - 90) {
      await locator.evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' })).catch(() => {});
      await sleep(120);
      [box, orig] = await Promise.all([locator.boundingBox(), this.getPageOrigin(page)]);
      if (!box) return null;
    }
    return {
      x: orig.ox + box.x,
      y: orig.oy + box.y,
      width: box.width,
      height: box.height,
      orig,
    };
  }

  async _moveCurve(tx, ty, targetSize = 100, { drag = false, speedScale = 1 } = {}) {
    const sx = this.x;
    const sy = this.y;
    const dist = Math.hypot(tx - sx, ty - sy);
    if (dist < 2) return;

    const id = Math.log2(dist / Math.max(18, targetSize) + 1);
    const baseDur = (165 + id * 145) * rand(0.84, 1.24) * speedScale;
    const durationMs = clamp(baseDur, 140, 1100);
    const steps = clamp(Math.round(durationMs / 13), 12, 85);

    const dx = tx - sx;
    const dy = ty - sy;
    const perpX = -dy / (dist || 1);
    const perpY = dx / (dist || 1);
    const arc = Math.min(130, dist * rand(0.1, 0.28)) * (Math.random() < 0.5 ? 1 : -1);
    const arc2 = arc * rand(0.35, 0.95);

    const c1x = sx + dx * rand(0.22, 0.38) + perpX * arc;
    const c1y = sy + dy * rand(0.22, 0.38) + perpY * arc;
    const c2x = sx + dx * rand(0.62, 0.80) + perpX * arc2;
    const c2y = sy + dy * rand(0.62, 0.80) + perpY * arc2;

    const stepMs = durationMs / steps;
    const op = drag ? 'drag' : 'move';
    for (let i = 1; i <= steps; i++) {
      const t = fittsEase(i / steps);
      const jitter = i < steps - 2 ? rand(-0.9, 0.9) : 0;
      const nx = cubicBezier(t, sx, c1x, c2x, tx) + jitter;
      const ny = cubicBezier(t, sy, c1y, c2y, ty) + jitter;
      this._send({ op, x: nx, y: ny });
      this.x = nx;
      this.y = ny;
      await sleep(stepMs * rand(0.85, 1.15));
    }
    this._send({ op, x: tx, y: ty });
    this.x = tx;
    this.y = ty;
  }

  /** Smoothly move the real macOS cursor to screen coordinates (tx, ty). */
  async moveToScreen(tx, ty, targetSize = 100, opts = {}) {
    const dist = Math.hypot(tx - this.x, ty - this.y);
    if (!opts.noOvershoot && dist > 260 && Math.random() < 0.42) {
      const ang = Math.atan2(ty - this.y, tx - this.x) + rand(-0.22, 0.22);
      const over = rand(7, 20);
      await this._moveCurve(tx + Math.cos(ang) * over, ty + Math.sin(ang) * over, targetSize, opts);
      await sleep(humanDelay(55, 0.35, 25, 110));
      await this._moveCurve(tx, ty, 34, { ...opts, speedScale: 0.7 });
    } else {
      await this._moveCurve(tx, ty, targetSize, opts);
    }
  }

  /** Real OS mouse click at global screen coordinates. */
  async clickScreen(tx, ty, { hoverMs = null, postMs = null, targetSize = 90 } = {}) {
    await this.moveToScreen(tx, ty, targetSize);
    await sleep(hoverMs ?? humanDelay(210, 0.38, 100, 520));
    await this._req({ op: 'down', x: tx, y: ty, clicks: 1 });
    await sleep(humanDelay(68, 0.25, 38, 130));
    await this._req({ op: 'up', x: tx, y: ty, clicks: 1 });
    await sleep(postMs ?? humanDelay(240, 0.36, 110, 560));
  }

  /** Real OS mouse click on a Playwright locator. */
  async click(locator, opts = {}) {
    const sbox = await this.locatorScreenBox(locator);
    if (!sbox) {
      await locator.click({ force: opts.force });
      return;
    }
    const tx = sbox.x + sbox.width * rand(0.28, 0.72);
    const ty = sbox.y + sbox.height * rand(0.32, 0.68);
    await this.clickScreen(tx, ty, {
      hoverMs: opts.hoverMs ?? null,
      postMs: opts.postMs ?? null,
      targetSize: Math.min(sbox.width, sbox.height),
    });
  }

  /** Natural tab switch with deliberate pre-pause, OS click, and organic settle pause. */
  async switchTab(locator, settleMs = 1050) {
    await sleep(humanDelay(280, 0.32, 160, 520));
    await this.click(locator, {
      hoverMs: humanDelay(270, 0.3, 170, 480),
      postMs: humanDelay(220, 0.28, 130, 400),
    });
    await sleep(humanDelay(settleMs, 0.18, Math.round(settleMs * 0.75), Math.round(settleMs * 1.35)));
  }

  /**
   * Native macOS <select> dropdown selection using real mouse click + Arrow keys + Return!
   * The real macOS dropdown visibly opens and closes on screen.
   */
  async selectNativeDropdown(locator, targetValue) {
    const info = await locator.evaluate((el, val) => {
      const opts = Array.from(el.options).map((o) => o.value);
      return { cur: el.selectedIndex, target: opts.indexOf(val), count: opts.length };
    }, targetValue);
    if (info.target < 0) throw new Error(`Option ${targetValue} not found in <select>`);
    await this.click(locator, {
      hoverMs: humanDelay(220, 0.3, 130, 420),
      postMs: humanDelay(420, 0.25, 280, 680),
    });
    const diff = info.target - info.cur;
    // macOS Chrome <select> opens a modal Cocoa NSMenu aligned over the select box
    // (currently-selected option sits right over the box; each adjacent option is ~26px).
    // Moving & clicking the target row closes the modal NSMenu cleanly without swallowing the next click.
    const sbox = await this.locatorScreenBox(locator);
    if (sbox) {
      const itemX = sbox.x + sbox.width * rand(0.35, 0.58);
      const itemY = sbox.y + sbox.height * 0.5 + diff * 26;
      await sleep(humanDelay(320, 0.24, 210, 480));
      await this.clickScreen(itemX, itemY, {
        hoverMs: humanDelay(200, 0.25, 120, 340),
        postMs: humanDelay(300, 0.24, 190, 460),
      });
    }

    // Verify selection took effect (fallback if OS focus was stolen)
    const after = await locator.inputValue().catch(() => '');
    if (after !== targetValue) {
      await locator.selectOption(targetValue);
      await sleep(220);
    }
  }

  /**
   * Real OS click-and-drag text selection (blocking/highlighting) on a locator.
   * Optionally presses real Cmd+C to copy the highlighted text to macOS clipboard.
   */
  async selectText(locator, { copy = false, holdMs = 550 } = {}) {
    const sbox = await this.locatorScreenBox(locator);
    if (!sbox) return;
    // Try to get tighter text-node bounds via DOM Range
    const tight = await locator.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = range.getBoundingClientRect();
      return r.width > 4 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
    }).catch(() => null);

    const bx = tight ? sbox.orig.ox + tight.x : sbox.x;
    const by = tight ? sbox.orig.oy + tight.y : sbox.y;
    const bw = tight ? tight.width : sbox.width;
    const bh = tight ? tight.height : sbox.height;

    const startX = bx - 3;
    const endX = bx + bw + 4;
    const midY = by + bh * rand(0.45, 0.58);

    await this.moveToScreen(startX, midY, 40);
    await sleep(humanDelay(160, 0.3, 90, 320));
    await this._req({ op: 'down', x: startX, y: midY, clicks: 1 });
    await sleep(humanDelay(70, 0.25, 40, 120));
    await this._moveCurve(endX, midY + rand(-2, 2), 60, { drag: true, speedScale: 1.15 });
    await sleep(humanDelay(65, 0.25, 35, 110));
    await this._req({ op: 'up', x: endX, y: midY, clicks: 1 });
    await sleep(humanDelay(holdMs, 0.22, 300, 900));

    if (copy) {
      await this._req({ op: 'key', code: KEY.C, flags: ['cmd'] });
      await sleep(humanDelay(240, 0.28, 140, 420));
    }
  }

  /**
   * Real OS copy-paste into an input: clicks input, optionally masks password,
   * clears existing value via Cmd+A + Backspace, sets clipboard (unless already copied),
   * and presses real Cmd+V!
   */
  async paste(locator, value = null, { maskPassword = false, useExistingClipboard = false } = {}) {
    await this.click(locator, {
      hoverMs: humanDelay(170, 0.3, 90, 340),
      postMs: humanDelay(140, 0.28, 80, 260),
    });
    if (maskPassword) {
      await locator.evaluate((el) => { el.type = 'password'; }).catch(() => {});
    }
    const existing = await locator.inputValue().catch(() => '');
    if (existing) {
      await this._req({ op: 'key', code: KEY.A, flags: ['cmd'] });
      await sleep(humanDelay(90, 0.25, 50, 170));
      await this._req({ op: 'key', code: KEY.BACKSPACE });
      await sleep(humanDelay(110, 0.25, 60, 200));
    }
    if (!useExistingClipboard && value !== null) {
      setClipboard(value);
    }
    await sleep(humanDelay(260, 0.32, 140, 480)); // natural Cmd+V hesitation
    await this._req({ op: 'key', code: KEY.V, flags: ['cmd'] });
    await sleep(humanDelay(240, 0.3, 130, 440));
  }

  /** Real OS human keyboard typing with non-uniform log-normal cadence. */
  async type(locator, text, { maskPassword = false } = {}) {
    await this.click(locator, {
      hoverMs: humanDelay(180, 0.3, 100, 360),
      postMs: humanDelay(150, 0.28, 90, 280),
    });
    if (maskPassword) {
      await locator.evaluate((el) => { el.type = 'password'; }).catch(() => {});
    }
    const existing = await locator.inputValue().catch(() => '');
    if (existing) {
      await this._req({ op: 'key', code: KEY.A, flags: ['cmd'] });
      await sleep(humanDelay(85, 0.25, 50, 150));
      await this._req({ op: 'key', code: KEY.BACKSPACE });
      await sleep(humanDelay(130, 0.28, 70, 240));
    }
    for (let i = 0; i < text.length; i++) {
      await this._req({ op: 'type', text: text[i] });
      const base = humanDelay(86, 0.36, 42, 220);
      const think = Math.random() < 0.12 ? humanDelay(140, 0.4, 70, 280) : 0;
      await sleep(base + think);
    }
    await sleep(humanDelay(220, 0.3, 120, 420));
  }

  /** Expressive gesture: naturally circle around an element being explained. */
  async circleElement(locator, { loops = 1.15, padding = 14 } = {}) {
    const sbox = await this.locatorScreenBox(locator);
    if (!sbox) return;
    const cx = sbox.x + sbox.width / 2;
    const cy = sbox.y + sbox.height / 2;
    const rx = Math.min(240, sbox.width / 2 + padding);
    const ry = Math.min(140, sbox.height / 2 + padding);
    const startAngle = rand(-Math.PI, Math.PI);
    const dir = Math.random() < 0.5 ? 1 : -1;

    await this.moveToScreen(cx + Math.cos(startAngle) * rx, cy + Math.sin(startAngle) * ry, 80);
    await sleep(humanDelay(110, 0.28, 60, 200));

    const totalSteps = Math.round(52 * loops);
    for (let i = 1; i <= totalSteps; i++) {
      const p = i / totalSteps;
      const a = startAngle + dir * p * Math.PI * 2 * loops;
      const wobble = 1 + Math.sin(p * Math.PI * 5) * 0.05;
      const nx = cx + Math.cos(a) * rx * wobble + rand(-1.2, 1.2);
      const ny = cy + Math.sin(a) * ry * wobble + rand(-1.2, 1.2);
      this._send({ op: 'move', x: nx, y: ny });
      this.x = nx;
      this.y = ny;
      await sleep(rand(14, 23));
    }
    await sleep(humanDelay(200, 0.32, 100, 400));
  }

  /** Expressive gesture: sweep underneath a heading or metric like pointing at it. */
  async underlineElement(locator) {
    const sbox = await this.locatorScreenBox(locator);
    if (!sbox) return;
    const y = sbox.y + sbox.height + rand(3, 8);
    await this.moveToScreen(sbox.x + rand(2, 10), y, 60);
    await sleep(humanDelay(110, 0.25, 60, 200));
    await this._moveCurve(sbox.x + sbox.width - rand(2, 10), y + rand(-3, 3), 80, { speedScale: 1.2 });
    await sleep(humanDelay(240, 0.3, 120, 440));
  }

  /**
   * Organic random idle behavior while narrating: mixes natural stillness
   * (humans often rest the mouse while speaking) with lazy, unpredictable drifts.
   */
  async idleWander(durationMs = 2400, bounds = { x1: 220, y1: 180, x2: 1280, y2: 860 }) {
    const tEnd = Date.now() + durationMs;
    while (Date.now() < tEnd) {
      const rem = tEnd - Date.now();
      if (rem < 260) {
        await sleep(rem);
        break;
      }
      // 45% chance to rest still for a moment, 55% chance to drift lazily
      if (Math.random() < 0.45) {
        await sleep(Math.min(rem, humanDelay(680, 0.42, 260, 1400)));
      } else {
        const dx = rand(-180, 180);
        const dy = rand(-110, 110);
        const nx = clamp(this.x + dx, bounds.x1, bounds.x2);
        const ny = clamp(this.y + dy, bounds.y1, bounds.y2);
        await this._moveCurve(nx, ny, 160, { speedScale: rand(1.15, 1.65) });
        const afterRem = tEnd - Date.now();
        if (afterRem > 0) {
          await sleep(Math.min(afterRem, humanDelay(520, 0.4, 180, 1100)));
        }
      }
    }
  }

  /** Real OS smooth trackpad scroll (negative dy = scroll down on macOS natural scroll? CGEvent pixel: negative = scroll down). */
  async smoothScroll(totalPx = -320, steps = 18) {
    const perStep = Math.round(totalPx / steps);
    for (let i = 0; i < steps; i++) {
      this._send({ op: 'scroll', dy: perStep, dx: 0 });
      await sleep(rand(22, 38));
    }
    await sleep(humanDelay(260, 0.3, 140, 480));
  }

  /** Press a single OS key with optional modifier flags. */
  async pressKey(code, flags = []) {
    await this._req({ op: 'key', code, flags });
    await sleep(humanDelay(140, 0.28, 70, 260));
  }
}
