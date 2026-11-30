import { create } from 'zustand';
import { backend, type Call, type JID } from '../api';
import { toastError } from './toasts';
import { t } from '../i18n';

// Calls: the ones ringing right now (a strip at the top of the window with "Decline"), and how
// many missed calls nobody looked at (the badge on Calls). The log itself is loaded by its view.

// a call ringing longer than this without an end is treated as over (the end got lost)
const RING_MAX = 90_000;

interface CallsState {
  ringing: Call[];
  missed: number;
  // bumps on every change, so the open call log reloads
  version: number;
  refreshMissed(): Promise<void>;
  decline(id: string): Promise<void>;
}

export const useCalls = create<CallsState>((set, get) => ({
  ringing: [],
  missed: 0,
  version: 0,
  async refreshMissed() {
    try {
      set({ missed: await backend.calls.missed() });
    } catch {
      // not logged in yet, or the browser preview: no badge
    }
  },
  async decline(id) {
    try {
      await backend.calls.decline(id);
    } catch (err) {
      toastError(err, t('Couldn’t decline the call'));
    }
    set({ ringing: get().ringing.filter((c) => c.id !== id) });
  },
}));

function update(call: Call) {
  const s = useCalls.getState();
  const others = s.ringing.filter((c) => c.id !== call.id);
  const fresh = call.state === 'ringing' && Date.now() - call.at < RING_MAX;
  useCalls.setState({ ringing: fresh ? [...others, call] : others, version: s.version + 1 });
  if (call.state !== 'ringing') void s.refreshMissed();
}

export function startCalls(): () => void {
  void useCalls.getState().refreshMissed();
  const off = backend.on('call:update', (e) => update(e.call));
  // drop calls whose end never came
  const timer = window.setInterval(() => {
    const ringing = useCalls.getState().ringing;
    const left = ringing.filter((c) => Date.now() - c.at < RING_MAX);
    if (left.length !== ringing.length) useCalls.setState({ ringing: left });
  }, 10_000);
  return () => {
    off();
    window.clearInterval(timer);
  };
}

// who we blocked, for the composer ("You blocked …") and Settings → Privacy
interface BlockedState {
  jids: Set<JID>;
  loaded: boolean;
  load(): Promise<void>;
}

export const useBlocked = create<BlockedState>((set) => ({
  jids: new Set(),
  loaded: false,
  async load() {
    try {
      const list = await backend.chats.blocked();
      set({ jids: new Set(list.map((c) => c.jid)), loaded: true });
    } catch {
      // offline: keep what we knew
    }
  },
}));

export function startBlocked(): () => void {
  return backend.on('blocklist:changed', () => void useBlocked.getState().load());
}
