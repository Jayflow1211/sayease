//go:build windows

package injector

import (
	"math"
	"syscall"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	clsctxInprocServer = 0x1
	uiaTextPatternID   = 10014
	uiaTextPattern2ID  = 10024
)

var (
	oleaut32             = windows.NewLazySystemDLL("oleaut32.dll")
	coCreateInstance     = ole32.NewProc("CoCreateInstance")
	safeArrayGetLBound   = oleaut32.NewProc("SafeArrayGetLBound")
	safeArrayGetUBound   = oleaut32.NewProc("SafeArrayGetUBound")
	safeArrayAccessData  = oleaut32.NewProc("SafeArrayAccessData")
	safeArrayUnaccess    = oleaut32.NewProc("SafeArrayUnaccessData")
	safeArrayDestroy     = oleaut32.NewProc("SafeArrayDestroy")

	// CLSID_CUIAutomation = {FF48DBA4-60EF-4201-AA87-54103EEF594E}
	clsidCUIAutomation = windows.GUID{
		Data1: 0xFF48DBA4,
		Data2: 0x60EF,
		Data3: 0x4201,
		Data4: [8]byte{0xAA, 0x87, 0x54, 0x10, 0x3E, 0xEF, 0x59, 0x4E},
	}
	// IID_IUIAutomation = {30CBE57D-D9D0-452A-AB13-7AC5AC4825EE}
	iidIUIAutomation = windows.GUID{
		Data1: 0x30CBE57D,
		Data2: 0xD9D0,
		Data3: 0x452A,
		Data4: [8]byte{0xAB, 0x13, 0x7A, 0xC5, 0xAC, 0x48, 0x25, 0xEE},
	}
	// IID_IUIAutomationTextPattern = {32EBA289-3583-42C9-9C59-3B6D9A1E9B6A}
	iidIUIAutomationTextPattern = windows.GUID{
		Data1: 0x32EBA289,
		Data2: 0x3583,
		Data3: 0x42C9,
		Data4: [8]byte{0x9C, 0x59, 0x3B, 0x6D, 0x9A, 0x1E, 0x9B, 0x6A},
	}
	// IID_IUIAutomationTextPattern2 = {506A921A-FCC9-409F-B23B-37EB74106872}
	iidIUIAutomationTextPattern2 = windows.GUID{
		Data1: 0x506A921A,
		Data2: 0xFCC9,
		Data3: 0x409F,
		Data4: [8]byte{0xB2, 0x3B, 0x37, 0xEB, 0x74, 0x10, 0x68, 0x72},
	}
)

type comObj struct {
	vtbl *[32]uintptr
}

func comRelease(obj *comObj) {
	if obj == nil || obj.vtbl == nil || obj.vtbl[2] == 0 {
		return
	}
	_, _, _ = syscall.SyscallN(obj.vtbl[2], uintptr(unsafe.Pointer(obj)))
}

// caretViaUIA queries Windows UI Automation for the focused text element's caret rect.
// Works reliably in Win11 Notepad (RichEditD2DPT), Chrome, Edge, Electron, VS Code, Cursor, Word, Slack.
func caretViaUIA() (CaretPos, bool) {
	hrInit, _, _ := coInitializeEx.Call(0, coinitApartmentThreaded)
	if hrInit == sOK || hrInit == sFalse {
		defer coUninitialize.Call()
	}

	var uia *comObj
	hr, _, _ := coCreateInstance.Call(
		uintptr(unsafe.Pointer(&clsidCUIAutomation)),
		0,
		clsctxInprocServer,
		uintptr(unsafe.Pointer(&iidIUIAutomation)),
		uintptr(unsafe.Pointer(&uia)),
	)
	if int32(hr) < 0 || uia == nil {
		return CaretPos{}, false
	}
	defer comRelease(uia)

	// IUIAutomation::GetFocusedElement (vtable slot 8)
	var elem *comObj
	hr, _, _ = syscall.SyscallN(uia.vtbl[8], uintptr(unsafe.Pointer(uia)), uintptr(unsafe.Pointer(&elem)))
	if int32(hr) < 0 || elem == nil {
		return CaretPos{}, false
	}
	defer comRelease(elem)

	// Try TextPattern2::GetCaretRange first (slot 14: GetCurrentPatternAs, slot 10: GetCaretRange)
	var tp2 *comObj
	hr, _, _ = syscall.SyscallN(
		elem.vtbl[14],
		uintptr(unsafe.Pointer(elem)),
		uiaTextPattern2ID,
		uintptr(unsafe.Pointer(&iidIUIAutomationTextPattern2)),
		uintptr(unsafe.Pointer(&tp2)),
	)
	if int32(hr) >= 0 && tp2 != nil {
		defer comRelease(tp2)
		var isActive int32
		var rng *comObj
		hr, _, _ = syscall.SyscallN(
			tp2.vtbl[10],
			uintptr(unsafe.Pointer(tp2)),
			uintptr(unsafe.Pointer(&isActive)),
			uintptr(unsafe.Pointer(&rng)),
		)
		if int32(hr) >= 0 && rng != nil {
			pos, ok := rectFromTextRange(rng)
			comRelease(rng)
			if ok {
				return pos, true
			}
		}
	}

	// Fallback to TextPattern::GetSelection (slot 14: GetCurrentPatternAs, slot 5: GetSelection)
	var tp *comObj
	hr, _, _ = syscall.SyscallN(
		elem.vtbl[14],
		uintptr(unsafe.Pointer(elem)),
		uiaTextPatternID,
		uintptr(unsafe.Pointer(&iidIUIAutomationTextPattern)),
		uintptr(unsafe.Pointer(&tp)),
	)
	if int32(hr) < 0 || tp == nil {
		return CaretPos{}, false
	}
	defer comRelease(tp)

	var arr *comObj
	hr, _, _ = syscall.SyscallN(tp.vtbl[5], uintptr(unsafe.Pointer(tp)), uintptr(unsafe.Pointer(&arr)))
	if int32(hr) < 0 || arr == nil {
		return CaretPos{}, false
	}
	defer comRelease(arr)

	// IUIAutomationTextRangeArray::get_Length (slot 3) & GetElement (slot 4)
	var length int32
	hr, _, _ = syscall.SyscallN(arr.vtbl[3], uintptr(unsafe.Pointer(arr)), uintptr(unsafe.Pointer(&length)))
	if int32(hr) < 0 || length <= 0 {
		return CaretPos{}, false
	}
	var rng *comObj
	hr, _, _ = syscall.SyscallN(arr.vtbl[4], uintptr(unsafe.Pointer(arr)), 0, uintptr(unsafe.Pointer(&rng)))
	if int32(hr) < 0 || rng == nil {
		return CaretPos{}, false
	}
	defer comRelease(rng)
	return rectFromTextRange(rng)
}

