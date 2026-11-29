package wa

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"image"
	"net/http"
	"strings"
	"unicode/utf8"

	"go.mau.fi/whatsmeow"
	"go.mau.fi/whatsmeow/proto/waE2E"
	"go.mau.fi/whatsmeow/types"
	"google.golang.org/protobuf/proto"

	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/store/repo"
)

// Posting our own status. It goes to status@broadcast like the phone's: whatsmeow sends it to
// the contacts the status privacy setting (made on the phone) allows. One status is one message,
// so it passes the same rate limit as everything else.

const maxStatusText = 700

// the fonts WhatsApp offers for text statuses (ExtendedTextMessage.Font)
const maxStatusFont = 9

func (s *Sender) statusReady(text string) (Client, error) {
	cli, err := s.Ready()
	if err != nil {
		return nil, err
	}
	if err := s.Limiter.Allow(repo.StatusChat, text); err != nil {
		return nil, err
	}
	return cli, nil
}

// PostTextStatus posts text on a coloured background. bg and fg are 0xAARRGGBB.
func (s *Sender) PostTextStatus(ctx context.Context, text string, bg, fg uint32, font int) (domain.Message, error) {
	text = strings.TrimSpace(text)
	if text == "" {
		return domain.Message{}, ErrEmpty
	}
	if utf8.RuneCountInString(text) > maxStatusText {
		return domain.Message{}, fmt.Errorf("a text status can be at most %d characters", maxStatusText)
	}
	if font < 0 || font > maxStatusFont {
		font = 0
	}
	cli, err := s.statusReady(text)
	if err != nil {
		return domain.Message{}, err
	}
	msg := &waE2E.Message{ExtendedTextMessage: &waE2E.ExtendedTextMessage{
		Text:           proto.String(text),
		BackgroundArgb: proto.Uint32(bg),
		TextArgb:       proto.Uint32(fg),
		Font:           waE2E.ExtendedTextMessage_FontType(font).Enum(),
	}}
	row := &repo.MessageRow{Kind: repo.KindText, Body: text}
	return s.send(ctx, cli, types.StatusBroadcastJID, repo.StatusChat, msg, row, nil)
}

// PostPhotoStatus posts a JPEG or PNG with an optional caption.
func (s *Sender) PostPhotoStatus(ctx context.Context, name string, data []byte, caption string) (domain.Message, error) {
	if len(data) == 0 {
		return domain.Message{}, ErrEmpty
	}
	mimeType := http.DetectContentType(data)
	if mimeType != "image/jpeg" && mimeType != "image/png" {
		return domain.Message{}, errors.New("a status photo must be a JPEG or PNG")
	}
	if len(data) > maxImageBytes {
		return domain.Message{}, fmt.Errorf("photos can be at most %d MB", maxImageBytes>>20)
	}
	caption = strings.TrimSpace(caption)
	if utf8.RuneCountInString(caption) > maxStatusText {
		return domain.Message{}, fmt.Errorf("a caption can be at most %d characters", maxStatusText)
	}
	cli, err := s.statusReady(caption)
	if err != nil {
		return domain.Message{}, err
	}
	up, err := cli.Upload(ctx, data, whatsmeow.MediaImage)
	if err != nil {
		return domain.Message{}, fmt.Errorf("upload failed: %s", sendErrorText(err))
	}
	var w, h int
	if cfg, _, err := image.DecodeConfig(bytes.NewReader(data)); err == nil {
		w, h = cfg.Width, cfg.Height
	}
	media := &repo.MediaRow{Mime: mimeType, Size: int64(len(data)), MediaKey: up.MediaKey, DirectPath: up.DirectPath,
		FileSHA256: up.FileSHA256, FileEncSHA256: up.FileEncSHA256, State: repo.MediaRemote, MediaType: "image", Width: w, Height: h}
	if rel, err := s.Media.Save(data, up.FileSHA256, mimeType, name); err == nil {
		media.LocalPath, media.State = rel, repo.MediaLocal
	}
	msg := &waE2E.Message{ImageMessage: &waE2E.ImageMessage{
		URL: proto.String(up.URL), DirectPath: proto.String(up.DirectPath), MediaKey: up.MediaKey,
		Mimetype: proto.String(mimeType), FileEncSHA256: up.FileEncSHA256, FileSHA256: up.FileSHA256,
		FileLength: proto.Uint64(up.FileLength), Width: proto.Uint32(uint32(w)), Height: proto.Uint32(uint32(h)),
	}}
	if caption != "" {
		msg.ImageMessage.Caption = proto.String(caption)
	}
	row := &repo.MessageRow{Kind: repo.KindImage, Body: caption}
	return s.send(ctx, cli, types.StatusBroadcastJID, repo.StatusChat, msg, row, media)
}
