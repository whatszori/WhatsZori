import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeftRight, SendHorizontal } from 'lucide-react';
import { backend, type Chat, type FeedChat, type Message, type MessageKind } from '../../api';
import { useAccounts, accountTitle } from '../../stores/accounts';
import { useChats } from '../../stores/chats';
import { toastError } from '../../stores/toasts';
import { useUI, type ForeignChat } from '../../stores/ui';
import { formatChatTime, formatTime } from '../../lib/format';
import { fold } from '../../lib/search';
import { Avatar, Button, IconButton } from '../../ui';
import './Unified.css';

import { t } from '../../i18n';
// "All numbers": every account's chats in one list, newest first, each with its account's tag.
// The shown account's chats open as usual; another account's open in a light view here (text,
// answer, mark read) without switching, with a button to switch for everything else.

const KIND_LABEL: Partial<Record<MessageKind, string>> = {
  image: '📷 Photo',
  video: '🎥 Video',
  voice: '🎤 Voice message',
  document: '📄 File',
  sticker: t('Sticker'),
  location: '📍 Location',
  contact: '👤 Contact',
  poll: '📊 Poll',
};

function previewOf(c: Chat): string {
  const m = c.lastMessage;
  if (!m) return '';
  if (m.deleted) return t('Deleted message');
  const body = m.text || KIND_LABEL[m.kind] || '';
  return (m.fromMe ? 'You: ' : c.isGroup && m.senderName ? `${m.senderName}: ` : '') + body;
}

// a steady colour per account
const TAGS = [
  '#2b8a3e',
  '#1971c2',
  '#c2255c',
  '#e8590c',
  '#6741d9',
  '#0b7285',
  '#5c940d',
  '#a61e4d',
];
export function tagColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return TAGS[h % TAGS.length];
}

function useFeed(): FeedChat[] {
  const [feed, setFeed] = useState<FeedChat[]>([]);
  useEffect(() => {
    let gone = false;
    const load = () =>
      void backend.accounts
        .feed()
        .then((f) => !gone && setFeed(f))
        .catch(() => {});
    load();
    const off = backend.on('accounts:changed', load);
    return () => {
      gone = true;
      off();
    };
  }, []);
  return feed;
}

interface Row {
  key: string;
  chat: Chat;
  account: string;
  label: string;
  mine: boolean;
}

