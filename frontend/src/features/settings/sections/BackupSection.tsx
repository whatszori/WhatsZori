import { useEffect, useState } from 'react';
import { ArchiveRestore, Download } from 'lucide-react';
import { backend } from '../../../api';
import { toastInfo } from '../../../stores/toasts';
import { Button, Dialog } from '../../../ui';
import { Group, Page, Row } from './common';
import '../../lock/Lock.css';

import { t } from '../../../i18n';
// Settings → Backup: every account in one file, protected by a password, and back.

type Mode = 'create' | 'restore' | null;

function size(n: number): string {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function BackupSection() {
  const [mode, setMode] = useState<Mode>(null);
  return (
    <Page
      title={t('Backup')}
      lead={t(
        'One file with every account: chats, kept deleted messages, photos and files, the links to your phones, settings, themes, plugins and stickers. It’s encrypted with a password you choose.',
      )}
    >
      <Group>
        <Row
          label={t('Back up now')}
          description={t(
            'Keep the file somewhere safe: with its password it opens all your chats. Large media folders make large files.',
          )}
        >
          <Button icon={<Download size={16} />} onClick={() => setMode('create')}>
            {t('Back up…')}
          </Button>
        </Row>
        <Row
          label={t('Restore from a backup')}
          description={t(
            'Replaces what’s here with the backup and restarts WhatsZori. What’s here now isn’t deleted: it’s moved into a .before-restore folder in the config folder. The app lock and encryption are off after a restore.',
          )}
        >
          <Button
            variant="ghost"
            icon={<ArchiveRestore size={16} />}
            onClick={() => setMode('restore')}
          >
            {t('Restore…')}
          </Button>
        </Row>
      </Group>
      {mode && <BackupDialog mode={mode} onClose={() => setMode(null)} />}
    </Page>
  );
}

function BackupDialog({ mode, onClose }: { mode: Exclude<Mode, null>; onClose: () => void }) {
  const [pw, setPw] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const create = mode === 'create';
  const ok = create ? pw.length >= 4 && pw === again : pw.length > 0;

  useEffect(
    () =>
      backend.on('backup:progress', (p) => {
        if (p.error) setError(p.error);
        else setProgress({ done: p.done, total: p.total });
      }),
    [],
  );

  const submit = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError('');
    try {
      if (create) {
        const path = await backend.backup.create(pw);
        if (path) {
          toastInfo(t('Backup saved'));
          onClose();
          return;
        }
      } else if (await backend.backup.restore(pw)) {
        // WhatsZori restarts in a moment
        return;
      }
      setBusy(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <Dialog
      open
      title={create ? t('Back up everything') : t('Restore from a backup')}
      onClose={busy ? () => {} : onClose}
      width={440}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" disabled={!ok || busy} onClick={() => void submit()}>
            {busy
              ? create
                ? t('Saving…')
                : t('Restoring…')
              : create
                ? t('Choose where to save…')
                : t('Choose the file…')}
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
          {create
            ? t(
                'Choose a password for the file. Without it the backup can’t be opened by anyone, you included.',
              )
            : t(
                'Enter the password the backup was made with, then pick the .wzbackup file. WhatsZori restarts with it.',
              )}
        </p>
        <input
          className="wz-lock__input"
          type="password"
          autoFocus
          autoComplete={create ? 'new-password' : 'off'}
          placeholder={t('Backup password')}
          aria-label={t('Backup password')}
          value={pw}
          disabled={busy}
          onChange={(e) => setPw(e.target.value)}
        />
        {create && (
          <input
            className="wz-lock__input"
            type="password"
            autoComplete="new-password"
            placeholder={t('Repeat it')}
            aria-label={t('Repeat the backup password')}
            value={again}
            disabled={busy}
            onChange={(e) => setAgain(e.target.value)}
          />
        )}
        {create && again && pw !== again && (
          <p className="wz-lock__error">{t('The passwords don’t match')}</p>
        )}
        {busy && progress && progress.total > 0 && (
          <div className="wz-backup__progress">
            <progress value={progress.done} max={progress.total} />
            <span>
              {size(progress.done)} of {size(progress.total)}
            </span>
          </div>
        )}
        <p className="wz-lock__error" role="alert">
          {error}
        </p>
        <button type="submit" hidden />
      </form>
    </Dialog>
  );
}
