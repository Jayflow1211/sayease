//go:build darwin

package audio

// PlayReady is a compile stub until macOS chimes are implemented.
func PlayReady(bool) {}

// PlayStart is a compile stub.
func PlayStart(bool) {}

// PrepareSound is a compile stub.
func PrepareSound(bool) {}

// StartProgressSound is a compile stub.
func StartProgressSound(float32, bool) {}

// SetProgressSound is a compile stub.
func SetProgressSound(float32) {}

// PlayProgressStep is a compile stub.
func PlayProgressStep(float32, bool) {}

// FinishProgressSound is a compile stub.
func FinishProgressSound(bool) {}

// PlayDone is a compile stub.
func PlayDone(bool) {}

// StopSound is a compile stub.
func StopSound() {}
