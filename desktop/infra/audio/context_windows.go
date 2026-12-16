//go:build windows

package audio

import (
	"sync"

	"github.com/gen2brain/malgo"
)

var (
	sharedMu      sync.Mutex
	sharedCtx     *malgo.AllocatedContext
	cachedDevices []DeviceInfo
	devicesLoaded bool
)

func getSharedContext() (*malgo.AllocatedContext, error) {
	sharedMu.Lock()
	defer sharedMu.Unlock()
	if sharedCtx != nil {
		return sharedCtx, nil
	}
	ctx, err := malgo.InitContext(nil, malgo.ContextConfig{}, nil)
	if err != nil {
		return nil, err
	}
	sharedCtx = ctx
	return sharedCtx, nil
}

// Warmup pre-initializes the shared WASAPI context, capture device list, and
// chime buffers at app startup so the first hotkey press starts in <15ms.
func Warmup() {
	initChimes()
	_, _ = ListDevices()
}

func getCaptureDevices(refresh bool) ([]DeviceInfo, error) {
	ctx, err := getSharedContext()
	if err != nil {
		return nil, err
	}
	sharedMu.Lock()
	if !refresh && devicesLoaded {
		out := append([]DeviceInfo(nil), cachedDevices...)
		sharedMu.Unlock()
		return out, nil
	}
	sharedMu.Unlock()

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
	sharedMu.Lock()
	cachedDevices = append([]DeviceInfo(nil), out...)
	devicesLoaded = true
	sharedMu.Unlock()
	return out, nil
}
