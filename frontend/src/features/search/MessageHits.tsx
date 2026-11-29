import { useEffect, useState } from 'react';
import { backend, type SearchHit } from '../../api';
import { formatChatTime } from '../../lib/format';
import { highlight } from '../../lib/highlight';
import { otherLayout } from '../../lib/search';
import { useChats } from '../../stores/chats';
import { useUI } from '../../stores/ui';
import { Avatar, Spinner } from '../../ui';
import './Search.css';

import { t } from '../../i18n';
const MIN_CHARS = 2;

export function Marked({ text, query }: { text: string; query: string }) {
  return (
    <>
      {highlight(text, query).map((p, i) =>
        p.hit ? (
          <mark key={i} className="wz-mark">
            {p.text}
          </mark>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

// The "Messages" part of the sidebar search, under the matching chats.
export function MessageHits({ query }: { query: string }) {
  const q = query.trim();
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [forQuery, setForQuery] = useState('');
  // the query actually used, when the typed one gave nothing and the other layout did
  const [layoutQuery, setLayoutQuery] = useState('');
  const chats = useChats((s) => s.chats);

  useEffect(() => {
    if (q.length < MIN_CHARS) return;
    let alive = true;
    const t = window.setTimeout(() => {
      void (async () => {
        try {
          let h = await backend.messages.search(q);
          let used = '';
          const alt = h.length === 0 ? otherLayout(q) : null;
          if (alt) {
            const again = await backend.messages.search(alt);
            if (again.length > 0) [h, used] = [again, alt];
          }
          if (!alive) return;
          setHits(h);
          setLayoutQuery(used);
          setForQuery(q);
        } catch {
          if (alive) setHits([]);
        }
      })();
    }, 250);
    return () => {
      alive = false;
      window.clearTimeout(t);
    };
  }, [q]);

  if (q.length < MIN_CHARS) return null;
  const loading = forQuery !== q;
  return (
    <section className="wz-hits" aria-label={t('Messages')}>
      <h2 className="wz-hits__title">
        {t('Messages')}
        {loading ? (
          <Spinner size={12} />
        ) : (
          hits && <span className="wz-hits__count">{hits.length}</span>
        )}
      </h2>
      {!loading && layoutQuery && (
        <p className="wz-hits__layout">
          {t('Showing results for')} <strong>{layoutQuery}</strong>
        </p>
      )}
      {!loading && hits?.length === 0 && (
        <p className="wz-empty-text wz-hits__empty">{t('No messages found')}</p>
      )}
      <ul className="wz-hits__list">
        {(hits ?? []).map((h) => {
          const chat = chats[h.chatJid];
          const m = h.message;
          return (
            <li key={m.pk}>
              <button
                type="button"
                className="wz-hit"
                onClick={() => {
                  useUI.getState().openChat(h.chatJid);
                  useUI.getState().jumpTo(h.chatJid, m.pk);
                }}
              >
                <Avatar name={h.chatName} jid={h.chatJid} size={38} group={chat?.isGroup} />
                <span className="wz-hit__text">
                  <span className="wz-hit__top">
                    <span className="wz-hit__chat">{h.chatName}</span>
                    <span className="wz-hit__time">{formatChatTime(m.timestamp)}</span>
                  </span>
                  <span className="wz-hit__body" dir="auto">
                    {(chat?.isGroup || m.fromMe) && (
                      <span className="wz-hit__sender">{m.fromMe ? t('You') : m.senderName}: </span>
                    )}
                    <Marked text={m.text} query={layoutQuery || forQuery} />
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
