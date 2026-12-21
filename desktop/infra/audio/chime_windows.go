//go:build windows

package audio

import (
	"encoding/binary"
	"math"
	"sync"

	"github.com/gen2brain/malgo"
)

const chimeSampleRate = 44100

// playbackIdleCloseSec is how long the playback stream stays open after the last
// sound. Opening a WASAPI stream can take a second or more on some devices, so
// keeping it open between dictations makes the start chime instant. Raise it to
// stay open longer; the stream renders silence, so CPU use is negligible.
const playbackIdleCloseSec = 300

type toneNote struct {
	freq    float64
	startMs int
	durMs   int
	amp     float64
}

var (
	chimeInitOnce sync.Once
	readySamples  []float64
	startSamples  []float64
	doneSamples   []float64

	player = &synthPlayer{}
)

func initChimes() {
	chimeInitOnce.Do(func() {
		// 1. App ready: warm ascending C5 -> E5 -> G5 soft chime (~390ms)
		readySamples = buildToneSamples([]toneNote{
			{freq: 523.25, startMs: 0, durMs: 180, amp: 0.18},
			{freq: 659.25, startMs: 80, durMs: 190, amp: 0.18},
			{freq: 783.99, startMs: 160, durMs: 220, amp: 0.20},
		}, 390)

		// 2. Start recording: crisp gentle upward two-tone (~130ms)
		startSamples = buildToneSamples([]toneNote{
			{freq: 520, startMs: 0, durMs: 65, amp: 0.22},
			{freq: 740, startMs: 42, durMs: 80, amp: 0.24},
		}, 130)

		// 3. Completion resolve: bright harmonic resolve (~150ms) synced with 100% fill
		doneSamples = buildToneSamples([]toneNote{
			{freq: 659.25, startMs: 0, durMs: 75, amp: 0.22},
			{freq: 880.00, startMs: 45, durMs: 100, amp: 0.24},
		}, 150)
	})
}

func buildToneSamples(notes []toneNote, totalMs int) []float64 {
	totalSamples := chimeSampleRate * totalMs / 1000
	mix := make([]float64, totalSamples)
	for _, n := range notes {
		startIdx := chimeSampleRate * n.startMs / 1000
		durSamples := chimeSampleRate * n.durMs / 1000
		attack := chimeSampleRate * 8 / 1000 // 8ms smooth cosine fade-in
		if attack < 1 {
			attack = 1
		}
		for i := 0; i < durSamples && startIdx+i < totalSamples; i++ {
			t := float64(i) / float64(chimeSampleRate)
			env := math.Exp(-4.6 * float64(i) / float64(durSamples))
			if i < attack {
				env *= 0.5 * (1 - math.Cos(math.Pi*float64(i)/float64(attack)))
			}
			wave := math.Sin(2*math.Pi*n.freq*t) + 0.18*math.Sin(2*math.Pi*n.freq*2*t)
			mix[startIdx+i] += wave * env * n.amp
		}
	}
	return mix
}

// synthPlayer drives a single low-latency WASAPI playback stream so chimes start
// in <10ms and the processing sound stays phase-locked to the visual progress bar.
type synthPlayer struct {
	mu       sync.Mutex
	device   *malgo.Device
	running  bool
	starting bool
	keepWarm bool
	gen      uint64

	// One-shot chime buffer (e.g. start / done / ready)
	oneShot    []float64
	oneShotPos int

	// Real-time progress-coupled short tone (constant pitch, no pitch shift)
	progressActive bool
	progressVal    float64 // [0, 1]
	smoothProg     float64
	tonePhase1     float64
	tonePhase2     float64
	cycleSample    int

	// Smooth fade-out on FinishProgressSound / StopSound to prevent speaker clicks
	fadeOutRem   int
	fadeOutTotal int
	idleFrames   int
}

