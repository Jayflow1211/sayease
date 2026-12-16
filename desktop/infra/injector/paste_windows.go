//go:build windows

package injector

import (
	"fmt"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	cfUnicodeText = 13
	gmemMoveable  = 0x0002
	keyEventKeyUp = 0x0002
	inputKeyboard = 1
	vkControl     = 0x11
	vkRMenu       = 0xA5
	vkV           = 0x56
)

var (
	user32                   = windows.NewLazySystemDLL("user32.dll")
	kernel32                 = windows.NewLazySystemDLL("kernel32.dll")
	openClipboard            = user32.NewProc("OpenClipboard")
	closeClipboard           = user32.NewProc("CloseClipboard")
	emptyClipboard           = user32.NewProc("EmptyClipboard")
	getClipboard             = user32.NewProc("GetClipboardData")
	setClipboard             = user32.NewProc("SetClipboardData")
	getClipboardSeq          = user32.NewProc("GetClipboardSequenceNumber")
	registerClipboardFormat  = user32.NewProc("RegisterClipboardFormatW")
	sendInput                = user32.NewProc("SendInput")
	getForegroundWindow      = user32.NewProc("GetForegroundWindow")
	setForegroundWindow      = user32.NewProc("SetForegroundWindow")
	getWindowThreadProcessId = user32.NewProc("GetWindowThreadProcessId")
	attachThreadInput        = user32.NewProc("AttachThreadInput")
	globalAlloc              = kernel32.NewProc("GlobalAlloc")
	globalLock               = kernel32.NewProc("GlobalLock")
	globalUnlock             = kernel32.NewProc("GlobalUnlock")

	cfExcludeMonitor = registerFormat("ExcludeClipboardContentFromMonitorProcessing")
	cfCanIncludeHist = registerFormat("CanIncludeInClipboardHistory")
	cfCanUploadCloud = registerFormat("CanUploadToCloudClipboard")
)

type input struct {
	typ uint32
	pad uint32
	ki  keyboard
}

type keyboard struct {
	vk    uint16
	scan  uint16
	flags uint32
	time  uint32
	extra uintptr
	tail  uint64
}

func registerFormat(name string) uintptr {
	ptr, err := windows.UTF16PtrFromString(name)
	if err != nil {
		return 0
	}
	id, _, _ := registerClipboardFormat.Call(uintptr(unsafe.Pointer(ptr)))
	return id
}

func Foreground() uintptr {
	hwnd, _, _ := getForegroundWindow.Call()
	return hwnd
}

// Focus brings hwnd to the foreground and returns true only if focus actually changed.
func Focus(hwnd uintptr) bool {
	if hwnd == 0 {
		return false
	}
	current, _, _ := getForegroundWindow.Call()
	if current == hwnd {
		return false
	}
	currentThread, _, _ := getWindowThreadProcessId.Call(current, 0)
	targetThread, _, _ := getWindowThreadProcessId.Call(hwnd, 0)
	this := uintptr(windows.GetCurrentThreadId())
	attachThreadInput.Call(this, currentThread, 1)
	attachThreadInput.Call(this, targetThread, 1)
	setForegroundWindow.Call(hwnd)
	attachThreadInput.Call(this, targetThread, 0)
	attachThreadInput.Call(this, currentThread, 0)
	return true
}

func Copy(text string) error {
	return writeClipboard(text, false)
}

func Paste(text string) error {
	previous, hadText, err := readClipboard()
	if err != nil {
		return err
	}
	if err := writeClipboard(text, true); err != nil {
		return err
	}
	seqAfterWrite, _, _ := getClipboardSeq.Call()
	if err := pressCtrlV(); err != nil {
		return err
	}
	if hadText {
		go func(prev string, expectedSeq uintptr) {
			time.Sleep(180 * time.Millisecond)
			seqNow, _, _ := getClipboardSeq.Call()
			if seqNow == expectedSeq {
				_ = writeClipboard(prev, false)
			}
		}(previous, seqAfterWrite)
	}
	return nil
}

func readClipboard() (string, bool, error) {
	if err := open(); err != nil {
		return "", false, err
	}
	defer closeClipboard.Call()
	handle, _, _ := getClipboard.Call(cfUnicodeText)
	if handle == 0 {
		return "", false, nil
	}
	ptr, _, _ := globalLock.Call(handle)
	if ptr == 0 {
		return "", false, nil
	}
	defer globalUnlock.Call(handle)
	return windows.UTF16PtrToString((*uint16)(unsafe.Pointer(ptr))), true, nil
}

func writeClipboard(text string, transient bool) error {
	encoded, err := windows.UTF16FromString(text)
	if err != nil {
		return err
	}
	mem, err := allocBytes(unsafe.Slice((*byte)(unsafe.Pointer(&encoded[0])), len(encoded)*2))
	if err != nil {
		return err
	}
	if err := open(); err != nil {
		return err
	}
	defer closeClipboard.Call()
	emptyClipboard.Call()
	set, _, setErr := setClipboard.Call(cfUnicodeText, mem)
	if set == 0 {
		return fmt.Errorf("set clipboard: %v", setErr)
	}
	if transient {
		setZeroDword(cfExcludeMonitor)
		setZeroDword(cfCanIncludeHist)
		setZeroDword(cfCanUploadCloud)
	}
	return nil
}

func setZeroDword(format uintptr) {
	if format == 0 {
		return
	}
	mem, err := allocBytes([]byte{0, 0, 0, 0})
	if err != nil {
		return
	}
	setClipboard.Call(format, mem)
}

func allocBytes(data []byte) (uintptr, error) {
	mem, _, allocErr := globalAlloc.Call(gmemMoveable, uintptr(len(data)))
	if mem == 0 {
		return 0, fmt.Errorf("clipboard alloc: %v", allocErr)
	}
	ptr, _, _ := globalLock.Call(mem)
	if ptr == 0 {
		return 0, fmt.Errorf("clipboard lock failed")
	}
	copy(unsafe.Slice((*byte)(unsafe.Pointer(ptr)), len(data)), data)
	globalUnlock.Call(mem)
	return mem, nil
}

func open() error {
	for attempt := 0; attempt < 10; attempt++ {
		ok, _, _ := openClipboard.Call(0)
		if ok != 0 {
			return nil
		}
		time.Sleep(15 * time.Millisecond)
	}
	return fmt.Errorf("open clipboard failed after retries")
}

func pressCtrlV() error {
	if unsafe.Sizeof(input{}) != 40 {
		return fmt.Errorf("unexpected keyboard input size %d", unsafe.Sizeof(input{}))
	}
	keys := []input{
		key(vkRMenu, true),
		key(vkControl, false),
		key(vkV, false),
		key(vkV, true),
		key(vkControl, true),
	}
	sent, _, err := sendInput.Call(uintptr(len(keys)), uintptr(unsafe.Pointer(&keys[0])), unsafe.Sizeof(keys[0]))
	if sent != uintptr(len(keys)) {
		return fmt.Errorf("send input: %v", err)
	}
	return nil
}

func key(code uint16, up bool) input {
	flags := uint32(0)
	if up {
		flags = keyEventKeyUp
	}
	return input{typ: inputKeyboard, ki: keyboard{vk: code, flags: flags}}
}
