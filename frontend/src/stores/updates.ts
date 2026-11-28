import { create } from 'zustand';
import { backend, type UpdateInfo, type UpdateProgress } from '../api';
import { useSettings } from './settings';

// Update checks: on their own a little after start and every few hours (unless turned off in
// Settings → About), or when "Check for updates" is pressed. Installing only ever on request.

const FIRST_CHECK = 20_000;
const EVERY = 6 * 3_600_000;

interface UpdatesState {
  info: UpdateInfo | null;
  checking: boolean;
  error: string;
  progress: UpdateProgress | null;
  // the version whose banner was closed; it comes back for a newer one
  dismissed: string;
  dialogOpen: boolean;
  check(): Promise<void>;
  install(): Promise<void>;
  dismiss(): void;
  setDialogOpen(open: boolean): void;
}

export const useUpdates = create<UpdatesState>((set, get) => ({
  info: null,
  checking: false,
  error: '',
  progress: null,
  dismissed: '',
  dialogOpen: false,
  async check() {
    if (get().checking) return;
    set({ checking: true, error: '' });
    try {
      set({ info: await backend.updates.check() });
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
    } finally {
      set({ checking: false });
    }
  },
  async install() {
    set({ progress: { phase: 'downloading', done: 0, total: get().info?.size ?? 0 }, error: '' });
    try {
      await backend.updates.install();
    } catch (err) {
      set({ progress: null, error: err instanceof Error ? err.message : String(err) });
    }
  },
  dismiss: () => set({ dismissed: get().info?.latest ?? '' }),
  setDialogOpen: (dialogOpen) => set({ dialogOpen }),
}));

export const autoCheck = () => useSettings.getState().settings.updates?.autoCheck !== false;

// starts the background checks; returns a stop function
export function startUpdateChecks(): () => void {
  const off = backend.on('update:progress', (p) => {
    useUpdates.setState({ progress: p.phase === 'failed' ? null : p, error: p.error ?? '' });
  });
  const run = () => {
    if (autoCheck()) void useUpdates.getState().check();
  };
  const first = window.setTimeout(run, FIRST_CHECK);
  const timer = window.setInterval(run, EVERY);
  return () => {
    off();
    window.clearTimeout(first);
    window.clearInterval(timer);
  };
}
