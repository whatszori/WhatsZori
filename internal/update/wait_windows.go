package update

import (
	"os"
	"time"
)

// WaitForExit waits (up to timeout) for the process that started this one to quit, so a
// restarted WhatsZori doesn't run into the old one's single-instance lock.
func WaitForExit(pid int, timeout time.Duration) {
	p, err := os.FindProcess(pid)
	if err != nil {
		return
	}
	done := make(chan struct{})
	go func() {
		_, _ = p.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(timeout):
	}
}
