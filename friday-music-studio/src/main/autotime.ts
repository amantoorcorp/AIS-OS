// Auto lyric timing. Pass 1 hears the whole song and matches the words it is
// sure about. Sung or heavily produced vocals are often called "music" by the
// speech model, so pass 2 re-listens to each unmatched stretch with the
// expected lyrics as a hint. A hint can make the model repeat the hint over
// silence, so those lines are flagged "hinted" and the user checks them by ear.

import { alignLyrics, type AlignedLine } from '../shared/align';
import type { EmbeddedLine } from '../shared/embedded';
import type { Ears } from './transcribe';

/** whisper's prompt holds ~224 tokens; stay well under it. */
const MAX_PROMPT_WORDS = 110;
const MIN_WINDOW_MS = 2000;
/** The model's output is sensitive to where the slice starts, so try a few starts. */
const START_SHIFTS_MS = [0, 600, -600, 1200, -1200];
const GOOD_ENOUGH = 0.8;
/** Hinted output with more than this many times the expected words is the hint echoed over silence. */
const ECHO_FACTOR = 1.6;

export interface AutoTimeResult {
  lines: AlignedLine[];
  coverage: number;
}

export interface AutoTimeOptions {
  /** Place lines nobody heard between their timed neighbours instead of dropping them. */
  estimateMissing?: boolean;
}

export async function autoTimeLines(lines: string[], ears: Ears, durationMs: number, opts: AutoTimeOptions = {}): Promise<AutoTimeResult> {
  const first = alignLyrics(lines, await ears.hear(0, null), { audioDurationMs: durationMs });
  const out = first.lines.map((l) => ({ ...l }));

  let i = 0;
  while (i < out.length) {
    if (out[i]!.timed) {
      i++;
      continue;
    }
    let j = i;
    while (j < out.length && !out[j]!.timed) j++;
    const from = out[i - 1] ? out[i - 1]!.endMs : 0;
    const to = out[j] ? out[j]!.startMs : durationMs;
    if (to - from >= MIN_WINDOW_MS) {
      const runLines = out.slice(i, j).map((l) => l.text);
      const prompt = runLines.join(' ').split(/\s+/).slice(0, MAX_PROMPT_WORDS).join(' ');
      const expectedWords = prompt.split(/\s+/).length;
      let best: AlignedLine[] | null = null;
      let bestCount = 0;
      for (const shift of START_SHIFTS_MS) {
        const start = Math.max(0, from + shift);
        if (to - start < MIN_WINDOW_MS) continue;
        const heardWords = await ears.hear(start, to, prompt);
        // A hint over music with no words makes the model repeat the hint again and again. Such output is an echo, not singing.
        if (heardWords.length > ECHO_FACTOR * expectedWords + 3) continue;
        const second = alignLyrics(runLines, heardWords, { audioDurationMs: to });
        const count = second.lines.filter((l) => l.timed).length;
        if (count > bestCount) {
          best = second.lines;
          bestCount = count;
        }
        if (count / runLines.length >= GOOD_ENOUGH) break;
      }
      best?.forEach((l, k) => {
        if (l.timed) out[i + k] = { ...l, endMs: Math.min(l.endMs, to), hinted: true };
      });
    }
    i = j;
  }

  const coverage = out.length === 0 ? 0 : out.filter((l) => l.timed).length / out.length;
  if (opts.estimateMissing) estimateMissing(out, durationMs);
  return { lines: out, coverage };
}

const ESTIMATE_MARGIN_MS = 300;
const ESTIMATE_GAP_MS = 150;
const MIN_ESTIMATE_MS = 700;

/**
 * Lines the model could not hear at all. If the user knows they are sung (quiet or stylised
 * vocals), spread each stretch of them over the gap between its timed neighbours, in
 * proportion to line length. Flagged "estimated" so they are checked by ear.
 */
function estimateMissing(out: AlignedLine[], durationMs: number): void {
  let i = 0;
  while (i < out.length) {
    if (out[i]!.timed) {
      i++;
      continue;
    }
    let j = i;
    while (j < out.length && !out[j]!.timed) j++;
    const from = (out[i - 1] ? out[i - 1]!.endMs : 0) + (out[i - 1] ? ESTIMATE_GAP_MS : 0);
    const to = (out[j] ? out[j]!.startMs : durationMs) - (out[j] ? ESTIMATE_GAP_MS : 0);
    const run = out.slice(i, j);
    if (to - from >= run.length * MIN_ESTIMATE_MS) {
      const start = from + (out[i - 1] ? 0 : ESTIMATE_MARGIN_MS);
      const weights = run.map((l) => Math.max(4, l.text.replace(/\s/g, '').length));
      const total = weights.reduce((a, b) => a + b, 0);
      const slot = (to - start) / total;
      let at = start;
      run.forEach((l, k) => {
        const len = slot * weights[k]!;
        out[i + k] = { ...l, timed: true, estimated: true, startMs: Math.round(at), endMs: Math.round(at + len - ESTIMATE_GAP_MS) };
        at += len;
      });
    }
    i = j;
  }
}


/**
 * Where the singer comes in inside an embedded window, as a share of its length. Measured on a real
 * Suno song against lines the speech model heard: median 0.25, spread 0.1 to 0.5.
 */
const ONSET_SHARE = 0.25;
const END_GAP_MS = 60;
const MAX_SHOWN_MS = 7000;
/** A heard onset may sit this far before the embedded start (their clocks differ a little). */
const ONSET_SLACK_MS = 800;
const MIN_CUE_MS = 400;

/**
 * Uses the timed lyrics Suno embedded in the audio. Each entry's END is the
 * reliable time; its START is only where the previous line ended, so the singer
 * may come in well after it. When the speech model heard a line, its onset is
 * used. Otherwise the onset is estimated a quarter of the way into the window,
 * and the line is flagged as estimated.
 */
export async function autoTimeFromEmbedded(
  lines: string[],
  windows: (EmbeddedLine | null)[],
  ears: Ears | null,
  durationMs: number,
): Promise<AutoTimeResult> {
  const heard = ears ? alignLyrics(lines, await ears.hear(0, null), { audioDurationMs: durationMs }).lines : [];
  const out: AlignedLine[] = lines.map((text, i) => {
    const w = windows[i];
    const h = heard[i];
    if (!w) return h?.timed ? { ...h } : { text, timed: false, startMs: 0, endMs: 0 };
    const modelled = w.startMs + ONSET_SHARE * (w.endMs - w.startMs);
    const heardOk = h?.timed && h.startMs >= w.startMs - ONSET_SLACK_MS && h.startMs < w.endMs;
    const start = heardOk ? Math.max(w.startMs, h!.startMs) : modelled;
    const end = Math.min(w.endMs - END_GAP_MS, start + MAX_SHOWN_MS, durationMs);
    return { text, timed: end > start, startMs: start, endMs: Math.max(end, start + 1), ...(heardOk ? {} : { estimated: true }) };
  });

  // Keep cues in order and never overlapping.
  const timed = out.filter((l) => l.timed).sort((a, b) => a.startMs - b.startMs);
  timed.forEach((l, k) => {
    const next = timed[k + 1];
    if (next && l.endMs > next.startMs - END_GAP_MS) l.endMs = Math.max(l.startMs + 1, next.startMs - END_GAP_MS);
    if (l.endMs - l.startMs < MIN_CUE_MS && next && next.startMs - l.startMs > MIN_CUE_MS + END_GAP_MS) l.endMs = l.startMs + MIN_CUE_MS;
  });
  const coverage = out.length === 0 ? 0 : out.filter((l) => l.timed).length / out.length;
  return { lines: out, coverage };
}
