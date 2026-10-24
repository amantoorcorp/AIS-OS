// FFmpeg/ffprobe helpers. Every call uses an argument array with shell: false;
// nothing from the renderer is ever interpreted as a command.

import { spawn, execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { RenderProbe, ToolStatus } from '../../shared/types';
import { checkColour } from './quality';

export interface RenderSpec {
  ffmpegPath: string;
  ffprobePath: string;
  /** Scratch dir; the ASS file is written here and ffmpeg runs with it as cwd. */
  workDir: string;
  outputPath: string;
  audioPath: string;
  durationSec: number;
  background: { kind: 'image' | 'video'; path: string } | { kind: 'color'; color: string };
  backgroundDim: number;
  /** Slow pan across a still image. Ignored for video and colour backgrounds. */
  backgroundMotion: 'none' | 'drift';
  /** whole: letterbox the entire picture over a blurred copy instead of cropping it. Stills only. */
  backgroundFit?: 'fill' | 'whole';
  /** Pixel size of a still-image background, so a 16:9 picture skips the blur layer. */
  backgroundSize?: { width: number; height: number };
  /** Short (vertical clip): where in the song the clip starts, in seconds. Audio is cut from here. */
  audioStartSec?: number;
  /** Short: fade the sound in and out over this many seconds so the cut does not click. */
  audioFadeSec?: number;
  /** When a picture is cropped to the frame: 0 keeps the left edge, 1 the right edge, 0.5 the centre. */
  focusX?: number;
  /** Same for the vertical direction (0 top, 1 bottom). */
  focusY?: number;
  /** Zoom into the picture (1 = just fills the frame). */
  zoom?: number;
  /**
   * Several pictures that change during the video (a long mix: one picture per song). Each takes over at fromSec
   * with a dissolve of fadeSec. Stills only, no drift. The first one has fromSec 0.
   */
  slides?: { path: string; size?: { width: number; height: number }; fromSec: number; fadeSec: number }[];
  /** Which picture asset the background is, for caching the AI upscale. */
  backgroundAssetId?: string;
  /** Logo picture laid over the video in a corner, below the lyrics' layer order (above the background). */
  logo?: { path: string; widthPercent: number; position: 'top_left' | 'bottom_right' };
  /** Output size; defaults to 1920x1080. Lyrics are laid out at 1080p and scaled by libass. */
  width?: number;
  height?: number;
  assContent: string;
  /** Directory of bundled fonts for libass, or null to use system fonts only. */
  fontsDir: string | null;
}

export interface RenderResult {
  outputPath: string;
  sizeBytes: number;
  probe: RenderProbe;
}

export class RenderCancelledError extends Error {
  constructor() {
    super('Render cancelled');
  }
}

const FPS = 30;

/** Input options for the background (everything before the audio input). */
export function backgroundInput(spec: RenderSpec): string[] {
  const W = spec.width ?? 1920;
  const H = spec.height ?? 1080;
  const bg = spec.background;
  if (bg.kind === 'color') {
    const hex = bg.color.replace('#', '');
    if (!/^[0-9a-fA-F]{6}$/.test(hex)) throw new Error('Invalid background colour');
    return ['-f', 'lavfi', '-i', `color=c=0x${hex}:s=${W}x${H}:r=${FPS}`];
  }
  if (bg.kind === 'image') return ['-loop', '1', '-framerate', String(FPS), '-i', bg.path];
  return ['-stream_loop', '-1', '-i', bg.path];
}

/** Picture geometry, motion and dim: everything that decides what the background looks like, before lyrics and colour encoding. */
export function backgroundFilters(spec: RenderSpec, tag = ''): string[] {
  const W = spec.width ?? 1920;
  const H = spec.height ?? 1080;
  const bg = spec.background;
  const dim = Math.min(0.8, Math.max(0, spec.backgroundDim));
  const vertical = H > W;
  const focus = Math.min(1, Math.max(0, spec.focusX ?? 0.5));
  const focusY = Math.min(1, Math.max(0, spec.focusY ?? 0.5));
  const zoom = Math.min(3, Math.max(1, spec.zoom ?? 1));
  const drift = bg.kind === 'image' && spec.backgroundMotion === 'drift' && spec.backgroundFit !== 'whole' && !vertical;
  // A picture that is already 16:9 (within 1%) needs no letterbox, and the extra layer would only soften it.
  const sameShape = !!spec.backgroundSize && Math.abs(spec.backgroundSize.width / spec.backgroundSize.height / (W / H) - 1) < 0.01;
  const whole = bg.kind === 'image' && spec.backgroundFit === 'whole' && !sameShape;
  const filters = drift
    ? [
        // Overscan 15%, then slide the 1080p window across it on a 90s sine.
        `scale=${Math.round(W * 1.15)}:${Math.round(H * 1.15)}:force_original_aspect_ratio=increase:flags=lanczos`,
        `crop=${Math.round(W * 1.15)}:${Math.round(H * 1.15)}`,
        `crop=${W}:${H}:x='(iw-ow)/2*(1+sin(2*PI*t/90))':y='(ih-oh)/2*(1+0.5*sin(2*PI*t/70))'`,
        'setsar=1',
        `fps=${FPS}`,
      ]
    : whole
      ? [
          // Whole picture centred; a cheap blurred, cropped copy fills the bars.
          `split=2[a${tag}][b${tag}];[a${tag}]scale=${vertical ? '270:480' : '480:270'}:force_original_aspect_ratio=increase,crop=${vertical ? '270:480' : '480:270'},boxblur=8:2,scale=${W}:${H}[bg${tag}];[b${tag}]scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos[fg${tag}];[bg${tag}][fg${tag}]overlay=(W-w)/2:(H-h)/2`,
          'setsar=1',
          `fps=${FPS}`,
        ]
      : [`scale=${Math.round(W * zoom)}:${Math.round(H * zoom)}:force_original_aspect_ratio=increase:flags=lanczos`, `crop=${W}:${H}:x='(iw-ow)*${focus}':y='(ih-oh)*${focusY}'`, 'setsar=1', `fps=${FPS}`];
  if (dim > 0) filters.push(`drawbox=x=0:y=0:w=iw:h=ih:color=black@${dim.toFixed(2)}:t=fill`);
  return filters;
}

/**
 * 4K gets a slower, higher-quality encode (YouTube re-encodes everything, so a clean source matters).
 * Stills with lyrics suit -tune stillimage. 1080p keeps a fast preset.
 */
export function encoderTuning(height: number, backgroundKind: 'image' | 'video' | 'color'): string[] {
  const fourK = height >= 2160;
  const tune = backgroundKind === 'video' ? [] : ['-tune', 'stillimage'];
  return fourK ? ['-preset', 'slow', '-crf', '16', ...tune] : ['-preset', 'medium', '-crf', '18', ...tune];
}

export function buildFfmpegArgs(spec: RenderSpec, partialPath: string): string[] {
  const audioIn = spec.audioStartSec ? ['-ss', spec.audioStartSec.toFixed(3), '-i', spec.audioPath] : ['-i', spec.audioPath];
  const W = spec.width ?? 1920;
  const H = spec.height ?? 1080;
  const slides = spec.slides && spec.slides.length > 1 ? spec.slides : null;
  const args = ['-hide_banner', '-nostdin', '-y'];
  let bgGraph: string;
  let audioIdx = 1;
  if (slides) {
    // One looped still per picture, each framed like a single background, then dissolved into each other.
    slides.forEach((sl, i) => {
      const end = i < slides.length - 1 ? slides[i + 1]!.fromSec + slides[i + 1]!.fadeSec : spec.durationSec;
      args.push('-loop', '1', '-framerate', String(FPS), '-t', Math.max(1, end - sl.fromSec + 1).toFixed(3), '-i', sl.path);
    });
    audioIdx = slides.length;
    const parts = slides.map((sl, i) => {
      const one: RenderSpec = { ...spec, background: { kind: 'image', path: sl.path }, backgroundSize: sl.size, backgroundMotion: 'none' };
      return `[${i}:v]${backgroundFilters(one, `_${i}`).join(',')}[s${i}]`;
    });
    let prev = 's0';
    slides.slice(1).forEach((sl, k) => {
      const out = k === slides.length - 2 ? 'bgv' : `x${k + 1}`;
      parts.push(`[${prev}][s${k + 1}]xfade=transition=fade:duration=${Math.max(0.1, sl.fadeSec).toFixed(3)}:offset=${sl.fromSec.toFixed(3)}[${out}]`);
      prev = out;
    });
    bgGraph = parts.join(';');
  } else {
    args.push(...backgroundInput(spec));
    bgGraph = `[0:v]${backgroundFilters(spec).join(',')}[bgv]`;
  }
  args.push(...audioIn);
  if (spec.logo) args.push('-loop', '1', '-framerate', String(FPS), '-i', spec.logo.path); // input after the audio
  const logoIdx = audioIdx + 1;
  // Relative filename: avoids filter-graph escaping of absolute paths. cwd = workDir.
  const subs = spec.fontsDir ? 'subtitles=filename=lyrics.ass:fontsdir=fonts' : 'subtitles=filename=lyrics.ass';
  // The logo goes on while everything is still RGB, so colours are converted once, together.
  let graph: string;
  const encode = [
    // Pictures are sRGB. Convert to HD (BT.709 matrix, limited range) explicitly and tag the file with the
    // sRGB transfer curve. Tagging the BT.709 curve instead makes macOS players show skin tones lighter
    // than the picture (measured: +6 levels), because the picture's values are sRGB-encoded.
    'scale=out_color_matrix=bt709:out_range=tv',
    'format=yuv420p',
    // Frames carry their own colour tags; set them all so the encoder writes BT.709 everywhere.
    'setparams=colorspace=bt709:color_primaries=bt709:color_trc=iec61966-2-1:range=tv',
  ];
  if (spec.logo) {
    const width = Math.max(16, Math.round((W * Math.min(30, Math.max(3, spec.logo.widthPercent))) / 100 / 2) * 2);
    const margin = Math.round((50 / 1920) * W);
    const pos = spec.logo.position === 'bottom_right' ? `x=W-w-${margin}:y=H-h-${margin}` : `x=${margin}:y=${margin}`;
    graph = `${bgGraph};[bgv]${subs}[sv];[${logoIdx}:v]format=rgba,scale=${width}:-1:flags=lanczos[lg];[sv][lg]overlay=${pos}:format=auto[ov];[ov]${encode.join(',')}[v]`;
  } else {
    graph = `${bgGraph};[bgv]${[subs, ...encode].join(',')}[v]`;
  }

  args.push(
    '-filter_complex', graph,
    '-map', '[v]',
    '-map', `${audioIdx}:a:0`,
    ...(spec.audioFadeSec
      ? ['-af', `afade=t=in:d=${Math.min(0.3, spec.audioFadeSec).toFixed(2)},afade=t=out:st=${Math.max(0, spec.durationSec - spec.audioFadeSec).toFixed(3)}:d=${spec.audioFadeSec.toFixed(2)}`]
      : []),
    '-c:v', 'libx264',
    '-colorspace', 'bt709',
    '-color_primaries', 'bt709',
    '-color_trc', 'iec61966-2-1',
    '-color_range', 'tv',
    ...encoderTuning(H, spec.background.kind),
    '-r', String(FPS),
    '-c:a', 'aac',
    '-b:a', '192k',
    '-t', spec.durationSec.toFixed(3),
    '-movflags', '+faststart',
    '-progress', 'pipe:1',
    '-nostats',
    '-f', 'mp4',
    partialPath,
  );
  return args;
}

export async function runRender(
  spec: RenderSpec,
  onProgress: (ratio: number) => void,
  signal: AbortSignal,
): Promise<RenderResult> {
  await fs.mkdir(spec.workDir, { recursive: true });
  await fs.mkdir(path.dirname(spec.outputPath), { recursive: true });
  await fs.writeFile(path.join(spec.workDir, 'lyrics.ass'), spec.assContent, 'utf8');
  if (spec.fontsDir) {
    const fontsOut = path.join(spec.workDir, 'fonts');
    await fs.mkdir(fontsOut, { recursive: true });
    for (const f of await fs.readdir(spec.fontsDir)) {
      if (/\.(ttf|otf)$/i.test(f)) await fs.copyFile(path.join(spec.fontsDir, f), path.join(fontsOut, f));
    }
  }
  const partialPath = `${spec.outputPath}.partial`;
  const args = buildFfmpegArgs(spec, partialPath);

  try {
    await new Promise<void>((resolve, reject) => {
      if (signal.aborted) return reject(new RenderCancelledError());
      const child = spawn(spec.ffmpegPath, args, { cwd: spec.workDir, shell: false, windowsHide: true });
      let stderrTail = '';
      let stdoutBuf = '';
      const onAbort = () => child.kill('SIGKILL');
      signal.addEventListener('abort', onAbort, { once: true });

      child.stdout.on('data', (chunk: Buffer) => {
        stdoutBuf += chunk.toString('utf8');
        const lines = stdoutBuf.split('\n');
        stdoutBuf = lines.pop() ?? '';
        for (const line of lines) {
          const m = /^out_time_us=(\d+)/.exec(line.trim());
          if (m) onProgress(Math.min(0.99, Number(m[1]) / 1e6 / spec.durationSec));
        }
      });
      child.stderr.on('data', (chunk: Buffer) => {
        stderrTail = (stderrTail + chunk.toString('utf8')).slice(-4000);
      });
      child.on('error', (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(new Error(`Could not start ffmpeg: ${err.message}`));
      });
      child.on('close', (code) => {
        signal.removeEventListener('abort', onAbort);
        if (signal.aborted) return reject(new RenderCancelledError());
        if (code === 0) return resolve();
        const lastLines = stderrTail.trim().split('\n').slice(-6).join('\n');
        reject(new Error(`ffmpeg exited with code ${code}.\n${lastLines}`));
      });
    });

    const probe = await probeMedia(spec.ffprobePath, partialPath);
    verifyRender(probe, spec.durationSec, spec.width ?? 1920, spec.height ?? 1080);
    const check = await checkColour(spec, partialPath);
    await fs.rename(partialPath, spec.outputPath);
    const stat = await fs.stat(spec.outputPath);
    onProgress(1);
    return {
      outputPath: spec.outputPath,
      sizeBytes: stat.size,
      probe: {
        width: probe.width ?? 0,
        height: probe.height ?? 0,
        videoCodec: probe.videoCodec ?? 'unknown',
        audioCodec: probe.audioCodec,
        durationSec: probe.durationSec ?? 0,
        check,
      },
    };
  } finally {
    await fs.rm(partialPath, { force: true });
  }
}

/** Throws when the output is not the MP4 we promised. */
export function verifyRender(probe: MediaProbe, expectedDurationSec: number, width = 1920, height = 1080): void {
  const problems: string[] = [];
  if (probe.videoCodec !== 'h264') problems.push(`video codec is ${probe.videoCodec ?? 'missing'}`);
  if (probe.width !== width || probe.height !== height) problems.push(`resolution is ${probe.width}x${probe.height}`);
  if (!probe.audioCodec) problems.push('no audio stream');
  if (probe.durationSec == null || Math.abs(probe.durationSec - expectedDurationSec) > 0.75)
    problems.push(`duration ${probe.durationSec?.toFixed(2)}s, expected ${expectedDurationSec.toFixed(2)}s`);
  if (problems.length) throw new Error(`Export failed verification: ${problems.join('; ')}`);
}

export interface MediaProbe {
  durationSec: number | null;
  width: number | null;
  height: number | null;
  videoCodec: string | null;
  audioCodec: string | null;
  formatName: string | null;
}

interface FfprobeJson {
  format?: { duration?: string; format_name?: string };
  streams?: Array<{ codec_type?: string; codec_name?: string; width?: number; height?: number; duration?: string; disposition?: { attached_pic?: number } }>;
}

export function probeMedia(ffprobePath: string, file: string): Promise<MediaProbe> {
  return new Promise((resolve, reject) => {
    execFile(
      ffprobePath,
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file],
      { shell: false, windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 30_000 },
      (err, stdout) => {
        if (err) return reject(new Error(`ffprobe could not read the file: ${err.message.split('\n')[0]}`));
        try {
          const json = JSON.parse(stdout) as FfprobeJson;
          const streams = json.streams ?? [];
          const video = streams.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic);
          const audio = streams.find((s) => s.codec_type === 'audio');
          const d = Number(json.format?.duration ?? audio?.duration ?? video?.duration);
          resolve({
            durationSec: Number.isFinite(d) ? d : null,
            width: video?.width ?? null,
            height: video?.height ?? null,
            videoCodec: video?.codec_name ?? null,
            audioCodec: audio?.codec_name ?? null,
            formatName: json.format?.format_name ?? null,
          });
        } catch {
          reject(new Error('ffprobe returned unreadable output'));
        }
      },
    );
  });
}

