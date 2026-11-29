import { useEffect, useState } from 'react';
import { Lock as LockIcon, ShieldCheck } from 'lucide-react';
import { backend, type LockState } from '../../api';
import { toastError, toastInfo } from '../../stores/toasts';
import { Button, Dialog, Segmented, Toggle } from '../../ui';
import { Group, Row } from '../settings/sections/common';

import { t } from '../../i18n';
// Settings → Privacy → App lock: the password, the auto-lock and database encryption.

type Ask = 'enable' | 'disable' | 'change' | 'encrypt' | 'decrypt' | null;

const AUTO = [
  { value: '0', label: t('Never') },
  { value: '1', label: t('1 min') },
  { value: '5', label: t('5 min') },
  { value: '15', label: t('15 min') },
  { value: '60', label: t('1 hour') },
];

export function LockSettings() {
  const [state, setState] = useState<LockState | null>(null);
  const [ask, setAsk] = useState<Ask>(null);
  const reload = () =>
    void backend.lock
      .state()
      .then(setState)
      .catch(() => {});
  useEffect(reload, []);
  if (!state) return null;

  return (
    <Group title={t('App lock')}>
      <Toggle
        label={t('Lock WhatsZori with a password')}
        description={t(
          'Asked for when WhatsZori starts and after it locks. Messages still arrive while it’s locked; notifications then say only “New message”.',
        )}
        checked={state.enabled}
        onChange={(on) => setAsk(on ? 'enable' : 'disable')}
      />
      {state.enabled && (
        <>
          <Row
            label={t('Lock after')}
            description={t(
              'Counted from the last time you used the window, even while it’s in the tray.',
            )}
          >
            <Segmented
              label={t('Lock after')}
              size="sm"
              value={String(
                AUTO.some((a) => a.value === String(state.autoLock)) ? state.autoLock : 0,
              )}
              options={AUTO}
              onChange={(v) =>
                void backend.lock
                  .setAutoLock(Number(v))
                  .then(reload)
                  .catch((e) => toastError(e))
              }
            />
          </Row>
          <Row label={t('Lock now')} description={t('Or press Ctrl+L anywhere.')}>
            <div className="wz-lock-set__buttons">
              <Button
                size="sm"
                icon={<LockIcon size={14} />}
                onClick={() => void backend.lock.lock()}
              >
                {t('Lock')}
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setAsk('change')}>
                {t('Change password')}
              </Button>
            </div>
          </Row>
        </>
      )}
      <Toggle
        label={t('Encrypt the chats on this computer')}
        description={
          state.enabled
            ? t(
                'The databases of every account (messages, contacts and the link to your phone) are encrypted with a key only your password opens. Without the password nobody can read them, you included: there’s no way to recover a forgotten one. Photos and files stay as they are. With this on, WhatsZori receives messages only after you unlock it.',
              )
            : t('Needs the app lock: the password is the key.')
        }
        checked={state.encrypted}
        disabled={!state.enabled}
        onChange={(on) => setAsk(on ? 'encrypt' : 'decrypt')}
      />
      {ask && (
        <PasswordDialog
          ask={ask}
          onClose={() => setAsk(null)}
          onDone={(reloadPage) => {
            setAsk(null);
            if (reloadPage) window.location.reload();
            else reload();
          }}
        />
      )}
    </Group>
  );
}

const TEXT: Record<Exclude<Ask, null>, { title: string; lead: string; ok: string }> = {
  enable: {
    title: t('Set a password'),
    lead: t(
      'At least 4 characters. Write it down somewhere safe if you plan to encrypt your chats.',
    ),
    ok: t('Turn on'),
  },
  disable: {
    title: t('Turn off the app lock'),
    lead: t('Enter your password.'),
    ok: t('Turn off'),
  },
  change: { title: t('Change password'), lead: t('Your chats stay as they are.'), ok: t('Change') },
  encrypt: {
    title: t('Encrypt your chats'),
    lead: t(
      'Every account disconnects for a moment while its databases are rewritten. With many messages this takes a minute. Forget the password and the chats can’t be opened again.',
    ),
    ok: t('Encrypt'),
  },
  decrypt: {
    title: t('Stop encrypting'),
    lead: t('The databases become ordinary files again. Every account disconnects for a moment.'),
    ok: t('Decrypt'),
  },
};

function PasswordDialog({
  ask,
  onClose,
  onDone,
}: {
  ask: Exclude<Ask, null>;
  onClose: () => void;
  onDone: (reloadPage: boolean) => void;
}) {
  const [old, setOld] = useState('');
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const copy = TEXT[ask];
  // which fields: the current password, a new one (twice)
  const needOld = ask !== 'enable';
  const needNew = ask === 'enable' || ask === 'change';
  const ok = (!needOld || old) && (!needNew || (pw.length >= 4 && pw === again));

  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError('');
    try {
      switch (ask) {
        case 'enable':
          await backend.lock.setPassword('', pw);
          toastInfo(t('App lock is on'));
          break;
        case 'change':
          await backend.lock.setPassword(old, pw);
          toastInfo(t('Password changed'));
          break;
        case 'disable':
          await backend.lock.disable(old);
          break;
        case 'encrypt':
        case 'decrypt':
          await backend.lock.setEncrypted(ask === 'encrypt', old);
          onDone(true);
          return;
      }
      onDone(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/wrong password/i.test(msg) ? t('Wrong password') : msg);
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={copy.title}
      onClose={busy ? () => {} : onClose}
      width={420}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            variant={ask === 'disable' || ask === 'decrypt' ? 'danger' : 'primary'}
            disabled={!ok || busy}
            onClick={() => void submit()}
          >
            {busy ? t('Working…') : copy.ok}
          </Button>
        </>
      }
    >
      <form
        className="wz-lock-set__form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <p className="wz-lock__hint">
          {ask === 'encrypt' && <ShieldCheck size={14} />} {copy.lead}
        </p>
        {needOld && (
          <input
            className="wz-lock__input"
            type="password"
            autoFocus
            placeholder={ask === 'change' ? t('Current password') : t('Password')}
            aria-label={ask === 'change' ? t('Current password') : t('Password')}
            value={old}
            onChange={(e) => setOld(e.target.value)}
          />
        )}
        {needNew && (
          <>
            <input
              className="wz-lock__input"
              type="password"
              autoFocus={!needOld}
              autoComplete="new-password"
              placeholder={t('New password')}
              aria-label={t('New password')}
              value={pw}
              onChange={(e) => setPw(e.target.value)}
            />
            <input
              className="wz-lock__input"
              type="password"
              autoComplete="new-password"
              placeholder={t('Repeat it')}
              aria-label={t('Repeat the new password')}
              value={again}
              onChange={(e) => setAgain(e.target.value)}
            />
            {again && pw !== again && (
              <p className="wz-lock__error">{t('The passwords don’t match')}</p>
            )}
          </>
        )}
        <p className="wz-lock__error" role="alert">
          {error}
        </p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
