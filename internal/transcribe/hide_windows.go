package transcribe

import (
	"os/exec"
	"syscall"
)

// no console window flashing up for each voice note
func hideWindow(cmd *exec.Cmd) {
	cmd.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000}
}
