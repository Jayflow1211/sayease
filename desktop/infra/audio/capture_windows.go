//go:build windows

package audio

import (
	"fmt"
	"sync"

	"github.com/gen2brain/malgo"
)

type DeviceInfo struct {
	ID        malgo.DeviceID
	Name      string
	IsDefault bool
}

func ListDevices() ([]DeviceInfo, error) {
	return getCaptureDevices(true)
}

type Capture struct {
	device     *malgo.Device
	deviceName string
	mu         sync.Mutex
	stopped    bool
	pcm        []float32
}

func (c *Capture) DeviceName() string { return c.deviceName }

// Start opens a WASAPI capture stream on the shared pre-warmed context.
// Pass preferredName == "" to use the current Windows default input device.
func Start(preferredName string) (*Capture, error) {
	ctx, err := getSharedContext()
	if err != nil {
		return nil, err
	}
	capture := &Capture{pcm: make([]float32, 0, 16000*8)}
	config := malgo.DefaultDeviceConfig(malgo.Capture)
	config.Capture.Format = malgo.FormatS16
	config.Capture.Channels = 1
	config.SampleRate = 16000
	config.PeriodSizeInMilliseconds = 20

	selectDevice := func(refresh bool) {
		devs, derr := getCaptureDevices(refresh)
		if derr != nil {
			return
		}
		var chosen *DeviceInfo
		if preferredName != "" {
			for i := range devs {
				if devs[i].Name == preferredName {
					chosen = &devs[i]
					break
				}
			}
		}
		if chosen == nil {
			for i := range devs {
				if devs[i].IsDefault {
					chosen = &devs[i]
					break
				}
			}
		}
		if chosen != nil {
			capture.deviceName = chosen.Name
			if preferredName != "" {
				config.Capture.DeviceID = chosen.ID.Pointer()
			}
		}
	}

	selectDevice(false)

	open := func() (*malgo.Device, error) {
		device, derr := malgo.InitDevice(ctx.Context, config, malgo.DeviceCallbacks{
			Data: func(_, input []byte, frames uint32) {
				capture.append(input, frames)
			},
		})
		if derr != nil {
			return nil, derr
		}
		if serr := device.Start(); serr != nil {
			device.Uninit()
			return nil, serr
		}
		return device, nil
	}

	device, err := open()
	if err != nil && preferredName != "" {
		// Cached device ID may be stale after unplug/replug; refresh once and retry.
		config.Capture.DeviceID = nil
		selectDevice(true)
		device, err = open()
	}
	if err != nil {
		return nil, err
	}
	capture.device = device
	return capture, nil
}

func (c *Capture) append(input []byte, frames uint32) {
	if frames == 0 || len(input) < 2 {
		return
	}
	count := int(frames)
	if count*2 > len(input) {
		count = len(input) / 2
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.stopped {
		return
	}
	for i := 0; i < count; i++ {
		sample := int16(uint16(input[i*2]) | uint16(input[i*2+1])<<8)
		c.pcm = append(c.pcm, float32(sample)/32768)
	}
}

func (c *Capture) Level() float32 {
	c.mu.Lock()
	defer c.mu.Unlock()
	if len(c.pcm) == 0 {
		return 0
	}
	start := len(c.pcm) - 1600
	if start < 0 {
		start = 0
	}
	return RMSLevel(c.pcm[start:])
}

func (c *Capture) Bands(bars int) []float32 {
	c.mu.Lock()
	defer c.mu.Unlock()
	return WindowBands(c.pcm, bars)
}

// SliceFrom returns a snapshot copy of captured samples starting at offset so
// background chunked ASR can read new audio without blocking the capture callback.
func (c *Capture) SliceFrom(offset int) []float32 {
	c.mu.Lock()
	defer c.mu.Unlock()
	if offset < 0 {
		offset = 0
	}
	if offset >= len(c.pcm) {
		return nil
	}
	out := make([]float32, len(c.pcm)-offset)
	copy(out, c.pcm[offset:])
	return out
}

func (c *Capture) Stop() ([]float32, error) {
	c.mu.Lock()
	dev := c.device
	if dev == nil {
		c.mu.Unlock()
		return nil, fmt.Errorf("capture is not running")
	}
	c.stopped = true
	c.device = nil
	out := c.pcm
	c.pcm = nil
	c.mu.Unlock()

	// Tear down the WASAPI capture handle asynchronously so the UI transitions
	// to the processing progress bar in <1ms with zero freeze.
	go func(d *malgo.Device) {
		d.Stop()
		d.Uninit()
	}(dev)
	return out, nil
}
