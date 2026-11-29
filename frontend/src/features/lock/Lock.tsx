import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Lock as LockIcon } from 'lucide-react';
import { backend, type LockState } from '../../api';
import { useSettings } from '../../stores/settings';
import { useAppearance } from '../../app/useAppearance';
import { Button, Logo, Spinner } from '../../ui';
import './Lock.css';

import { t } from '../../i18n';
// The app lock. Go decides whether WhatsZori is locked and refuses everything else meanwhile; the
// page only asks and shows the password field. Locking and unlocking reload the page, so every
// store starts clean on the other side.

export function LockGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<LockState | null>(null);

  useEffect(() => {
    let gone = false;
    backend.lock
      .state()
      .then((s) => !gone && setState(s))
      // an old backend without the lock: nothing to guard
      .catch(
        () =>
          !gone &&
          setState({ enabled: false, locked: false, encrypted: false, autoLock: 0, opened: true }),
      );
    const off = backend.on('lock:changed', () => window.location.reload());
    return () => {
      gone = true;
      off();
    };
  }, []);

  if (!state) return <div className="wz-lock wz-lock--blank" />;
  if (state.locked || !state.opened) return <LockScreen encrypted={state.encrypted} />;
  return (
    <>
      {state.enabled && <ActivityPings autoLock={state.autoLock} />}
      {children}
    </>
  );
}

// tells Go someone is here, at most every 30 s, so the auto-lock waits; Ctrl+L locks right away
function ActivityPings({ autoLock }: { autoLock: number }) {
  useEffect(() => {
    let last = 0;
    const ping = () => {
      const now = Date.now();
      if (now - last < 30_000) return;
      last = now;
      void backend.lock.touch().catch(() => {});
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        void backend.lock.lock();
        return;
      }
      ping();
    };
    const evs = ['pointerdown', 'pointermove', 'wheel'] as const;
    if (autoLock > 0) evs.forEach((ev) => window.addEventListener(ev, ping, { passive: true }));
    window.addEventListener('keydown', onKey);
    return () => {
      evs.forEach((ev) => window.removeEventListener(ev, ping));
      window.removeEventListener('keydown', onKey);
    };
  }, [autoLock]);
  return null;
}

function LockScreen({ encrypted }: { encrypted: boolean }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // the look ("app" is the one settings key Go hands out while locked)
  useEffect(() => {
    void useSettings.getState().load();
  }, []);
  useAppearance();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!password || busy) return;
    setBusy(true);
    setError('');
    try {
      await backend.lock.unlock(password);
      window.location.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(/wrong password/i.test(msg) ? t('Wrong password') : msg);
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <div className="wz-lock">
      <form className="wz-lock__card" onSubmit={(e) => void submit(e)}>
        <Logo variant="mark" height={48} />
        <h1 className="wz-lock__title">
          <LockIcon size={16} /> {t('WhatsZori is locked')}
        </h1>
        <p className="wz-lock__hint">
          {encrypted
            ? t(
                'Your chats are encrypted. Enter the password to open them; messages arrive once it’s unlocked.',
              )
            : t('Enter your password to continue.')}
        </p>
        <input
          className="wz-lock__input"
          type="password"
          autoFocus
          autoComplete="current-password"
          aria-label={t('Password')}
          placeholder={t('Password')}
          value={password}
          aria-invalid={!!error}
          onChange={(e) => {
            setPassword(e.target.value);
            setError('');
          }}
        />
        <p className="wz-lock__error" role="alert">
          {error}
        </p>
        <Button type="submit" variant="primary" disabled={!password || busy}>
          {busy ? <Spinner size={14} /> : t('Unlock')}
        </Button>
        {busy && encrypted && <p className="wz-lock__hint">{t('Opening the databases…')}</p>}
      </form>
    </div>
  );
}