export function checkFfmpeg(ffmpegPath: string): Promise<ToolStatus> {
  return new Promise((resolve) => {
    execFile(ffmpegPath, ['-hide_banner', '-filters'], { shell: false, windowsHide: true, timeout: 15_000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      if (err) {
        return resolve({ ok: false, path: ffmpegPath, version: null, error: `ffmpeg not usable: ${err.message.split('\n')[0]}`, hasSubtitlesFilter: false });
      }
      const hasSubtitlesFilter = /\bsubtitles\b/.test(stdout);
      execFile(ffmpegPath, ['-version'], { shell: false, windowsHide: true, timeout: 15_000 }, (err2, out2) => {
        const first = out2?.split('\n')[0] ?? '';
        const looksRight = !err2 && first.startsWith('ffmpeg version');
        resolve({
          ok: looksRight && hasSubtitlesFilter,
          path: ffmpegPath,
          version: looksRight ? first.replace('ffmpeg version ', '').split(' ')[0] ?? null : null,
          error: !looksRight
            ? 'Selected file is not ffmpeg.'
            : hasSubtitlesFilter
              ? null
              : 'This ffmpeg build lacks libass (the "subtitles" filter), which lyric rendering needs.',
          hasSubtitlesFilter,
        });
      });
    });
  });
}

/** Writes a sine-tone test file. Used only by the clearly-labelled mock provider and tests. */
export function synthesizeTone(ffmpegPath: string, outPath: string, seconds: number, freqHz: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(
      ffmpegPath,
      ['-hide_banner', '-nostdin', '-y', '-f', 'lavfi', '-i', `sine=frequency=${Math.round(freqHz)}:duration=${seconds}:sample_rate=44100`, '-c:a', 'libmp3lame', '-b:a', '128k', outPath],
      { shell: false, windowsHide: true, timeout: 60_000 },
      (err) => (err ? reject(new Error(`Could not synthesise tone: ${err.message.split('\n')[0]}`)) : resolve()),
    );
  });
}