// ensureStartedAsyncLocked opens the WASAPI playback stream in the background
// so PlayStart / StartProgressSound never block the UI or progress bar animation.
func (p *synthPlayer) ensureStartedAsyncLocked() {
	if p.running || p.starting {
		return
	}
	p.starting = true
	startGen := p.gen
	go func() {
		ctx, err := getSharedContext()
		if err != nil {
			p.mu.Lock()
			p.starting = false
			p.mu.Unlock()
			return
		}
		cfg := malgo.DefaultDeviceConfig(malgo.Playback)
		cfg.Playback.Format = malgo.FormatS16
		cfg.Playback.Channels = 2
		cfg.SampleRate = chimeSampleRate
		cfg.PeriodSizeInMilliseconds = 10

		dev, err := malgo.InitDevice(ctx.Context, cfg, malgo.DeviceCallbacks{
			Data: p.renderCallback,
		})
		if err != nil {
			p.mu.Lock()
			p.starting = false
			p.mu.Unlock()
			return
		}
		if err := dev.Start(); err != nil {
			dev.Uninit()
			p.mu.Lock()
			p.starting = false
			p.mu.Unlock()
			return
		}

		p.mu.Lock()
		p.starting = false
		needAudio := p.keepWarm || p.progressActive || (p.oneShot != nil && p.oneShotPos < len(p.oneShot)) || p.fadeOutRem > 0
		if !needAudio && p.gen != startGen {
			p.mu.Unlock()
			dev.Stop()
			dev.Uninit()
			return
		}
		p.device = dev
		p.running = true
		p.idleFrames = 0
		p.mu.Unlock()
	}()
}

func (p *synthPlayer) scheduleStopAsync(expectedGen uint64) {
	go func() {
		p.mu.Lock()
		if p.gen != expectedGen || !p.running || p.device == nil {
			p.mu.Unlock()
			return
		}
		if p.keepWarm || p.progressActive || (p.oneShot != nil && p.oneShotPos < len(p.oneShot)) || p.fadeOutRem > 0 {
			p.mu.Unlock()
			return
		}
		dev := p.device
		p.device = nil
		p.running = false
		p.mu.Unlock()

		dev.Stop()
		dev.Uninit()
	}()
}

func (p *synthPlayer) renderCallback(output, _ []byte, frameCount uint32) {
	p.mu.Lock()
	defer p.mu.Unlock()

	n := int(frameCount)
	if n*4 > len(output) {
		n = len(output) / 4
	}
	anyAudio := false
	const (
		// Standard short tone, same length as the start chime (~130ms).
		fadeInSamples  = chimeSampleRate * 8 / 1000   // 8ms cosine fade-in
		holdEndSamples = chimeSampleRate * 50 / 1000  // 42ms steady tone
		toneDurSamples = chimeSampleRate * 130 / 1000 // 80ms cosine fade-out
		cycleSamples   = chimeSampleRate * 380 / 1000 // 250ms quiet gap before the next tone
		baseFreq       = 329.63                       // Warm, neutral E4 fundamental (clear on laptop speakers, constant pitch)
		fifthFreq      = 493.88                       // Soft B4 warmth (0.18 ratio)
	)

	for i := 0; i < n; i++ {
		var sample float64

		// 1. Constant-pitch short progress tone
		if p.progressActive || p.fadeOutRem > 0 {
			anyAudio = true
			p.smoothProg += (p.progressVal - p.smoothProg) * 0.0012

			p.tonePhase1 += 2 * math.Pi * baseFreq / float64(chimeSampleRate)
			if p.tonePhase1 > 2*math.Pi {
				p.tonePhase1 -= 2 * math.Pi
			}
			p.tonePhase2 += 2 * math.Pi * fifthFreq / float64(chimeSampleRate)
			if p.tonePhase2 > 2*math.Pi {
				p.tonePhase2 -= 2 * math.Pi
			}

			var env float64
			cs := p.cycleSample
			switch {
			case cs < fadeInSamples:
				u := float64(cs) / float64(fadeInSamples)
				env = 0.5 * (1 - math.Cos(math.Pi*u))
			case cs < holdEndSamples:
				env = 1.0
			case cs < toneDurSamples:
				u := float64(cs-holdEndSamples) / float64(toneDurSamples-holdEndSamples)
				env = 0.5 * (1 + math.Cos(math.Pi*u))
			default:
				env = 0
			}
			p.cycleSample++
			if p.cycleSample >= cycleSamples {
				p.cycleSample = 0
			}

			amp := (0.12 + 0.05*p.smoothProg) * env
			synthOut := (math.Sin(p.tonePhase1) + 0.18*math.Sin(p.tonePhase2)) * amp
			if p.fadeOutRem > 0 {
				synthOut *= float64(p.fadeOutRem) / float64(p.fadeOutTotal)
				p.fadeOutRem--
			}
			sample += synthOut
		}

		// 2. One-shot chime (start / done / ready) — mixes seamlessly on same stream
		if p.oneShot != nil && p.oneShotPos < len(p.oneShot) {
			anyAudio = true
			sample += p.oneShot[p.oneShotPos]
			p.oneShotPos++
			if p.oneShotPos >= len(p.oneShot) {
				p.oneShot = nil
				p.oneShotPos = 0
			}
		}

		if sample > 0.95 {
			sample = 0.95
		} else if sample < -0.95 {
			sample = -0.95
		}
		v := uint16(int16(sample * 32767))
		binary.LittleEndian.PutUint16(output[i*4:], v)
		binary.LittleEndian.PutUint16(output[i*4+2:], v)
	}

	if anyAudio || p.keepWarm {
		p.idleFrames = 0
	} else {
		p.idleFrames += n
		// Close the playback device only after a long idle period (see playbackIdleCloseSec).
		if p.idleFrames >= chimeSampleRate*playbackIdleCloseSec {
			p.scheduleStopAsync(p.gen)
		}
	}
}

