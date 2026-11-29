import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import type { QuickReply } from '../../../api';
import { useSettings } from '../../../stores/settings';
import { Button, Dialog, IconButton, Input } from '../../../ui';
import { Group, Page } from './common';
import './QuickRepliesSection.css';

import { t } from '../../../i18n';
// Settings → Quick replies: the saved texts "/shortcut" puts in the message box.

const NONE: QuickReply[] = [];

function save(list: QuickReply[]) {
  useSettings.getState().update((s) => ({ ...s, quickReplies: list }));
}

export function QuickRepliesSection() {
  const list = useSettings((s) => s.settings.quickReplies ?? NONE);
  // index being edited; -1 is a new one
  const [editing, setEditing] = useState<number | null>(null);

  return (
    <Page
      title={t('Quick replies')}
      lead={t(
        'Saved answers for the questions you get every day. Type / and the shortcut in any chat, then Enter: the text goes into the message box for you to check and send.',
      )}
    >
      <Group>
        {list.length === 0 && (
          <p className="wz-quick-set__empty">
            {t('None yet. Add one, like')} <b>/hours</b>{' '}
            {t('→ “We’re open 9 to 6, Monday to Saturday.”')}
          </p>
        )}
        <ul className="wz-quick-set">
          {list.map((r, i) => (
            <li key={r.shortcut + i} className="wz-quick-set__row">
              <span className="wz-quick__key">/{r.shortcut}</span>
              <span className="wz-quick-set__text">{r.text}</span>
              <IconButton
                label={t('Edit')}
                icon={<Pencil size={16} />}
                onClick={() => setEditing(i)}
              />
              <IconButton
                label={t('Delete')}
                icon={<Trash2 size={16} />}
                onClick={() => save(list.filter((_, j) => j !== i))}
              />
            </li>
          ))}
        </ul>
        <div>
          <Button icon={<Plus size={16} />} onClick={() => setEditing(-1)}>
            {t('Add a quick reply')}
          </Button>
        </div>
        <p className="wz-setting-row__desc">
          <b>{'{name}'}</b>{' '}
          {t(
            'in the text becomes the person’s first name. Quick replies are shared by all your accounts and never sent on their own.',
          )}
        </p>
      </Group>
      {editing !== null && (
        <ReplyDialog
          reply={editing >= 0 ? list[editing] : undefined}
          taken={list.filter((_, j) => j !== editing).map((r) => r.shortcut.toLowerCase())}
          onClose={() => setEditing(null)}
          onSave={(r) => {
            const next = [...list];
            if (editing >= 0) next[editing] = r;
            else next.push(r);
            save(next);
            setEditing(null);
          }}
        />
      )}
    </Page>
  );
}

// a shortcut is one word: letters, digits, - and _
export function cleanShortcut(s: string): string {
  return s
    .trim()
    .replace(/^\/+/, '')
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .slice(0, 24);
}

function ReplyDialog({
  reply,
  taken,
  onClose,
  onSave,
}: {
  reply?: QuickReply;
  taken: string[];
  onClose: () => void;
  onSave: (r: QuickReply) => void;
}) {
  const [shortcut, setShortcut] = useState(reply?.shortcut ?? '');
  const [text, setText] = useState(reply?.text ?? '');
  const key = cleanShortcut(shortcut);
  const clash = taken.includes(key.toLowerCase());
  const ok = key !== '' && text.trim() !== '' && !clash;
  return (
    <Dialog
      open
      title={reply ? t('Edit quick reply') : t('New quick reply')}
      onClose={onClose}
      width={460}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button
            variant="primary"
            disabled={!ok}
            onClick={() => onSave({ shortcut: key, text: text.trim() })}
          >
            {t('Save')}
          </Button>
        </>
      }
    >
      <label className="wz-quick-set__label">
        {t('Shortcut')}
        <Input
          autoFocus
          value={shortcut}
          maxLength={25}
          placeholder="hours"
          onChange={(e) => setShortcut(e.target.value)}
        />
      </label>
      {clash && (
        <p className="wz-quick-set__error">
          {t('There’s already a /')}
          {key}.
        </p>
      )}
      <label className="wz-quick-set__label">
        {t('Text')}
        <textarea
          className="wz-quick-set__area"
          rows={5}
          maxLength={4000}
          value={text}
          placeholder={t('Hi {name}! We’re open 9 to 6, Monday to Saturday.')}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
    </Dialog>
  );
}
