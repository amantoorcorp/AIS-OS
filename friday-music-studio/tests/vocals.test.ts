import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { voicedSegments } from '../src/main/transcribe';

const dir = mkdtempSync(path.join(os.tmpdir(), 'fms-voc-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('voicedSegments', () => {
  it('finds the sung stretches and skips long silences', async () => {
    const wav = path.join(dir, 'v.wav');
    // 3 s tone, 4 s silence, 2 s tone
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=3', '-f', 'lavfi', '-i', 'anullsrc=r=16000:cl=mono:d=4', '-f', 'lavfi', '-i', 'sine=f=300:d=2', '-filter_complex', '[0][1][2]concat=n=3:v=0:a=1,aresample=16000', '-ac', '1', wav]);
    const segs = await voicedSegments('ffmpeg', wav);
    expect(segs).toHaveLength(2);
    expect(segs[0]!.startMs).toBeLessThan(300);
    expect(Math.abs(segs[0]!.endMs - 3250)).toBeLessThan(400);
    expect(Math.abs(segs[1]!.startMs - 6750)).toBeLessThan(400);
  });
});
