//go:build windows

package audio

import (
	"bytes"
	"encoding/binary"
	"math"
	"sync"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	sndAsync  = 0x0001
	sndNoDef  = 0x0002
	sndMemory = 0x0004
	sndLoop   = 0x0008
	sndPurge  = 0x0040
)

var (
	winmm      = windows.NewLazySystemDLL("winmm.dll")
	playSoundW = winmm.NewProc("PlaySoundW")

	chimeMu         sync.Mutex
	readyWav        []byte
	startWav        []byte
	pulseStepsWav   [][]byte
	doneWav         []byte
	chimeInitOnce   sync.Once
	activeSoundBuf  []byte
)

func initChimes() {
	chimeInitOnce.Do(func() {
		// 1. App ready: warm ascending C5 -> E5 -> G5 soft chime (~340ms)
		readyWav = buildChimeWAV([]toneNote{
			{freq: 523.25, startMs: 0, durMs: 180, amp: 0.16},
			{freq: 659.25, startMs: 80, durMs: 190, amp: 0.16},
			{freq: 783.99, startMs: 160, durMs: 220, amp: 0.18},
		}, 390)

		// 2. Start recording: crisp gentle upward two-tone (~120ms)
		startWav = buildChimeWAV([]toneNote{
			{freq: 520, startMs: 0, durMs: 65, amp: 0.20},
			{freq: 740, startMs: 42, durMs: 80, amp: 0.22},
		}, 130)

		// 3. Progress-matched soft harmonic steps (subtle ascending pentatonic notes
		//    triggered in sync with visual fill progress from 0% -> 95%)
		stepFreqs := []float64{440.00, 493.88, 554.37, 659.25, 739.99}
		pulseStepsWav = make([][]byte, len(stepFreqs))
		for i, f := range stepFreqs {
			pulseStepsWav[i] = buildChimeWAV([]toneNote{
				{freq: f, startMs: 0, durMs: 135, amp: 0.09},
			}, 150)
		}

		// 4. Completion resolve: bright harmonic resolve (~145ms) synced with 100% fill
		doneWav = buildChimeWAV([]toneNote{
			{freq: 659.25, startMs: 0, durMs: 70, amp: 0.18},
			{freq: 880.00, startMs: 45, durMs: 95, amp: 0.20},
		}, 145)
	})
}

type toneNote struct {
	freq    float64
	startMs int
	durMs   int
	amp     float64
}

func buildChimeWAV(notes []toneNote, totalMs int) []byte {
	const sr = 44100
	totalSamples := sr * totalMs / 1000
	mix := make([]float64, totalSamples)

	for _, n := range notes {
		startIdx := sr * n.startMs / 1000
		durSamples := sr * n.durMs / 1000
		attack := sr * 8 / 1000 // 8ms smooth fade-in
		if attack < 1 {
			attack = 1
		}
		for i := 0; i < durSamples && startIdx+i < totalSamples; i++ {
			t := float64(i) / float64(sr)
			env := math.Exp(-5.2 * float64(i) / float64(durSamples))
			if i < attack {
				env *= 0.5 * (1 - math.Cos(math.Pi*float64(i)/float64(attack)))
			}
			wave := math.Sin(2*math.Pi*n.freq*t) + 0.18*math.Sin(2*math.Pi*n.freq*2*t)
			mix[startIdx+i] += wave * env * n.amp
		}
	}

	dataSize := uint32(totalSamples * 2)
	buf := bytes.NewBuffer(make([]byte, 0, 44+int(dataSize)))
	buf.WriteString("RIFF")
	_ = binary.Write(buf, binary.LittleEndian, uint32(36+dataSize))
	buf.WriteString("WAVE")
	buf.WriteString("fmt ")
	_ = binary.Write(buf, binary.LittleEndian, uint32(16))
	_ = binary.Write(buf, binary.LittleEndian, uint16(1))
	_ = binary.Write(buf, binary.LittleEndian, uint16(1))
	_ = binary.Write(buf, binary.LittleEndian, uint32(sr))
	_ = binary.Write(buf, binary.LittleEndian, uint32(sr*2))
	_ = binary.Write(buf, binary.LittleEndian, uint16(2))
	_ = binary.Write(buf, binary.LittleEndian, uint16(16))
	buf.WriteString("data")
	_ = binary.Write(buf, binary.LittleEndian, dataSize)
	for _, s := range mix {
		if s > 0.95 {
			s = 0.95
		} else if s < -0.95 {
			s = -0.95
		}
		_ = binary.Write(buf, binary.LittleEndian, int16(s*32767))
	}
	return buf.Bytes()
}

func playBytes(wav []byte, loop bool) {
	if len(wav) == 0 {
		return
	}
	chimeMu.Lock()
	defer chimeMu.Unlock()
	flags := uintptr(sndMemory | sndAsync | sndNoDef)
	if loop {
		flags |= sndLoop
	}
	activeSoundBuf = wav
	playSoundW.Call(uintptr(unsafe.Pointer(&wav[0])), 0, flags)
}

func StopSound() {
	chimeMu.Lock()
	activeSoundBuf = nil
	playSoundW.Call(0, 0, sndPurge)
	chimeMu.Unlock()
}

func PlayReady(muted bool) {
	if muted {
		return
	}
	initChimes()
	playBytes(readyWav, false)
}

func PlayStart(muted bool) {
	if muted {
		return
	}
	initChimes()
	playBytes(startWav, false)
}

// PlayProgressStep plays a subtle ascending harmonic pulse scaled to the
// current visual processing progress in [0, 1].
func PlayProgressStep(progress float32, muted bool) {
	if muted {
		return
	}
	initChimes()
	if len(pulseStepsWav) == 0 {
		return
	}
	idx := int(progress * float32(len(pulseStepsWav)))
	if idx < 0 {
		idx = 0
	}
	if idx >= len(pulseStepsWav) {
		idx = len(pulseStepsWav) - 1
	}
	playBytes(pulseStepsWav[idx], false)
}

// PlayDone plays the quick completion chord synced with the 100% progress sweep.
func PlayDone(muted bool) {
	if muted {
		return
	}
	initChimes()
	playBytes(doneWav, false)
}
