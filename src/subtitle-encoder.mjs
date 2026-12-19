/**
 * macOS avfoundation screen recorder, timestamped CueTracker, and dual MP4
 * encoder (100% clean dubbing MP4 + natural floating-subtitle MP4).
 */
import fs from 'node:fs';
import { spawn, execFileSync, spawnSync } from 'node:child_process';

export const DEFAULT_SUBTITLE_STYLE =
  'FontName=Helvetica Neue,FontSize=14,PrimaryColour=&H00FFFFFF,BackColour=&H8C0F172A,BorderStyle=4,Outline=0,Shadow=0,Alignment=2,MarginV=24,MarginL=72,MarginR=72';

export function fmtSrtTime(sec) {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${r.toFixed(3).padStart(6, '0').replace('.', ',')}`;
}

export function fmtMmSs(sec) {
  const s = Math.max(0, Math.round(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Auto-detect macOS avfoundation video index for "Capture screen 0"
 * so we never accidentally capture the FaceTime/Continuity webcam.
 */
export function detectScreenIndex(ffmpegBin = '/opt/homebrew/bin/ffmpeg') {
  const res = spawnSync(ffmpegBin, ['-f', 'avfoundation', '-list_devices', 'true', '-i', ''], {
    encoding: 'utf8',
  });
  const text = `${res.stdout || ''}\n${res.stderr || ''}`;
  const videoSection = text.split('AVFoundation audio devices:')[0] || text;
  const m = videoSection.match(/\[(\d+)\]\s+Capture screen 0/i) || videoSection.match(/\[(\d+)\]\s+Capture screen/i);
  if (m) return m[1];
  return '1';
}

/**
 * Tracks spoken narration beats aligned to recording wall-clock time.
 */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Compute natural reading / spoken-dubbing duration for a subtitle line.
 * Indonesian conversational narration sits comfortably around 130-145 WPM.
 */
export function readingDurationMs(text, { wpm = 138, minMs = 2800, padMs = 750 } = {}) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  return Math.max(minMs, Math.round((words / wpm) * 60000) + padMs);
}

export class CueTracker {
  constructor(t0 = Date.now(), { wpm = 138, minMs = 2800, padMs = 750, gapMs = 180 } = {}) {
    this.t0 = t0;
    this.wpm = wpm;
    this.minMs = minMs;
    this.padMs = padMs;
    this.gapMs = gapMs;
    this.cues = [];
  }

  reset(t0 = Date.now()) {
    this.t0 = t0;
    this.cues = [];
  }

  /**
   * Start a narration cue. Returns an async `end(hc)` finisher that ensures
   * the cue stays on screen long enough to read/dub comfortably (using
   * hc.idleWander(remaining) so the cursor stays naturally alive).
   */
  start(text, opts = {}) {
    const startWall = Date.now();
    const startMs = startWall - this.t0;
    const targetMs = readingDurationMs(text, {
      wpm: opts.wpm ?? this.wpm,
      minMs: opts.minMs ?? this.minMs,
      padMs: opts.padMs ?? this.padMs,
    });
    return async (hc = null) => {
      const elapsed = Date.now() - startWall;
      const remaining = targetMs - elapsed;
      if (remaining > 180) {
        if (hc?.idleWander) {
          await hc.idleWander(remaining);
        } else {
          await sleep(remaining);
        }
      } else {
        await sleep(220);
      }
      const endMs = Date.now() - this.t0;
      const start = Math.max(0, startMs / 1000);
      const end = Math.max(start + 1.5, endMs / 1000);
      this.cues.push({ start, end, text });
      if (this.gapMs > 0) await sleep(this.gapMs);
    };
  }

  writeSrt(filePath) {
    let out = '';
    this.cues.forEach((c, idx) => {
      out += `${idx + 1}\n${fmtSrtTime(c.start)} --> ${fmtSrtTime(c.end)}\n${c.text}\n\n`;
    });
    fs.writeFileSync(filePath, out, 'utf8');
    return this.cues.length;
  }

  writeNarrationMarkdown(filePath, {
    title = 'Naskah Narasi Demo',
    note = '',
  } = {}) {
    let md = `# ${title}\n\n`;
    if (note) md += `${note}\n\n`;
    this.cues.forEach((c) => {
      md += `- **${fmtMmSs(c.start)} - ${fmtMmSs(c.end)}**: ${c.text}\n`;
    });
    fs.writeFileSync(filePath, md, 'utf8');
    return this.cues.length;
  }
}

/**
 * Start macOS screen recording via ffmpeg avfoundation.
 * Automatically resolves "Capture screen 0" when screenIndex is 'auto'.
 */
