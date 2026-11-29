import { useState } from 'react';
import { Check, Pencil, Plus, Settings2, Trash2, Users } from 'lucide-react';
import { backend, type Account } from '../../api';
import { accountTitle, useAccounts, useOtherUnread } from '../../stores/accounts';
import { toastError } from '../../stores/toasts';
import { useUI } from '../../stores/ui';
import {
  Avatar,
  Button,
  Dialog,
  IconButton,
  Input,
  Menu,
  Toggle,
  type PopoverAnchor,
} from '../../ui';
import { useSettings } from '../../stores/settings';
import './Accounts.css';

import { t } from '../../i18n';
// Several numbers in one app: a switcher (the sidebar), and their list in Settings → Accounts.

function subtitle(a: Account): string {
  if (a.state !== 'logged-in') return t('Not linked: scan the QR code');
  if (a.conn !== 'connected')
    return `${a.phone || ''} · ${a.conn === 'connecting' ? 'connecting' : 'offline'}`;
  return a.label && a.name ? `${a.name} · ${a.phone}` : a.phone || '';
}

export function AccountSwitcher({ rail = false }: { rail?: boolean }) {
  const list = useAccounts((s) => s.list);
  const others = useOtherUnread();
  const [menu, setMenu] = useState<PopoverAnchor | null>(null);
  const current = list.find((a) => a.active);
  return (
    <>
      <span className={`wz-acc-switch${rail ? ' wz-acc-switch--rail' : ''}`}>
        <IconButton
          label={
            list.length > 1 ? `Accounts · ${current ? accountTitle(current) : ''}` : t('Accounts')
          }
          icon={<Users size={rail ? 20 : 18} />}
          aria-haspopup="menu"
          aria-expanded={!!menu}
          onClick={(e) => setMenu(e.currentTarget.getBoundingClientRect())}
        />
        {others > 0 && (
          <span className="wz-acc-switch__badge" aria-label={`${others} unread in other accounts`}>
            {others > 99 ? '99+' : others}
          </span>
        )}
      </span>
      <Menu
        open={!!menu}
        anchor={menu}
        onClose={() => setMenu(null)}
        label={t('Accounts')}
        placement={rail ? 'top-start' : 'bottom-end'}
        items={[
          ...list.map((a) => ({
            id: 'acc-' + a.id,
            label: accountTitle(a) + (a.unread && !a.active ? ` (${a.unread})` : ''),
            icon: a.active ? <Check size={16} /> : <span style={{ width: 16 }} />,
            onSelect: () => {
              if (!a.active) void useAccounts.getState().switchTo(a.id);
            },
          })),
          { kind: 'separator' as const, id: 's1' },
          {
            id: 'add',
            label: t('Add an account…'),
            icon: <Plus size={16} />,
            onSelect: () => void useAccounts.getState().add(),
          },
          {
            id: 'manage',
            label: t('Manage accounts'),
            icon: <Settings2 size={16} />,
            onSelect: () => useUI.getState().openSettings('accounts'),
          },
        ]}
      />
    </>
  );
}

