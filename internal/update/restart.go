package update

import (
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"time"
)

const waitFlag = "--wait-pid="

// Start runs exe with this process's arguments and a note to wait for this one to quit.
func Start(exe string) error {
	args := []string{}
	for _, a := range os.Args[1:] {
		if !strings.HasPrefix(a, waitFlag) {
			args = append(args, a)
		}
	}
	args = append(args, waitFlag+strconv.Itoa(os.Getpid()))
	cmd := exec.Command(exe, args...)
	cmd.Stdout, cmd.Stderr = nil, nil
	if err := cmd.Start(); err != nil {
		return fmt.Errorf("couldn't start the new version: %w", err)
	}
	return cmd.Process.Release()
}

// AfterRestart is called first thing: when started by an update, it waits for the old process
// to go, then removes the old program.
func AfterRestart(args []string) {
	for _, a := range args {
		if pid, err := strconv.Atoi(strings.TrimPrefix(a, waitFlag)); err == nil && strings.HasPrefix(a, waitFlag) {
			WaitForExit(pid, 30*time.Second)
		}
	}
	Cleanup()
}
