import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ImagePlus, Link2, RefreshCw, Trash2, UserCheck, X } from 'lucide-react';
import {
  backend,
  type AddResult,
  type ChatInfo,
  type GroupSettingKey,
  type JID,
  type JoinRequest,
} from '../../api';
import { t } from '../../i18n';
import { formatDateTime } from '../../lib/format';
import { toBase64 } from '../../lib/wav';
import { toastError, toastInfo } from '../../stores/toasts';
import { Avatar, Button, Dialog, Input, Spinner, Toggle } from '../../ui';
import { ContactPicker } from '../new-chat/ContactPicker';

// What a group's admins can do from Group info. WhatsApp checks who may do what; these screens
// only offer what the settings allow, and show WhatsApp's answer when it says no.

// may we change the name, photo and description
export function canEditGroup(info: ChatInfo): boolean {
  return !!info.group && (info.group.isAdmin || !info.group.locked);
}

// may we add people
export function canAddMembers(info: ChatInfo): boolean {
  return !!info.group && (info.group.isAdmin || !info.group.adminsAdd);
}

// a square JPEG of the middle of the picture, at most 640 px, as base64
async function squareJpeg(file: File): Promise<string> {
  const bmp = await createImageBitmap(file);
  const side = Math.min(bmp.width, bmp.height);
  const out = Math.min(640, side);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = out;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Can’t read the picture');
  g.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, out, out);
  bmp.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.88));
  if (!blob) throw new Error('Can’t read the picture');
  return toBase64(new Uint8Array(await blob.arrayBuffer()));
}

// name, description and photo
export function EditGroupDialog({
  jid,
  name,
  about,
  onClose,
  onSaved,
}: {
  jid: JID;
  name: string;
  about: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [newName, setName] = useState(name);
  const [desc, setDesc] = useState(about);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);

  const save = async () => {
    setBusy(true);
    try {
      if (newName.trim() !== name) await backend.chats.setGroupName(jid, newName);
      if (desc.trim() !== about.trim()) await backend.chats.setGroupDescription(jid, desc);
      onSaved();
      onClose();
    } catch (err) {
      toastError(err);
      setBusy(false);
    }
  };

  const photo = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      await backend.chats.setGroupPhoto(jid, await squareJpeg(f));
      toastInfo(t('Group photo changed'));
      onSaved();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={t('Edit group')}
      onClose={onClose}
      width={440}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancel')}</Button>
          <Button variant="primary" disabled={busy || !newName.trim()} onClick={() => void save()}>
            {busy ? <Spinner size={14} /> : t('Save')}
          </Button>
        </>
      }
    >
      <div className="wz-group-edit">
        <div className="wz-group-edit__photo">
          <Avatar name={newName || ' '} jid={jid} size={72} group />
          <div className="wz-group-edit__photo-buttons">
            <Button size="sm" disabled={busy} onClick={() => file.current?.click()}>
              <ImagePlus size={14} /> {t('Change photo')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                void backend.chats
                  .setGroupPhoto(jid, '')
                  .then(() => {
                    toastInfo(t('Group photo removed'));
                    onSaved();
                  })
                  .catch((err) => toastError(err))
              }
            >
              <Trash2 size={14} /> {t('Remove photo')}
            </Button>
          </div>
          <input
            ref={file}
            type="file"
            accept="image/*"
            hidden
            onChange={(e) => {
              void photo(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
        </div>
        <label className="wz-group-edit__field">
          <span>{t('Group name')}</span>
          <Input value={newName} maxLength={100} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className="wz-group-edit__field">
          <span>{t('Description')}</span>
          <textarea
            className="wz-group-edit__desc"
            value={desc}
            maxLength={2048}
            rows={4}
            onChange={(e) => setDesc(e.target.value)}
          />
        </label>
      </div>
    </Dialog>
  );
}

const REASON: Record<string, string> = {
  privacy: t('their privacy settings don’t allow it; send them the invite link'),
  'not-on-whatsapp': t('not on WhatsApp'),
  error: t('WhatsApp refused'),
};

// Add members, then say who couldn't be added and why
export function AddMembersDialog({
  jid,
  members,
  onClose,
  onAdded,
}: {
  jid: JID;
  members: JID[];
  onClose: () => void;
  onAdded: () => void;
}) {
  const [results, setResults] = useState<AddResult[] | null>(null);
  if (results) {
    const failed = results.filter((r) => !r.added);
    return (
      <Dialog
        open
        title={t('Some couldn’t be added')}
        onClose={onClose}
        width={420}
        footer={<Button onClick={onClose}>{t('Close')}</Button>}
      >
        <ul className="wz-group-results">
          {failed.map((r) => (
            <li key={r.jid}>
              <b>{r.name}</b>: {REASON[r.reason ?? 'error'] ?? REASON.error}
            </li>
          ))}
        </ul>
        {failed.some((r) => r.reason === 'privacy') && <InviteLinkBlock jid={jid} />}
      </Dialog>
    );
  }
  return (
    <ContactPicker
      title={t('Add members')}
      action={t('Add')}
      multiple
      exclude={new Set(members)}
      onClose={onClose}
      onDone={async (picked) => {
        const res = await backend.chats.addMembers(
          jid,
          picked.map((p) => p.jid),
        );
        onAdded();
        const added = res.filter((r) => r.added).length;
        if (added)
          toastInfo(added === 1 ? t('1 member added') : t('{0} members added', { 0: added }));
        if (res.some((r) => !r.added)) {
          // stay open, as the list of who couldn't be added
          setResults(res);
          return false;
        }
      }}
    />
  );
}

function InviteLinkBlock({ jid }: { jid: JID }) {
  const [link, setLink] = useState('');
  const [busy, setBusy] = useState(true);
  const [copied, setCopied] = useState(false);
  const fetchLink = (reset: boolean) =>
    backend.chats
      .inviteLink(jid, reset)
      .then(setLink)
      .catch((err) => toastError(err))
      .finally(() => setBusy(false));
  const reset = () => {
    setBusy(true);
    void fetchLink(true).then(() => toastInfo(t('New link made; the old one no longer works')));
  };
  useEffect(() => {
    void backend.chats
      .inviteLink(jid, false)
      .then(setLink)
      .catch((err) => toastError(err))
      .finally(() => setBusy(false));
  }, [jid]);

  return (
    <div className="wz-invite">
      <div className="wz-invite__link">
        <Link2 size={16} aria-hidden="true" />
        {busy && !link ? <Spinner size={14} /> : <code className="wz-selectable">{link}</code>}
      </div>
      <div className="wz-invite__buttons">
        <Button
          size="sm"
          disabled={!link}
          onClick={() =>
            void navigator.clipboard.writeText(link).then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1500);
            })
          }
        >
          {copied ? <Check size={14} /> : <Copy size={14} />}{' '}
          {copied ? t('Copied') : t('Copy link')}
        </Button>
        <Button size="sm" variant="ghost" disabled={busy} onClick={reset}>
          <RefreshCw size={14} /> {t('Reset link')}
        </Button>
      </div>
    </div>
  );
}

