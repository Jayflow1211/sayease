//go:build windows

package holdkey

import (
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	whKeyboardLL = 13
	wmKeyDown    = 0x0100
	wmKeyUp      = 0x0101
	wmSysKeyDown = 0x0104
	wmSysKeyUp   = 0x0105
	vkRMenu      = 0xA5
	vkEscape     = 0x1B
	vkSpace      = 0x20
	vkReturn     = 0x0D
	vkControl    = 0x11
	vkMenu       = 0x12
	vkLWin       = 0x5B
	vkRWin       = 0x5C
	vkProcessKey = 0xE5
	injected     = 0x10
)

type Event struct {
	Down      bool
	Escape    bool
	Typing    bool
	WordBreak bool
}

type Hook struct {
	events chan Event
	hook   uintptr
	cb     uintptr
	thread uint32
}

var (
	user32           = windows.NewLazySystemDLL("user32.dll")
	setWindowsHookEx = user32.NewProc("SetWindowsHookExW")
	callNextHookEx   = user32.NewProc("CallNextHookEx")
	unhookWindows    = user32.NewProc("UnhookWindowsHookEx")
	getMessage       = user32.NewProc("GetMessageW")
	postThread       = user32.NewProc("PostThreadMessageW")
	getAsyncKeyState = user32.NewProc("GetAsyncKeyState")
)

type keyboardHook struct {
	vkCode    uint32
	scanCode  uint32
	flags     uint32
	time      uint32
	extraInfo uintptr
}

func Start() (*Hook, error) {
	hook := &Hook{events: make(chan Event, 32)}
	ready := make(chan error, 1)
	go func() {
		runtimeLock()
		hook.thread = windows.GetCurrentThreadId()
		hook.cb = syscall.NewCallback(hook.proc)
		handle, _, err := setWindowsHookEx.Call(whKeyboardLL, hook.cb, 0, 0)
		if handle == 0 {
			ready <- err
			return
		}
		hook.hook = handle
		ready <- nil
		var msg struct {
			hwnd    uintptr
			message uint32
			wParam  uintptr
			lParam  uintptr
			time    uint32
			pt      struct{ x, y int32 }
		}
		for {
			ret, _, _ := getMessage.Call(uintptr(unsafe.Pointer(&msg)), 0, 0, 0)
			if int32(ret) <= 0 {
				return
			}
		}
	}()
	return hook, <-ready
}

func (h *Hook) Events() <-chan Event { return h.events }

func (h *Hook) Stop() {
	if h.hook != 0 {
		unhookWindows.Call(h.hook)
		postThread.Call(uintptr(h.thread), 0x0012, 0, 0)
	}
}

func (h *Hook) proc(code int32, wParam, lParam uintptr) uintptr {
	if code >= 0 {
		info := (*keyboardHook)(unsafe.Pointer(lParam))
		if info.flags&injected == 0 {
			if info.vkCode == vkRMenu || info.vkCode == vkEscape {
				down := wParam == wmKeyDown || wParam == wmSysKeyDown
				up := wParam == wmKeyUp || wParam == wmSysKeyUp
				if down || up {
					select {
					case h.events <- Event{Down: down, Escape: info.vkCode == vkEscape}:
					default:
					}
					if info.vkCode == vkRMenu {
						return 1
					}
				}
			} else if wParam == wmKeyDown {
				if isTypingKey(info.vkCode) && !shortcutModifierHeld() {
					select {
					case h.events <- Event{Typing: true, WordBreak: isBreakKey(info.vkCode)}:
					default:
					}
				}
			}
		}
	}
	next, _, _ := callNextHookEx.Call(h.hook, uintptr(code), wParam, lParam)
	return next
}

func isTypingKey(vk uint32) bool {
	return (vk >= 'A' && vk <= 'Z') ||
		(vk >= '0' && vk <= '9') ||
		vk == vkSpace ||
		vk == vkReturn ||
		vk == vkProcessKey ||
		(vk >= 0xBA && vk <= 0xC0) ||
		(vk >= 0xDB && vk <= 0xDF)
}

func isBreakKey(vk uint32) bool {
	return vk == vkSpace || vk == vkReturn || (vk >= 0xBA && vk <= 0xC0) || (vk >= 0xDB && vk <= 0xDF)
}

func shortcutModifierHeld() bool {
	for _, vk := range []uintptr{vkControl, vkMenu, vkLWin, vkRWin} {
		state, _, _ := getAsyncKeyState.Call(vk)
		if state&0x8000 != 0 {
			return true
		}
	}
	return false
}

func runtimeLock() {
	lockOSThread()
}
