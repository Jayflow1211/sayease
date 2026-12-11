//go:build windows

package injector

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

var (
	getWindowTextW = user32.NewProc("GetWindowTextW")
)

// DetectWindowScene returns a privacy-safe coarse scene label ("email" | "chat" | "code" | "default")
// for the given foreground window handle without leaking raw window titles.
func DetectWindowScene(hwnd uintptr) string {
	if hwnd == 0 {
		return "default"
	}
	var pid uint32
	_, _, _ = getWindowThreadProcessId.Call(hwnd, uintptr(unsafe.Pointer(&pid)))
	procPath := ""
	if pid != 0 {
		if h, err := windows.OpenProcess(windows.PROCESS_QUERY_LIMITED_INFORMATION, false, pid); err == nil {
			defer windows.CloseHandle(h)
			var buf [512]uint16
			size := uint32(len(buf))
			if err := windows.QueryFullProcessImageName(h, 0, &buf[0], &size); err == nil {
				procPath = windows.UTF16ToString(buf[:size])
			}
		}
	}

	var titleBuf [256]uint16
	n, _, _ := getWindowTextW.Call(hwnd, uintptr(unsafe.Pointer(&titleBuf[0])), uintptr(len(titleBuf)))
	title := ""
	if n > 0 {
		title = windows.UTF16ToString(titleBuf[:n])
	}
	return ClassifyAppScene(procPath, title)
}
