package remote

import (
	"bytes"
	"encoding/binary"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestEncodeUploadAudioUsesLosslessFLACForNormalClips(t *testing.T) {
	pcm := make([]float32, 16000*5)
	for i := range pcm {
		pcm[i] = float32(0.25 * math.Sin(2*math.Pi*440*float64(i)/16000.0))
	}
	wav := encodeWAV16k(pcm)
	data, contentType := encodeUploadAudio(pcm)
	if contentType != "audio/flac" {
		t.Fatalf("expected audio/flac, got %q", contentType)
	}
	if len(data) < 42 || string(data[0:4]) != "fLaC" {
		t.Fatalf("expected valid fLaC stream header")
	}
	if len(data) >= len(wav) {
		t.Fatalf("expected FLAC (%d bytes) smaller than PCM WAV (%d bytes)", len(data), len(wav))
	}
	t.Logf("5s sine: pcm_wav=%d bytes -> flac=%d bytes (%.2fx smaller)", len(wav), len(data), float64(len(wav))/float64(len(data)))
}

func TestEncodeFLAC16kBitExactRoundTripWithFFmpeg(t *testing.T) {
	ffmpeg, err := exec.LookPath("ffmpeg")
	if err != nil {
		t.Skip("ffmpeg not installed; skipping bit-exact decode verification")
	}
	wavPath := filepath.Join("..", "..", "..", "..", "eval", "datasets", "asr", "seo-playbook-transcript-summary-2.wav")
	wavBytes, err := os.ReadFile(wavPath)
	if err != nil {
		t.Fatalf("read test wav: %v", err)
	}
	rawPCM := wavBytes[44:]
	pcm := make([]float32, len(rawPCM)/2)
	expected := make([]byte, len(pcm)*2)
	for i := range pcm {
		s := int16(binary.LittleEndian.Uint16(rawPCM[i*2:]))
		pcm[i] = float32(s) / 32767.0
		// Match encodeFLAC16k quantization rounding exactly.
		v := int16(pcm[i] * 32767)
		binary.LittleEndian.PutUint16(expected[i*2:], uint16(v))
	}

	flacBytes := encodeFLAC16k(pcm)
	tmpFlac := filepath.Join(t.TempDir(), "out.flac")
	if err := os.WriteFile(tmpFlac, flacBytes, 0o600); err != nil {
		t.Fatal(err)
	}
	cmd := exec.Command(ffmpeg, "-v", "error", "-i", tmpFlac, "-f", "s16le", "-ac", "1", "-ar", "16000", "-")
	decoded, err := cmd.Output()
	if err != nil {
		t.Fatalf("ffmpeg failed to decode FLAC: %v", err)
	}
	if !bytes.Equal(decoded, expected) {
		t.Fatalf("FLAC round-trip mismatch: decoded=%d bytes, expected=%d bytes", len(decoded), len(expected))
	}
	t.Logf("summary-2 (56.9s): wav=%d bytes -> pure-Go flac=%d bytes (%.2fx smaller, bit-exact!)", len(wavBytes), len(flacBytes), float64(len(wavBytes))/float64(len(flacBytes)))
}

func TestEncodeUploadAudioFallsBackToMuLawForVeryLongClips(t *testing.T) {
	// Random-like full-scale noise cannot compress well even in FLAC, so 280s exceeds maxUploadBytes.
	pcm := make([]float32, 16000*280)
	var x uint32 = 0x12345678
	for i := range pcm {
		x ^= x << 13
		x ^= x >> 17
		x ^= x << 5
		pcm[i] = float32(int32(x)) / 2147483648.0
	}
	data, contentType := encodeUploadAudio(pcm)
	if contentType != "audio/wav" {
		t.Fatalf("expected audio/wav fallback, got %q", contentType)
	}
	formatTag := binary.LittleEndian.Uint16(data[20:22])
	if formatTag != 7 {
		t.Fatalf("expected WAVE_FORMAT_MULAW (7) fallback, got %d", formatTag)
	}
	if len(data) >= 4_500_000 {
		t.Fatalf("expected fallback payload under server 4.5 MB cap, got %d bytes", len(data))
	}
}
