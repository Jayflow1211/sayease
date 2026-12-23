//go:build darwin

package singleinstance

// Lock is a no-op handle until the macOS single-instance lock is implemented.
type Lock uintptr

// Acquire is a compile stub. Phase 3 replaces it with a real macOS lock.
func Acquire(string) (Lock, bool) { return 1, true }

// Release is a compile stub.
func Release(Lock) {}
