/**
 * MetaMask v13+ Playwright + OS-level helper for real headed browser demo recordings.
 * Features:
 * - Zero automation banner (`ignoreDefaultArgs: ['--enable-automation']`)
 * - Pre-pinned MetaMask fox icon in Chrome's top-right toolbar
 * - Fresh random mnemonic onboarding (avoids Profile Sync hangs)
 * - Fast right-side MetaMask side-panel account switching via real OS clicks
 * - Adaptive popup confirmation handler driven by OsHumanCursor / HumanCursor
 */
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { Wallet } from 'ethers';

export const EXT_SCHEME = ['chrome-extension', '//'].join(':');
export const DEFAULT_MM_ID = 'nkbihfbeogaeaoehlefnkodbefgpgknn';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function getMetaMaskUrls(extId = DEFAULT_MM_ID) {
  const base = `${EXT_SCHEME}${extId}`;
  return {
    home: `${base}/home.html`,
    notification: `${base}/notification.html`,
  };
}

/**
 * Pin MetaMask in Chrome's toolbar via Default/Preferences so the fox icon
 * is immediately visible at top-right on launch.
 */
export function pinMetaMaskInProfile(profileDir, extId = DEFAULT_MM_ID) {
  const defDir = path.join(profileDir, 'Default');
  fs.mkdirSync(defDir, { recursive: true });
  const prefPath = path.join(defDir, 'Preferences');
  let pref = {};
  if (fs.existsSync(prefPath)) {
    try { pref = JSON.parse(fs.readFileSync(prefPath, 'utf8')); } catch {}
  }
  pref.extensions = pref.extensions || {};
  pref.extensions.pinned_extensions = Array.from(new Set([...(pref.extensions.pinned_extensions || []), extId]));
  pref.credentials_enable_service = false;
  pref.profile = pref.profile || {};
  pref.profile.password_manager_enabled = false;
  pref.profile.password_manager_leak_detection = false;
  fs.writeFileSync(prefPath, JSON.stringify(pref));
}

/**
 * Launch real headed Chromium with unpacked MetaMask in an isolated /tmp profile
 * and ZERO "controlled by automated test software" infobar.
 */
