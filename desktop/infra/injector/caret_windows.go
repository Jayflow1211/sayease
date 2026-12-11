//go:build windows

package injector

import (
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	objidCaret               = 0xFFFFFFF8
	monitorDefaultToNearest  = 2
	vtI4                     = 3
	coinitApartmentThreaded  = 0x2
	sOK                      = 0
	sFalse                   = 1
)

var (
	ole32                      = windows.NewLazySystemDLL("ole32.dll")
	oleacc                     = windows.NewLazySystemDLL("oleacc.dll")
	coInitializeEx             = ole32.NewProc("CoInitializeEx")
	coUninitialize             = ole32.NewProc("CoUninitialize")
	accessibleObjectFromWindow = oleacc.NewProc("AccessibleObjectFromWindow")
	getGUIThreadInfo           = user32.NewProc("GetGUIThreadInfo")
	clientToScreen             = user32.NewProc("ClientToScreen")
	monitorFromPoint           = user32.NewProc("MonitorFromPoint")
	getMonitorInfoW            = user32.NewProc("GetMonitorInfoW")

	// IID_IAccessible = {618736E0-3C3D-11CF-810C-00AA00389B71}
	iidIAccessible = windows.GUID{
		Data1: 0x618736E0,
		Data2: 0x3C3D,
		Data3: 0x11CF,
		Data4: [8]byte{0x81, 0x0C, 0x00, 0xAA, 0x00, 0x38, 0x9B, 0x71},
	}
)

type winRect struct {
	Left, Top, Right, Bottom int32
}

type winPoint struct {
	X, Y int32
}

type guiThreadInfo struct {
	cbSize        uint32
	flags         uint32
	hwndActive    uintptr
	hwndFocus     uintptr
	hwndCapture   uintptr
	hwndMenuOwner uintptr
	hwndMoveSize  uintptr
	hwndCaret     uintptr
	rcCaret       winRect
}

type monitorInfo struct {
	cbSize    uint32
	rcMonitor winRect
	rcWork    winRect
	dwFlags   uint32
}

// variant64 matches the 24-byte Windows x64 VARIANT layout for VT_I4 (CHILDID_SELF = 0).
type variant64 struct {
	vt        uint16
	reserved1 uint16
	reserved2 uint16
	reserved3 uint16
	lVal      int32
	pad       uint32
	extra     uint64
}

type iUnknown struct {
	vtbl *iAccessibleVtbl
}

type iAccessibleVtbl struct {
	QueryInterface         uintptr
	AddRef                 uintptr
	Release                uintptr
	GetTypeInfoCount       uintptr
	GetTypeInfo            uintptr
	GetIDsOfNames          uintptr
	Invoke                 uintptr
	GetAccParent           uintptr
	GetAccChildCount       uintptr
	GetAccChild            uintptr
	GetAccName             uintptr
	GetAccValue            uintptr
	GetAccDescription      uintptr
	GetAccRole             uintptr
	GetAccState            uintptr
	GetAccHelp             uintptr
	GetAccHelpTopic        uintptr
	GetAccKeyboardShortcut uintptr
	GetAccFocus            uintptr
	GetAccSelection        uintptr
	GetAccDefaultAction    uintptr
	AccSelect              uintptr
	AccLocation            uintptr
}

// CaretPos describes the typing caret in physical screen pixels along with its monitor origin.
type CaretPos struct {
	X, Y     int
	W, H     int
	MonLeft  int
	MonTop   int
	HMonitor uintptr
	Source   string
	OK       bool
}

// isValidCaretSize filters out whole-control container boxes (e.g. xterm.js 800x216
// hidden textareas) that UIA/MSAA occasionally return instead of a real text caret.
// Even at 250% DPI scaling, a real caret or single character is at most ~100x110 px.
func isValidCaretSize(w, h int) bool {
	return h > 0 && h <= 110 && w >= 0 && w <= 100
}

