package core

import (
	"context"
	"errors"
	"strings"
	"sync"
	"testing"
	"time"
)

type fakeRawASR struct {
	mu      sync.Mutex
	calls   int
	outputs []string
	failAt  int
}

func (f *fakeRawASR) Name() string { return "fake_raw" }

func (f *fakeRawASR) Transcribe(_ context.Context, _ TranscribeRequest) (TranscribeResult, error) {
	f.mu.Lock()
	idx := f.calls
	f.calls++
	fail := f.failAt > 0 && idx+1 == f.failAt
	var out string
	if idx < len(f.outputs) {
		out = f.outputs[idx]
	}
	f.mu.Unlock()
	if fail {
		return TranscribeResult{}, errors.New("transient error")
	}
	return TranscribeResult{Text: out}, nil
}

type fakeFormatter struct {
	gotText string
	out     string
	err     error
}

func (f *fakeFormatter) FormatText(_ context.Context, text, _, _ string, _ []string) (string, error) {
	f.gotText = text
	if f.err != nil {
		return "", f.err
	}
	return f.out, nil
}

func TestSilenceChunkerCutsAtPauseAndRespectsMaxCap(t *testing.T) {
	c := NewSilenceChunker()
	// 13s of speech + 0.6s silence -> should cut inside the silence pause.
	pcm := make([]float32, 16000*13+9600)
	for i := 0; i < 16000*13; i++ {
		pcm[i] = 0.2
	}
	chunk, ok := c.NextChunk(pcm)
	if !ok {
		t.Fatal("expected chunk at silence pause")
	}
	if len(chunk) < 16000*12 || len(chunk) >= len(pcm) {
		t.Fatalf("unexpected chunk length %d (total %d)", len(chunk), len(pcm))
	}
	if c.Committed() != len(chunk) {
		t.Fatalf("expected committed=%d, got %d", len(chunk), c.Committed())
	}

	// Short pause (200ms) or soft speech (0.008 RMS) must NOT trigger a cut.
	cSoft := NewSilenceChunker()
	soft := make([]float32, 16000*14)
	for i := range soft {
		soft[i] = 0.008
	}
	if _, ok := cSoft.NextChunk(soft); ok {
		t.Fatal("expected soft speech (0.008 RMS) not to be treated as silence")
	}

	// 26s of continuous speech with no pause -> force-cuts <= 25s.
	c2 := NewSilenceChunker()
	loud := make([]float32, 16000*26)
	for i := range loud {
		loud[i] = 0.2
	}
	forced, ok := c2.NextChunk(loud)
	if !ok {
		t.Fatal("expected forced chunk at max cap")
	}
	if len(forced) > 16000*25 {
		t.Fatalf("forced chunk exceeded 25s cap: %d", len(forced))
	}
}

func TestStreamSessionSkipsShortClipsAndJoinsLongChunks(t *testing.T) {
	// Short clip (< 12s) -> used=false, zero ASR calls.
	rawShort := &fakeRawASR{}
	fmtShort := &fakeFormatter{}
	ss := NewStreamSession(context.Background(), rawShort, fmtShort, TranscribeRequest{Language: "auto"})
	shortPCM := make([]float32, 16000*8)
	ss.Poll(func(off int) []float32 { return shortPCM[off:] })
	_, used, err := ss.Finish(context.Background(), shortPCM, TranscribeRequest{Language: "auto"})
	if err != nil || used || rawShort.calls != 0 {
		t.Fatalf("expected unused short session, used=%v calls=%d err=%v", used, rawShort.calls, err)
	}

	// Long clip with 1 mid-speech chunk + voiced tail -> 2 ASR calls + 1 format call.
	raw := &fakeRawASR{outputs: []string{"first part of sentence", "second part"}}
	fmtr := &fakeFormatter{out: "First part of sentence second part."}
	long := NewStreamSession(context.Background(), raw, fmtr, TranscribeRequest{Language: "auto"})
	buf := make([]float32, 16000*13+9600)
	for i := 0; i < 16000*13; i++ {
		buf[i] = 0.2
	}
	long.Poll(func(off int) []float32 { return buf[off:] })
	// Append 2s more voiced speech after the pause.
	tail := make([]float32, 16000*2)
	for i := range tail {
		tail[i] = 0.2
	}
	buf = append(buf, tail...)
	res, used, err := long.Finish(context.Background(), buf, TranscribeRequest{Language: "auto"})
	if err != nil || !used {
		t.Fatalf("expected streamed finish to succeed, used=%v err=%v", used, err)
	}
	if !strings.Contains(fmtr.gotText, "first part of sentence second part") {
		t.Fatalf("unexpected joined transcript sent to formatter: %q", fmtr.gotText)
	}
	if res.Text != "First part of sentence second part." {
		t.Fatalf("unexpected formatted text: %q", res.Text)
	}
}

func TestStreamSessionRetriesFailedChunkOnce(t *testing.T) {
	raw := &fakeRawASR{failAt: 1, outputs: []string{"fail", "recovered chunk"}}
	fmtr := &fakeFormatter{out: "Recovered chunk."}
	ss := NewStreamSession(context.Background(), raw, fmtr, TranscribeRequest{Language: "auto"})
	buf := make([]float32, 16000*13+9600)
	for i := 0; i < 16000*13; i++ {
		buf[i] = 0.2
	}
	ss.Poll(func(off int) []float32 { return buf[off:] })
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	res, used, err := ss.Finish(ctx, buf, TranscribeRequest{Language: "auto"})
	if err != nil || !used || res.Text != "Recovered chunk." {
		t.Fatalf("expected retry to recover, used=%v err=%v text=%q", used, err, res.Text)
	}
	if raw.calls != 2 {
		t.Fatalf("expected 2 attempts (1 fail + 1 retry), got %d", raw.calls)
	}
}

func TestStreamSessionRecordsFormatErrorInMeta(t *testing.T) {
	raw := &fakeRawASR{outputs: []string{"raw chunk text"}}
	fmtr := &fakeFormatter{err: errors.New("remote format status 429: limit")}
	ss := NewStreamSession(context.Background(), raw, fmtr, TranscribeRequest{Language: "auto"})
	buf := make([]float32, 16000*13+9600)
	for i := 0; i < 16000*13; i++ {
		buf[i] = 0.2
	}
	ss.Poll(func(off int) []float32 { return buf[off:] })
	res, used, err := ss.Finish(context.Background(), buf, TranscribeRequest{Language: "auto"})
	if err != nil || !used {
		t.Fatalf("expected raw fallback without hard error, used=%v err=%v", used, err)
	}
	if res.Text != "raw chunk text" {
		t.Fatalf("expected raw text preserved, got %q", res.Text)
	}
	if !strings.Contains(res.Meta, "format_err=") || !strings.Contains(res.Meta, "429") {
		t.Fatalf("expected format error logged in meta, got %q", res.Meta)
	}
}
