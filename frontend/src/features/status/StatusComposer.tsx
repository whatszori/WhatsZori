import { useEffect, useState } from 'react';
import { ImagePlus, Type } from 'lucide-react';
import { backend, type Attachment } from '../../api';
import { toastError, toastInfo } from '../../stores/toasts';
import { Button, Dialog, Segmented } from '../../ui';

import { t } from '../../i18n';
// "Add status": text on a coloured background, or a photo with a caption. It goes to whoever the
// status privacy setting on the phone allows, like a status posted there.

// WhatsApp's own status backgrounds
export const STATUS_COLORS = [
  '#54C265',
  '#2B5C9C',
  '#7E57C2',
  '#C2185B',
  '#E2725B',
  '#0E7C7B',
  '#37474F',
  '#8D6E63',
];

// the fonts WhatsApp has for text statuses (ExtendedTextMessage.Font), as close as CSS gets
export const STATUS_FONTS = [
  { label: t('Sans'), css: 'system-ui, sans-serif' },
  { label: t('Serif'), css: 'Georgia, "Times New Roman", serif' },
  { label: t('Mono'), css: 'ui-monospace, Consolas, monospace' },
  { label: t('Script'), css: '"Segoe Script", "Brush Script MT", cursive' },
  { label: t('Bold'), css: 'Impact, "Arial Black", sans-serif' },
];

const MAX = 700;

// "#RRGGBB" → 0xFFRRGGBB
export function argb(hex: string): number {
  return (0xff000000 | parseInt(hex.slice(1), 16)) >>> 0;
}

export function StatusComposer({
  onClose,
  onPosted,
}: {
  onClose: () => void;
  onPosted: () => void;
}) {
  const [kind, setKind] = useState<'text' | 'photo'>('text');
  const [text, setText] = useState('');
  const [color, setColor] = useState(STATUS_COLORS[1]);
  const [font, setFont] = useState(0);
  const [photo, setPhoto] = useState<Attachment | null>(null);
  const [busy, setBusy] = useState(false);

  // a picked photo the user didn't post goes away with the dialog
  useEffect(
    () => () => {
      if (photo) void backend.messages.dropAttachment(photo.token);
    },
    [photo],
  );

  const pick = async () => {
    try {
      const it = await backend.status.pickPhoto();
      if (it) {
        if (it.kind !== 'image') {
          void backend.messages.dropAttachment(it.token);
          toastError(t('Pick a photo (JPEG or PNG)'));
          return;
        }
        setPhoto(it);
      }
    } catch (e) {
      toastError(e);
    }
  };

  const post = async () => {
    setBusy(true);
    try {
      if (kind === 'text') {
        await backend.status.postText(text, argb(color), 0xffffffff, font);
      } else if (photo) {
        await backend.status.postPhoto(photo.token, text);
        setPhoto(null);
      }
      toastInfo(t('Status posted'));
      onPosted();
      onClose();
    } catch (e) {
      toastError(e, t('Status not posted'));
      setBusy(false);
    }
  };

  const ok = kind === 'text' ? text.trim().length > 0 : !!photo;

  return (
    <Dialog
      open
      title={t('New status')}
      onClose={busy ? () => {} : onClose}
      width={460}
      footer={
        <>
          <Button variant="ghost" disabled={busy} onClick={onClose}>
            {t('Cancel')}
          </Button>
          <Button variant="primary" disabled={!ok || busy} onClick={() => void post()}>
            {busy ? t('Posting…') : t('Post')}
          </Button>
        </>
      }
    >
      <div className="wz-status-new">
        <Segmented
          label={t('Kind')}
          size="sm"
          value={kind}
          options={[
            { value: 'text', label: t('Text') },
            { value: 'photo', label: t('Photo') },
          ]}
          onChange={setKind}
        />
        {kind === 'text' ? (
          <>
            <div className="wz-status-new__card" style={{ background: color }}>
              <textarea
                autoFocus
                className="wz-status-new__text"
                style={{ fontFamily: STATUS_FONTS[font]?.css }}
                placeholder={t('Type a status')}
                aria-label={t('Status text')}
                maxLength={MAX}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
            <div className="wz-status-new__row" role="radiogroup" aria-label={t('Background')}>
              {STATUS_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={c === color}
                  aria-label={c}
                  className="wz-status-new__swatch"
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                />
              ))}
              <button
                type="button"
                className="wz-status-new__font"
                title={t('Font')}
                aria-label={`Font: ${STATUS_FONTS[font].label}`}
                style={{ fontFamily: STATUS_FONTS[font].css }}
                onClick={() => setFont((f) => (f + 1) % STATUS_FONTS.length)}
              >
                <Type size={14} /> {STATUS_FONTS[font].label}
              </button>
            </div>
          </>
        ) : (
          <>
            {photo ? (
              <button type="button" className="wz-status-new__photo" onClick={() => void pick()}>
                <img src={backend.messages.attachmentUrl(photo.token)} alt="" />
              </button>
            ) : (
              <button type="button" className="wz-status-new__pick" onClick={() => void pick()}>
                <ImagePlus size={28} />
                {t('Choose a photo')}
              </button>
            )}
            <textarea
              className="wz-status-new__caption"
              placeholder={t('Add a caption')}
              aria-label={t('Caption')}
              maxLength={MAX}
              rows={2}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </>
        )}
        <p className="wz-status-new__note">
          {t(
            'Who sees it follows your status privacy on the phone. It disappears for them after 24 hours; WhatsZori keeps your copy.',
          )}
        </p>
      </div>
    </Dialog>
  );
}
