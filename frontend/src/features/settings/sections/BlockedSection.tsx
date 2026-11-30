import { useEffect, useState } from 'react';
import { Ban } from 'lucide-react';
import { backend, type Contact } from '../../../api';
import { t } from '../../../i18n';
import { useBlocked } from '../../../stores/calls';
import { useConnection } from '../../../stores/connection';
import { toastError } from '../../../stores/toasts';
import { Avatar, Button, Spinner } from '../../../ui';
import { ContactPicker } from '../../new-chat/ContactPicker';
import { Group } from './common';

// Settings → Privacy → Blocked contacts: the account's block list (the phone's too), unblock,
// block someone new.
export function BlockedSection() {
  const [list, setList] = useState<Contact[] | null>(null);
  const [picking, setPicking] = useState(false);
  const jids = useBlocked((s) => s.jids);
  const online = useConnection((s) => s.conn === 'connected');

  useEffect(() => {
    if (!online) return;
    let alive = true;
    backend.chats
      .blocked()
      .then((l) => alive && setList(l.sort((a, b) => a.name.localeCompare(b.name))))
      .catch((err) => {
        if (alive) setList([]);
        toastError(err);
      });
    return () => {
      alive = false;
    };
  }, [online, jids]);

  const set = (jid: string, block: boolean) =>
    backend.chats.setBlocked(jid, block).then(() => useBlocked.getState().load());

  return (
    <Group title={t('Blocked contacts')}>
      <p className="wz-settings-hint">
        {t(
          'Blocked contacts can’t call you or send you messages. The list belongs to your WhatsApp account, so it’s the same on your phone.',
        )}
      </p>
      {!online ? (
        <p className="wz-settings-hint">{t('Connect to WhatsApp to see the list.')}</p>
      ) : list === null ? (
        <Spinner size={16} />
      ) : (
        <>
          {list.length === 0 ? (
            <p className="wz-settings-hint">{t('Nobody is blocked.')}</p>
          ) : (
            <ul className="wz-blocked">
              {list.map((c) => (
                <li key={c.jid}>
                  <Avatar name={c.name} jid={c.jid} size={32} />
                  <span className="wz-blocked__who">
                    <span>{c.name}</span>
                    {c.phone && c.phone !== c.name && <small>{c.phone}</small>}
                  </span>
                  <Button
                    size="sm"
                    onClick={() => void set(c.jid, false).catch((err) => toastError(err))}
                  >
                    {t('Unblock')}
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <div>
            <Button size="sm" onClick={() => setPicking(true)}>
              <Ban size={14} /> {t('Block someone…')}
            </Button>
          </div>
        </>
      )}
      {picking && (
        <ContactPicker
          title={t('Block someone')}
          action={t('Block')}
          exclude={new Set(list?.map((c) => c.jid))}
          onClose={() => setPicking(false)}
          onDone={async ([c]) => {
            await set(c.jid, true);
          }}
        />
      )}
    </Group>
  );
}
