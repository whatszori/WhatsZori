package services

import (
	"context"
	"encoding/base64"
	"errors"
	"time"

	"github.com/whatszori/WhatsZori/internal/core"
	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/events"
	"github.com/whatszori/WhatsZori/internal/store/repo"
	"github.com/whatszori/WhatsZori/internal/transcribe"
)

// Voice is voice notes to text, on this computer (Settings → Voice to text).
type Voice struct {
	c    func() *core.Core
	eng  *transcribe.Engine
	emit events.Emitter
}

func NewVoice(c func() *core.Core, eng *transcribe.Engine, emit events.Emitter) *Voice {
	return &Voice{c: c, eng: eng, emit: emit}
}

func (v *Voice) State() transcribe.State { return v.eng.State() }

// Install downloads whisper.cpp and the model (base or small); progress comes as
// "voice:progress" events.
func (v *Voice) Install(model string) error {
	ctx, cancel := context.WithTimeout(context.Background(), time.Hour)
	defer cancel()
	return v.eng.Install(ctx, model, func(done, total int64) {
		v.emit.Emit(events.VoiceProgress, domain.BackupProgress{Done: done, Total: total})
	})
}

// Remove deletes what Install downloaded. Transcripts already made stay.
func (v *Voice) Remove() error { return v.eng.Remove() }

// 10 minutes of 16 kHz 16-bit mono
const maxWav = 10 * 60 * 16000 * 2

// Transcribe turns a voice or video note into text and keeps it. wav is the note decoded by the window
// (16 kHz mono WAV, base64); lang a language code or "auto".
func (v *Voice) Transcribe(pk, wav, lang string) (string, error) {
	id, err := parsePK(pk)
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Minute)
	defer cancel()
	m, err := repo.GetMessage(ctx, v.c().DB, id)
	if err != nil {
		return "", err
	}
	// voice notes, audio and video notes (кружки); not ordinary videos
	if m.Kind != repo.KindVoice && m.Kind != repo.KindAudio && m.Kind != repo.KindRound {
		return "", errors.New("not a voice or video note")
	}
	data, err := base64.StdEncoding.DecodeString(wav)
	if err != nil || len(data) < 44 || string(data[:4]) != "RIFF" {
		return "", errors.New("bad audio")
	}
	if len(data) > maxWav+44 {
		return "", errors.New("notes up to 10 minutes can be transcribed")
	}
	text, err := v.eng.Transcribe(ctx, data, lang)
	if err != nil {
		return "", err
	}
	if text == "" {
		text = "…"
	}
	if err := repo.SetTranscript(ctx, v.c().DB, id, text, lang, time.Now().UnixMilli()); err != nil {
		return "", err
	}
	return text, nil
}
