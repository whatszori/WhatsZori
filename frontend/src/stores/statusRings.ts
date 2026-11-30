import { create } from 'zustand';
import { backend, type JID } from '../api';

// Who has statuses from the last day, for the ring around their avatar: 'new' while some are
// unseen, 'seen' after. Refreshed when statuses come in and after the Status screen closes.

export type Ring = 'new' | 'seen';

interface RingsState {
  rings: Record<JID, Ring>;
  load(): Promise<void>;
}

export const useStatusRings = create<RingsState>((set) => ({
  rings: {},
  async load() {
    try {
      const groups = await backend.status.list(false);
      const rings: Record<JID, Ring> = {};
      for (const g of groups)
        if (!g.mine && g.items.length) rings[g.jid] = g.unseen ? 'new' : 'seen';
      set({ rings });
    } catch {
      // not logged in yet
    }
  },
}));

export function startStatusRings(): () => void {
  let timer: number | undefined;
  const later = () => {
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void useStatusRings.getState().load(), 800);
  };
  const off = backend.on('status:update', later);
  return () => {
    off();
    window.clearTimeout(timer);
  };
}
