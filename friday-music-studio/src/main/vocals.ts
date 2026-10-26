// Vocal isolation with Demucs (runs on this Mac, nothing is uploaded). Singing is far easier to time once the
// music is taken away. Demucs lives in its own folder (tools/venv in the app data folder); without it the app
// falls back to hearing the full mix. Arguments are always arrays with shell: false.

import { execFile } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export function demucsPath(dataDir: string): string {
  return path.join(dataDir, 'tools', 'venv', 'bin', 'demucs');
}

export async function demucsInstalled(dataDir: string): Promise<boolean> {
  try {
    await fs.access(demucsPath(dataDir), fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function run(file: string, args: string[], timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024, shell: false }, (err, _out, stderr) => {
      if (err) reject(new Error(`${path.basename(file)} failed: ${(stderr || err.message).slice(-400)}`));
      else resolve();
    });
  });
}

/**
 * Returns a vocals-only WAV for this song, making it the first time (about 1.5 minutes for a 3 minute song)
 * and reusing it afterwards. cacheKey ties the file to the exact audio asset.
 */
export async function ensureVocals(opts: { dataDir: string; ffmpegPath: string; audioPath: string; cacheDir: string; cacheKey: string }): Promise<string> {
  const target = path.join(opts.cacheDir, `vocals-${opts.cacheKey}.wav`);
  try {
    await fs.access(target);
    return target;
  } catch {
    /* make it */
  }
  await fs.mkdir(opts.cacheDir, { recursive: true });
  const work = await fs.mkdtemp(path.join(opts.cacheDir, 'demucs-'));
  try {
    const input = path.join(work, 'song.wav');
    await run(opts.ffmpegPath, ['-hide_banner', '-nostdin', '-y', '-loglevel', 'error', '-i', opts.audioPath, '-ar', '44100', '-ac', '2', input], 120_000);
    await run(demucsPath(opts.dataDir), ['-n', 'htdemucs', '--two-stems', 'vocals', '-d', 'cpu', '-o', path.join(work, 'out'), input], 20 * 60_000);
    await fs.rename(path.join(work, 'out', 'htdemucs', 'song', 'vocals.wav'), target);
    return target;
  } finally {
    await fs.rm(work, { recursive: true, force: true });
  }
}
