import { it } from 'vitest';
import { writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { openEars } from '../src/main/transcribe';
import { autoTimeLines } from '../src/main/autotime';
import { cuesFromLyrics } from '../src/shared/cues';
it('real', async () => {
  const base = path.join(os.homedir(), 'Library/Application Support/friday-music-studio');
  const A = path.join(base, 'projects/68df708a-f3d3-42ed-a792-31fcee5dd4e7/assets/c6cc2552-1e55-4011-9359-633c7b6d7a19.m4a');
  const lyrics = `[Cold Open: female vocal starts immediately, ney motif, low drone, no drums]
Ya Nour, ya Nour

[Drums drop in, female]
Ya Nour, ya Nour
Lead me through the night

[Verse 1, male, low and close]
Red walls turning gold
Last light on the stone
I came here with nothing
But a name I don't know

[Pre-Hook, male]
Drums in the alley
Calling me in

[Chorus, female]
Ya Nour, ya Nour
Lead me through the night
Ya Nour, ya Nour
I follow your light

[Verse 2, male]
Lanterns in the square
Smoke and iron bells
Every road I ran from
Brought me to myself

[Pre-Hook, male]
Drums in the alley
Calling me in

[Chorus, female]
Ya Nour, ya Nour
Lead me through the night
Ya Nour, ya Nour
I follow your light

[Break: free-time ney taqsim, then wordless female mawwal "ah", qraqeb shuffle builds]

[Final Chorus, female lead, male answers "Nour"]
Ya Nour, ya Nour (Nour)
Lead me through the night
Ya Nour, ya Nour (Nour)
I follow your light
Ya Nour, ya Nour (Nour)
Lead me through the night
Ya Nour, ya Nour (Nour)
I follow your light

[Outro Tag: female, ney motif, hard stop on the downbeat, no fade]
Ya Nour, ya Nour`;
  const lines = cuesFromLyrics(lyrics, () => '').map((c) => c.text);
  const ears = await openEars(A, { ffmpegPath: 'ffmpeg', whisperPath: '/opt/homebrew/bin/whisper-cli', modelPath: path.join(base, 'models/ggml-small.en.bin') });
  const r = await autoTimeLines(lines, ears, 185240, { estimateMissing: false });
  writeFileSync('/private/tmp/claude-501/-Users-amantoor-AIS-OS-friday-music-studio/7e08ba6b-bc7a-4482-8d63-c01da86584a3/scratchpad/timed2.json', JSON.stringify(r, null, 1));
  await ears.close();
}, 900000);
