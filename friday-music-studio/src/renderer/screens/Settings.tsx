import { useEffect, useState } from 'react';
import { api } from '../api';
import { Badge, ErrorBanner, Section, useAction } from '../components/common';
import { PageHeader } from '../components/ui';
import type { AppTools, Settings, ToolStatus } from '../../shared/types';
import { BrandingEditor } from '../components/BrandingEditor';

export function SettingsScreen() {
  const [s, setS] = useState<Settings | null>(null);
  const [tools, setTools] = useState<ToolStatus | null>(null);
  const [setup, setSetup] = useState<AppTools | null>(null);
  const [tz, setTz] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const { busy, error, setError, run } = useAction();

  const refreshTools = () =>
    run(async () => {
      setTools(await api.checkTools());
      setSetup(await api.appTools());
    });
  useEffect(() => {
    void run(async () => {
      const st = await api.getSettings();
      setS(st);
      setTz(st.defaultTimezone);
      setTools(await api.checkTools());
      setSetup(await api.appTools());
    });
  }, [run]);

  const save = (patch: Parameters<typeof api.updateSettings>[0]) =>
    run(async () => {
      setS(await api.updateSettings(patch));
      setNote('Saved.');
      setTimeout(() => setNote(null), 1500);
    });

  if (!s) return <div className="screen"><ErrorBanner error={error} /></div>;
  return (
    <div className="screen">
      <PageHeader title="Settings" subtitle="Your setup, defaults and folders." />
      <ErrorBanner error={error} onClose={() => setError(null)} />
      {note && <div className="banner ok">{note}</div>}
      {setup && (
        <Section title="Your setup" actions={<button onClick={refreshTools} disabled={busy}>Check again</button>}>
          <div className="tool-row">
            <span className={`dot ${setup.ffmpeg.ok ? 'ok' : 'bad'}`} />
            <b>FFmpeg</b>
            <span className="muted small-text">{setup.ffmpeg.ok ? `Makes the videos. ${setup.ffmpeg.version ?? ''}` : setup.ffmpeg.error ?? 'Not ready.'}</span>
            <code>{setup.ffmpeg.path}</code>
          </div>
          <div className="tool-row">
            <span className={`dot ${setup.speechModel.found && setup.whisper.found ? 'ok' : ''}`} />
            <b>Listening (speech)</b>
            <span className="muted small-text">
              {setup.speechModel.found && setup.whisper.found ? 'Times lyrics from songs that have no timing inside them.' : 'Optional. Only needed for songs without Suno timing. Install with: brew install whisper-cpp, and put a ggml-small.en.bin model in the data folder under models.'}
            </span>
            <code>{setup.speechModel.name ?? 'not installed'}</code>
          </div>
          <div className="tool-row">
            <span className={`dot ${setup.vocalIsolation ? 'ok' : ''}`} />
            <b>Vocal isolation</b>
            <span className="muted small-text">{setup.vocalIsolation ? 'Singing is separated from the music before lyrics are timed. Much more accurate.' : 'Optional. Install with scripts/install-vocal-isolation.sh (about 0.5 GB).'}</span>
            <code>{setup.vocalIsolation ? 'installed' : 'not installed'}</code>
          </div>
          <div className="tool-row">
            <span className={`dot ${setup.upscaler ? 'ok' : ''}`} />
            <b>AI picture sharpening</b>
            <span className="muted small-text">{setup.upscaler ? 'Ready for 4K exports of small pictures.' : 'Optional. Install with scripts/install-upscaler.sh.'}</span>
            <code>{setup.upscaler ? 'installed' : 'not installed'}</code>
          </div>
          <div className="tool-row">
            <span className="dot ok" />
            <b>Library folder</b>
            <span className="muted small-text">Every finished video, lyrics, subtitles and sources.</span>
            <span className="row"><code>{setup.libraryDir}</code><button className="small" onClick={() => run(() => api.openLibrary())}>Open</button></span>
          </div>
          <div className="tool-row">
            <span className="dot ok" />
            <b>App data folder</b>
            <span className="muted small-text">The app's own copy of projects and exports. Back this folder up to keep everything.</span>
            <span className="row"><code>{setup.dataDir}</code><button className="small" onClick={() => run(() => api.openDataFolder())}>Open</button></span>
          </div>
          <p className="muted small-text">Friday Music Studio {setup.version}</p>
        </Section>
      )}
      <Section title="Tool locations (advanced)" actions={<button onClick={refreshTools} disabled={busy}>Re-check</button>}>
        <p>
          {tools?.ok ? <Badge tone="ok">Ready</Badge> : <Badge tone="bad">Not ready</Badge>} <span className="muted">{tools?.version}</span>
        </p>
        {tools?.error && <p className="muted">{tools.error}</p>}
        <div className="kv">
          <span>ffmpeg</span>
          <code>{s.ffmpegPath ?? 'ffmpeg (from PATH)'}</code>
          <span className="row">
            <button onClick={() => run(async () => { setS(await api.pickBinary('ffmpeg')); await refreshTools(); })}>Locate…</button>
            <button onClick={() => run(async () => { setS(await api.resetBinary('ffmpeg')); await refreshTools(); })}>Use PATH</button>
          </span>
          <span>ffprobe</span>
          <code>{s.ffprobePath ?? 'ffprobe (from PATH)'}</code>
          <span className="row">
            <button onClick={() => run(async () => setS(await api.pickBinary('ffprobe')))}>Locate…</button>
            <button onClick={() => run(async () => setS(await api.resetBinary('ffprobe')))}>Use PATH</button>
          </span>
        </div>
        <p className="muted small-text">FFmpeg is not bundled. Install it yourself (it must include libass). See README for licensing notes.</p>
      </Section>
      <Section title="Defaults">
        <label className="field">
          <span>Default timezone (IANA)</span>
          <span className="row">
            <input value={tz} onChange={(e) => setTz(e.target.value)} />
            <button onClick={() => save({ defaultTimezone: tz.trim() })}>Save</button>
          </span>
        </label>
        <label className="field">
          <span>Default artist</span>
          <input defaultValue={s.defaultArtist} onBlur={(e) => e.target.value !== s.defaultArtist && save({ defaultArtist: e.target.value })} maxLength={200} />
        </label>
        <label className="field">
          <span>Generation limit (per rolling 24 hours, all providers)</span>
          <input
            type="number"
            min={0}
            max={50}
            defaultValue={s.generationLimitPer24h}
            onBlur={(e) => save({ generationLimitPer24h: Math.max(0, Math.min(50, Math.round(Number(e.target.value) || 0))) })}
          />
        </label>
      </Section>
      <Section title="Default branding for new projects">
        <BrandingEditor value={s.defaultBranding} onSave={(b) => save({ defaultBranding: b })} />
      </Section>
      <Section title="Diagnostics">
        <p className="muted small-text">Exports app version, tool status and job states with secrets redacted. No lyrics, notes or file paths.</p>
        <button onClick={() => run(async () => { const f = await api.exportDiagnostics(); if (f) setNote(`Saved ${f}`); })}>Export diagnostics…</button>
      </Section>
    </div>
  );
}