export async function launchBrowserWithMetaMask({
  extPath,
  profileDir = '/tmp/mm_demo_live',
  windowSize = { width: 1440, height: 960 },
  windowPos = { x: 40, y: 40 },
  cleanProfile = true,
  pinExtension = true,
} = {}) {
  if (!extPath) throw new Error('extPath is required');
  if (cleanProfile) {
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
  if (pinExtension) {
    pinMetaMaskInProfile(profileDir, DEFAULT_MM_ID);
  }
  const ctx = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    ignoreDefaultArgs: ['--enable-automation'],
    args: [
      `--disable-extensions-except=${extPath}`,
      `--load-extension=${extPath}`,
      `--window-size=${windowSize.width},${windowSize.height}`,
      `--window-position=${windowPos.x},${windowPos.y}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-save-password-bubble',
      '--disable-features=PasswordManagerOnboarding,PasswordLeakDetection,AutofillServerCommunication',
    ],
    viewport: null,
  });

  let mm = null;
  for (let i = 0; i < 45; i++) {
    mm = ctx.pages().find((p) => p.url().startsWith(EXT_SCHEME));
    if (mm) break;
    await sleep(300);
  }
  if (!mm) throw new Error('MetaMask onboarding page not found');
  await mm.waitForLoadState('domcontentloaded');
  await sleep(1600);

  const extId = new URL(mm.url()).host || DEFAULT_MM_ID;
  return { ctx, mm, extId, urls: getMetaMaskUrls(extId) };
}

/**
 * Complete MetaMask v13 onboarding using a fresh random mnemonic.
 */
export async function onboardMetaMask(mm, {
  mnemonic = Wallet.createRandom().mnemonic.phrase,
  password = 'DemoPassword123!',
  urls = getMetaMaskUrls(),
} = {}) {
  await mm.getByRole('button', { name: /existing wallet/i }).click();
  await sleep(700);
  await mm.getByRole('button', { name: /Secret Recovery Phrase|SRP|import/i }).first().click();
  await sleep(700);
  await mm.locator('textarea').first().click();
  await mm.keyboard.type(mnemonic, { delay: 6 });
  await sleep(500);
  await mm.locator('[data-testid="import-srp-confirm"]').click();
  await sleep(1000);

  const passInputs = mm.locator('input[type="password"]');
  await passInputs.nth(0).waitFor({ timeout: 15000 });
  await passInputs.nth(0).fill(password);
  await passInputs.nth(1).fill(password);

  const cbs = mm.locator('input[type="checkbox"]');
  for (let i = 0; i < await cbs.count(); i++) {
    if (!(await cbs.nth(i).isChecked().catch(() => true))) {
      await cbs.nth(i).click({ force: true }).catch(() => {});
    }
  }
  await sleep(300);
  await mm.getByRole('button', { name: /Create password|Import my wallet|Continue/i }).first().click();
  await sleep(1500);

  for (const pat of [/Maybe later/i, /Continue/i, /Open wallet/i]) {
    const b = mm.getByRole('button', { name: pat }).first();
    if (await b.isVisible().catch(() => false) && await b.isEnabled().catch(() => false)) {
      await b.click();
      await sleep(1800);
    }
  }
  await sleep(1400);
  await mm.goto(`${urls.home}#/`, { waitUntil: 'domcontentloaded' });
  await sleep(2200);
  return { mnemonic, password };
}

/**
 * Ensure `count` accounts exist in MetaMask v13 by importing random private keys.
 */
export async function ensureMetaMaskAccounts(mm, count = 3, { urls = getMetaMaskUrls() } = {}) {
  await mm.bringToFront();
  await mm.goto(`${urls.home}#/`, { waitUntil: 'domcontentloaded' });
  await sleep(2200);

  const names = [];
  const firstAcc = (await mm.locator('[data-testid="app-header-account-name"]').first().innerText().catch(() => 'Account 1')).trim();
  names.push(firstAcc || 'Account 1');

  for (let targetIdx = 2; targetIdx <= count; targetIdx++) {
    const menuBtn = mm.locator('[data-testid="account-menu-icon"]').first();
    await menuBtn.waitFor({ timeout: 15000 });
    await mm.keyboard.press('Escape').catch(() => {});
    await sleep(250);
    await menuBtn.click({ force: true });
    await sleep(900);

    const addWalletBtn = mm.locator('[data-testid="account-list-add-wallet-button"]').first();
    await addWalletBtn.waitFor({ timeout: 15000 });
    for (let s = 0; s < 10; s++) {
      const t = await addWalletBtn.innerText().catch(() => '');
      if (t && !t.includes('Syncing')) break;
      await sleep(800);
    }
    await addWalletBtn.click();
    await sleep(900);

    const importAccBtn = mm.locator('[data-testid="choose-wallet-type-import-account"]').first();
    await importAccBtn.waitFor({ timeout: 10000 });
    await importAccBtn.click();
    await sleep(900);

    const pk = Wallet.createRandom().privateKey.slice(2);
    const pkInput = mm.locator('input[type="password"], input[type="text"], textarea').first();
    await pkInput.waitFor({ timeout: 10000 });
    await pkInput.fill(pk);
    await sleep(500);

    const confirmBtn = mm.getByRole('button', { name: /^(Import|Confirm|Add account)$/i }).first();
    await confirmBtn.waitFor({ timeout: 10000 });
    await confirmBtn.click();
    await sleep(1400);

    const activeName = (await mm.locator('[data-testid="app-header-account-name"]').first().innerText().catch(() => `Account ${targetIdx}`)).trim();
    names.push(activeName || `Account ${targetIdx}`);
  }
  return names;
}

/**
 * Add and switch to a custom EVM network (e.g. local Besu QBFT 1337).
 */
export async function addCustomNetwork(ctx, app, {
  chainId = '0x539',
  chainName = 'Besu QBFT Local',
  rpcUrl,
  nativeCurrency = { name: 'Ether', symbol: 'ETH', decimals: 18 },
  urls = getMetaMaskUrls(),
} = {}) {
  if (!rpcUrl) throw new Error('rpcUrl is required');
  await app.waitForFunction(() => Boolean(window.ethereum), { timeout: 15000 });
  let done = null;
  const p = app.evaluate(async (cfg) => {
    try {
      const cur = await window.ethereum.request({ method: 'eth_chainId' });
      if (cur === cfg.chainId) return 'ALREADY_ACTIVE';
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: cfg.chainId,
          chainName: cfg.chainName,
          rpcUrls: [cfg.rpcUrl],
          nativeCurrency: cfg.nativeCurrency,
        }],
      });
      return 'ADDED';
    } catch (e) {
      return 'ERR:' + (e?.message || String(e));
    }
  }, { chainId, chainName, rpcUrl, nativeCurrency }).then((r) => { done = r; return r; });

  await approveMetaMaskUntil(ctx, async () => done !== null, {
    pauseBeforeClickMs: 700,
    maxMs: 20000,
    urls,
  });
  return await p;
}

/**
 * Adaptive popup handler for chained MetaMask v13 confirmations (Connect,
 * Sign, Confirm, Switch network). Works with OsHumanCursor (real OS clicks)
 * or DOM HumanCursor.
 */