// Settings → Accounts
export function AccountsSection() {
  const list = useAccounts((s) => s.list);
  const unified = useSettings((s) => !!s.settings.accounts?.unified);
  const [renaming, setRenaming] = useState<Account | null>(null);
  const [removing, setRemoving] = useState<Account | null>(null);
  const reload = () => void useAccounts.getState().load();
  return (
    <div className="wz-accounts">
      <p className="wz-accounts__lead">
        {t(
          'Every account stays connected and notifies you; the window shows one at a time. Each keeps its own chats and media on this computer. Themes, plugins and settings are shared.',
        )}
      </p>
      <ul className="wz-accounts__list">
        {list.map((a) => (
          <li key={a.id} className={`wz-accounts__row${a.active ? ' wz-accounts__row--on' : ''}`}>
            <Avatar name={accountTitle(a)} jid={a.active ? a.jid : undefined} size={40} />
            <span className="wz-accounts__who">
              <span className="wz-accounts__name">
                {accountTitle(a)}
                {a.active && <span className="wz-accounts__tag">shown</span>}
              </span>
              <span className="wz-accounts__sub">{subtitle(a)}</span>
            </span>
            {a.unread > 0 && !a.active && <span className="wz-accounts__unread">{a.unread}</span>}
            {!a.active && (
              <Button size="sm" onClick={() => void useAccounts.getState().switchTo(a.id)}>
                {t('Switch')}
              </Button>
            )}
            <IconButton
              label={t('Rename')}
              icon={<Pencil size={16} />}
              onClick={() => setRenaming(a)}
            />
            {a.id !== 'main' && (
              <IconButton
                label={t('Remove from WhatsZori')}
                icon={<Trash2 size={16} />}
                onClick={() => setRemoving(a)}
              />
            )}
          </li>
        ))}
      </ul>
      <Button icon={<Plus size={16} />} onClick={() => void useAccounts.getState().add()}>
        {t('Add an account')}
      </Button>
      {list.length > 1 && (
        <Toggle
          label={t('All numbers in one list')}
          description={t(
            'Adds an “All numbers” tab above the chat list: every account’s chats together, each marked with its account. Another account’s chat opens right there to read and answer; switch for photos and the rest.',
          )}
          checked={unified}
          onChange={(on) =>
            useSettings
              .getState()
              .update((s) => ({ ...s, accounts: { ...s.accounts, unified: on } }))
          }
        />
      )}
      {renaming && (
        <RenameDialog
          account={renaming}
          onClose={() => setRenaming(null)}
          onDone={() => {
            setRenaming(null);
            reload();
          }}
        />
      )}
      {removing && (
        <Dialog
          open
          title={t('Remove {0}?', { 0: accountTitle(removing) })}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <Button variant="ghost" onClick={() => setRemoving(null)}>
                {t('Cancel')}
              </Button>
              <Button
                variant="danger"
                onClick={async () => {
                  try {
                    const wasShown = removing.active;
                    await backend.accounts.remove(removing.id);
                    setRemoving(null);
                    if (wasShown) window.location.reload();
                    else reload();
                  } catch (err) {
                    toastError(err);
                  }
                }}
              >
                {t('Remove')}
              </Button>
            </>
          }
        >
          <p className="wz-accounts__lead">
            {t(
              'This computer is unlinked from that number, and its chats, kept deleted messages and media are deleted from WhatsZori. The phone keeps everything it has.',
            )}
          </p>
        </Dialog>
      )}
    </div>
  );
}

function RenameDialog({
  account,
  onClose,
  onDone,
}: {
  account: Account;
  onClose: () => void;
  onDone: () => void;
}) {
  const [label, setLabel] = useState(account.label ?? '');
  const save = async () => {
    try {
      await backend.accounts.rename(account.id, label);
      onDone();
    } catch (err) {
      toastError(err);
    }
  };
  return (
    <Dialog
      open
      title={t('Name this account')}
      onClose={onClose}
      width={380}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" onClick={() => void save()}>
            {t('Save')}
          </Button>
        </>
      }
    >
      <Input
        autoFocus
        value={label}
        maxLength={40}
        placeholder={account.name || account.phone || t('Shop, Personal, Work…')}
        onChange={(e) => setLabel(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && void save()}
      />
      <p className="wz-accounts__lead" style={{ marginTop: 10 }}>
        {t(
          'Only in WhatsZori: notifications from this account end with it. Empty: its name or number.',
        )}
      </p>
    </Dialog>
  );
}

// on the QR screen of a new account: a way back to the others
export function AuthAccounts() {
  const list = useAccounts((s) => s.list);
  const others = list.filter((a) => !a.active);
  if (others.length === 0) return null;
  return (
    <div className="wz-auth-accounts">
      <span>{t('Linking another number. Back to:')}</span>
      {others.map((a) => (
        <button key={a.id} type="button" onClick={() => void useAccounts.getState().switchTo(a.id)}>
          {accountTitle(a)}
        </button>
      ))}
    </div>
  );
}
