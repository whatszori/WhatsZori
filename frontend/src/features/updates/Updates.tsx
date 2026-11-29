import { Download, ExternalLink, RefreshCw, X } from 'lucide-react';
import { backend } from '../../api';
import { formatDateTime, formatFileSize } from '../../lib/format';
import { useSettings } from '../../stores/settings';
import { autoCheck, useUpdates } from '../../stores/updates';
import { Button, Dialog, IconButton, Spinner, Toggle } from '../../ui';
import './Updates.css';

import { t } from '../../i18n';
// A newer WhatsZori: a quiet strip at the bottom of the chat list, a dialog with the notes and the
// download, and the controls in Settings → About.

export function UpdateBanner() {
  const info = useUpdates((s) => s.info);
  const dismissed = useUpdates((s) => s.dismissed);
  if (!info?.available || dismissed === info.latest) return null;
  return (
    <div className="wz-update-bar" role="status">
      <Download size={16} aria-hidden="true" />
      <button
        type="button"
        className="wz-update-bar__text"
        onClick={() => useUpdates.getState().setDialogOpen(true)}
      >
        {t('WhatsZori {0} is out', { 0: info.latest })}
      </button>
      <Button size="sm" variant="primary" onClick={() => useUpdates.getState().setDialogOpen(true)}>
        {t('Update')}
      </Button>
      <IconButton
        label={t('Later')}
        size="sm"
        icon={<X size={14} />}
        onClick={() => useUpdates.getState().dismiss()}
      />
    </div>
  );
}

export function UpdateDialog() {
  const open = useUpdates((s) => s.dialogOpen);
  const info = useUpdates((s) => s.info);
  const progress = useUpdates((s) => s.progress);
  const error = useUpdates((s) => s.error);
  if (!open || !info) return null;
  const close = () => useUpdates.getState().setDialogOpen(false);
  const busy = !!progress;
  const pct = progress?.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <Dialog
      open
      title={info.available ? t('WhatsZori {0}', { 0: info.latest }) : t('WhatsZori is up to date')}
      onClose={busy ? () => {} : close}
      width={480}
      footer={
        info.available ? (
          <>
            <Button variant="ghost" disabled={busy} onClick={close}>
              {t('Later')}
            </Button>
            {info.canInstall ? (
              <Button
                variant="primary"
                disabled={busy}
                icon={<Download size={16} />}
                onClick={() => void useUpdates.getState().install()}
              >
                {busy
                  ? t('Updating…')
                  : t('Update and restart{0}', {
                      0: info.size ? ` (${formatFileSize(info.size)})` : '',
                    })}
              </Button>
            ) : (
              <Button
                variant="primary"
                icon={<ExternalLink size={16} />}
                onClick={() => void backend.system.openExternal(info.url)}
              >
                {t('Open the download page')}
              </Button>
            )}
          </>
        ) : (
          <Button onClick={close}>{t('Close')}</Button>
        )
      }
    >
      {info.available ? (
        <>
          <p className="wz-update__lead">
            {t('You have {0}.', { 0: info.current })}{' '}
            {info.canInstall
              ? t(
                  'The new version is downloaded from GitHub, checked against its checksum, and WhatsZori restarts into it. Your chats and settings stay.',
                )
              : t(
                  'WhatsZori can’t replace itself here (installed as a system package?), so get the new version from its page.',
                )}
          </p>
          {info.notes && <pre className="wz-update__notes">{info.notes}</pre>}
          {progress && (
            <div className="wz-update__progress">
              <div className="wz-update__bar">
                <i style={{ width: `${progress.phase === 'restarting' ? 100 : pct}%` }} />
              </div>
              <span>
                {progress.phase === 'restarting'
                  ? t('Restarting…')
                  : `Downloading… ${progress.total ? `${pct}%` : formatFileSize(progress.done)}`}
              </span>
            </div>
          )}
          {error && <p className="wz-update__error">{error}</p>}
        </>
      ) : (
        <p className="wz-update__lead">
          {t('You have the newest version,')} {info.current}.
        </p>
      )}
    </Dialog>
  );
}

// Settings → About
export function UpdateSettings() {
  const info = useUpdates((s) => s.info);
  const checking = useUpdates((s) => s.checking);
  const error = useUpdates((s) => s.error);
  useSettings((s) => s.settings.updates);
  const on = autoCheck();
  return (
    <div className="wz-update-settings">
      <Toggle
        label={t('Check for updates automatically')}
        description={t(
          'Asks GitHub a little after start and every few hours. Nothing is downloaded until you press Update.',
        )}
        checked={on}
        onChange={(autoCheck) =>
          useSettings
            .getState()
            .update((s) => ({ ...s, updates: { ...(s.updates ?? {}), autoCheck } }))
        }
      />
      <div className="wz-update-settings__row">
        <Button
          icon={checking ? <Spinner size={14} /> : <RefreshCw size={16} />}
          disabled={checking}
          onClick={async () => {
            await useUpdates.getState().check();
            const i = useUpdates.getState().info;
            if (i) useUpdates.getState().setDialogOpen(true);
          }}
        >
          {t('Check for updates')}
        </Button>
        <span className="wz-update-settings__status">
          {error
            ? t('Couldn’t check: {0}', { 0: error })
            : info
              ? info.available
                ? `${info.latest} is available`
                : t('Up to date · checked {0}', { 0: formatDateTime(info.checkedAt) })
              : ''}
        </span>
      </div>
    </div>
  );
}
