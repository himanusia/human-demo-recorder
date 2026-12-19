/**
 * macOS avfoundation screen recorder, timestamped CueTracker, and dual MP4
 * encoder (100% clean dubbing MP4 + natural floating-subtitle MP4).
 */
import fs from 'node:fs';
import { spawn, execFileSync } from 'node:child_process';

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
 * Tracks spoken narration beats aligned to recording wall-clock time.
 */
export class CueTracker {
  constructor(t0 = Date.now()) {
    this.t0 = t0;
    this.cues = [];
  }

  reset(t0 = Date.now()) {
    this.t0 = t0;
    this.cues = [];
  }

  start(text) {
    const startMs = Date.now() - this.t0;
    return () => {
      const endMs = Date.now() - this.t0;
      const start = Math.max(0, startMs / 1000);
      const end = Math.max(start + 1.2, endMs / 1000);
      this.cues.push({ start, end, text });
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
 */
export function startScreenRecording({
  rawMkvPath = '/tmp/hdr_raw.mkv',
  screenIndex = '0',
  fps = 30,
  ffmpegBin = '/opt/homebrew/bin/ffmpeg',
} = {}) {
  fs.rmSync(rawMkvPath, { force: true });
  const proc = spawn(ffmpegBin, [
    '-y',
    '-loglevel', 'error',
    '-f', 'avfoundation',
    '-framerate', String(fps),
    '-capture_cursor', '0',
    '-i', `${screenIndex}:none`,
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
    const escapedSrt = srtPath.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
    const vf = `${cropScale},subtitles='${escapedSrt}':force_style='${subtitleStyle}'`;
    execFileSync(ffmpegBin, [
      '-y', '-loglevel', 'error',
      '-i', rawMkvPath,
      '-vf', vf,
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '18',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      subtitledMp4Path,
    ], { stdio: 'inherit' });
  }
}
