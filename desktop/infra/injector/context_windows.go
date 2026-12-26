//go:build windows

package injector

import (
	"strings"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	uiaIsPasswordPropertyID = 30019
	textUnitCharacter       = 0
	textEndpointStart       = 0
	vtBool                  = 11
	maxCursorContextRunes   = 240
)

var (
	sysFreeString = oleaut32.NewProc("SysFreeString")
	sysStringLen  = oleaut32.NewProc("SysStringLen")
)

// ReadCursorContext returns up to 240 characters immediately before the caret
// in the focused control via Windows UI Automation TextPattern. It skips password
// fields, never touches the clipboard, and never steals focus.
func ReadCursorContext() string {
	hr, _, _ := coInitializeEx.Call(0, coinitApartmentThreaded)
	if hr == sOK || hr == sFalse {
		defer coUninitialize.Call()
	}

	var uia *comObj
	hr, _, _ = coCreateInstance.Call(
		uintptr(unsafe.Pointer(&clsidCUIAutomation)),
		0,
		clsctxInprocServer,
		uintptr(unsafe.Pointer(&iidIUIAutomation)),
		uintptr(unsafe.Pointer(&uia)),
	)
	if int32(hr) < 0 || uia == nil {
		return ""
	}
	defer comRelease(uia)

	var elem *comObj
	hr, _, _ = syscall.SyscallN(uia.vtbl[8], uintptr(unsafe.Pointer(uia)), uintptr(unsafe.Pointer(&elem)))
	if int32(hr) < 0 || elem == nil {
		return ""
	}
	defer comRelease(elem)

	// Never read surrounding text from password inputs.
	var isPwd variant64
	hr, _, _ = syscall.SyscallN(
		elem.vtbl[10],
		uintptr(unsafe.Pointer(elem)),
		uintptr(uiaIsPasswordPropertyID),
		uintptr(unsafe.Pointer(&isPwd)),
	)
	if int32(hr) >= 0 && isPwd.vt == vtBool && int16(isPwd.lVal) != 0 {
		return ""
	}

	var pat *comObj
	hr, _, _ = syscall.SyscallN(
		elem.vtbl[16],
		uintptr(unsafe.Pointer(elem)),
		uintptr(uiaTextPatternID),
		uintptr(unsafe.Pointer(&pat)),
	)
	if int32(hr) < 0 || pat == nil {
		return ""
	}
	defer comRelease(pat)

	var ranges *comObj
	hr, _, _ = syscall.SyscallN(pat.vtbl[5], uintptr(unsafe.Pointer(pat)), uintptr(unsafe.Pointer(&ranges)))
	if int32(hr) < 0 || ranges == nil {
		return ""
	}
	defer comRelease(ranges)

	var count int32
	hr, _, _ = syscall.SyscallN(ranges.vtbl[3], uintptr(unsafe.Pointer(ranges)), uintptr(unsafe.Pointer(&count)))
	if int32(hr) < 0 || count <= 0 {
		return ""
	}

	var rng *comObj
	hr, _, _ = syscall.SyscallN(ranges.vtbl[4], uintptr(unsafe.Pointer(ranges)), 0, uintptr(unsafe.Pointer(&rng)))
	if int32(hr) < 0 || rng == nil {
		return ""
	}
	defer comRelease(rng)

	var cloned *comObj
	hr, _, _ = syscall.SyscallN(rng.vtbl[3], uintptr(unsafe.Pointer(rng)), uintptr(unsafe.Pointer(&cloned)))
	if int32(hr) < 0 || cloned == nil {
		return ""
	}
	defer comRelease(cloned)

	// Expand start backward by maxCursorContextRunes characters while keeping end at the caret.
	var moved int32
	neg := int32(-maxCursorContextRunes)
	_, _, _ = syscall.SyscallN(
		cloned.vtbl[14],
		uintptr(unsafe.Pointer(cloned)),
		uintptr(textEndpointStart),
		uintptr(textUnitCharacter),
		uintptr(uint32(neg)),
		uintptr(unsafe.Pointer(&moved)),
	)

	var bstr uintptr
	hr, _, _ = syscall.SyscallN(
		cloned.vtbl[12],
		uintptr(unsafe.Pointer(cloned)),
		uintptr(maxCursorContextRunes),
		uintptr(unsafe.Pointer(&bstr)),
	)
	if int32(hr) < 0 || bstr == 0 {
		return ""
	}
	defer sysFreeString.Call(bstr)

	return SanitizeCursorContext(bstrToString(bstr))
}

// SanitizeCursorContext normalizes whitespace and caps context to maxCursorContextRunes.
func SanitizeCursorContext(raw string) string {
	cleaned := strings.Join(strings.Fields(raw), " ")
	if cleaned == "" {
		return ""
	}
	runes := []rune(cleaned)
	if len(runes) > maxCursorContextRunes {
		runes = runes[len(runes)-maxCursorContextRunes:]
	}
	return string(runes)
}

func bstrToString(bstr uintptr) string {
	if bstr == 0 {
		return ""
	}
	n, _, _ := sysStringLen.Call(bstr)
	if n == 0 || n > 1<<15 {
		return ""
	}
	return windows.UTF16PtrToString((*uint16)(unsafe.Pointer(bstr)))
}
