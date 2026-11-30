import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Search, UserPlus } from 'lucide-react';
import { backend, type Contact, type JID } from '../../api';
import { t } from '../../i18n';
import { phoneDigits } from '../../lib/phone';
import { Avatar, Button, Dialog, Input, Spinner } from '../../ui';
import './NewChat.css';

// Picks one or several people from the contacts, or by phone number: "Add members", "Block
// someone". Who's already there (members, blocked) is left out.

function matches(c: Contact, q: string, digits: string): boolean {
  if (!q) return true;
  if (c.name.toLowerCase().includes(q)) return true;
  return digits.length >= 3 && c.phone.replace(/\D/g, '').includes(digits);
}

export function ContactPicker({
  title,
  action,
  multiple,
  exclude,
  onClose,
  onDone,
}: {
  title: string;
  // the confirm button's label ("Add", "Block")
  action: string;
  multiple?: boolean;
  exclude?: Set<JID>;
  onClose: () => void;
  // false keeps the dialog open (the caller shows something else instead)
  onDone: (picked: Contact[]) => Promise<void | false>;
}) {
  const [query, setQuery] = useState('');
  const [contacts, setContacts] = useState<Contact[] | null>(null);
  const [picked, setPicked] = useState<Contact[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const focus = window.setTimeout(() => input.current?.focus(), 0);
    backend.contacts
      .list()
      .then((c) => setContacts(c.sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setContacts([]));
    return () => window.clearTimeout(focus);
  }, []);

  const q = query.trim().toLowerCase();
  const typed = query.replace(/\D/g, '');
  const number = phoneDigits(query);
  const list = useMemo(
    () => (contacts ?? []).filter((c) => !exclude?.has(c.jid) && matches(c, q, typed)),
    [contacts, q, typed, exclude],
  );
  const known = number && list.some((c) => c.phone.replace(/\D/g, '') === number);
  const isPicked = (jid: JID) => picked.some((p) => p.jid === jid);

  const finish = async (people: Contact[]) => {
    if (people.length === 0) return;
    setBusy(true);
    setError('');
    try {
      if ((await onDone(people)) !== false) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  const toggle = (c: Contact) => {
    if (!multiple) {
      void finish([c]);
      return;
    }
    setPicked((cur) => (isPicked(c.jid) ? cur.filter((p) => p.jid !== c.jid) : [...cur, c]));
  };

  const byNumber = async () => {
    setBusy(true);
    setError('');
    try {
      const c = await backend.contacts.lookup(query);
      setBusy(false);
      setQuery('');
      if (exclude?.has(c.jid)) return;
      toggle(c);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={title}
      onClose={onClose}
      width={420}
      footer={
        multiple ? (
          <>
            <Button onClick={onClose}>{t('Cancel')}</Button>
            <Button
              variant="primary"
              disabled={busy || picked.length === 0}
              onClick={() => void finish(picked)}
            >
              {busy ? (
                <Spinner size={14} />
              ) : (
                `${action}${picked.length ? ` (${picked.length})` : ''}`
              )}
            </Button>
          </>
        ) : undefined
      }
    >
      <div className="wz-newchat">
        <Input
          ref={input}
          type="search"
          icon={<Search size={15} />}
          placeholder={t('Name or phone number')}
          aria-label={t('Name or phone number')}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && number && !known) void byNumber();
          }}
        />
        {error && (
          <p className="wz-newchat__error" role="alert">
            {error}
          </p>
        )}
        <ul className="wz-newchat__list" aria-label={t('Contacts')}>
          {number && !known && (
            <li>
              <button
                type="button"
                className="wz-newchat__row"
                disabled={busy}
                onClick={() => void byNumber()}
              >
                <span className="wz-newchat__icon">
                  {busy ? <Spinner size={16} /> : <UserPlus size={18} />}
                </span>
                <span className="wz-newchat__text">
                  <span className="wz-newchat__name">+{number}</span>
                  <span className="wz-newchat__sub">{t('Check this number on WhatsApp')}</span>
                </span>
              </button>
            </li>
          )}
          {contacts === null && (
            <li className="wz-newchat__note">
              <Spinner size={16} />
            </li>
          )}
          {list.map((c) => (
            <li key={c.jid}>
              <button
                type="button"
                className={`wz-newchat__row${isPicked(c.jid) ? ' wz-newchat__row--picked' : ''}`}
                aria-pressed={multiple ? isPicked(c.jid) : undefined}
                onClick={() => toggle(c)}
              >
                <Avatar name={c.name} jid={c.jid} size={40} />
                <span className="wz-newchat__text">
                  <span className="wz-newchat__name">{c.name}</span>
                  <span className="wz-newchat__sub">{c.phone}</span>
                </span>
                {multiple && (
                  <span className="wz-newchat__check" aria-hidden="true">
                    {isPicked(c.jid) && <Check size={14} />}
                  </span>
                )}
              </button>
            </li>
          ))}
          {contacts !== null && list.length === 0 && !number && (
            <li className="wz-newchat__note">
              {t('No contacts found. Type a number with its country code.')}
            </li>
          )}
        </ul>
      </div>
    </Dialog>
  );
}
