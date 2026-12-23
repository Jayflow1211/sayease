//go:build darwin

package audio

import "errors"

// DeviceInfo is one input device. The macOS capture path fills this in Phase 3.
type DeviceInfo struct {
	Name      string
	IsDefault bool
}

// Capture is a compile stub until CoreAudio capture is implemented.
type Capture struct {
	deviceName string
}

// ListDevices is a compile stub.
func ListDevices() ([]DeviceInfo, error) {
	return nil, errors.New("audio devices are not implemented on macOS yet")
}

// DeviceName returns the device this capture was opened with.
func (c *Capture) DeviceName() string {
	if c == nil {
		return ""
	}
	return c.deviceName
}

// Start is a compile stub.
func Start(string) (*Capture, error) {
	return nil, errors.New("microphone capture is not implemented on macOS yet")
}

// Level is a compile stub.
func (c *Capture) Level() float32 { return 0 }

// Bands is a compile stub.
func (c *Capture) Bands(bars int) []float32 {
	if bars < 1 {
		bars = 1
	}
	return make([]float32, bars)
}

// Stop is a compile stub.
func (c *Capture) Stop() ([]float32, error) { return nil, nil }

// Warmup is a compile stub.
func Warmup() {}