func (p *synthPlayer) playOneShot(samples []float64) {
	if len(samples) == 0 {
		return
	}
	p.mu.Lock()
	p.gen++
	p.oneShot = samples
	p.oneShotPos = 0
	p.idleFrames = 0
	p.ensureStartedAsyncLocked()
	p.mu.Unlock()
}

func (p *synthPlayer) startProgress(initial float32) {
	p.mu.Lock()
	p.gen++
	p.progressActive = true
	p.progressVal = float64(initial)
	p.smoothProg = float64(initial)
	p.tonePhase1 = 0
	p.tonePhase2 = 0
	p.cycleSample = 0
	p.fadeOutRem = 0
	p.idleFrames = 0
	p.ensureStartedAsyncLocked()
	p.mu.Unlock()
}

func (p *synthPlayer) setProgress(progress float32) {
	p.mu.Lock()
	if p.progressActive {
		v := float64(progress)
		if v < 0 {
			v = 0
		} else if v > 1 {
			v = 1
		}
		p.progressVal = v
	}
	p.mu.Unlock()
}

func (p *synthPlayer) finishProgress(done []float64) {
	p.mu.Lock()
	p.gen++
	p.keepWarm = false
	if p.progressActive {
		p.progressActive = false
		p.fadeOutTotal = chimeSampleRate * 30 / 1000
		p.fadeOutRem = p.fadeOutTotal
	}
	p.oneShot = done
	p.oneShotPos = 0
	p.idleFrames = 0
	p.ensureStartedAsyncLocked()
	p.mu.Unlock()
}

func (p *synthPlayer) stop() {
	p.mu.Lock()
	p.gen++
	p.keepWarm = false
	if p.progressActive {
		p.progressActive = false
		p.fadeOutTotal = chimeSampleRate * 30 / 1000
		p.fadeOutRem = p.fadeOutTotal
	}
	p.oneShot = nil
	p.oneShotPos = 0
	p.mu.Unlock()
}

func PlayReady(muted bool) {
	if muted {
		return
	}
	initChimes()
	player.playOneShot(readySamples)
}

func PlayStart(muted bool) {
	if muted {
		return
	}
	initChimes()
	// Keep the WASAPI playback stream warm while the user is speaking so
	// StartProgressSound begins in <10ms in exact lockstep with the progress bar.
	player.mu.Lock()
	player.keepWarm = true
	player.mu.Unlock()
	player.playOneShot(startSamples)
}

// PrepareSound opens the playback stream ahead of time (for example on key-down)
// so PlayStart is audible within ~10ms instead of waiting for the device to open.
// Call StopSound to release it if no chime follows.
func PrepareSound(muted bool) {
	if muted {
		return
	}
	initChimes()
	player.mu.Lock()
	player.keepWarm = true
	player.ensureStartedAsyncLocked()
	player.mu.Unlock()
}

// StartProgressSound begins the real-time progress-coupled processing tone.
func StartProgressSound(initial float32, muted bool) {
	if muted {
		return
	}
	initChimes()
	player.startProgress(initial)
}

// SetProgressSound updates the live pitch & pace of the processing tone in [0, 1].
func SetProgressSound(progress float32) {
	player.setProgress(progress)
}

// PlayProgressStep is kept for compatibility and updates the live progress sound.
func PlayProgressStep(progress float32, muted bool) {
	if muted {
		return
	}
	initChimes()
	player.setProgress(progress)
}

// FinishProgressSound seamlessly resolves the progress tone into the completion
// chord on the exact same open audio stream (0ms lag) and stops cleanly after.
func FinishProgressSound(muted bool) {
	if muted {
		player.stop()
		return
	}
	initChimes()
	player.finishProgress(doneSamples)
}

// PlayDone plays the quick completion chord synced with the 100% progress sweep.
func PlayDone(muted bool) {
	if muted {
		return
	}
	initChimes()
	player.finishProgress(doneSamples)
}

func StopSound() {
	player.stop()
}