// CaretScreenPos detects the active text caret in physical screen coordinates.
// It tries Win32 GetGUIThreadInfo first (classic Win32/Office), then Windows UI Automation
// TextPattern2/TextPattern (Win11 Notepad RichEditD2DPT, Chrome, Edge, Electron, VS Code, Slack),
// and finally MSAA AccessibleObjectFromWindow(OBJID_CARET).
func CaretScreenPos() CaretPos {
	fg := Foreground()
	if fg == 0 {
		return CaretPos{}
	}
	tid, _, _ := getWindowThreadProcessId.Call(fg, 0)
	if tid == 0 {
		return CaretPos{}
	}

	var gui guiThreadInfo
	gui.cbSize = uint32(unsafe.Sizeof(gui))
	ok, _, _ := getGUIThreadInfo.Call(tid, uintptr(unsafe.Pointer(&gui)))
	if ok != 0 && gui.hwndCaret != 0 {
		w := int(gui.rcCaret.Right - gui.rcCaret.Left)
		h := int(gui.rcCaret.Bottom - gui.rcCaret.Top)
		if isValidCaretSize(w, h) {
			pt := winPoint{X: gui.rcCaret.Left, Y: gui.rcCaret.Top}
			if converted, _, _ := clientToScreen.Call(gui.hwndCaret, uintptr(unsafe.Pointer(&pt))); converted != 0 {
				if pt.X != 0 || pt.Y != 0 {
					pos := buildCaretPos(int(pt.X), int(pt.Y), w, h)
					pos.Source = "gui"
					return pos
				}
			}
		}
	}

	// Tier 2: Windows UI Automation (Win11 Notepad, Chrome, Edge, Electron, VS Code, Word, Slack)
	if pos, found := caretViaUIA(); found {
		pos.Source = "uia"
		return pos
	}

	// Tier 3: MSAA OBJID_CARET fallback
	candidates := []uintptr{}
	if ok != 0 && gui.hwndFocus != 0 {
		candidates = append(candidates, gui.hwndFocus)
	}
	if fg != 0 && (len(candidates) == 0 || candidates[0] != fg) {
		candidates = append(candidates, fg)
	}
	for _, hwnd := range candidates {
		if pos, found := caretViaMSAA(hwnd); found {
			pos.Source = "msaa"
			return pos
		}
	}

	return CaretPos{}
}

func caretViaMSAA(hwnd uintptr) (CaretPos, bool) {
	hrInit, _, _ := coInitializeEx.Call(0, coinitApartmentThreaded)
	if hrInit == sOK || hrInit == sFalse {
		defer coUninitialize.Call()
	}

	var acc *iUnknown
	hr, _, _ := accessibleObjectFromWindow.Call(
		hwnd,
		uintptr(uint32(objidCaret)),
		uintptr(unsafe.Pointer(&iidIAccessible)),
		uintptr(unsafe.Pointer(&acc)),
	)
	if int32(hr) < 0 || acc == nil || acc.vtbl == nil {
		return CaretPos{}, false
	}
	defer callRelease(acc)

	var x, y, w, h int32
	vChild := variant64{vt: vtI4, lVal: 0}
	hrLoc, _, _ := callAccLocation(acc, &x, &y, &w, &h, &vChild)
	if int32(hrLoc) < 0 {
		return CaretPos{}, false
	}
	if (x == 0 && y == 0) || !isValidCaretSize(int(w), int(h)) {
		return CaretPos{}, false
	}
	return buildCaretPos(int(x), int(y), int(w), int(h)), true
}

func buildCaretPos(x, y, w, h int) CaretPos {
	pos := CaretPos{X: x, Y: y, W: w, H: h, OK: true}
	// On 64-bit Windows, POINT is 8 bytes and passed by value in a single register: low32=X, high32=Y.
	packedPt := uintptr(uint32(int32(x))) | (uintptr(uint32(int32(y))) << 32)
	hmon, _, _ := monitorFromPoint.Call(packedPt, monitorDefaultToNearest)
	if hmon != 0 {
		pos.HMonitor = hmon
		var mi monitorInfo
		mi.cbSize = uint32(unsafe.Sizeof(mi))
		if ok, _, _ := getMonitorInfoW.Call(hmon, uintptr(unsafe.Pointer(&mi))); ok != 0 {
			pos.MonLeft = int(mi.rcMonitor.Left)
			pos.MonTop = int(mi.rcMonitor.Top)
		}
	}
	return pos
}