export async function approveMetaMaskUntil(ctx, doneFn, {
  hc = null,
  app = null,
  pauseBeforeClickMs = 1150,
  maxMs = 35000,
  urls = getMetaMaskUrls(),
} = {}) {
  const deadline = Date.now() + maxMs;
  const targetApp = app || ctx.pages().find((p) => !p.isClosed() && !p.url().startsWith(EXT_SCHEME));
  await sleep(650);

  let openedPanelManually = false;
  let stepCount = 0;
  let fallbackTab = null;
  let lastActionMs = Date.now();

  while (Date.now() < deadline) {
    if (await doneFn().catch(() => false)) break;

    // 1. If a standalone notification.html popup window exists, click inside it with real OS cursor
    let popup = ctx.pages().find(
      (p) => !p.isClosed() && (p.url().includes('notification.html') || p.url().includes('#/confirm') || p.url().includes('#/connect'))
    );
    // Pre-recording setup (!hc) may need notification.html tab if no OS cursor is active
    if (!hc && !popup && Date.now() - lastActionMs > 2200 && (!fallbackTab || fallbackTab.isClosed())) {
      const p = await ctx.newPage();
      await p.goto(urls.notification, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await sleep(700);
      const hasBtn = await p.getByRole('button', { name: /^(Connect|Next|Confirm|Sign|Approve|Switch network|Got it)$/i }).first().isVisible().catch(() => false);
      if (hasBtn) { fallbackTab = p; popup = p; }
      else { await p.close().catch(() => {}); lastActionMs = Date.now(); }
    }
    if (popup && !popup.isClosed()) {
      await popup.waitForLoadState('domcontentloaded').catch(() => {});
      await popup.bringToFront().catch(() => {});
      const scrollBtn = popup.locator('[data-testid="signature-request-scroll-button"]').first();
      if (await scrollBtn.isVisible().catch(() => false)) {
        if (hc) await hc.click(scrollBtn).catch(() => scrollBtn.click().catch(() => {}));
        else await scrollBtn.click().catch(() => {});
        await sleep(320);
      }
      const btn = popup.getByRole('button', { name: /^(Connect|Next|Confirm|Sign|Approve|Switch network|Got it)$/i }).first();
      if (await btn.isVisible().catch(() => false) && await btn.isEnabled().catch(() => false)) {
        await sleep(pauseBeforeClickMs);
        if (!popup.isClosed()) {
          if (hc) await hc.click(btn).catch(() => btn.click().catch(() => {}));
          else await btn.click().catch(() => {});
          stepCount++;
          await sleep(800);
        }
        continue;
      }
    }

    // 2. Right-side MetaMask extension panel flow (natural OS cursor clicks inside open right-side panel!)
    if (hc?.clickScreen && targetApp && !targetApp.isClosed()) {
      const orig = await hc.getPageOrigin(targetApp).catch(() => null);
      if (orig) {
        const panelOpen = (orig.outerW - orig.innerW) > 120;
        if (!panelOpen && !openedPanelManually && stepCount === 0) {
          // Click pinned MetaMask fox icon in top-right toolbar to open the pending request in the right-side panel
          const foxX = orig.winX + orig.outerW - 150;
          const foxY = orig.winY + 65;
          await hc.clickScreen(foxX, foxY, { postMs: 950 });
          openedPanelManually = true;
          continue;
        }
        if (panelOpen) {
          // Wait briefly so viewer clearly sees the Connect / Sign prompt inside the right-side MetaMask panel
          await sleep(stepCount === 0 ? pauseBeforeClickMs : Math.round(pauseBeforeClickMs * 0.85));
          if (await doneFn().catch(() => false)) break;

          // Gently scroll down inside the right-side panel in case a long EIP-712 / EIP-191 message needs scrolling
          const midPanelX = orig.winX + orig.outerW - 185;
          const midPanelY = orig.winY + 520;
          await hc.moveToScreen(midPanelX, midPanelY, 80);
          await hc.smoothScroll(-280, 6);
          await sleep(220);

          // Click primary bottom-right CTA button (Connect / Next / Confirm / Sign) inside the right-side panel
          const ctaX = orig.winX + orig.outerW - 102;
          const ctaY = orig.winY + orig.outerH - 46;
          await hc.clickScreen(ctaX, ctaY, {
            hoverMs: 260,
            postMs: 950,
          });
          stepCount++;
          continue;
        }
      }
    }

    await sleep(260);
  }

  if (fallbackTab && !fallbackTab.isClosed()) {
    await fallbackTab.close().catch(() => {});
  }
  // Close right-side panel cleanly if it remained open after approval completed
  if (hc?.clickScreen && targetApp && !targetApp.isClosed()) {
    const orig = await hc.getPageOrigin(targetApp).catch(() => null);
    if (orig && (orig.outerW - orig.innerW) > 120) {
      const closeX = orig.winX + orig.outerW - 24;
      const closeY = orig.winY + 106;
      await hc.clickScreen(closeX, closeY, { postMs: 380 });
    }
  }
}

/**
 * Fast, natural account switching via Chrome's pinned MetaMask extension icon
 * on the top-right toolbar (opens MetaMask right-side panel directly without
 * leaving the app tab!). Requires OsHumanCursor.
 *
 * accountIndex: 0 = Account 1, 1 = Imported Account 1, 2 = Imported Account 2
 */
export async function switchMetaMaskAccountViaSidePanel(app, accountIndex, {
  hc,
  pauseMs = 700,
} = {}) {
  if (!hc?.clickScreen) throw new Error('switchMetaMaskAccountViaSidePanel requires OsHumanCursor');

  // Revoke site eth_accounts permission (EIP-2255) so next eth_requestAccounts binds cleanly
  await app.evaluate(async () => {
    try {
      if (window.ethereum) {
        await window.ethereum.request({
          method: 'wallet_revokePermissions',
          params: [{ eth_accounts: {} }],
        });
      }
    } catch {}
  }).catch(() => {});

  await app.bringToFront();
  await sleep(180);
  let orig = await hc.getPageOrigin(app);
  const foxX = orig.winX + orig.outerW - 150;
  const foxY = orig.winY + 65;
  const accHeaderX = orig.winX + orig.outerW - 260;
  const accHeaderY = orig.winY + 148;
  const rowX = orig.winX + orig.outerW - 210;
  const rowOffsetsY = [332, 516, 598]; // Account 1, Imported Account 1, Imported Account 2
  const rowY = orig.winY + (rowOffsetsY[accountIndex] ?? 332);
  const closeX = orig.winX + orig.outerW - 24;
  const closeY = orig.winY + 106;

  // 1. Click pinned MetaMask fox icon in top-right toolbar (only if side panel isn't already open)
  if ((orig.outerW - orig.innerW) <= 120) {
    await hc.clickScreen(foxX, foxY, { postMs: 500 });
    for (let i = 0; i < 12; i++) {
      orig = await hc.getPageOrigin(app);
      if ((orig.outerW - orig.innerW) > 120) break;
      await sleep(180);
    }
    if ((orig.outerW - orig.innerW) <= 120) {
      await hc.clickScreen(foxX, foxY, { postMs: 650 });
    }
    // Wait for MetaMask side-panel React UI to finish painting
    await sleep(850);
  }
  // 2. Click Account switcher header inside right-side MetaMask panel
  await hc.clickScreen(accHeaderX, accHeaderY, { postMs: 950 });
  // 3. Click target account row
  await hc.clickScreen(rowX, rowY, { postMs: Math.max(pauseMs, 750) });
  // 4. Close side panel cleanly via its X button and verify it closed
  await hc.clickScreen(closeX, closeY, { postMs: 500 });
  orig = await hc.getPageOrigin(app);
  if ((orig.outerW - orig.innerW) > 120) {
    await hc.clickScreen(closeX, closeY, { postMs: 450 });
  }
}

/**
 * Legacy tab-based account switcher (used during pre-recording setup before closing mm tab).
 */
export async function switchMetaMaskAccount(mm, app, accountName, {
  hc = null,
  pauseMs = 800,
  tabSettleMs = 450,
  urls = getMetaMaskUrls(),
} = {}) {
  await app.evaluate(async () => {
    try {
      if (window.ethereum) {
        await window.ethereum.request({
          method: 'wallet_revokePermissions',
          params: [{ eth_accounts: {} }],
        });
      }
    } catch {}
  }).catch(() => {});

  await mm.bringToFront();
  if (!mm.url().endsWith('#/')) {
    await mm.goto(`${urls.home}#/`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await sleep(800);
  }
  await sleep(tabSettleMs);

  const menuBtn = mm.locator('[data-testid="account-menu-icon"]').first();
  await menuBtn.waitFor({ timeout: 10000 });
  await mm.keyboard.press('Escape').catch(() => {});
  await sleep(220);

  if (hc) {
    await hc.click(menuBtn, { force: true });
  } else {
    await menuBtn.click({ force: true });
  }
  await sleep(700);

  const target = mm.getByText(accountName, { exact: true }).first();
  await target.waitFor({ timeout: 10000 });
  if (hc) {
    await hc.click(target);
  } else {
    await target.click();
  }
  await sleep(pauseMs);
  await app.bringToFront();
  await sleep(tabSettleMs);
}
