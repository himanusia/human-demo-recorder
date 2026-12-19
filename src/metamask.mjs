/**
 * MetaMask v13+ Playwright helper for real headed browser demo recordings.
 * Supports isolated dummy wallet onboarding, multi-account import, EIP-2255
 * permission revocation on account switch, and HumanCursor-driven popup clicks.
 */
import fs from 'node:fs';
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
 * Launch real headed Chromium with an unpacked MetaMask extension in an
 * isolated temporary profile directory (never touches the user's real browser).
 */
export async function launchBrowserWithMetaMask({
  extPath,
  profileDir = '/tmp/mm_demo_live',
  windowSize = { width: 1440, height: 960 },
  windowPos = { x: 40, y: 40 },
  cleanProfile = true,
} = {}) {
  if (!extPath) throw new Error('extPath is required');
  if (cleanProfile) {
    fs.rmSync(profileDir, { recursive: true, force: true });
  }
  const ctx = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    args: [
      `--disable-extensions-except=${extPath}`,
      `--load-extension=${extPath}`,
      `--window-size=${windowSize.width},${windowSize.height}`,
      `--window-position=${windowPos.x},${windowPos.y}`,
      '--no-first-run',
      '--no-default-browser-check',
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
 * Complete MetaMask v13 onboarding using a fresh random mnemonic (prevents
 * MetaMask Profile Sync from hanging on "Syncing..." in the Accounts drawer).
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
 * Returns the exact account display names (e.g. ["Account 1", "Imported Account 1", ...]).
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
    pauseBeforeClickMs: 800,
    maxMs: 20000,
    urls,
  });
  return await p;
}

/**
 * Adaptive popup handler for chained MetaMask v13 confirmations (Connect,
 * Sign, Confirm, Switch network). When `hc` (HumanCursor) is provided, the
 * cursor visibly moves to and clicks each MetaMask button with a ripple.
 */
export async function approveMetaMaskUntil(ctx, doneFn, {
  hc = null,
  pauseBeforeClickMs = 1400,
  maxMs = 35000,
  urls = getMetaMaskUrls(),
} = {}) {
  const deadline = Date.now() + maxMs;
  let lastActionMs = Date.now();
  let fallbackTab = null;
  await sleep(500);

  while (Date.now() < deadline) {
    if (await doneFn().catch(() => false)) break;

    let popup = ctx.pages().find(
      (p) => !p.isClosed() && (p.url().includes('notification.html') || p.url().includes('#/confirm') || p.url().includes('#/connect'))
    );

    if (!popup && Date.now() - lastActionMs > 2800 && (!fallbackTab || fallbackTab.isClosed())) {
      const p = await ctx.newPage();
      await p.goto(urls.notification, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await sleep(700);
      const hasBtn = await p.getByRole('button', { name: /^(Connect|Next|Confirm|Sign|Approve|Switch network|Got it)$/i }).first().isVisible().catch(() => false);
      if (hasBtn) {
        fallbackTab = p;
        popup = p;
      } else {
        await p.close().catch(() => {});
        lastActionMs = Date.now();
      }
    }

    if (popup && !popup.isClosed()) {
      await popup.waitForLoadState('domcontentloaded').catch(() => {});
      await popup.bringToFront().catch(() => {});
      if (hc) await hc.attach(popup).catch(() => {});

      const scrollBtn = popup.locator('[data-testid="signature-request-scroll-button"]').first();
      if (await scrollBtn.isVisible().catch(() => false)) {
        if (hc) {
          await hc.click(scrollBtn, { hoverMinMs: 120, hoverMaxMs: 200 }).catch(() => scrollBtn.click().catch(() => {}));
        } else {
          await scrollBtn.click().catch(() => {});
        }
        await sleep(350);
      }

      const btn = popup.getByRole('button', { name: /^(Connect|Next|Confirm|Sign|Approve|Switch network|Got it)$/i }).first();
      if (await btn.isVisible().catch(() => false) && await btn.isEnabled().catch(() => false)) {
        await sleep(pauseBeforeClickMs);
        if (!popup.isClosed()) {
          if (hc) {
            await hc.click(btn, { hoverMinMs: 200, hoverMaxMs: 320, postMinMs: 120, postMaxMs: 200 }).catch(() => btn.click().catch(() => {}));
          } else {
            await btn.click().catch(() => {});
          }
          lastActionMs = Date.now();
          await sleep(700);
        }
        continue;
      }
    }
    await sleep(250);
  }

  if (fallbackTab && !fallbackTab.isClosed()) {
    await fallbackTab.close().catch(() => {});
  }
}

/**
 * Switch active MetaMask account cleanly:
 * 1. Revokes site `eth_accounts` permission (EIP-2255) on `app` so next request binds cleanly.
 * 2. Switches to `mm` tab with a natural settle pause.
 * 3. Visibly opens the account switcher and selects `accountName` via HumanCursor (when provided).
 * 4. Returns to `app` tab with a natural settle pause and re-attaches cursor.
 */
export async function switchMetaMaskAccount(mm, app, accountName, {
  hc = null,
  pauseMs = 1000,
  tabSettleMs = 600,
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

  await sleep(260);
  await mm.bringToFront();
  if (!mm.url().endsWith('#/')) {
    await mm.goto(`${urls.home}#/`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    await sleep(900);
  }
  await sleep(tabSettleMs);
  if (hc) await hc.attach(mm).catch(() => {});

  const menuBtn = mm.locator('[data-testid="account-menu-icon"]').first();
  await menuBtn.waitFor({ timeout: 10000 });
  await mm.keyboard.press('Escape').catch(() => {});
  await sleep(220);

  if (hc) {
    await hc.click(menuBtn, { force: true, hoverMinMs: 200, hoverMaxMs: 320 });
  } else {
    await menuBtn.click({ force: true });
  }
  await sleep(700);

  const target = mm.getByText(accountName, { exact: true }).first();
  await target.waitFor({ timeout: 10000 });
  if (hc) {
    await hc.click(target, { hoverMinMs: 220, hoverMaxMs: 340 });
  } else {
    await target.click();
  }
  await sleep(pauseMs);

  await app.bringToFront();
  await sleep(tabSettleMs);
  if (hc) await hc.attach(app).catch(() => {});
}
