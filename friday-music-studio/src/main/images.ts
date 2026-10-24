// Pictures in formats the editor cannot use directly (iPhone HEIC, AVIF, GIF, BMP, TIFF) are converted to
// PNG on import. macOS reads all of them with its built-in `sips`; ffmpeg is the fallback. Argument arrays only.

import { execFile } from 'node:child_process';

/** Read as-is by the app and by ffmpeg. */
export const DIRECT_IMAGE: Record<string, string> = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.jfif': 'image/jpeg', '.webp': 'image/webp' };
/** Converted to PNG first. */
export const CONVERT_IMAGE = ['.heic', '.heif', '.avif', '.gif', '.bmp', '.tif', '.tiff'];

function run(file: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile(file, args, { shell: false, windowsHide: true, timeout: 60_000 }, (err, _o, stderr) => (err ? reject(new Error((stderr || err.message).trim().split('\n').pop())) : resolve()));
  });
}

export async function convertToPng(ffmpegPath: string, src: string, dest: string): Promise<void> {
  if (process.platform === 'darwin') {
    try {
      await run('/usr/bin/sips', ['-s', 'format', 'png', src, '--out', dest]);
      return;
    } catch {
      /* fall back to ffmpeg */
    }
  }
  await run(ffmpegPath, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-y', '-i', src, '-frames:v', '1', dest]).catch(() => {
    throw new Error('Could not read that picture. Try saving it as PNG or JPG first.');
  });
}
