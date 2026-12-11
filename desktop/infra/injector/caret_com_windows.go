//go:build windows

package injector

import (
	"syscall"
	"unsafe"
)

func callRelease(acc *iUnknown) {
	if acc == nil || acc.vtbl == nil || acc.vtbl.Release == 0 {
		return
	}
	_, _, _ = syscall.SyscallN(acc.vtbl.Release, uintptr(unsafe.Pointer(acc)))
}

func callAccLocation(acc *iUnknown, x, y, w, h *int32, vChild *variant64) (uintptr, uintptr, syscall.Errno) {
	return syscall.SyscallN(
		acc.vtbl.AccLocation,
		uintptr(unsafe.Pointer(acc)),
		uintptr(unsafe.Pointer(x)),
		uintptr(unsafe.Pointer(y)),
		uintptr(unsafe.Pointer(w)),
		uintptr(unsafe.Pointer(h)),
		uintptr(unsafe.Pointer(vChild)),
	)
}
