//go:build windows

package singleinstance

import (
	"golang.org/x/sys/windows"
)

// Lock is the platform handle kept for the life of the process.
type Lock uintptr

// Acquire creates a named per-user Windows mutex. Returns (handle, true) if this
// process is the sole running instance, or (0, false) if another instance exists.
func Acquire(name string) (Lock, bool) {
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
	return Lock(h), true
}

func Release(h Lock) {
	if h != 0 {
		_ = windows.CloseHandle(windows.Handle(h))
	}
}
