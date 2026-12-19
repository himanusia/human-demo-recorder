/**
 * HumanCursor — Natural, always-visible macOS-style pointer for Playwright demo recordings.
 *
 * Implements:
 * - Cubic Bezier curved paths with randomized perpendicular arc
 * - Fitts's Law duration scaling: duration ~ log2(dist / width + 1)
 * - Overshoot + micro-correction on longer moves (> 340px)
 * - Off-center click targeting (25%-75% of target bounding box)
 * - Always-visible cross-page SVG cursor via context.addInitScript (never flashes or vanishes across tabs/popups)
 * - Separate realistic paste() (for tokens, hashes, codes) vs type() (for short human-typed inputs)
 * - Natural tab switching pace with pre-hover and post-landing settle pauses
 */

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rand = (min, max) => min + Math.random() * (max - min);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

const CURSOR_INIT_SCRIPT = () => {
  if (window.__humanCursorBooted) return;
  window.__humanCursorBooted = true;

  const ensureDom = () => {
    if (!document.documentElement) return null;
    let el = document.getElementById('__human_cursor__');
    if (!el) {
      el = document.createElement('div');
      el.id = '__human_cursor__';
      el.style.cssText = [
        'position:fixed',
        'left:0',
        'top:0',
        'width:24px',
        'height:24px',
        'pointer-events:none',
        'z-index:2147483647',
        'transform:translate3d(680px, 420px, 0)',
        'transition:opacity 180ms ease',
        'opacity:1',
        'filter:drop-shadow(0 2px 4px rgba(0,0,0,0.34))',
      ].join(';');
      el.innerHTML = `<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M4.2 2.4L19.6 11.7L12.6 13.5L9.2 20.4L4.2 2.4Z" fill="#111827" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>`;
      (document.body || document.documentElement).appendChild(el);
    }
    return el;
  };

  window.__hcMove = (x, y) => {
    const el = ensureDom();
    if (el) {
      el.style.opacity = '1';
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
    }
  };

  window.__hcPress = (x, y, pressed) => {
    const el = ensureDom();
    if (el) {
      const scale = pressed ? 0.88 : 1;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale})`;
    }
  };

  window.__hcRipple = (x, y) => {
    const root = document.body || document.documentElement;
    if (!root) return;
    const r = document.createElement('div');
    r.style.cssText = [
      'position:fixed',
      `left:${(x - 16).toFixed(1)}px`,
      `top:${(y - 16).toFixed(1)}px`,
      'width:32px',
      'height:32px',
      'border-radius:9999px',
      'border:2.2px solid rgba(37,99,235,0.78)',
      'background:rgba(37,99,235,0.14)',
      'pointer-events:none',
      'z-index:2147483646',
      'transform:scale(0.32)',
      'opacity:0.92',
      'transition:transform 420ms cubic-bezier(0.22,1,0.36,1), opacity 420ms ease-out',
    ].join(';');
    root.appendChild(r);
    requestAnimationFrame(() => {
      r.style.transform = 'scale(1.38)';
      r.style.opacity = '0';
    });
    setTimeout(() => r.remove(), 460);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ensureDom, { once: true });
  } else {
    ensureDom();
  }
};

export class HumanCursor {
  /**
   * @param {import('playwright').BrowserContext} ctx
   * @param {import('playwright').Page} initialPage
   */
  constructor(ctx, initialPage) {
    this.ctx = ctx;
    this.page = initialPage;
    this.x = 680;
    this.y = 420;
  }

  /** Register init script on context so every tab and popup gets the cursor from frame 0. */
  async installOnContext() {
    await this.ctx.addInitScript(CURSOR_INIT_SCRIPT);
  }

  /** Ensure cursor DOM is present on a specific page and synced to current (x, y). */
  async attach(page = this.page) {
    this.page = page;
    await page.evaluate(CURSOR_INIT_SCRIPT).catch(() => {});
    await page.evaluate(({ x, y }) => window.__hcMove?.(x, y), { x: this.x, y: this.y }).catch(() => {});
  }

  async setVisual(x, y, page = this.page) {
    this.x = x;
    this.y = y;
    await page.evaluate(({ px, py }) => window.__hcMove?.(px, py), { px: x, py: y }).catch(() => {});
  }

  async _moveCurve(tx, ty, targetWidth = 100, page = this.page) {
    const sx = this.x;
    const sy = this.y;
    const dx = tx - sx;
    const dy = ty - sy;
    const dist = Math.hypot(dx, dy);
    if (dist < 2) {
      await this.setVisual(tx, ty, page);
      return;
    }

    // Fitts's Law duration scaling
    const id = Math.log2(dist / Math.max(24, targetWidth) + 1);
    const totalMs = clamp(210 + id * 135 + rand(-35, 50), 220, 960);
    const steps = Math.max(14, Math.round(totalMs / 16));

    // Randomized perpendicular arc for Cubic Bezier control points
    const angle = Math.atan2(dy, dx);
    const perp = angle + (Math.random() < 0.5 ? Math.PI / 2 : -Math.PI / 2);
    const arc = clamp(dist * rand(0.08, 0.2), 14, 105);
    const cp1x = sx + dx * rand(0.22, 0.38) + Math.cos(perp) * arc * rand(0.6, 1.1);
    const cp1y = sy + dy * rand(0.22, 0.38) + Math.sin(perp) * arc * rand(0.6, 1.1);
    const cp2x = sx + dx * rand(0.62, 0.82) + Math.cos(perp) * arc * rand(0.3, 0.85);
    const cp2y = sy + dy * rand(0.62, 0.82) + Math.sin(perp) * arc * rand(0.3, 0.85);

    const easeInOut = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

    for (let i = 1; i <= steps; i++) {
      const t = easeInOut(i / steps);
      const u = 1 - t;
      let px = u * u * u * sx + 3 * u * u * t * cp1x + 3 * u * t * t * cp2x + t * t * t * tx;
      let py = u * u * u * sy + 3 * u * u * t * cp1y + 3 * u * t * t * cp2y + t * t * t * ty;
      if (i < steps - 2) {
        px += rand(-0.65, 0.65);
        py += rand(-0.65, 0.65);
      }
      await page.mouse.move(px, py).catch(() => {});
      await this.setVisual(px, py, page);
      await sleep(Math.max(8, Math.round(totalMs / steps)));
    }
  }

  /** Move cursor naturally to (tx, ty) with optional overshoot on long distances. */
  async moveTo(tx, ty, targetWidth = 100, page = this.page) {
    await this.attach(page);
    const dist = Math.hypot(tx - this.x, ty - this.y);
    if (dist > 340) {
      const angle = Math.atan2(ty - this.y, tx - this.x);
      const over = rand(10, 22);
      const ox = tx + Math.cos(angle) * over + rand(-4, 4);
      const oy = ty + Math.sin(angle) * over + rand(-4, 4);
      await this._moveCurve(ox, oy, targetWidth, page);
      await sleep(rand(35, 70));
      await this._moveCurve(tx, ty, 36, page);
    } else {
      await this._moveCurve(tx, ty, targetWidth, page);
    }
  }

  /** Move to locator, hover briefly, press with ripple, and click. */
  async click(locator, opts = {}) {
    const page = locator.page();
    await this.attach(page);
    await locator.waitFor({ state: 'visible', timeout: opts.timeout ?? 15000 });
    await locator.scrollIntoViewIfNeeded().catch(() => {});
    await sleep(opts.preDelayMs ?? 90);
    const box = await locator.boundingBox();
    if (!box) {
      await locator.click({ force: opts.force });
      return;
    }
    const tx = box.x + box.width * rand(0.28, 0.72);
    const ty = box.y + box.height * rand(0.32, 0.68);
    await this.moveTo(tx, ty, Math.min(box.width, box.height), page);
    await sleep(rand(opts.hoverMinMs ?? 170, opts.hoverMaxMs ?? 290));
    await page.evaluate(({ x, y }) => {
      window.__hcPress?.(x, y, true);
      window.__hcRipple?.(x, y);
    }, { x: tx, y: ty }).catch(() => {});
    await sleep(rand(65, 110));
    if (opts.force) {
      await locator.click({ force: true });
    } else {
      await page.mouse.click(tx, ty);
    }
    await page.evaluate(({ x, y }) => window.__hcPress?.(x, y, false), { x: tx, y: ty }).catch(() => {});
    await sleep(rand(opts.postMinMs ?? 180, opts.postMaxMs ?? 300));
  }

  /** Natural tab switch: brief pause -> smooth move & hover -> click -> settle pause. */
  async switchTab(locator, settleMs = 950) {
    await sleep(rand(220, 340));
    await this.click(locator, { hoverMinMs: 240, hoverMaxMs: 360, postMinMs: 200, postMaxMs: 320 });
    await sleep(settleMs);
  }

  /** Realistic copy-paste input (for tokens, ticket codes, hashes, private keys). */
  async paste(locator, value, opts = {}) {
    const page = locator.page();
    await this.click(locator, { hoverMinMs: 140, hoverMaxMs: 220, postMinMs: 90, postMaxMs: 140 });
    if (opts.maskPassword) {
      await locator.evaluate((el) => { el.type = 'password'; }).catch(() => {});
    }
    await sleep(rand(220, 360)); // natural Cmd+V hesitation
    await locator.fill(String(value));
    await sleep(rand(180, 280));
  }

  /** Realistic human typing (for short inputs, search terms, wrong-code tests). */
  async type(locator, text, opts = {}) {
    const page = locator.page();
    await this.click(locator, { hoverMinMs: 150, hoverMaxMs: 230, postMinMs: 100, postMaxMs: 160 });
    if (opts.maskPassword) {
      await locator.evaluate((el) => { el.type = 'password'; }).catch(() => {});
    }
    await locator.fill('');
    await sleep(rand(120, 200));
    for (let i = 0; i < text.length; i++) {
      await page.keyboard.type(text[i]);
      const base = opts.fast ? rand(24, 52) : rand(58, 128);
      const extra = Math.random() < 0.14 ? rand(75, 165) : 0;
      await sleep(base + extra);
    }
    await sleep(rand(160, 280));
  }

  /** Natural select dropdown interaction. */
  async selectOption(locator, value) {
    await this.click(locator, { hoverMinMs: 180, hoverMaxMs: 280, postMinMs: 140, postMaxMs: 220 });
    await sleep(rand(180, 300));
    await locator.selectOption(value);
    await sleep(rand(260, 400));
  }

  /** Subtle idle reading drift so the screen feels alive while narrating. */
  async drift(durationMs = 2000, page = this.page) {
    await this.attach(page);
    const tEnd = Date.now() + durationMs;
    while (Date.now() < tEnd) {
      const nx = clamp(this.x + rand(-55, 55), 140, 1260);
      const ny = clamp(this.y + rand(-35, 35), 120, 820);
      await this._moveCurve(nx, ny, 140, page);
      await sleep(Math.min(Math.max(120, tEnd - Date.now()), rand(500, 950)));
    }
  }
}