export function startScreenRecording({
  rawMkvPath = '/tmp/hdr_raw.mkv',
  screenIndex = 'auto',
  fps = 30,
  captureCursor = true,
  ffmpegBin = '/opt/homebrew/bin/ffmpeg',
} = {}) {
  fs.rmSync(rawMkvPath, { force: true });
  const resolvedIdx = screenIndex === 'auto' ? detectScreenIndex(ffmpegBin) : String(screenIndex);
  console.log(`avfoundation screen index: ${resolvedIdx}`);
  const proc = spawn(ffmpegBin, [
    '-y',
    '-loglevel', 'error',
    '-f', 'avfoundation',
    '-framerate', String(fps),
    '-capture_cursor', captureCursor ? '1' : '0',
    '-i', `${resolvedIdx}:none`,
    '-c:v', 'libx264',
    '-preset', 'ultrafast',
    '-crf', '18',
    '-pix_fmt', 'yuv420p',
    rawMkvPath,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  return proc;
}

/**
 * Gracefully stop a running ffmpeg avfoundation recording.
 */
export async function stopScreenRecording(proc) {
  if (!proc || proc.exitCode !== null) return;
  try {
    proc.stdin.write('q');
  } catch {}
  await new Promise((resolve) => proc.on('close', resolve));
}

/**
 * Encode both:
 * 1. Clean MP4 (no subtitles, ready for user dubbing).
 * 2. Natural floating-subtitle MP4 (translucent bottom-center pill, no black bar).
 */
export function encodeDualMp4({
  rawMkvPath,
  srtPath,
  cleanMp4Path,
  subtitledMp4Path,
  windowPos = { x: 40, y: 40 },
  windowSize = { width: 1440, height: 960 },
  retinaScale = 2,
  subtitleStyle = DEFAULT_SUBTITLE_STYLE,
  ffmpegBin = '/opt/homebrew/bin/ffmpeg',
} = {}) {
  const cw = windowSize.width * retinaScale;
  const ch = windowSize.height * retinaScale;
  const cx = windowPos.x * retinaScale;
  const cy = windowPos.y * retinaScale;
  const cropScale = `crop=${cw}:${ch}:${cx}:${cy},scale=${windowSize.width}:${windowSize.height}:flags=lanczos`;

  execFileSync(ffmpegBin, [
    '-y', '-loglevel', 'error',
    '-i', rawMkvPath,
    '-vf', cropScale,
    '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
    '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    cleanMp4Path,
  ], { stdio: 'inherit' });

  if (srtPath && subtitledMp4Path) {
    const hasSubtitlesFilter = (() => {
      try {
        const out = execFileSync(ffmpegBin, ['-hide_banner', '-filters'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
        return /\bsubtitles\b/.test(out);
      } catch { return false; }
    })();

    if (hasSubtitlesFilter) {
      const escapedSrt = srtPath.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
      const vf = `${cropScale},subtitles=filename='${escapedSrt}':force_style='${subtitleStyle}'`;
      execFileSync(ffmpegBin, [
        '-y', '-loglevel', 'error',
        '-i', rawMkvPath,
        '-vf', vf,
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        subtitledMp4Path,
      ], { stdio: 'inherit' });
    } else {
      // Fallback for ffmpeg builds without libass: render native macOS rounded-pill PNGs via Swift AppKit + overlay filter
      const tmpSubDir = '/tmp/hdr_sub_pngs';
      fs.rmSync(tmpSubDir, { recursive: true, force: true });
      const swiftScript = new URL('./render-subs.swift', import.meta.url).pathname;
      const manifestRaw = execFileSync('swift', [
        swiftScript, srtPath, tmpSubDir, String(windowSize.width), String(windowSize.height),
      ], { encoding: 'utf8' });
      const cues = JSON.parse(manifestRaw.trim() || '[]');
      const args = ['-y', '-loglevel', 'error', '-i', rawMkvPath];
      for (const c of cues) {
        args.push('-i', c.path);
      }
      const chains = [`[0:v]${cropScale}[v0]`];
      let prev = 'v0';
      cues.forEach((c, idx) => {
        const next = idx === cues.length - 1 ? 'vout' : `v${idx + 1}`;
        chains.push(`[${prev}][${idx + 1}:v]overlay=${c.x}:${c.y}:enable='between(t,${c.start.toFixed(3)},${c.end.toFixed(3)})'[${next}]`);
        prev = next;
      });
      const filterComplex = chains.join(';');
      args.push(
        '-filter_complex', filterComplex,
        '-map', `[${prev}]`,
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
        '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
        subtitledMp4Path,
      );
      execFileSync(ffmpegBin, args, { stdio: 'inherit' });
      fs.rmSync(tmpSubDir, { recursive: true, force: true });
    }
  }
}
