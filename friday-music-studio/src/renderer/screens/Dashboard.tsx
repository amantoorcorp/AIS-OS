import { useEffect, useState } from 'react';
import { api } from '../api';
import type { ScreenProps } from '../App';
import { notifyProjectsChanged } from '../guard';
import { Badge, ErrorBanner, fmtDate, JobBadge, Section } from '../components/common';
import { EmptyState, PageHeader } from '../components/ui';
import type { DashboardSummary, ProjectCard } from '../../shared/types';

const NEXT: Record<ProjectCard['nextStep'], { label: string; screen: 'song' | 'video' | 'releases'; hint: string }> = {
  lyrics: { label: 'Write the lyrics', screen: 'song', hint: 'Add the song title and lyrics.' },
  audio: { label: 'Add the song', screen: 'video', hint: 'Import the audio file.' },
  timing: { label: 'Time the lyrics', screen: 'video', hint: 'One click: Auto-time from audio.' },
  export: { label: 'Make the video', screen: 'video', hint: 'Pick a look, then export.' },
  release: { label: 'Prepare the release', screen: 'releases', hint: 'Title, description, hashtags.' },
  done: { label: 'Released', screen: 'releases', hint: 'On YouTube.' },
};

function Step({ done, children }: { done: boolean; children: string }) {
  return <span className={`step ${done ? 'done' : ''}`}>{done ? '✓ ' : ''}{children}</span>;
}

export function Dashboard({ open }: ScreenProps) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const load = () => api.dashboard().then(setData).catch((e: Error) => setError(e.message));
    void load();
    window.addEventListener('fms:projects', load);
    const off = api.onJobsChanged(load);
    return () => {
      window.removeEventListener('fms:projects', load);
      off();
    };
  }, []);

  const unsorted = data?.cards ?? [];
  const cards = [...unsorted].sort((a, b) => b.project.updatedAt.localeCompare(a.project.updatedAt));
  const ready = unsorted.filter((c) => c.nextStep === 'release').length;
  const shorts = unsorted.reduce((n, c) => n + c.shorts, 0);

  return (
    <div className="screen">
      <PageHeader
        title="Home"
        subtitle="Your songs, what each one needs next, and what is ready to release."
        actions={<button className="primary" onClick={() => open('song')}>+ New song</button>}
      />
      <ErrorBanner error={error} />
      {data && (
        <>
          {!data.ffmpeg.ok && (
            <div className="banner error">
              FFmpeg is not ready: {data.ffmpeg.error} <button className="link" onClick={() => open('settings')}>Open Settings</button>
            </div>
          )}
          <div className="grid3">
            <div className="stat">
              <div className="stat-num">{data.projectCount}</div>
              <div className="muted">Songs and mixes</div>
            </div>
            <div className="stat">
              <div className="stat-num">{ready}</div>
              <div className="muted">Videos ready to release</div>
            </div>
            <div className="stat">
              <div className="stat-num">{shorts}</div>
              <div className="muted">Shorts made</div>
            </div>
          </div>

          <Section title="Your songs">
            {cards.length === 0 && (
              <EmptyState title="Start your first song" action={<button className="primary" onClick={() => open('song')}>Create a song</button>}>
                Add the lyrics and the audio, let the app time the lyrics, pick a look, and export a 4K video.
              </EmptyState>
            )}
            <div className="project-grid">
              {cards.map((c) => {
                const next = NEXT[c.nextStep];
                return (
                  <article key={c.project.id} className="project-card">
                    <h3>
                      <button onClick={() => open('song', c.project.id)}>{c.project.title}</button> {c.isMix && <Badge tone="muted">mix</Badge>}
                    </h3>
                    <div className="muted small-text">{c.project.artist || 'No artist'} · updated {fmtDate(c.project.updatedAt)}</div>
                    <div className="steps">
                      <Step done={c.hasLyrics}>Lyrics</Step>
                      <Step done={c.hasAudio}>Audio</Step>
                      <Step done={c.cueCount > 0}>Timed</Step>
                      <Step done={c.exports > 0}>Video</Step>
                      <Step done={c.shorts > 0}>Short</Step>
                      <Step done={!!c.project.youtubeVideoId}>Released</Step>
                    </div>
                    <div className="next-step">
                      <button className={c.nextStep === 'done' ? '' : 'primary'} onClick={() => open(next.screen, c.project.id)}>{next.label}</button>
                      <span className="hint">{next.hint}</span>
                    </div>
                    <div className="row wrap">
                      <button className="small" onClick={() => open('video', c.project.id)}>Video</button>
                      <button className="small" onClick={() => open('shorts', c.project.id)}>Short</button>
                      <button className="small" onClick={() => open('releases', c.project.id)}>Release</button>
                    </div>
                  </article>
                );
              })}
            </div>
          </Section>

          {data.attentionJobs.length > 0 && (
            <Section title="Needs attention">
              <ul className="list">
                {data.attentionJobs.map((j) => (
                  <li key={j.id}>
                    <JobBadge job={j} /> <strong>{j.type}</strong> <span className="muted">{fmtDate(j.updatedAt)}</span>
                    {j.error && <div className="muted small-text">{j.error}</div>}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title="Quick actions">
            <div className="row wrap">
              <button onClick={() => open('mixes')}>Blend songs into a long mix</button>
              <button onClick={() => open('settings')}>Check my setup</button>
              <button onClick={() => { notifyProjectsChanged(); }}>Refresh</button>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
