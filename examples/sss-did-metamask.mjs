/**
 * Complete 8-beat real-browser + MetaMask demo recorder for sss-did-recovery.
 * Uses human-demo-recorder (always-visible HumanCursor, natural tab pacing,
 * copy-paste for tokens/codes vs typing for short inputs, MetaMask v13 helper,
 * and dual MP4 output: clean dubbing version + natural floating subtitles).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  HumanCursor,
  launchBrowserWithMetaMask,
  onboardMetaMask,
  ensureMetaMaskAccounts,
  addCustomNetwork,
  approveMetaMaskUntil,
  switchMetaMaskAccount,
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

console.log('1) Launching real headed Chromium + MetaMask...');
const { ctx, mm, urls } = await launchBrowserWithMetaMask({
  extPath: EXT_PATH,
  profileDir: PROFILE_DIR,
  windowSize: { width: 1440, height: 960 },
  windowPos: { x: 40, y: 40 },
});

console.log('2) Onboarding dummy MetaMask wallet (Account 1, 2, 3 + Besu 1337)...');
await onboardMetaMask(mm, { urls });
const ACCOUNTS = await ensureMetaMaskAccounts(mm, 3, { urls });
console.log('Accounts ready:', ACCOUNTS);

const app = await ctx.newPage();
await switchMetaMaskAccount(mm, app, ACCOUNTS[0], { pauseMs: 500, tabSettleMs: 300, urls });

await app.goto(APP_URL, { waitUntil: 'domcontentloaded' });
await app.evaluate(() => localStorage.clear());
await app.reload({ waitUntil: 'networkidle' });
await sleep(900);

const chainRes = await addCustomNetwork(ctx, app, {
  chainId: '0x539',
  chainName: 'Besu QBFT Local',
  rpcUrl: RPC_URL,
  urls,
});
console.log('Add Besu chain:', chainRes);

// Reload clean console on Identitas tab and install persistent HumanCursor across ALL pages/tabs/popups
await app.bringToFront();
await app.goto(APP_URL, { waitUntil: 'networkidle' });
const hc = new HumanCursor(ctx, app);
await hc.installOnContext();
await hc.attach(app);
await hc.setVisual(680, 420, app);
await sleep(800);

console.log('3) Starting real screen recording via ffmpeg avfoundation...');
const ff = startScreenRecording({ rawMkvPath: RAW_MKV, screenIndex: 'auto', fps: 30 });
await sleep(900);
const tracker = new CueTracker(Date.now());

try {
  // === BEAT 1: Intro + Pilih MetaMask + Kenapa 3 dari 5 & 2 Kunci ===
  let end = tracker.start('Halo, di sini saya akan mendemokan sistem pemulihan identitas terdesentralisasi atau DID berbasis Shamir Secret Sharing 3 dari 5 yang berjalan langsung di Hyperledger Besu dengan dompet MetaMask.');
  await hc.drift(3400, app);
  end();

  end = tracker.start('Kenapa kita pakai skema 3 dari 5? Supaya kalau 1 atau 2 guardian tidak aktif, pemilik tetap bisa memulihkan akun, tetapi 1 atau 2 guardian yang nakal tidak bisa mencuri kunci karena ambang minimalnya 3 share.');
  await hc.drift(3800, app);
  end();

  end = tracker.start('Kita juga memisahkan auth key untuk login harian dengan recovery key untuk pemulihan. Di sini saya pilih MetaMask sebagai penanda tangan autentikasi, lalu klik Buat identitas 3-of-5.');
  const signerSelect = app.locator('select').last();
  await hc.selectOption(signerSelect, 'metamask');
  await sleep(650);
  await hc.click(app.getByRole('button', { name: /Buat identitas 3-of-5/i }));
  end();

  // Approve MetaMask Connect + 2 EIP-191 Sign popups with visible cursor
  end = tracker.start('MetaMask muncul untuk menghubungkan Account 1 dan menandatangani registrasi identitas. Private key tetap aman di MetaMask, sedangkan 5 share recovery key disegel per guardian lalu langsung dihapus dari browser.');
  await approveMetaMaskUntil(ctx, () => app.getByText(/Identitas aktif|versi 1/i).first().isVisible(), {
    hc,
    pauseBeforeClickMs: 1300,
    maxMs: 40000,
    urls,
  });
  await app.bringToFront();
  await hc.attach(app);
  await app.getByText(/Identitas aktif|versi 1/i).first().waitFor({ timeout: 25000 }).catch(() => {});
  await sleep(1400);
  end();

  end = tracker.start('Identitas DID versi 1 sudah aktif. Bisa dilihat share di perangkat nol dan envelope tersimpan lima. Di blockchain Besu hanya tersimpan kunci publik dan Merkle root, bukan isi share.');
  await hc.drift(3200, app);
  end();

  // === BEAT 2: Login Lintas Aplikasi (Portal Klinik & Pasar Digital) via MetaMask EIP-712 ===
  end = tracker.start('Selanjutnya kita masuk ke tab Aplikasi untuk menguji login lintas layanan dengan satu DID tanpa password baru.');
  await hc.switchTab(app.getByRole('button', { name: /^Aplikasi$/i }), 1100);
  end();

  end = tracker.start('Saya klik Masuk ke Portal Klinik. MetaMask meminta tanda tangan EIP-712 yang terikat domain aplikasi, chain ID, dan nonce sekali pakai supaya tanda tangan tidak bisa dicuri untuk login ke aplikasi lain.');
  await hc.click(app.getByRole('button', { name: /Masuk ke Portal Klinik/i }));
  await approveMetaMaskUntil(ctx, async () => (await app.getByRole('button', { name: /Cek sesi aktif/i }).count()) >= 1, {
    hc,
    pauseBeforeClickMs: 1400,
    maxMs: 25000,
    urls,
  });
  await app.bringToFront();
  await hc.attach(app);
  await sleep(1300);
  end();

  end = tracker.start('Sesi Portal Klinik aktif. Sekarang kita coba login juga ke Pasar Digital menggunakan DID yang sama, dan MetaMask kembali memverifikasi challenge EIP-712 dengan domain Pasar Digital.');
  await hc.click(app.getByRole('button', { name: /Masuk ke Pasar Digital/i }));
  await approveMetaMaskUntil(ctx, async () => (await app.getByRole('button', { name: /Cek sesi aktif/i }).count()) >= 2, {
    hc,
    pauseBeforeClickMs: 1300,
    maxMs: 25000,
    urls,
  });
  await app.bringToFront();
  await hc.attach(app);
  await sleep(1400);
  end();

  // === BEAT 3: Rotasi Auth Key (v1 -> v2) tanpa Guardian, lalu Simulasi Perangkat Hilang ===
  end = tracker.start('Sekarang kita kembali ke tab Identitas. Jika pemilik ingin merotasi auth key secara rutin, kita tidak perlu mengganggu guardian atau menunggu timelock karena kunci lama masih kita pegang.');
  await hc.switchTab(app.getByRole('button', { name: /^Identitas$/i }), 1100);
  end();

  end = tracker.start('Di mode MetaMask, kita pindah dulu ke Account 2 sebagai kunci tujuan baru, klik Pilih akun MetaMask baru, lalu kembali ke Account 1 untuk menandatangani rotasi ke versi 2.');
  await switchMetaMaskAccount(mm, app, ACCOUNTS[1], { hc, pauseMs: 1100, tabSettleMs: 650, urls });
  await hc.click(app.getByRole('button', { name: /Pilih akun MetaMask baru/i }));
  await approveMetaMaskUntil(ctx, () => app.getByRole('button', { name: /^Rotasi auth key$/i }).isVisible(), {
    hc,
    pauseBeforeClickMs: 1100,
    maxMs: 20000,
    urls,
  });
  await app.bringToFront();
  await hc.attach(app);
  await sleep(900);
  await switchMetaMaskAccount(mm, app, ACCOUNTS[0], { hc, pauseMs: 1100, tabSettleMs: 650, urls });
  await hc.click(app.getByRole('button', { name: /Rotasi auth key/i }));
  await approveMetaMaskUntil(
    ctx,
    async () => !(await app.getByText(/Tujuan rotasi/i).isVisible().catch(() => false)) && !(await app.getByText(/Merotasi/i).isVisible().catch(() => false)),
    { hc, pauseBeforeClickMs: 1300, maxMs: 25000, urls },
  );
  await app.bringToFront();
  await hc.attach(app);
  await sleep(1500);
  end();

  // Re-login Portal Klinik with Account 2 so there is a fresh active v2 session before device loss
  end = tracker.start('DID sudah naik ke versi 2 dengan Account 2. Saya buka tab Aplikasi, cek sesi lama yang otomatis dicabut, lalu klik Login ulang di Portal Klinik memakai Account 2.');
  await switchMetaMaskAccount(mm, app, ACCOUNTS[1], { hc, pauseMs: 950, tabSettleMs: 600, urls });
  await hc.switchTab(app.getByRole('button', { name: /^Aplikasi$/i }), 950);
  await hc.click(app.getByRole('button', { name: /Cek sesi aktif/i }).first());
  await sleep(1200);
  await hc.click(app.getByRole('button', { name: /Login ulang|Masuk ke Portal Klinik/i }).first());
  await sleep(600);
  await approveMetaMaskUntil(ctx, async () => !(await app.getByText(/Menandatangani/i).isVisible().catch(() => false)), {
    hc,
    pauseBeforeClickMs: 1300,
    maxMs: 25000,
    urls,
  });
  await app.bringToFront();
  await hc.attach(app);
  await sleep(1200);
  end();

  // Simulate lost device
  end = tracker.start('Sekarang kita masuk ke skenario utama, yaitu perangkat atau dompet hilang. Saya kembali ke tab Identitas lalu klik Simulasikan perangkat hilang.');
  await hc.switchTab(app.getByRole('button', { name: /^Identitas$/i }), 950);
  await hc.click(app.getByRole('button', { name: /Simulasikan perangkat hilang/i }));
  await sleep(700);
  await hc.click(app.getByRole('button', { name: /Ya, hilang/i }));
  await sleep(1500);
  end();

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
  await hc.switchTab(app.getByRole('button', { name: /^Pemulihan\b/i }), 1100);
  await app.getByText('Ada permintaan pemulihan yang bukan dari perangkat ini').waitFor({ timeout: 20000 });
  await sleep(2000);
  end();

  end = tracker.start('Penyerang tetap tidak bisa mengambil alih akun karena tidak punya 3 share recovery key dan tertahan timelock 20 detik. Pemilik asli bisa membatalkannya lewat guardian. Saya klik Batalkan lewat guardian.');
  await hc.click(app.getByRole('button', { name: /Batalkan lewat guardian/i }));
  await sleep(1700);
  end();

  const cancelCode = await app.evaluate(() => {
    const m = document.body.innerText.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
    return m ? m[0] : '';
  });
  console.log('Cancel ticket code:', cancelCode);

  async function runGuardiansApproval(code, ids, testWrongCode = false) {
    await hc.switchTab(app.getByRole('button', { name: /^Guardian$/i }), 1050);
    await app.evaluate(() => {
      const inp = document.querySelector('input[placeholder^="g1"]');
      if (inp) inp.type = 'password';
    });
    for (const id of ids) {
      const chip = app.getByRole('button', { name: new RegExp(`Guardian ${id.slice(1)} ✕`) });
      if (await chip.count()) continue;
      const tInp = app.getByPlaceholder('g1.…');
      // Copy-paste token (natural Cmd+V cadence, masked so secrets never leak)
      await hc.paste(tInp, tokens[id], { maskPassword: true });
      await hc.click(app.getByRole('button', { name: 'Masuk', exact: true }));
      await chip.waitFor({ timeout: 15000 });
      await sleep(400);
    }
    const codeInput = app.getByPlaceholder('XXXX-XXXX');
    if (testWrongCode) {
      const endWrong = tracker.start('Pertama kita uji jika guardian memasukkan kode tiket yang salah. Sistem langsung menolak dan menyembunyikan tombol setuju sehingga share tidak pernah bocor ke permintaan palsu.');
      await hc.type(codeInput, 'ZZZZ-ZZZZ');
      await sleep(2200);
      endWrong();
    }
    const endApprove = tracker.start(
      testWrongCode
        ? `Sekarang kita tempel kode tiket yang benar, ${code}. Guardian 1, 2, dan 4 menyetujui pelepasan share tersegel menggunakan token pribadinya.`
        : `Untuk tiket pemulihan ${code}, kali ini kita pakai kombinasi guardian yang berbeda, yaitu guardian 2, 3, dan 5, untuk membuktikan bahwa 3 dari 5 mana pun tetap bekerja.`
    );
    // Copy-paste valid ticket code naturally
    await hc.paste(codeInput, code);
    await app.getByRole('heading', { name: new RegExp(`Tiket ${code}`) }).waitFor({ timeout: 20000 });
    await sleep(750);
    for (const id of ids) {
      await hc.click(app.getByRole('button', { name: `Setujui sebagai Guardian ${id.slice(1)}` }));
      await app.getByRole('button', { name: `Guardian ${id.slice(1)} ✓` }).waitFor({ timeout: 20000 });
      await sleep(550);
    }
    endApprove();
  }

  // === BEAT 5: Guardian Cancel ===
  end = tracker.start(`Sistem membuat kode tiket ${cancelCode} sebagai verifikasi out-of-band. Kita pindah ke tab Guardian untuk menguji validasi kode ini.`);
  await sleep(900);
  end();

  await runGuardiansApproval(cancelCode, ['g1', 'g2', 'g4'], true);

  end = tracker.start('Kuorum 3 dari 5 tercapai. Kita kembali ke tab Pemulihan dan klik Rekonstruksi recovery key dan batalkan. Browser memverifikasi Merkle proof tiap share dulu sebelum merekonstruksi kunci dan membatalkan serangan di Besu.');
  await hc.switchTab(app.getByRole('button', { name: /^Pemulihan\b/i }), 1050);
  await hc.click(app.getByRole('button', { name: /Rekonstruksi recovery key & batalkan/i }));
  await app.getByText('Ada permintaan pemulihan yang bukan dari perangkat ini').waitFor({ state: 'detached', timeout: 45000 }).catch(() => {});
  await sleep(1900);
  end();

  // === BEAT 6: Pemulihan Resmi ke MetaMask Account 3 + Kombinasi Berbeda (g2, g3, g5) + Timelock 20s ===
  end = tracker.start('Serangan berhasil dibatalkan dan recovery key langsung dihapus dari memori browser. Sekarang pemilik berpindah ke Account 3 di MetaMask sebagai dompet baru, lalu membuka permintaan pemulihan resmi.');
  await switchMetaMaskAccount(mm, app, ACCOUNTS[2], { hc, pauseMs: 1100, tabSettleMs: 650, urls });
  const recSelect = app.locator('select').last();
  if (await recSelect.isVisible().catch(() => false)) {
    await hc.selectOption(recSelect, 'metamask');
  }
  await hc.click(app.getByRole('button', { name: /Mulai permintaan pemulihan/i }));
  await approveMetaMaskUntil(ctx, () => app.evaluate(() => /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/.test(document.body.innerText)), {
    hc,
    pauseBeforeClickMs: 1300,
    maxMs: 30000,
    urls,
  });
  await app.bringToFront();
  await hc.attach(app);
  await app.getByText('Kode verifikasi tiket', { exact: true }).waitFor({ timeout: 30000 }).catch(() => {});
  await sleep(1600);
  end();

  const recCode = await app.evaluate(() => {
    const m = document.body.innerText.match(/\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/);
    return m ? m[0] : '';
  });
  console.log('Recovery ticket code:', recCode);

  await runGuardiansApproval(recCode, ['g2', 'g3', 'g5'], false);

  end = tracker.start('Kita kembali ke tab Pemulihan. Meskipun kuorum 3 dari 5 sudah terpenuhi, smart contract tetap menahan eksekusi selama timelock 20 detik agar pembajakan diam-diam selalu bisa dicegah.');
  await hc.switchTab(app.getByRole('button', { name: /^Pemulihan\b/i }), 1050);
  const execBtn = app.getByRole('button', { name: /Ambil share, rekonstruksi/i });
  for (let w = 0; w < 35; w++) {
    const enabled = await execBtn.isEnabled().catch(() => false);
    if (enabled) break;
    await sleep(1000);
  }
  end();

  end = tracker.start('Timelock selesai. Saya klik Ambil share, rekonstruksi dan pulihkan. Akun langsung pulih ke versi 3 memakai Account 3 MetaMask, dan 5 share baru diterbitkan supaya share lama tidak bisa dipakai lagi.');
  await hc.click(execBtn);
  await approveMetaMaskUntil(ctx, () => app.getByRole('heading', { name: 'Akun dipulihkan' }).isVisible(), {
    hc,
    pauseBeforeClickMs: 1200,
    maxMs: 45000,
    urls,
  });
  await app.bringToFront();
  await hc.attach(app);
  await app.getByRole('heading', { name: 'Akun dipulihkan' }).waitFor({ timeout: 30000 }).catch(() => {});
  await sleep(2400);
  end();

  // === BEAT 7: Bukti Pencabutan Sesi Lama (Aplikasi -> Cek sesi aktif) ===
  end = tracker.start('Sekarang kita buktikan keamanan lintas aplikasi. Saya buka tab Aplikasi lalu klik Cek sesi aktif untuk membuktikan sesi Portal Klinik dari kunci lama otomatis dicabut setelah pemulihan ke versi 3.');
  await hc.switchTab(app.getByRole('button', { name: /^Aplikasi$/i }), 1100);
  const checkBtns = app.getByRole('button', { name: /Cek sesi aktif/i });
  const cCount = await checkBtns.count();
  for (let i = 0; i < cCount; i++) {
    await hc.click(checkBtns.nth(i));
    await sleep(1400);
  }
  await hc.drift(1800, app);
  end();

  // === BEAT 8: Jejak Audit On-Chain (Riwayat) & Penutup ===
  end = tracker.start('Terakhir kita buka tab Riwayat. Semua peristiwa mulai dari registrasi, rotasi kunci, pembatalan serangan, hingga pemulihan tercatat permanen di Hyperledger Besu QBFT tanpa pernah membocorkan rahasia pengguna.');
  await hc.switchTab(app.getByRole('button', { name: /^Riwayat$/i }), 1300);
  await app.mouse.wheel(0, 320);
  await sleep(1800);
  await app.mouse.wheel(0, -320);
  await sleep(1200);
  end();

  end = tracker.start('Sekian demo sistem pemulihan DID menggunakan Shamir Secret Sharing 3 dari 5 dan MetaMask dari saya, terima kasih.');
  await hc.drift(2400, app);
  end();

} finally {
  console.log('4) Stopping ffmpeg gracefully...');
  await stopScreenRecording(ff);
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
