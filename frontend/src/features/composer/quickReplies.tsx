import { useCallback, useMemo, useState, type KeyboardEvent } from 'react';
import type { Chat, QuickReply } from '../../api';
import { useSettings } from '../../stores/settings';
import { fold } from '../../lib/search';

import { t } from '../../i18n';
// "/" in the message box: saved replies, like WhatsApp Business. "/price" + Enter puts the saved
// text in place of what was typed; {name} becomes the chat's first name. Nothing is sent by
// itself: the text lands in the box and the user sends it.

const MAX = 8;
const NONE: QuickReply[] = [];

// what {name} turns into: the first word of a person's name, or the group's name
export function fillReply(text: string, chat: Pick<Chat, 'name' | 'isGroup'>): string {
  const name = chat.isGroup ? chat.name : (chat.name.split(/\s+/)[0] ?? '');
  return text
    .replace(/\{name\}/gi, () => (/^[+\d\s()-]+$/.test(name) ? '' : name))
    .replace(/ {2,}/g, ' ');
}

export function matchReplies(list: QuickReply[], query: string): QuickReply[] {
  const q = fold(query);
  if (!q) return list.slice(0, MAX);
  const by = (r: QuickReply) => {
    const s = fold(r.shortcut);
    if (s === q) return 0;
    if (s.startsWith(q)) return 1;
    if (s.includes(q)) return 2;
    if (fold(r.text).includes(q)) return 3;
    return 9;
  };
  return list
    .map((r) => ({ r, score: by(r) }))
    .filter((x) => x.score < 9)
    .sort((a, b) => a.score - b.score)
    .slice(0, MAX)
    .map((x) => x.r);
}

export function useQuickReplies(
  chat: Chat,
  onPick: (text: string, start: number, end: number) => void,
) {
  const replies = useSettings((s) => s.settings.quickReplies ?? NONE);
  const [at, setAt] = useState<{ start: number; end: number; query: string } | null>(null);
  const [active, setActive] = useState(0);

  const update = useCallback(
    (value: string, caret: number | null) => {
      if (caret === null || replies.length === 0) {
        setAt(null);
        return;
      }
      const m = /(^|\s)\/([^\s/]{0,30})$/.exec(value.slice(0, caret));
      if (!m) {
        setAt(null);
        return;
      }
      setAt((cur) => {
        const next = { start: caret - m[2].length - 1, end: caret, query: m[2] };
        if (cur?.query !== next.query) setActive(0);
        return next;
      });
    },
    [replies.length],
  );

  const list = useMemo(() => (at ? matchReplies(replies, at.query) : []), [at, replies]);
  const open = !!at && list.length > 0;

  const pick = (r: QuickReply) => {
    if (!at) return;
    onPick(fillReply(r.text, chat), at.start, at.end);
    setAt(null);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>): boolean => {
    if (!open) return false;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const d = e.key === 'ArrowDown' ? 1 : -1;
      setActive((i) => (i + d + list.length) % list.length);
      return true;
    }
    if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pick(list[Math.min(active, list.length - 1)]);
      return true;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      setAt(null);
      return true;
    }
    return false;
  };

  const view = open ? (
    <div className="wz-mentions wz-quick" role="listbox" aria-label={t('Quick replies')}>
      {list.map((r, i) => (
        <button
          key={r.shortcut + i}
          type="button"
          role="option"
          aria-selected={i === active}
          className="wz-mentions__item"
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setActive(i)}
          onClick={() => pick(r)}
        >
          <span className="wz-quick__key">/{r.shortcut}</span>
          <span className="wz-quick__text">{fillReply(r.text, chat)}</span>
        </button>
      ))}
    </div>
  ) : null;

  return { update, onKeyDown, view, has: replies.length > 0 };
}
