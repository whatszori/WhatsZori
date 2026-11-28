//go:build !windows

package update

import (
	"syscall"
	"time"
)

// WaitForExit waits (up to timeout) for the process that started this one to quit, so a
// restarted WhatsZori doesn't run into the old one's single-instance lock.
func WaitForExit(pid int, timeout time.Duration) {
	end := time.Now().Add(timeout)
	for time.Now().Before(end) {
		if syscall.Kill(pid, 0) != nil {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
}
