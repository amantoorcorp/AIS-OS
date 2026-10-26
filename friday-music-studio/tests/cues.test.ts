import { describe, expect, it } from 'vitest';
import { activeCue, BASE_FONT_PX, cuesFromLyrics, distributeEvenly, formatMs, layoutCue, MIN_FONT_PX, parseTime, shiftCues, validateCues } from '../src/shared/cues';

let n = 0;
const mk = () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`;

describe('cues', () => {
  it('builds cues from lyrics and skips section tags', () => {
    const cues = cuesFromLyrics('[Verse 1]\nHello night\n\n(Chorus)\nWe run\r\nforever', mk);
    expect(cues.map((c) => c.text)).toEqual(['Hello night', 'We run', 'forever']);
    expect(cues.every((c) => c.startMs === 0 && c.endMs === 0)).toBe(true);
  });

  it('never wraps, shrinks long lines, caps at two lines', () => {
    expect(layoutCue('short').fontPx).toBe(BASE_FONT_PX);
    const long = layoutCue('this is a much longer lyric line than usual okay');
    expect(long.fontPx).toBeLessThan(BASE_FONT_PX);
    expect(long.fontPx).toBeGreaterThanOrEqual(MIN_FONT_PX);
    expect(layoutCue('a\nb\nc').lines).toEqual(['a', 'b']);
  });

  it('validates overlap, ordering, line count and audio bounds', () => {
    const issues = validateCues(
      [
        { id: 'a', startMs: 0, endMs: 2000, text: 'one' },
        { id: 'b', startMs: 1500, endMs: 3000, text: 'two\nthree\nfour' },
        { id: 'c', startMs: 4000, endMs: 3500, text: 'back' },
        { id: 'd', startMs: 9000, endMs: 12000, text: 'late' },
      ],
      10_000,
    );
    const msg = (id: string) => issues.filter((i) => i.cueId === id && i.level === 'error').map((i) => i.message);
    expect(msg('a')).toContain('Overlaps the next cue.');
    expect(msg('b').some((m) => m.includes('3 lines'))).toBe(true);
    expect(msg('c')).toContain('End time must be after start time.');
    expect(msg('d')).toContain('Cue ends after the audio ends.');
  });

  it('distributes evenly without overlap', () => {
    const cues = distributeEvenly(cuesFromLyrics('a\nb\nc\nd', mk), 1000, 9000);
    expect(validateCues(cues, 10_000).filter((i) => i.level === 'error')).toEqual([]);
    expect(cues[0]!.startMs).toBe(1000);
    expect(activeCue(cues, 3100)?.text).toBe('b');
  });

  it('formats and parses times', () => {
    expect(formatMs(83_456)).toBe('01:23.456');
    expect(parseTime('01:23.456')).toBe(83_456);
    expect(parseTime('1:02.5')).toBe(62_500);
    expect(parseTime('12.25')).toBe(12_250);
    expect(parseTime('1:75')).toBeNull();
    expect(parseTime('abc')).toBeNull();
  });
});

describe('shiftCues', () => {
  const cues = [
    { id: 'a', startMs: 1000, endMs: 3000, text: 'one' },
    { id: 'b', startMs: 9000, endMs: 10_000, text: 'two' },
  ];
  it('moves cues later and keeps their length', () => {
    const r = shiftCues(cues, 1500, 20_000);
    expect(r.map((c) => [c.startMs, c.endMs])).toEqual([[2500, 4500], [10_500, 11_500]]);
  });
  it('never goes before zero or past the audio end', () => {
    const early = shiftCues(cues, -5000, 20_000);
    expect(early[0]!.startMs).toBe(0);
    const late = shiftCues(cues, 20_000, 20_000);
    expect(late.every((c) => c.endMs <= 20_000 && c.endMs > c.startMs)).toBe(true);
  });
});

describe('layoutCue fitting', () => {
  it('allows small and large sizes without the floor making small text bigger', () => {
    expect(layoutCue('short', { scale: 0.4 }).fontPx).toBe(Math.round(BASE_FONT_PX * 0.4));
    expect(layoutCue('short', { scale: 2 }).fontPx).toBe(Math.round(BASE_FONT_PX * 2));
    const small = layoutCue('a fairly long lyric line goes here today', { scale: 0.4 });
    expect(small.fontPx).toBeLessThanOrEqual(Math.round(BASE_FONT_PX * 0.4));
  });

  it('shrinks a line moved toward the right edge so it stays inside the frame', () => {
    const centred = layoutCue('Let a little colour fill the empty space');
    const moved = layoutCue('Let a little colour fill the empty space', { offsetXPx: 600 });
    expect(moved.fontPx).toBeLessThan(centred.fontPx);
    // Room right of centre 1560 => 2*(1920-1560-60)=600px wide; estimated text width must fit it.
    const longest = Math.max(...moved.lines.map((l) => [...l].length));
    expect(longest * moved.fontPx * 0.5).toBeLessThanOrEqual(600 * 1.15);
    expect(moved.lines.length).toBe(2); // split in two instead of shrinking to a sliver
  });

  it('does not change anything when not moved', () => {
    expect(layoutCue('short', { offsetXPx: 0 }).fontPx).toBe(BASE_FONT_PX);
  });

  it('keeps a line whole when the lyrics are not moved', () => {
    expect(layoutCue('Let a little colour fill the empty space').lines).toHaveLength(1);
  });
});

describe('two lines on screen', () => {
  it('pairs neighbouring lines, reveals the second when it is sung, and splits after a long pause', async () => {
    const { displayGroups, displayAt } = await import('../src/shared/cues');
    const c = (id: string, t: string, a: number, b: number) => ({ id, text: t, startMs: a, endMs: b });
    const cues = [c('1', 'a', 0, 1000), c('2', 'b', 1500, 2500), c('3', 'c', 2600, 3500), c('4', 'd', 9000, 10000), c('5', 'e', 10100, 11000)];
    const g = displayGroups(cues, true);
    expect(g.map((x) => x.text)).toEqual(['a\nb', 'c', 'd\ne']);
    expect(g[0]).toMatchObject({ startMs: 0, endMs: 2500, revealMs: 1500 });
    expect(displayAt(cues, true, 1200)).toMatchObject({ text: 'a\nb', hideFromLine: 1 });
    expect(displayAt(cues, true, 1600)?.hideFromLine).toBeUndefined();
    expect(displayGroups(cues, false)).toHaveLength(5);
  });
});
