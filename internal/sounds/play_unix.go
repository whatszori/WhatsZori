//go:build darwin || linux

package sounds

import (
	"crypto/sha256"
	"encoding/hex"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sync"
)

// macOS and Linux have no in-memory sound call: the WAV goes to a temp file (named by its hash,
// so each sound is written once) and a player the system ships with plays it.

var (
	playMu  sync.Mutex
	current *exec.Cmd
)

// players in order of preference; the first one found is used
func players() [][]string {
	if runtime.GOOS == "darwin" {
		return [][]string{{"afplay"}}
	}
	return [][]string{{"pw-play"}, {"paplay"}, {"aplay", "-q"}}
}

func player() []string {
	for _, p := range players() {
		if _, err := exec.LookPath(p[0]); err == nil {
			return p
		}
	}
	return nil
}

func playFile(path string) bool {
	p := player()
	if p == nil {
		return false
	}
	playMu.Lock()
	defer playMu.Unlock()
	// stop the one before, as Windows does
	if current != nil && current.Process != nil {
		_ = current.Process.Kill()
	}
	cmd := exec.Command(p[0], append(p[1:], path)...)
	if err := cmd.Start(); err != nil {
		current = nil
		return false
	}
	current = cmd
	go func() { _ = cmd.Wait() }()
	return true
}

func playWAV(wav []byte) bool {
	if len(wav) == 0 {
		return false
	}
	sum := sha256.Sum256(wav)
	path := filepath.Join(os.TempDir(), "whatszori-sound-"+hex.EncodeToString(sum[:8])+".wav")
	if _, err := os.Stat(path); err != nil {
		tmp := path + ".part"
		if err := os.WriteFile(tmp, wav, 0o600); err != nil {
			return false
		}
		if err := os.Rename(tmp, path); err != nil {
			return false
		}
	}
	return playFile(path)
}

// the system's own message sound, for WhatsZori's toast window and the "System sound" preview
var systemSounds = map[string][]string{
	"darwin": {"/System/Library/Sounds/Glass.aiff"},
	"linux": {
		"/usr/share/sounds/freedesktop/stereo/message-new-instant.oga",
		"/usr/share/sounds/freedesktop/stereo/message.oga",
	},
}

// PlaySystem plays the desktop's usual message sound, where one is installed.
func PlaySystem() {
	for _, f := range systemSounds[runtime.GOOS] {
		if _, err := os.Stat(f); err == nil {
			playFile(f)
			return
		}
	}
}
