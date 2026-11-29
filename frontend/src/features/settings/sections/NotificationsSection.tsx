import { useEffect, useState } from 'react';
import { BellRing, Info } from 'lucide-react';
import { updateNews } from '../../../stores/news';
import { backend, type AppSettings } from '../../../api';
import { useSettings } from '../../../stores/settings';
import { toastError } from '../../../stores/toasts';
import { Button, Segmented, Toggle } from '../../../ui';
import { Group, Page } from './common';

import { t } from '../../../i18n';
type Notifications = AppSettings['notifications'];

export function NotificationsSection() {
  const newsHidden = useSettings((st) => !!st.settings.news?.hidden);
  const n = useSettings((s) => s.settings.notifications);
  const settings = useSettings((s) => s.settings);
  const update = useSettings((s) => s.update);
  const set = (patch: Partial<Notifications>) =>
    update((s) => ({ ...s, notifications: { ...s.notifications, ...patch } }));
  const [available, setAvailable] = useState<boolean | null>(null);
  const [platform, setPlatform] = useState('');
  useEffect(() => {
    void backend.system
      .platform()
      .then(setPlatform)
      .catch(() => {});
  }, []);
  // WhatsZori's own popups exist on Windows only (Wayland doesn't let a window pick its place)
  const canStyle = platform === 'windows';
  const style = n.style === 'auto' ? (canStyle ? 'whatszori' : 'system') : n.style;

  useEffect(() => {
    let alive = true;
    backend.notifications
      .available()
      .then((v) => alive && setAvailable(v))
      .catch(() => alive && setAvailable(false));
    return () => {
      alive = false;
    };
  }, []);

  return (
    <Page title={t('Notifications')} lead={t('Desktop notifications for new messages.')}>
      <Group>
        <Toggle
          label={t('Show notifications')}
          description={t(
            'For new messages while WhatsZori is in the background, or in a chat you don’t have open. Muted chats stay quiet.',
          )}
          checked={n.enabled}
          onChange={(enabled) => set({ enabled })}
        />
        <Toggle
          label={t('Show sender and text')}
          description={t(
            'Off: the notification only says there’s a new message, so nobody looking at your screen can read it.',
          )}
          checked={n.preview}
          disabled={!n.enabled}
          onChange={(preview) => set({ preview })}
        />
        <Toggle
          label={t('Sound')}
          checked={n.sound}
          disabled={!n.enabled}
          onChange={(sound) => set({ sound })}
        />
        {canStyle && (
          <div className="wz-setting-row">
            <div>
              <div className="wz-setting-row__label">{t('Look')}</div>
              <p className="wz-setting-row__desc">
                {t(
                  'WhatsZori’s own notifications follow your theme and plugins. Windows’ notifications go to the Action Center.',
                )}
              </p>
            </div>
            <Segmented
              label={t('Notification look')}
              size="sm"
              value={style}
              options={[
                { value: 'whatszori', label: 'WhatsZori' },
                { value: 'system', label: t('Windows') },
              ]}
              onChange={(v) => set({ style: v })}
            />
          </div>
        )}
      </Group>
      <Group>
        <div className="wz-setting-row">
          <div>
            <div className="wz-setting-row__label">{t('Test')}</div>
            <p className="wz-setting-row__desc">
              {available === false
                ? backend.kind === 'wails'
                  ? t('This desktop has no notification service running.')
                  : t('Desktop notifications work in the desktop app.')
                : t('Shows a sample notification.')}
            </p>
          </div>
          <Button
            icon={<BellRing size={16} />}
            disabled={!available}
            onClick={() => void backend.notifications.test().catch(toastError)}
          >
            {t('Send test')}
          </Button>
        </div>
      </Group>
      {backend.kind === 'wails' && (
        <Group title={t('Window')}>
          <Toggle
            label={t('Keep running in the tray')}
            description={t(
              'Closing the window hides it; WhatsZori keeps receiving messages and notifying. Quit from the tray icon.',
            )}
            checked={settings.tray.closeToTray}
            onChange={(closeToTray) => update((s) => ({ ...s, tray: { ...s.tray, closeToTray } }))}
          />
        </Group>
      )}
      <p className="wz-note">
        <Info size={16} strokeWidth={1.75} aria-hidden="true" />
        <span>
          {t(
            'Reply right from the notification on Windows and KDE Plasma. On GNOME, Reply opens the chat ready to type. Messages that arrived while WhatsZori was offline are summed up in one notification instead of one each.',
          )}
        </span>
      </p>
      <Group title={t('WhatsZori contact')}>
        <Toggle
          label={t('Show the WhatsZori contact')}
          description={t(
            "News from the app in your chat list: what's new, security notices, tips. You pick which in its Notification settings.",
          )}
          checked={!newsHidden}
          onChange={(on) => updateNews(() => ({ hidden: !on }))}
        />
      </Group>
    </Page>
  );
}
