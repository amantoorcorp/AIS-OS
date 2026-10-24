import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { confirmLeave, notifyProjectsChanged } from './guard';
import { Icon } from './components/ui';
import { Dashboard } from './screens/Dashboard';
import { Connections } from './screens/Connections';
import { SongStudio } from './screens/SongStudio';
import { VideoStudio } from './screens/VideoStudio';
import { Releases } from './screens/Releases';
import { SettingsScreen } from './screens/Settings';
import { Shorts } from './screens/Shorts';
import { Mixes } from './screens/Mixes';
import type { Project } from '../shared/types';

export type Screen = 'dashboard' | 'connections' | 'song' | 'video' | 'shorts' | 'mixes' | 'releases' | 'settings';

const GROUPS: Array<{ title: string; items: Array<[Screen, string, string]> }> = [
  { title: '', items: [['dashboard', 'Home', 'home']] },
  {
    title: 'Create',
    items: [
      ['song', 'Song', 'song'],
      ['video', 'Video', 'video'],
      ['shorts', 'Shorts', 'shorts'],
      ['mixes', 'Mixes', 'mixes'],
    ],
  },
  { title: 'Publish', items: [['releases', 'Release', 'release']] },
  {
    title: 'System',
    items: [
      ['connections', 'Connections', 'plug'],
      ['settings', 'Settings', 'gear'],
    ],
  },
];

/** Screens that work on one project and use the project chooser in the top bar. */
const PROJECT_SCREENS: Screen[] = ['song', 'video', 'shorts', 'releases'];

const LAST_PROJECT = 'fms.lastProject';
const readLast = () => {
  try {
    return localStorage.getItem(LAST_PROJECT);
  } catch {
    return null;
  }
};

export function App() {
  const [screen, setScreenRaw] = useState<Screen>('dashboard');
  const [projectId, setProjectIdRaw] = useState<string | null>(readLast());
  const [projects, setProjects] = useState<Project[]>([]);
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [toolsOk, setToolsOk] = useState<boolean | null>(null);

  const refresh = useCallback(() => {
    api.listProjects().then(setProjects).catch(() => undefined);
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener('fms:projects', refresh);
    const off = api.onJobsChanged(refresh);
    api.dashboard().then((d) => setToolsOk(d.ffmpeg.ok)).catch(() => undefined);
    return () => {
      window.removeEventListener('fms:projects', refresh);
      off();
    };
  }, [refresh]);

  // Forget a project that no longer exists (archived elsewhere).
  useEffect(() => {
    if (projectId && projects.length && !projects.some((p) => p.id === projectId)) setProjectIdRaw(null);
  }, [projects, projectId]);

  const setProjectId = (id: string | null) => {
    if (id !== projectId && !confirmLeave()) return;
    setProjectIdRaw(id);
    try {
      if (id) localStorage.setItem(LAST_PROJECT, id);
    } catch {
      /* remembering is a convenience only */
    }
  };
  const setScreen = (s: Screen) => {
    if (s !== screen && !confirmLeave()) return;
    setScreenRaw(s);
  };
  const open = (s: Screen, id?: string) => {
    if ((s !== screen || (id && id !== projectId)) && !confirmLeave()) return;
    if (id) {
      setProjectIdRaw(id);
      try {
        localStorage.setItem(LAST_PROJECT, id);
      } catch {
        /* ignore */
      }
    }
    setScreenRaw(s);
  };
  const props = { projectId, setProjectId, open };
  const current = projects.find((p) => p.id === projectId) ?? null;
  const showBar = PROJECT_SCREENS.includes(screen);

  const create = async () => {
    const t = newTitle.trim();
    if (!t) return;
    const p = await api.createProject(t, '');
    setNewTitle('');
    setCreating(false);
    refresh();
    notifyProjectsChanged();
    open('song', p.id);
  };

  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">F</span>
          <span>
            Friday
            <small>Music Studio</small>
          </span>
        </div>
        {GROUPS.map((g) => (
          <div key={g.title || 'top'} className="nav-group">
            {g.title && <div className="nav-title">{g.title}</div>}
            {g.items.map(([id, label, icon]) => (
              <button key={id} className={screen === id ? 'nav active' : 'nav'} onClick={() => setScreen(id)} aria-current={screen === id ? 'page' : undefined}>
                <Icon name={icon} />
                {label}
              </button>
            ))}
          </div>
        ))}
        <div className="side-foot">
          <span className={`dot ${toolsOk === false ? 'bad' : toolsOk ? 'ok' : ''}`} aria-hidden="true" />
          {toolsOk === false ? 'FFmpeg needs attention' : 'Everything runs on this Mac'}
        </div>
      </nav>
      <main className="content">
        {showBar && (
          <div className="topbar">
            <label className="topbar-project">
              <span className="muted small-text">Project</span>
              <select value={projectId ?? ''} onChange={(e) => setProjectId(e.target.value || null)} aria-label="Project">
                <option value="">{projects.length ? 'Choose a project…' : 'No projects yet'}</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                    {p.artist ? ` · ${p.artist}` : ''}
                  </option>
                ))}
              </select>
            </label>
            {creating ? (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault();
                  void create();
                }}
              >
                <input autoFocus value={newTitle} onChange={(e) => setNewTitle(e.target.value)} placeholder="Song title" maxLength={200} aria-label="New song title" />
                <button type="submit" className="primary" disabled={!newTitle.trim()}>Create</button>
                <button type="button" onClick={() => setCreating(false)}>Cancel</button>
              </form>
            ) : (
              <button onClick={() => setCreating(true)}>+ New project</button>
            )}
            {current && <span className="muted small-text topbar-hint">Working on <b>{current.title}</b></span>}
          </div>
        )}
        {screen === 'dashboard' && <Dashboard {...props} />}
        {screen === 'connections' && <Connections />}
        {screen === 'song' && <SongStudio {...props} />}
        {screen === 'video' && <VideoStudio {...props} />}
        {screen === 'shorts' && <Shorts {...props} />}
        {screen === 'mixes' && <Mixes {...props} />}
        {screen === 'releases' && <Releases {...props} />}
        {screen === 'settings' && <SettingsScreen />}
      </main>
    </div>
  );
}

export interface ScreenProps {
  projectId: string | null;
  setProjectId: (id: string | null) => void;
  open: (s: Screen, id?: string) => void;
}
