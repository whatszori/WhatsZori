import { create } from 'zustand';
import { backend, type Chat, type NewsItem } from '../api';
import { plainText } from '../lib/markdown';
import { useSettings } from './settings';
import { useToasts } from './toasts';

// The WhatsZori contact: messages from the project (changelogs, security notices, tips) read from
// its signed feed. It lives only in the app: nothing is ever sent to it, it isn't a WhatsApp chat.

export const NEWS_JID = 'whatszori@news';
export type NewsKind = 'changelog' | 'security' | 'tips';

// always there, so the contact isn't empty before the first fetch
const WELCOME: NewsItem = {
  id: 'welcome',
  at: Date.UTC(2026, 10, 29, 9, 0),
  kind: 'tips',
  title: 'Hi, this is WhatsZori',
  text: 'News about the app comes here: what’s new in each version, and anything you should know about security.\nYou can’t reply here. Pick what you get with *Notification settings* below, or hide this contact from its menu.',
};

const EVERY = 6 * 3_600_000;

interface NewsState {
  items: NewsItem[];
  loaded: boolean;
  load(): Promise<void>;
}

export const useNews = create<NewsState>((set) => ({
  items: [WELCOME],
  loaded: false,
  async load() {
    try {
      const fresh = await backend.news.fetch();
      const before = useNews.getState().items;
      set({ items: [WELCOME, ...fresh.filter((i) => i.id !== WELCOME.id)], loaded: true });
      // a new security notice gets a toast too, once
      const seen = new Set(before.map((i) => i.id));
      const lastRead = newsSettings().lastRead ?? 0;
      for (const i of fresh)
        if (i.kind === 'security' && !seen.has(i.id) && i.at > lastRead && kindOn('security'))
          useToasts
            .getState()
            .push({ kind: 'info', text: `WhatsZori: ${i.title || 'security notice'}` });
    } catch {
      // offline or no feed yet: what we have stays
      set({ loaded: true });
    }
  },
}));

export function newsSettings() {
  return useSettings.getState().settings.news ?? {};
}

export function kindOn(kind: string): boolean {
  const k = (newsSettings().kinds ?? {}) as Record<string, boolean | undefined>;
  return k[kind] !== false;
}

export function updateNews(patch: (n: NonNullable<ReturnType<typeof newsSettings>>) => object) {
  useSettings
    .getState()
    .update((s) => ({ ...s, news: { ...(s.news ?? {}), ...patch(s.news ?? {}) } }));
}

// the items the user wants, oldest first
export function useVisibleNews(): NewsItem[] {
  const items = useNews((s) => s.items);
  const kinds = useSettings((s) => s.settings.news?.kinds);
  return items.filter(
    (i) =>
      i.id === WELCOME.id ||
      (kinds as Record<string, boolean | undefined> | undefined)?.[i.kind] !== false,
  );
}

// the contact as a chat row; null when hidden
export function useNewsChat(): Chat | null {
  const items = useVisibleNews();
  const hidden = useSettings((s) => !!s.settings.news?.hidden);
  const lastRead = useSettings((s) => s.settings.news?.lastRead ?? 0);
  if (hidden) return null;
  const last = items[items.length - 1];
  return {
    jid: NEWS_JID,
    name: 'WhatsZori',
    isGroup: false,
    pinned: false,
    archived: false,
    muted: false,
    unread: items.filter((i) => i.at > lastRead && i.id !== WELCOME.id).length,
    lastMessage: last
      ? {
          pk: last.id,
          fromMe: false,
          senderName: '',
          kind: 'text',
          text: plainText(last.title ? `${last.title}: ${last.text}` : last.text).split('\n')[0],
          deleted: false,
        }
      : null,
    lastActivity: last?.at ?? 0,
  };
}

export function startNews(): () => void {
  const run = () => {
    if (!newsSettings().hidden) void useNews.getState().load();
  };
  const first = window.setTimeout(run, 5_000);
  const timer = window.setInterval(run, EVERY);
  return () => {
    window.clearTimeout(first);
    window.clearInterval(timer);
  };
}