export function UnifiedList({ query }: { query: string }) {
  const own = useChats((s) => s.chats);
  const feed = useFeed();
  const current = useAccounts((s) => s.list.find((a) => a.active));
  const activeChat = useUI((s) => s.activeChat);
  const foreign = useUI((s) => s.foreign);

  const rows = useMemo(() => {
    const ownLabel = current ? accountTitle(current) : '';
    const out: Row[] = Object.values(own)
      .filter((c) => !c.archived && !c.channel && !c.isCommunity)
      .map((c) => ({
        key: 'me:' + c.jid,
        chat: c,
        account: current?.id ?? 'main',
        label: ownLabel,
        mine: true,
      }));
    for (const f of feed) {
      out.push({
        key: f.accountId + ':' + f.chat.jid,
        chat: f.chat,
        account: f.accountId,
        label: f.accountLabel,
        mine: false,
      });
    }
    const q = fold(query.trim());
    return out
      .filter((r) => !q || fold(r.chat.name).includes(q) || fold(r.label).includes(q))
      .sort(
        (a, b) =>
          Number(b.chat.pinned) - Number(a.chat.pinned) ||
          b.chat.lastActivity - a.chat.lastActivity,
      )
      .slice(0, 500);
  }, [own, feed, current, query]);

  return (
    <ul className="wz-unified" aria-label={t('Chats of every account')}>
      {rows.length === 0 && <li className="wz-unified__empty">{t('No chats')}</li>}
      {rows.map((r) => {
        const selected = r.mine
          ? activeChat === r.chat.jid
          : foreign?.account === r.account && foreign.jid === r.chat.jid;
        return (
          <li key={r.key}>
            <button
              type="button"
              className={`wz-unified__item${selected ? ' wz-unified__item--active' : ''}`}
              onClick={() =>
                r.mine
                  ? useUI.getState().openChat(r.chat.jid)
                  : useUI.getState().openForeign({
                      account: r.account,
                      accountLabel: r.label,
                      jid: r.chat.jid,
                      name: r.chat.name,
                    })
              }
            >
              <Avatar name={r.chat.name} jid={r.mine ? r.chat.jid : undefined} size={42} />
              <span className="wz-unified__body">
                <span className="wz-unified__top">
                  <span className="wz-unified__name">{r.chat.name}</span>
                  <span className="wz-unified__time">
                    {r.chat.lastActivity ? formatChatTime(r.chat.lastActivity) : ''}
                  </span>
                </span>
                <span className="wz-unified__bottom">
                  <span
                    className="wz-unified__tag"
                    style={{ ['--tag' as string]: tagColor(r.account) }}
                  >
                    {r.label || t('Account')}
                  </span>
                  <span className="wz-unified__preview">{previewOf(r.chat)}</span>
                  {r.chat.unread > 0 && !r.chat.muted && (
                    <span className="wz-unified__unread">{r.chat.unread}</span>
                  )}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function bubbleText(m: Message): string {
  if (m.deleted) return t('This message was deleted');
  return m.text || KIND_LABEL[m.kind] || `(${m.kind})`;
}

// another account's chat, without switching to it
export function ForeignChatView({ chat }: { chat: ForeignChat }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let gone = false;
    const load = () =>
      void backend.accounts
        .messages(chat.account, chat.jid, null, 60)
        .then((p) => !gone && setMessages(p.messages))
        .catch((e) => toastError(e));
    load();
    void backend.accounts.markRead(chat.account, chat.jid).catch(() => {});
    const off = backend.on('accounts:changed', load);
    return () => {
      gone = true;
      off();
    };
  }, [chat.account, chat.jid]);

  useLayoutEffect(() => end.current?.scrollIntoView({ block: 'end' }), [messages]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    try {
      const m = await backend.accounts.sendText(chat.account, chat.jid, body);
      setMessages((cur) => [...(cur ?? []), m]);
      setText('');
    } catch (e) {
      toastError(e, t('Not sent'));
    } finally {
      setSending(false);
    }
  };

  const openThere = () => {
    try {
      sessionStorage.setItem('wz-open-after-switch', chat.jid);
    } catch {
      // the chat just won't open by itself
    }
    void useAccounts.getState().switchTo(chat.account);
  };

  return (
    <div className="wz-foreign">
      <header className="wz-foreign__head">
        <Avatar name={chat.name} size={36} />
        <span className="wz-foreign__who">
          <span className="wz-foreign__name">{chat.name}</span>
          <span className="wz-unified__tag" style={{ ['--tag' as string]: tagColor(chat.account) }}>
            {chat.accountLabel || t('Account')}
          </span>
        </span>
        <Button size="sm" variant="ghost" icon={<ArrowLeftRight size={14} />} onClick={openThere}>
          {t('Open in its account')}
        </Button>
      </header>
      <div className="wz-foreign__list">
        {messages?.map((m) => (
          <div key={m.pk} className={`wz-foreign__msg${m.fromMe ? ' wz-foreign__msg--me' : ''}`}>
            {!m.fromMe && chat.jid.endsWith('@g.us') && (
              <span className="wz-foreign__sender">{m.senderName}</span>
            )}
            <span className={m.deleted ? 'wz-foreign__deleted' : undefined}>{bubbleText(m)}</span>
            <span className="wz-foreign__time">{formatTime(m.timestamp)}</span>
          </div>
        ))}
        <div ref={end} />
      </div>
      <form
        className="wz-foreign__composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <textarea
          rows={1}
          value={text}
          placeholder={t('Reply as {0}', { 0: chat.accountLabel || 'this account' })}
          aria-label={t('Message')}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void send();
            }
          }}
        />
        <IconButton
          label={t('Send')}
          type="submit"
          icon={<SendHorizontal size={18} />}
          disabled={!text.trim() || sending}
        />
      </form>
      <p className="wz-foreign__note">
        {t('Photos, reactions and the rest are in the full chat: “Open in its account”.')}
      </p>
    </div>
  );
}
