/**
 * Complete 8-beat real-browser + MetaMask demo recorder for sss-did-recovery (v2 OS-level).
 * Uses OsHumanCursor (native macOS CoreGraphics mouse & keyboard, real native cursor captured
 * by ffmpeg -capture_cursor 1, zero automation infobar, real right-side MetaMask side panel,
 * native <select> dropdown interaction, real click-and-drag text blocking + Cmd+C/Cmd+V,
 * expressive circling/underlining gestures, organic non-uniform pacing, and dual MP4 output).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  OsHumanCursor,
  humanDelay,
  launchBrowserWithMetaMask,
  onboardMetaMask,
  ensureMetaMaskAccounts,
  addCustomNetwork,
  approveMetaMaskUntil,
  switchMetaMaskAccount,
  switchMetaMaskAccountViaSidePanel,
  CueTracker,
  startScreenRecording,
  stopScreenRecording,
  encodeDualMp4,
} from '../src/index.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LOCAL = ['http:', '', '127.0.0.1'].join('/');
const APP_URL = process.env.APP_URL || `${LOCAL}:8080`;
const API_URL = process.env.API_URL || `${LOCAL}:8788`;
const RPC_URL = process.env.RPC_URL || `${LOCAL}:8545`;
const EXT_PATH = process.env.MM_EXT_PATH || '/tmp/mm_ext';
const PROFILE_DIR = process.env.MM_PROFILE_DIR || '/tmp/mm_demo_live';
const RAW_MKV = process.env.RAW_MKV || '/tmp/sss_mm_raw.mkv';

const PROJECT_DIR = process.env.PROJECT_DIR || '/Users/mac/Code/college/courses/if4035-blockchain/sss-did-recovery';
const TOKENS_FILE = path.join(PROJECT_DIR, '.guardian-tokens');
const OUT_CLEAN_MP4 = path.join(PROJECT_DIR, 'demo-walkthrough-clean.mp4');
const OUT_SUB_MP4 = path.join(PROJECT_DIR, 'demo-walkthrough.mp4');
const OUT_SRT = path.join(PROJECT_DIR, 'demo-walkthrough.srt');
const OUT_SCRIPT = path.join(PROJECT_DIR, 'demo-narasi.md');

const tokens = JSON.parse(fs.readFileSync(TOKENS_FILE, 'utf8'));

console.log('1) Launching real headed Chromium + MetaMask (zero automation banner, pinned fox icon)...');
const { ctx, mm, urls } = await launchBrowserWithMetaMask({
  extPath: EXT_PATH,
  profileDir: PROFILE_DIR,
  windowSize: { width: 1440, height: 960 },
  windowPos: { x: 40, y: 40 },
  pinExtension: true,
});

console.log('2) Onboarding dummy MetaMask wallet (Account 1, 2, 3 + Besu 1337)...');
await onboardMetaMask(mm, { urls });
const ACCOUNTS = await ensureMetaMaskAccounts(mm, 3, { urls });
console.log('Accounts ready:', ACCOUNTS);

const app = await ctx.newPage();
await switchMetaMaskAccount(mm, app, ACCOUNTS[0], { pauseMs: 450, tabSettleMs: 300, urls });

await app.goto(APP_URL, { waitUntil: 'domcontentloaded' });
await app.evaluate(() => localStorage.clear());
await app.reload({ waitUntil: 'networkidle' });
await sleep(800);

const chainRes = await addCustomNetwork(ctx, app, {
  chainId: '0x539',
  chainName: 'Besu QBFT Local',
  rpcUrl: RPC_URL,
  urls,
});
console.log('Add Besu chain:', chainRes);

// Close MetaMask onboarding tab & about:blank so only the single clean app tab + pinned right-side fox icon remain!
await app.bringToFront();
for (const p of ctx.pages()) {
  if (p !== app) await p.close().catch(() => {});
}
await app.goto(APP_URL, { waitUntil: 'networkidle' });
await sleep(700);

// Start native macOS OS-level cursor & keyboard driver
const hc = new OsHumanCursor();
await hc.start();
// Ensure Account 1 is active and side panel is closed cleanly before recording begins
await switchMetaMaskAccountViaSidePanel(app, 0, { hc, pauseMs: 420 });
await app.bringToFront();
await hc.moveToScreen(680, 440, 120);
await sleep(500);

console.log('3) Starting real screen recording via ffmpeg avfoundation (capture_cursor=1)...');
const ff = startScreenRecording({ rawMkvPath: RAW_MKV, screenIndex: 'auto', fps: 30, captureCursor: true });
await sleep(900);
const tracker = new CueTracker(Date.now());

try {
  console.log('BEAT 1:');
  // === BEAT 1: Intro + Pilih MetaMask (native dropdown) + Kenapa 3 dari 5 & 2 Kunci ===
  let end = tracker.start('Halo, di sini saya akan mendemokan sistem pemulihan identitas terdesentralisasi atau DID berbasis Shamir Secret Sharing 3 dari 5 yang berjalan langsung di Hyperledger Besu dengan dompet MetaMask.');
  await hc.idleWander(1200);
  await end(hc);

  end = tracker.start('Kenapa kita pakai skema 3 dari 5? Supaya kalau 1 atau 2 guardian tidak aktif, pemilik tetap bisa memulihkan akun, tetapi 1 atau 2 guardian yang nakal tidak bisa mencuri kunci karena ambang minimalnya 3 share.');
  await hc.idleWander(1200);
  await end(hc);

  end = tracker.start('Kita juga memisahkan auth key untuk login harian dengan recovery key untuk pemulihan. Di sini saya pilih MetaMask lewat dropdown penanda tangan autentikasi, lalu klik Buat identitas 3-of-5.');
  const signerSelect = app.locator('select').last();
  await hc.selectNativeDropdown(signerSelect, 'metamask');
  await sleep(humanDelay(520, 0.25, 320, 820));
  const createBtn = app.getByRole('button', { name: /Buat identitas 3-of-5/i });
  await hc.click(createBtn);
  await sleep(600);
  const hasPopupOrBusy = (await createBtn.isDisabled().catch(() => false)) || ctx.pages().some((p) => p.url().includes('notification.html'));
  if (!hasPopupOrBusy && (await createBtn.isVisible().catch(() => false))) {
    await hc.click(createBtn);
  }
  await end(hc);

  // Approve MetaMask Connect + 2 EIP-191 Sign popups with real OS cursor
  end = tracker.start('MetaMask muncul untuk menghubungkan Account 1 dan menandatangani registrasi identitas. Private key tetap aman di MetaMask, sedangkan 5 share recovery key disegel per guardian lalu langsung dihapus dari browser.');
  await approveMetaMaskUntil(ctx, () => app.getByText(/Identitas aktif|versi 1/i).first().isVisible(), {
    hc,
    pauseBeforeClickMs: 1150,
    maxMs: 40000,
    urls,
  });
  await app.bringToFront();
  await app.getByText(/Identitas aktif|versi 1/i).first().waitFor({ timeout: 25000 }).catch(() => {});
  await sleep(humanDelay(1200, 0.22, 850, 1650));
  await end(hc);

  end = tracker.start('Identitas DID versi 1 sudah aktif. Bisa dilihat share di perangkat nol dan envelope tersimpan lima. Di blockchain Besu hanya tersimpan kunci publik dan Merkle root, bukan isi share.');
  const statusHint = app.getByText(/Identitas aktif|versi 1/i).first();
  if (await statusHint.isVisible().catch(() => false)) {
    await hc.underlineElement(statusHint);
  }
  const shareMetric = app.getByText(/Share di perangkat|Envelope tersimpan|0 \/ 5|5 tersimpan/i).first();
  if (await shareMetric.isVisible().catch(() => false)) {
    await hc.circleElement(shareMetric, { loops: 1.15, padding: 16 });
  }
  await hc.idleWander(1400);
  await end(hc);

  console.log('BEAT 2:');
  // === BEAT 2: Login Lintas Aplikasi (Portal Klinik & Pasar Digital) via MetaMask EIP-712 ===
  end = tracker.start('Selanjutnya kita masuk ke tab Aplikasi untuk menguji login lintas layanan dengan satu DID tanpa password baru.');
  await hc.switchTab(app.getByRole('button', { name: /^Aplikasi$/i }), 1050);
  await end(hc);

  end = tracker.start('Saya klik Masuk ke Portal Klinik. MetaMask meminta tanda tangan EIP-712 yang terikat domain aplikasi, chain ID, dan nonce sekali pakai supaya tanda tangan tidak bisa dicuri untuk login ke aplikasi lain.');
  await hc.click(app.getByRole('button', { name: /Masuk ke Portal Klinik/i }));
  await approveMetaMaskUntil(ctx, async () => (await app.getByRole('button', { name: /Cek sesi aktif/i }).count()) >= 1, {
    hc,
    pauseBeforeClickMs: 1200,
    maxMs: 25000,
    urls,
  });
  await app.bringToFront();
  await sleep(humanDelay(1100, 0.22, 800, 1500));
  await end(hc);

  end = tracker.start('Sesi Portal Klinik aktif. Sekarang kita coba login juga ke Pasar Digital menggunakan DID yang sama, dan MetaMask kembali memverifikasi challenge EIP-712 dengan domain Pasar Digital.');
  await hc.click(app.getByRole('button', { name: /Masuk ke Pasar Digital/i }));
  await approveMetaMaskUntil(ctx, async () => (await app.getByRole('button', { name: /Cek sesi aktif/i }).count()) >= 2, {
    hc,
    pauseBeforeClickMs: 1150,
    maxMs: 25000,
    urls,
  });
  await app.bringToFront();
  await sleep(humanDelay(1200, 0.22, 850, 1650));
  await end(hc);

  console.log('BEAT 3:');
  // === BEAT 3: Rotasi Auth Key (v1 -> v2) via Right-Side MetaMask Panel, lalu Simulasi Perangkat Hilang ===
  end = tracker.start('Sekarang kita kembali ke tab Identitas. Jika pemilik ingin merotasi auth key secara rutin, kita tidak perlu mengganggu guardian atau menunggu timelock karena kunci lama masih kita pegang.');
  await hc.switchTab(app.getByRole('button', { name: /^Identitas$/i }), 1050);
  await end(hc);

  end = tracker.start('Di mode MetaMask, kita buka panel kanan untuk pindah ke Account 2 sebagai kunci baru, lalu klik Pilih akun MetaMask baru.');
  await switchMetaMaskAccountViaSidePanel(app, 1, { hc, pauseMs: 750 });
  await hc.click(app.getByRole('button', { name: /Pilih akun MetaMask baru/i }));
  await approveMetaMaskUntil(ctx, () => app.getByRole('button', { name: /^Rotasi auth key$/i }).isVisible(), {
    hc,
    pauseBeforeClickMs: 950,
    maxMs: 20000,
    urls,
  });
  await app.bringToFront();
  await end(hc);

  end = tracker.start('Sekarang kita balik ke Account 1 lewat panel MetaMask di kanan, lalu klik Rotasi auth key untuk menandatangani perpindahan ke versi 2.');
  await switchMetaMaskAccountViaSidePanel(app, 0, { hc, pauseMs: 750 });
  await hc.click(app.getByRole('button', { name: /Rotasi auth key/i }));
  await approveMetaMaskUntil(
    ctx,
    async () => !(await app.getByText(/Tujuan rotasi/i).isVisible().catch(() => false)) && !(await app.getByText(/Merotasi/i).isVisible().catch(() => false)),
    { hc, pauseBeforeClickMs: 1150, maxMs: 25000, urls },
  );
  await app.bringToFront();
  await end(hc);

  // Re-login Portal Klinik with Account 2
  end = tracker.start('DID sudah naik ke versi 2 dengan Account 2. Saya pindah ke Account 2 lewat MetaMask di kanan, buka tab Aplikasi, cek sesi lama yang otomatis dicabut, lalu klik Login ulang di Portal Klinik.');
  await switchMetaMaskAccountViaSidePanel(app, 1, { hc, pauseMs: 650 });
  await hc.switchTab(app.getByRole('button', { name: /^Aplikasi$/i }), 950);
  await hc.click(app.getByRole('button', { name: /Cek sesi aktif/i }).first());
  await sleep(humanDelay(1100, 0.24, 800, 1500));
  await hc.click(app.getByRole('button', { name: /Login ulang|Masuk ke Portal Klinik/i }).first());
  await sleep(500);
  await approveMetaMaskUntil(ctx, async () => !(await app.getByText(/Menandatangani/i).isVisible().catch(() => false)), {
    hc,
    pauseBeforeClickMs: 1150,
    maxMs: 25000,
    urls,
  });
  await app.bringToFront();
  await sleep(humanDelay(1050, 0.22, 750, 1450));
  await end(hc);

  // Simulate lost device
  end = tracker.start('Sekarang kita masuk ke skenario utama, yaitu perangkat atau dompet hilang. Saya kembali ke tab Identitas lalu klik Simulasikan perangkat hilang.');
  await hc.switchTab(app.getByRole('button', { name: /^Identitas$/i }), 950);
  await hc.click(app.getByRole('button', { name: /Simulasikan perangkat hilang/i }));
  await sleep(humanDelay(620, 0.25, 420, 920));
  await hc.click(app.getByRole('button', { name: /Ya, hilang/i }));
  await sleep(humanDelay(1350, 0.22, 1000, 1800));
  await end(hc);

  console.log('BEAT 4:');
  // === BEAT 4: Simulasi Serangan Penyerang (Permintaan Asing) ===
  const didStr = await app.evaluate(() => {
    const m = document.body.innerText.match(/did:sss:0x[a-fA-F0-9]{40}/);
    if (m) return m[0];
    for (let i = 0; i < localStorage.length; i++) {
      const v = localStorage.getItem(localStorage.key(i)) || '';
      const m2 = v.match(/did:sss:0x[a-fA-F0-9]{40}/);
      if (m2) return m2[0];
    }
    return '';
  });
  console.log('DID for attacker simulation:', didStr);
  const atkRes = await fetch(`${API_URL}/api/recovery/initiate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      did: didStr,
      newAuthKey: `0x${'1'.repeat(40)}`,
      newRecoveryKey: `0x${'2'.repeat(40)}`,
      newShareRoot: `0x${'3'.repeat(64)}`,
      threshold: 2,
      shareCount: 3,
    }),
  });
  console.log('Attacker initiate HTTP status:', atkRes.status);
  if (atkRes.status !== 201) throw new Error(`Attacker initiate failed: ${atkRes.status} ${await atkRes.text()}`);

  end = tracker.start('Saat perangkat hilang, bagaimana jika penyerang ikut membuka permintaan pemulihan palsu? Kita buka tab Pemulihan, dan sistem langsung menampilkan peringatan merah permintaan asing.');
  await hc.switchTab(app.getByRole('button', { name: /^Pemulihan\b/i }).first(), 1100);
  const warnEl = app.getByText('Ada permintaan pemulihan yang bukan dari perangkat ini');
  await warnEl.waitFor({ timeout: 20000 });
  await hc.circleElement(warnEl, { loops: 1.2, padding: 18 });
  await hc.idleWander(900);
  await end(hc);

  end = tracker.start('Penyerang tetap tidak bisa mengambil alih akun karena tidak punya 3 share recovery key dan tertahan timelock 20 detik. Pemilik asli bisa membatalkannya lewat guardian. Saya klik Batalkan lewat guardian.');
  await hc.click(app.getByRole('button', { name: /Batalkan lewat guardian/i }));
  await sleep(humanDelay(1500, 0.2, 1100, 1950));
  await end(hc);

  const cancelCode = await app.evaluate(() => {
    const m = document.body.innerText.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
    return m ? m[0] : '';
  });
  console.log('Cancel ticket code:', cancelCode);

  async function runGuardiansApproval(code, ids, testWrongCode = false, alreadyCopied = false) {
    await hc.switchTab(app.getByRole('button', { name: /^Guardian\b/i }).first(), 1050);
    await app.evaluate(() => {
      const inp = document.querySelector('input[placeholder^="g1"]');
      if (inp) {
        inp.setAttribute('autocomplete', 'off');
        inp.style.webkitTextSecurity = 'disc';
      }
    });
    for (const id of ids) {
      const chip = app.getByRole('button', { name: new RegExp(`Guardian ${id.slice(1)} ✕`) });
      if (await chip.count()) continue;
      const tInp = app.getByPlaceholder('g1.…');
      // Copy-paste token via real OS Cmd+V (masked as password so secrets never leak)
      await hc.paste(tInp, tokens[id], { maskPassword: false });
      await hc.click(app.getByRole('button', { name: 'Masuk', exact: true }));
      await chip.waitFor({ timeout: 15000 });
      await sleep(humanDelay(360, 0.3, 200, 620));
    }
    const codeInput = app.getByPlaceholder('XXXX-XXXX');
    if (testWrongCode) {
      const endWrong = tracker.start('Pertama kita uji jika guardian memasukkan kode tiket yang salah. Sistem langsung menolak dan menyembunyikan tombol setuju sehingga share tidak pernah bocor ke permintaan palsu.');
      await hc.type(codeInput, 'ZZZZ-ZZZZ');
      await sleep(humanDelay(1900, 0.2, 1400, 2400));
      await endWrong(hc);
    }
    const endApprove = tracker.start(
      testWrongCode
        ? `Sekarang kita tempel kode tiket yang benar, ${code}. Guardian 1, 2, dan 4 menyetujui pelepasan share tersegel menggunakan token pribadinya.`
        : `Untuk tiket pemulihan ${code}, kali ini kita pakai kombinasi guardian yang berbeda, yaitu guardian 2, 3, dan 5, untuk membuktikan bahwa 3 dari 5 mana pun tetap bekerja.`
    );
    // Paste valid ticket code via real OS Cmd+V (using clipboard copied from selection when not overwritten)
    await hc.paste(codeInput, code, { useExistingClipboard: alreadyCopied && !testWrongCode });
    await app.getByRole('heading', { name: new RegExp(`Tiket ${code}`) }).waitFor({ timeout: 20000 });
    await sleep(humanDelay(680, 0.25, 450, 1000));
    for (const id of ids) {
      const approveBtn = app.getByRole('button', { name: `Setujui sebagai Guardian ${id.slice(1)}` });
      const doneBtn = app.getByRole('button', { name: `Guardian ${id.slice(1)} ✓` });
      await hc.click(approveBtn);
      await sleep(750);
      if (!(await doneBtn.isVisible().catch(() => false)) && (await approveBtn.isVisible().catch(() => false)) && (await approveBtn.isEnabled().catch(() => false))) {
        await hc.click(approveBtn);
      }
      await doneBtn.waitFor({ timeout: 20000 });
      await sleep(humanDelay(480, 0.28, 300, 780));
    }
    await endApprove(hc);
  }

  console.log('BEAT 5:');
  // === BEAT 5: Block & Copy Cancel Ticket Code -> Guardian Cancel ===
  end = tracker.start(`Sistem membuat kode tiket ${cancelCode} sebagai verifikasi out-of-band. Saya blok dan salin kodenya dulu, lalu pindah ke tab Guardian untuk menguji validasi kode ini.`);
  const cancelCodeEl = app.getByText(cancelCode, { exact: true }).first();
  if (await cancelCodeEl.isVisible().catch(() => false)) {
    await hc.selectText(cancelCodeEl, { copy: true, holdMs: 550 });
  }
  await sleep(humanDelay(550, 0.25, 350, 850));
  await end(hc);

  await runGuardiansApproval(cancelCode, ['g1', 'g2', 'g4'], true, false);

  end = tracker.start('Kuorum 3 dari 5 tercapai. Kita kembali ke tab Pemulihan dan klik Rekonstruksi recovery key dan batalkan. Browser memverifikasi Merkle proof tiap share dulu sebelum merekonstruksi kunci dan membatalkan serangan di Besu.');
  await hc.switchTab(app.getByRole('button', { name: /^Pemulihan\b/i }).first(), 1050);
  await hc.click(app.getByRole('button', { name: /Rekonstruksi recovery key & batalkan/i }));
  await app.getByText('Ada permintaan pemulihan yang bukan dari perangkat ini').waitFor({ state: 'detached', timeout: 45000 }).catch(() => {});
  await sleep(humanDelay(1600, 0.22, 1200, 2100));
  await end(hc);

  console.log('BEAT 6:');
  // === BEAT 6: Pemulihan Resmi ke MetaMask Account 3 + Kombinasi Berbeda (g2, g3, g5) + Timelock 20s ===
  end = tracker.start('Serangan berhasil dibatalkan dan recovery key langsung dihapus dari memori browser. Sekarang pemilik berpindah ke Account 3 lewat panel MetaMask di kanan.');
  await switchMetaMaskAccountViaSidePanel(app, 2, { hc, pauseMs: 750 });
  await end(hc);

  end = tracker.start('Selanjutnya kita pastikan penanda tangan baru memakai MetaMask, lalu klik Mulai permintaan pemulihan dan setujui koneksi Account 3 di MetaMask.');
  const recSelect = app.locator('select').last();
  if (await recSelect.isVisible().catch(() => false)) {
    await hc.selectNativeDropdown(recSelect, 'metamask');
  }
  const startRecBtn = app.getByRole('button', { name: /Mulai permintaan pemulihan/i });
  await hc.click(startRecBtn);
  await sleep(600);
  const hasRecPopupOrBusy = (await startRecBtn.isDisabled().catch(() => false)) || ctx.pages().some((p) => p.url().includes('notification.html'));
  if (!hasRecPopupOrBusy && (await startRecBtn.isVisible().catch(() => false))) {
    await hc.click(startRecBtn);
  }
  await approveMetaMaskUntil(ctx, () => app.evaluate(() => /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/.test(document.body.innerText)), {
    hc,
    pauseBeforeClickMs: 1150,
    maxMs: 30000,
    urls,
  });
  await app.bringToFront();
  await app.getByText('Kode verifikasi tiket', { exact: true }).waitFor({ timeout: 30000 }).catch(() => {});
  await end(hc);

  const recCode = await app.evaluate(() => {
    const m = document.body.innerText.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
    return m ? m[0] : '';
  });
  console.log('Recovery ticket code:', recCode);

  // Block & copy recovery ticket code visibly with real OS click-and-drag + Cmd+C!
  const recCodeEl = app.getByText(recCode, { exact: true }).first();
  if (await recCodeEl.isVisible().catch(() => false)) {
    await hc.selectText(recCodeEl, { copy: true, holdMs: 550 });
  }

  await runGuardiansApproval(recCode, ['g2', 'g3', 'g5'], false, false);

  end = tracker.start('Kita kembali ke tab Pemulihan. Meskipun kuorum 3 dari 5 sudah terpenuhi, smart contract tetap menahan eksekusi selama timelock 20 detik agar pembajakan diam-diam selalu bisa dicegah.');
  await hc.switchTab(app.getByRole('button', { name: /^Pemulihan\b/i }).first(), 1050);
  const execBtn = app.getByRole('button', { name: /Ambil share, rekonstruksi/i });
  const tlBadge = app.getByText(/detik|timelock|menunggu/i).first();
  if (await tlBadge.isVisible().catch(() => false)) {
    await hc.circleElement(tlBadge, { loops: 1.15, padding: 14 });
  }
  for (let w = 0; w < 35; w++) {
    const enabled = await execBtn.isEnabled().catch(() => false);
    if (enabled) break;
    await hc.idleWander(1000);
  }
  await end(hc);

  end = tracker.start('Timelock selesai. Saya klik Ambil share, rekonstruksi dan pulihkan. Akun langsung pulih ke versi 3 memakai Account 3 MetaMask, dan 5 share baru diterbitkan supaya share lama tidak bisa dipakai lagi.');
  await hc.click(execBtn);
  await approveMetaMaskUntil(ctx, () => app.getByRole('heading', { name: 'Akun dipulihkan' }).isVisible(), {
    hc,
    pauseBeforeClickMs: 1100,
    maxMs: 45000,
    urls,
  });
  await app.bringToFront();
  const recoveredHeading = app.getByRole('heading', { name: 'Akun dipulihkan' });
  await recoveredHeading.waitFor({ timeout: 30000 }).catch(() => {});
  await hc.underlineElement(recoveredHeading);
  await hc.idleWander(1600);
  await end(hc);

  console.log('BEAT 7:');
  // === BEAT 7: Bukti Pencabutan Sesi Lama (Aplikasi -> Cek sesi aktif) ===
  end = tracker.start('Sekarang kita buktikan keamanan lintas aplikasi. Saya buka tab Aplikasi lalu klik Cek sesi aktif untuk membuktikan sesi Portal Klinik dari kunci lama otomatis dicabut setelah pemulihan ke versi 3.');
  await hc.switchTab(app.getByRole('button', { name: /^Aplikasi\b/i }).first(), 1050);
  const checkBtns = app.getByRole('button', { name: /Cek sesi aktif/i });
  const cCount = await checkBtns.count();
  for (let i = 0; i < cCount; i++) {
    await hc.click(checkBtns.nth(i));
    await sleep(humanDelay(1250, 0.22, 900, 1700));
  }
  await hc.idleWander(1600);
  await end(hc);

  console.log('BEAT 8:');
  // === BEAT 8: Jejak Audit On-Chain (Riwayat) & Penutup ===
  end = tracker.start('Terakhir kita buka tab Riwayat. Semua peristiwa mulai dari registrasi, rotasi kunci, pembatalan serangan, hingga pemulihan tercatat permanen di Hyperledger Besu QBFT tanpa pernah membocorkan rahasia pengguna.');
  await hc.switchTab(app.getByRole('button', { name: /^Riwayat\b/i }).first(), 1200);
  await hc.smoothScroll(-360, 18);
  await hc.idleWander(1300);
  await hc.smoothScroll(360, 18);
  await hc.idleWander(900);
  await end(hc);

  end = tracker.start('Sekian demo sistem pemulihan DID menggunakan Shamir Secret Sharing 3 dari 5 dan MetaMask dari saya, terima kasih.');
  await hc.idleWander(2100);
  await end(hc);

} finally {
  console.log('4) Stopping ffmpeg & OS cursor driver gracefully...');
  await stopScreenRecording(ff);
  await hc.stop();
  await ctx.close();
}

const cueCount = tracker.writeSrt(OUT_SRT);
tracker.writeNarrationMarkdown(OUT_SCRIPT, {
  title: 'Naskah Narasi Demo SSS/DID + MetaMask',
  note: 'Catatan: Video `demo-walkthrough-clean.mp4` tidak memiliki subtitle yang terbakar sehingga siap untuk dubbing langsung. Setelah kamu rekam suara, kirim saja audionya nanti subtitle di `demo-walkthrough.srt` dan `demo-walkthrough.mp4` bisa saya sesuaikan ulang mengikuti rekaman suaramu.',
});
console.log(`5) Wrote ${cueCount} cues. Encoding clean & floating-subtitle MP4s...`);
encodeDualMp4({
  rawMkvPath: RAW_MKV,
  srtPath: OUT_SRT,
  cleanMp4Path: OUT_CLEAN_MP4,
  subtitledMp4Path: OUT_SUB_MP4,
  windowPos: { x: 40, y: 40 },
  windowSize: { width: 1440, height: 960 },
  retinaScale: 2,
});
console.log('RECORDING_AND_ENCODE_SUCCESS');
