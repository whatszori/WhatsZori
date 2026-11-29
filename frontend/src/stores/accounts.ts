import { create } from 'zustand';
import { backend, type Account } from '../api';
import { toastError } from './toasts';
import { useUI } from './ui';

import { t } from '../i18n';
// Several WhatsApp numbers in one WhatsZori. All stay connected in Go; the window shows one, and
// switching reloads the page onto the other (every store starts clean that way).

interface AccountsState {
  list: Account[];
  load(): Promise<void>;
  switchTo(id: string): Promise<void>;
  add(): Promise<void>;
}

export const useAccounts = create<AccountsState>((set) => ({
  list: [],
  async load() {
    try {
      set({ list: await backend.accounts.list() });
    } catch {
      // the browser preview has one account and that's fine
    }
  },
  async switchTo(id) {
    try {
      await backend.accounts.switch(id);
      window.location.reload();
    } catch (err) {
      toastError(err, t('Couldn’t switch'));
    }
  },
  async add() {
    try {
      await backend.accounts.add();
      window.location.reload();
    } catch (err) {
      toastError(err, t('Couldn’t add an account'));
    }
  },
}));

export function accountTitle(a: Account): string {
  return (
    a.label || a.name || a.phone || (a.state === 'logged-in' ? 'Account' : t('Not linked yet'))
  );
}

// unread chats in the accounts the window isn't showing
export function useOtherUnread(): number {
  return useAccounts((s) => s.list.filter((a) => !a.active).reduce((n, a) => n + a.unread, 0));
}

export function startAccounts(): () => void {
  void useAccounts.getState().load();
  const offs = [
    backend.on('accounts:changed', ({ accounts }) => useAccounts.setState({ list: accounts })),
    // a notification of another account was clicked: Go switched, the page follows
    backend.on('account:switched', () => window.location.reload()),
  ];
  // "Open in its account" from All numbers: the chat to open once switched
  try {
    const jid = sessionStorage.getItem('wz-open-after-switch');
    if (jid) {
      sessionStorage.removeItem('wz-open-after-switch');
      useUI.getState().openChat(jid);
    }
  } catch {
    // no storage: nothing to open
  }
  // the chat that notification was about
  void backend.accounts
    .takePending()
    .then((p) => {
      if (!p?.chatJid) return;
      useUI.getState().openChat(p.chatJid);
      if (p.pk) useUI.getState().jumpTo(p.chatJid, p.pk);
    })
    .catch(() => {});
  return () => offs.forEach((off) => off());
}
