// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { register, resetSlots } from '../plugin-core/slots';
import { ToastCard, type CardControls } from './ToastCard';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const toast = {
  id: 't1',
  chatJid: 'a@s.whatsapp.net',
  pk: '1',
  title: 'Alan (2 new)',
  body: 'hello',
  avatar: '',
  isGroup: false,
  actions: true,
  at: 0,
};

const controls = (): CardControls => ({
  open: vi.fn(),
  markRead: vi.fn(),
  reply: vi.fn(),
  dismiss: vi.fn(),
  decline: vi.fn(),
  startTyping: vi.fn(),
  stopTyping: vi.fn(),
});

function render(c: CardControls, t: typeof toast & { call?: boolean } = toast) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  act(() => root.render(<ToastCard toast={t} controls={c} />));
  return { el, unmount: () => act(() => root.unmount()) };
}

afterEach(() => {
  resetSlots();
  document.body.innerHTML = '';
});

describe('toast card', () => {
  it('stock card: open, mark read, reply', () => {
    const c = controls();
    const { el, unmount } = render(c);
    expect(el.textContent).toContain('Alan (2 new)');
    act(() => el.querySelector<HTMLButtonElement>('.wz-ntf__main')!.click());
    expect(c.open).toHaveBeenCalled();
    const action = (label: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('.wz-ntf__action')].find(
        (b) => b.textContent?.trim() === label,
      )!;
    act(() => action('Mark as read').click());
    expect(c.markRead).toHaveBeenCalled();
    act(() => action('Reply').click());
    expect(c.startTyping).toHaveBeenCalled();
    expect(el.querySelector('.wz-ntf__input')).not.toBeNull();
    unmount();
  });

  it('a ringing call: only Decline', () => {
    const c = controls();
    const { el, unmount } = render(c, {
      ...toast,
      title: 'Alan',
      body: 'Incoming voice call',
      call: true,
    });
    const labels = [...el.querySelectorAll('.wz-ntf__action')].map((b) => b.textContent?.trim());
    expect(labels).toEqual(['Decline']);
    act(() => el.querySelector<HTMLButtonElement>('.wz-ntf__action')!.click());
    expect(c.decline).toHaveBeenCalled();
    expect(c.markRead).not.toHaveBeenCalled();
    unmount();
  });

  it('a plugin card replaces the stock one and gets the controls', () => {
    register('notification.card', 'fancy', ({ notification, controls }) => (
      <button className="fancy" onClick={controls.open}>
        {notification.title}!
      </button>
    ));
    const c = controls();
    const { el, unmount } = render(c);
    expect(el.querySelector('.wz-ntf')).toBeNull();
    act(() => el.querySelector<HTMLButtonElement>('.fancy')!.click());
    expect(c.open).toHaveBeenCalled();
    unmount();
  });

  it('a crashing plugin card falls back to the stock card', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    register('notification.card', 'broken', () => {
      throw new Error('boom');
    });
    const { el, unmount } = render(controls());
    expect(el.querySelector('.wz-ntf')).not.toBeNull();
    unmount();
  });

  it('accessories render inside the stock card', () => {
    register('notification.accessories', 'badge', ({ notification }) => (
      <span className="badge">{notification.chatJid}</span>
    ));
    const { el, unmount } = render(controls());
    expect(el.querySelector('.wz-ntf .badge')?.textContent).toBe('a@s.whatsapp.net');
    unmount();
  });
});
