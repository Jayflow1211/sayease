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
	ctx, err := malgo.InitContext(nil, malgo.ContextConfig{}, nil)
	if err != nil {
		return nil, err
	}
	defer ctx.Free()
	defer ctx.Uninit()
	devs, err := ctx.Devices(malgo.Capture)
	if err != nil {
		return nil, err
	}
	out := make([]DeviceInfo, 0, len(devs))
	for _, d := range devs {
		out = append(out, DeviceInfo{
			ID:        d.ID,
			Name:      d.Name(),
			IsDefault: d.IsDefault != 0,
		})
	}
	return out, nil
}

type Capture struct {
	ctx        *malgo.AllocatedContext
	device     *malgo.Device
	deviceName string
	mu         sync.Mutex
	pcm        []float32
}

func (c *Capture) DeviceName() string { return c.deviceName }

// Start opens a fresh WASAPI capture stream (matching Chrome's getUserMedia).
// Pass preferredName == "" to use the current Windows default input device.
func Start(preferredName string) (*Capture, error) {
	ctx, err := malgo.InitContext(nil, malgo.ContextConfig{}, nil)
	if err != nil {
		return nil, err
	}
	capture := &Capture{ctx: ctx}
	config := malgo.DefaultDeviceConfig(malgo.Capture)
	config.Capture.Format = malgo.FormatS16
	config.Capture.Channels = 1
	config.SampleRate = 16000

	if devs, derr := ctx.Devices(malgo.Capture); derr == nil {
		var chosen *malgo.DeviceInfo
		if preferredName != "" {
			for i := range devs {
				if devs[i].Name() == preferredName {
					chosen = &devs[i]
					break
				}
			}
		}
		if chosen == nil {
			for i := range devs {
				if devs[i].IsDefault != 0 {
					chosen = &devs[i]
					break
				}
			}
		}
		if chosen != nil {
			capture.deviceName = chosen.Name()
			if preferredName != "" {
				config.Capture.DeviceID = chosen.ID.Pointer()
			}
		}
	}

	device, err := malgo.InitDevice(ctx.Context, config, malgo.DeviceCallbacks{
		Data: func(_, input []byte, frames uint32) {
			capture.append(input, frames)
		},
	})
	if err != nil {
		ctx.Uninit()
		ctx.Free()
		return nil, err
	}
	if err := device.Start(); err != nil {
		device.Uninit()
		ctx.Uninit()
		ctx.Free()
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

func (c *Capture) Stop() ([]float32, error) {
	if c.device == nil {
		return nil, fmt.Errorf("capture is not running")
	}
	c.device.Stop()
	c.device.Uninit()
	c.ctx.Uninit()
	c.ctx.Free()
	c.device = nil
	c.mu.Lock()
	defer c.mu.Unlock()
	out := append([]float32(nil), c.pcm...)
	c.pcm = nil
	return out, nil
}
