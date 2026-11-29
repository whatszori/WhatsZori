import { useEffect, useMemo, useRef, useState } from 'react';
import { BellRing, EyeOff } from 'lucide-react';
import type { Message } from '../../api';
import {
  NEWS_JID,
  kindOn,
  updateNews,
  useNews,
  useVisibleNews,
  type NewsKind,
} from '../../stores/news';
import { useSettings } from '../../stores/settings';
import { useUI } from '../../stores/ui';
import { Avatar, Button, Dialog, Toggle, VerifiedTick } from '../../ui';
import { Bubble } from '../conversation/Bubble';
import '../conversation/Bubble.css';
import '../conversation/Conversation.css';
import './News.css';

import { t } from '../../i18n';
// The WhatsZori contact: the project's messages, read-only, with what to get under the
// "Notification settings" button.

const noop = () => {};

const KINDS: { kind: NewsKind; label: string; description: string }[] = [
  { kind: 'changelog', label: t('What’s new'), description: t('The changes in each new version.') },
  {
    kind: 'security',
    label: t('Security notices'),
    description: t(
      'When something in WhatsZori (or a client like it) turns out to be unsafe, and what to do. Recommended.',
    ),
  },
  {
    kind: 'tips',
    label: t('Tips and news'),
    description: t('Features you may have missed, plugins, the project.'),
  },
];

export function hideNewsContact() {
  updateNews(() => ({ hidden: true }));
  if (useUI.getState().activeChat === NEWS_JID) useUI.getState().openChat(null);
}

export function NewsSettingsDialog({ onClose }: { onClose: () => void }) {
  useSettings((s) => s.settings.news);
  return (
    <Dialog
      open
      title={t('Notification settings')}
      onClose={onClose}
      width={440}
      footer={
        <>
          <Button
            variant="ghost"
            icon={<EyeOff size={16} />}
            onClick={() => {
              hideNewsContact();
              onClose();
            }}
          >
            {t('Hide this contact')}
          </Button>
          <Button variant="primary" onClick={onClose}>
            {t('Done')}
          </Button>
        </>
      }
    >
      <p className="wz-news__lead">{t('What WhatsZori sends you here:')}</p>
      <div className="wz-news__kinds">
        {KINDS.map((k) => (
          <Toggle
            key={k.kind}
            label={k.label}
            description={k.description}
            checked={kindOn(k.kind)}
            onChange={(on) => updateNews((n) => ({ kinds: { ...(n.kinds ?? {}), [k.kind]: on } }))}
          />
        ))}
      </div>
      <p className="wz-news__note">
        {t(
          'Messages come from whatszori.obzori.dev. A hidden contact can be brought back in Settings → Notifications.',
        )}
      </p>
    </Dialog>
  );
}

export function NewsView() {
  const items = useVisibleNews();
  const loaded = useNews((s) => s.loaded);
  const [settings, setSettings] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  // fetch when opened, and mark everything read
  useEffect(() => {
    if (!loaded) void useNews.getState().load();
  }, [loaded]);
  const newest = items[items.length - 1]?.at ?? 0;
  // the newest at the bottom, in view
  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [newest]);
  useEffect(() => {
    if (newest) updateNews((n) => ({ lastRead: Math.max(n.lastRead ?? 0, newest) }));
  }, [newest]);

  const messages = useMemo(
    (): Message[] =>
      items.map((i) => ({
        pk: 'news-' + i.id,
        id: i.id,
        chatJid: NEWS_JID,
        senderJid: NEWS_JID,
        senderName: 'WhatsZori',
        fromMe: false,
        timestamp: i.at,
        kind: 'text',
        text: [i.title ? `*${i.title}*` : '', i.text, i.link ?? ''].filter(Boolean).join('\n'),
        reactions: [],
      })),
    [items],
  );
  const chat = { jid: NEWS_JID, name: 'WhatsZori' } as const;

  return (
    <section className="wz-conversation wz-news" aria-label="WhatsZori">
      <header className="wz-conv-header">
        <div className="wz-conv-header__main wz-news__header">
          <Avatar name="WhatsZori" jid={NEWS_JID} size={36} />
          <span className="wz-conv-header__text">
            <span className="wz-conv-header__name">
              WhatsZori
              <VerifiedTick
                chat={{
                  ...chat,
                  isGroup: false,
                  pinned: false,
                  archived: false,
                  muted: false,
                  unread: 0,
                  lastMessage: null,
                  lastActivity: 0,
                }}
              />
            </span>
            <span className="wz-conv-header__status">
              {t('News from the app · only WhatsZori writes here')}
            </span>
          </span>
        </div>
      </header>
      <div ref={listRef} className="wz-news__list">
        {loaded && messages.length === 0 && <p className="wz-news__empty">{t('No news yet')}</p>}
        {messages.map((m, i) => (
          <Bubble
            key={m.pk}
            message={m}
            showSender={false}
            groupStart={i === 0 || messages[i - 1].timestamp < m.timestamp - 300_000}
            groupEnd
            highlighted={false}
            onMenu={noop}
            onReact={noop}
            onJump={noop}
            onHistory={noop}
          />
        ))}
      </div>
      <div className="wz-news__bottom">
        <Button variant="primary" icon={<BellRing size={16} />} onClick={() => setSettings(true)}>
          {t('Notification settings')}
        </Button>
      </div>
      {settings && <NewsSettingsDialog onClose={() => setSettings(false)} />}
    </section>
  );
}