export function InviteLinkDialog({ jid, onClose }: { jid: JID; onClose: () => void }) {
  return (
    <Dialog
      open
      title={t('Invite via link')}
      onClose={onClose}
      width={440}
      footer={<Button onClick={onClose}>{t('Close')}</Button>}
    >
      <p className="wz-dialog-text">
        {t('Anyone with this link can join the group. Reset it to make the old one stop working.')}
      </p>
      <InviteLinkBlock jid={jid} />
    </Dialog>
  );
}

export function JoinRequestsDialog({
  jid,
  onClose,
  onChanged,
}: {
  jid: JID;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [list, setList] = useState<JoinRequest[] | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    backend.chats
      .joinRequests(jid)
      .then(setList)
      .catch((err) => {
        toastError(err);
        setList([]);
      });
  }, [jid]);

  const answer = async (who: JID[], approve: boolean) => {
    setBusy(true);
    try {
      await backend.chats.answerJoinRequests(jid, who, approve);
      setList((cur) => (cur ?? []).filter((r) => !who.includes(r.jid)));
      onChanged();
    } catch (err) {
      toastError(err);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open
      title={t('Join requests')}
      onClose={onClose}
      width={440}
      footer={
        <>
          {!!list?.length && (
            <Button
              disabled={busy}
              onClick={() =>
                void answer(
                  list.map((r) => r.jid),
                  true,
                )
              }
            >
              {t('Approve all')}
            </Button>
          )}
          <Button onClick={onClose}>{t('Close')}</Button>
        </>
      }
    >
      {list === null ? (
        <Spinner size={16} />
      ) : list.length === 0 ? (
        <p className="wz-dialog-text">{t('Nobody is waiting.')}</p>
      ) : (
        <ul className="wz-requests">
          {list.map((r) => (
            <li key={r.jid}>
              <Avatar name={r.name} jid={r.jid} size={36} />
              <span className="wz-requests__who">
                <span>{r.name}</span>
                <small>
                  {r.phone && r.phone !== r.name ? `${r.phone} · ` : ''}
                  {formatDateTime(r.at)}
                </small>
              </span>
              <Button
                size="sm"
                variant="primary"
                disabled={busy}
                onClick={() => void answer([r.jid], true)}
                aria-label={t('Approve {0}', { 0: r.name })}
              >
                <UserCheck size={14} />
              </Button>
              <Button
                size="sm"
                disabled={busy}
                onClick={() => void answer([r.jid], false)}
                aria-label={t('Turn down {0}', { 0: r.name })}
              >
                <X size={14} />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Dialog>
  );
}

// the admins' switches
export function GroupSettingsToggles({
  jid,
  info,
  onChanged,
}: {
  jid: JID;
  info: ChatInfo;
  onChanged: () => void;
}) {
  const g = info.group;
  const [pending, setPending] = useState<GroupSettingKey | null>(null);
  if (!g?.isAdmin) return null;
  const set = (key: GroupSettingKey, on: boolean) => {
    setPending(key);
    backend.chats
      .setGroupSetting(jid, key, on)
      .then(onChanged)
      .catch((err) => toastError(err))
      .finally(() => setPending(null));
  };
  const rows: { key: GroupSettingKey; label: string; on: boolean }[] = [
    { key: 'announce', label: t('Only admins can send messages'), on: g.announce },
    { key: 'locked', label: t('Only admins can edit the group info'), on: g.locked },
    { key: 'adminsAdd', label: t('Only admins can add members'), on: g.adminsAdd },
    { key: 'approval', label: t('Admins approve new members'), on: g.joinApproval },
  ];
  return (
    <>
      {rows.map((r) => (
        <div key={r.key} className="wz-info__toggle">
          <Toggle
            label={r.label}
            checked={r.on}
            disabled={pending !== null}
            onChange={(on) => set(r.key, on)}
          />
        </div>
      ))}
    </>
  );
}
