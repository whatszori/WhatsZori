import { memo, useEffect, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { BellOff, Pin, Trash2 } from 'lucide-react';
import type { Chat, JID } from '../../api';
import { formatChatTime } from '../../lib/format';
import { plainText } from '../../lib/markdown';
import { Avatar, Badge, type PopoverAnchor, VerifiedTick } from '../../ui';
import { StatusTicks } from '../conversation/StatusTicks';
import { toPluginChat } from '../conversation/plugin-adapters';
import { PluginSlot } from '../../plugin-core/slots';
import { useUI } from '../../stores/ui';
import { useStatusRings } from '../../stores/statusRings';

import { t } from '../../i18n';
interface ChatItemProps {
  chat: Chat;
  index: number;
  avatarSize: number;
  active: boolean;
  typing: Record<JID, string> | undefined;
  onOpen: (jid: JID) => void;
  onMenu: (jid: JID, anchor: PopoverAnchor) => void;
}

function typingText(chat: Chat, typing: Record<JID, string> | undefined): string | null {
  const names = typing ? Object.values(typing) : [];
  if (names.length === 0) return null;
  if (!chat.isGroup) return t('typing…');
  const first = names[0].split(' ')[0];
  return names.length === 1
    ? t('{0} is typing…', { 0: first })
    : t('{0} and {1} more are typing…', { 0: first, 1: names.length - 1 });
}

export const ChatItem = memo(function ChatItem({
  chat,
  index,
  avatarSize,
  active,
  typing,
  onOpen,
  onMenu,
}: ChatItemProps) {
  const compact = useUI((s) => s.sidebarCompact);
  const ring = useStatusRings((s) => s.rings[chat.jid]);
  // the collapsed list: a card with the name and last message on hover or focus
  const [peek, setPeek] = useState<DOMRect | null>(null);
  const peekTimer = useRef<number | undefined>(undefined);
  const showPeek = (el: HTMLElement, delay: number) => {
    if (!compact) return;
    window.clearTimeout(peekTimer.current);
    peekTimer.current = window.setTimeout(() => setPeek(el.getBoundingClientRect()), delay);
  };
  const hidePeek = () => {
    window.clearTimeout(peekTimer.current);
    setPeek(null);
  };
  useEffect(() => () => window.clearTimeout(peekTimer.current), []);
  const last = chat.lastMessage;
  const typingLine = typingText(chat, typing);

  const openMenu = (e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    // keyboard context-menu key reports 0,0
    const anchor =
      e.clientX === 0 && e.clientY === 0
        ? e.currentTarget.getBoundingClientRect()
        : { x: e.clientX, y: e.clientY };
    onMenu(chat.jid, anchor);
  };

  const prefix =
    last &&
    (last.fromMe
      ? chat.isGroup
        ? 'You'
        : null
      : chat.isGroup
        ? last.senderName.split(' ')[0]
        : null);

  return (
    <button
      type="button"
      data-row={index}
      className={[
        'wz-chat-item',
        active && 'wz-chat-item--active',
        chat.unread > 0 && 'wz-chat-item--unread',
        chat.muted && 'wz-chat-item--muted',
      ]
        .filter(Boolean)
        .join(' ')}
      aria-current={active ? 'true' : undefined}
      onClick={() => onOpen(chat.jid)}
      onContextMenu={openMenu}
      onMouseEnter={(e) => showPeek(e.currentTarget, 280)}
      onMouseLeave={hidePeek}
      onFocus={(e) => showPeek(e.currentTarget, 0)}
      onBlur={hidePeek}
      aria-label={compact ? chat.name : undefined}
    >
      <Avatar
        name={chat.name}
        jid={chat.jid}
        size={avatarSize}
        group={chat.isGroup}
        online={chat.online}
        ring={ring}
      />
      {compact && chat.unread > 0 && (
        <span className={`wz-chat-item__corner${chat.muted ? ' wz-chat-item__corner--muted' : ''}`}>
          {chat.unread > 99 ? '99+' : chat.unread}
        </span>
      )}
      <span className="wz-chat-item__body">
        <span className="wz-chat-item__top">
          <span className="wz-chat-item__name">{chat.name}</span>
          <VerifiedTick chat={chat} size={14} />
          <PluginSlot name="chatList.item.badge" props={{ chat: toPluginChat(chat) }} />
          {chat.muted && (
            <BellOff
              className="wz-chat-item__muted"
              size={13}
              strokeWidth={1.75}
              aria-label={t('Muted')}
            />
          )}
          {last && <span className="wz-chat-item__time">{formatChatTime(chat.lastActivity)}</span>}
        </span>
        <span className="wz-chat-item__bottom">
          {typingLine ? (
            <span className="wz-chat-item__preview wz-chat-item__preview--typing">
              {typingLine}
            </span>
          ) : (
            <span className="wz-chat-item__preview">
              {last?.fromMe && last.status && <StatusTicks status={last.status} />}
              {last?.deleted && (
                <Trash2
                  className="wz-chat-item__deleted"
                  size={13}
                  strokeWidth={1.75}
                  aria-label={t('Deleted')}
                />
              )}
              {prefix && <span className="wz-chat-item__sender">{prefix}: </span>}
              {last?.text ? plainText(last.text) : ''}
            </span>
          )}
          {chat.unread > 0 ? (
            <Badge count={chat.unread} muted={chat.muted} />
          ) : (
            chat.pinned && (
              <Pin
                className="wz-chat-item__pin"
                size={13}
                strokeWidth={1.75}
                aria-label={t('Pinned')}
              />
            )
          )}
        </span>
      </span>
      {peek &&
        compact &&
        createPortal(
          <div
            className="wz-chat-peek"
            role="tooltip"
            style={{ top: peek.top + peek.height / 2, left: peek.right + 6 }}
          >
            <span className="wz-chat-peek__top">
              <span className="wz-chat-peek__name">{chat.name}</span>
              <VerifiedTick chat={chat} size={13} />
              {chat.muted && <BellOff size={12} aria-label={t('Muted')} />}
              {last && (
                <span className="wz-chat-peek__time">{formatChatTime(chat.lastActivity)}</span>
              )}
            </span>
            <span className="wz-chat-peek__bottom">
              <span
                className={`wz-chat-peek__text${typingLine ? ' wz-chat-peek__text--typing' : ''}`}
              >
                {typingLine ??
                  (last
                    ? `${prefix ? prefix + ': ' : ''}${last.text ? plainText(last.text) : ''}`
                    : '')}
              </span>
              {chat.unread > 0 && <Badge count={chat.unread} muted={chat.muted} />}
            </span>
          </div>,
          document.body,
        )}
    </button>
  );
});