func rectFromTextRange(rng *comObj) (CaretPos, bool) {
	if pos, ok := boundingRectFromRange(rng, false); ok {
		return pos, true
	}
	// If degenerate caret range has no bounding box (common at end of line or after space),
	// clone and step back 1 character so we can anchor on the right edge of the last typed character.
	// Clone = slot 3, MoveEndpointByUnit = slot 14 (not needed; ExpandToEnclosingUnit = slot 6, TextUnit_Character = 0).
	var clone *comObj
	hr, _, _ := syscall.SyscallN(rng.vtbl[3], uintptr(unsafe.Pointer(rng)), uintptr(unsafe.Pointer(&clone)))
	if int32(hr) < 0 || clone == nil {
		return CaretPos{}, false
	}
	defer comRelease(clone)
	_, _, _ = syscall.SyscallN(clone.vtbl[6], uintptr(unsafe.Pointer(clone)), 0) // TextUnit_Character
	return boundingRectFromRange(clone, true)
}

func boundingRectFromRange(rng *comObj, useRightEdge bool) (CaretPos, bool) {
	// IUIAutomationTextRange::GetBoundingRectangles (vtable slot 10)
	var sa uintptr
	hr, _, _ := syscall.SyscallN(rng.vtbl[10], uintptr(unsafe.Pointer(rng)), uintptr(unsafe.Pointer(&sa)))
	if int32(hr) < 0 || sa == 0 {
		return CaretPos{}, false
	}
	defer safeArrayDestroy.Call(sa)

	var lBound, uBound int32
	if hrL, _, _ := safeArrayGetLBound.Call(sa, 1, uintptr(unsafe.Pointer(&lBound))); int32(hrL) < 0 {
		return CaretPos{}, false
	}
	if hrU, _, _ := safeArrayGetUBound.Call(sa, 1, uintptr(unsafe.Pointer(&uBound))); int32(hrU) < 0 {
		return CaretPos{}, false
	}
	count := int(uBound - lBound + 1)
	if count < 4 {
		return CaretPos{}, false
	}

	var dataPtr uintptr
	if hrA, _, _ := safeArrayAccessData.Call(sa, uintptr(unsafe.Pointer(&dataPtr))); int32(hrA) < 0 || dataPtr == 0 {
		return CaretPos{}, false
	}
	defer safeArrayUnaccess.Call(sa)

	vals := unsafe.Slice((*float64)(unsafe.Pointer(dataPtr)), count)
	// Use the last rectangle in case selection spans multiple lines
	base := (count/4 - 1) * 4
	left, top, width, height := vals[base], vals[base+1], vals[base+2], vals[base+3]
	rw, rh := int(math.Round(width)), int(math.Round(height))
	if !isValidCaretSize(rw, rh) {
		return CaretPos{}, false
	}
	x := int(math.Round(left))
	if useRightEdge && width > 0 {
		x = int(math.Round(left + width))
	}
	y := int(math.Round(top))
	if x == 0 && y == 0 {
		return CaretPos{}, false
	}
	return buildCaretPos(x, y, rw, rh), true
}
