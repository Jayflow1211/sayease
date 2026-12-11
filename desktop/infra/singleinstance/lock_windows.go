//go:build windows

package singleinstance

import (
	"golang.org/x/sys/windows"
)

// Acquire creates a named per-user Windows mutex. Returns (handle, true) if this
// process is the sole running instance, or (0, false) if another instance exists.
func Acquire(name string) (windows.Handle, bool) {
	ptr, err := windows.UTF16PtrFromString("Local\\" + name)
	if err != nil {
		return 0, true
	}
	h, err := windows.CreateMutex(nil, false, ptr)
	if err == windows.ERROR_ALREADY_EXISTS {
		if h != 0 {
			_ = windows.CloseHandle(h)
		}
		return 0, false
	}
	if err != nil {
		return 0, true
	}
	return h, true
}

func Release(h windows.Handle) {
	if h != 0 {
		_ = windows.CloseHandle(h)
	}
}
