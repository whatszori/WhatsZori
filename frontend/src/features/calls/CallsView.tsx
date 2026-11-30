import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOff,
  Trash2,
  Users,
  Video,
} from 'lucide-react';
import { backend, type Call } from '../../api';
import { t } from '../../i18n';
import { formatDateTime, formatDuration } from '../../lib/format';
import { useCalls } from '../../stores/calls';
import { useChats } from '../../stores/chats';
import { toastError } from '../../stores/toasts';
import { useUI } from '../../stores/ui';
import { Avatar, Button, IconButton, Spinner, useLayer } from '../../ui';
import './Calls.css';

// The call log. WhatsZori can't take calls (WhatsApp doesn't give them to linked computers), so
// this is what rang here: missed, declined, or answered on the phone.

export function callLabel(c: Call): string {
  const kind = c.video ? t('Video call') : t('Voice call');
  switch (c.state) {
    case 'ringing':
      return c.video ? t('Incoming video call') : t('Incoming voice call');
    case 'missed':
      return c.video ? t('Missed video call') : t('Missed voice call');
    case 'declined':
      return t('{0}, declined', { 0: kind });
    case 'answered':
    case 'ended':
      return t('{0}, answered on the phone', { 0: kind });
  }
}

function CallIcon({ c }: { c: Call }) {
  const size = 15;
  if (c.state === 'missed') return <PhoneMissed size={size} />;
  if (c.state === 'declined') return <PhoneOff size={size} />;
  if (c.video) return <Video size={size} />;
  return <PhoneIncoming size={size} />;
}

export function CallsView() {
  const [calls, setCalls] = useState<Call[] | null>(null);
  const version = useCalls((s) => s.version);
  const close = () => useUI.getState().closeCalls();
  useLayer(true, close);

  useEffect(() => {
    let alive = true;
    backend.calls
      .list()
      .then((list) => {
        if (!alive) return;
        setCalls(list);
        // looking at the log is "seen"
        void backend.calls
          .seen()
          .then(() => useCalls.getState().refreshMissed())
          .catch(() => {});
      })
      .catch((err) => {
        toastError(err);
        if (alive) setCalls([]);
      });
    return () => {
      alive = false;
    };
  }, [version]);

  const open = (c: Call) => {
    void useChats
      .getState()
      .openWith(c.chatJid)
      .then(() => useUI.getState().closeCalls());
  };

  return (
    <div className="wz-calls">
      <header className="wz-calls__header">
        <IconButton
          label={t('Back to chats')}
          hint="Esc"
          icon={<ArrowLeft size={18} />}
          onClick={close}
        />
        <h1 className="wz-calls__title">{t('Calls')}</h1>
        {!!calls?.length && (
          <IconButton
            label={t('Clear the call log')}
            icon={<Trash2 size={17} />}
            onClick={() =>
              void backend.calls
                .clear()
                .then(() => setCalls([]))
                .catch((err) => toastError(err))
            }
          />
        )}
      </header>
      <div className="wz-calls__body">
        <p className="wz-calls__note">
          <Phone size={15} aria-hidden="true" />
          {t(
            'WhatsApp doesn’t pass calls to linked computers, so WhatsZori can’t answer them. It shows who’s calling, lets you decline, and keeps this log; answer on your phone.',
          )}
        </p>
        {calls === null ? (
          <div className="wz-calls__loading">
            <Spinner size={18} />
          </div>
        ) : calls.length === 0 ? (
          <p className="wz-calls__empty">{t('No calls yet.')}</p>
        ) : (
          <ul className="wz-calls__list">
            {calls.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  className={`wz-call wz-call--${c.state}${c.state === 'missed' && !c.seen ? ' wz-call--new' : ''}`}
                  onClick={() => open(c)}
                  title={t('Open the chat')}
                >
                  <Avatar name={c.chatName} jid={c.chatJid} size={40} group={c.group} />
                  <span className="wz-call__text">
                    <span className="wz-call__name">
                      {c.chatName}
                      {c.group && <Users size={13} aria-label={t('Group call')} />}
                    </span>
                    <span className="wz-call__what">
                      <CallIcon c={c} />
                      {c.group && c.fromName ? `${c.fromName} · ` : ''}
                      {callLabel(c)}
                      {c.state === 'ended' && c.endedAt && c.endedAt > c.at
                        ? ` · ${formatDuration(Math.round((c.endedAt - c.at) / 1000))}`
                        : ''}
                    </span>
                  </span>
                  <time className="wz-call__when">{formatDateTime(c.at)}</time>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

// A call ringing right now: a strip at the top of the window, with "Decline". Answering happens
// on the phone.
export function RingingStrip() {
  const ringing = useCalls((s) => s.ringing);
  if (ringing.length === 0) return null;
  return (
    <div className="wz-ringing" role="alert">
      {ringing.map((c) => (
        <div key={c.id} className="wz-ringing__call">
          <span className="wz-ringing__pulse" aria-hidden="true">
            <Avatar name={c.chatName} jid={c.chatJid} size={32} group={c.group} />
          </span>
          <span className="wz-ringing__text">
            <b>{c.chatName}</b>
            <span>
              {c.group && c.fromName ? `${c.fromName} · ` : ''}
              {callLabel(c)} · {t('answer on your phone')}
            </span>
          </span>
          <Button
            size="sm"
            onClick={() => void useChats.getState().openWith(c.chatJid)}
            className="wz-ringing__open"
          >
            {t('Open chat')}
          </Button>
          <Button size="sm" variant="danger" onClick={() => void useCalls.getState().decline(c.id)}>
            <PhoneOff size={14} /> {t('Decline')}
          </Button>
        </div>
      ))}
    </div>
  );
}
