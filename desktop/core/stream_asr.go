package core

import (
	"context"
	"fmt"
	"math"
	"strings"
	"sync"
	"time"
)

const (
	streamSampleRate    = 16000
	streamFrameSamples  = 320                 // 20ms @ 16kHz
	streamMinChunk      = streamSampleRate * 12
	streamMaxChunk      = streamSampleRate * 25
	streamPauseFrames   = 20                  // 400ms continuous silence triggers a chunk cut
	streamQuietRMS      = 0.0045              // ~ -47 dBFS raw RMS (safe for Intel Smart Sound mics)
	streamPadSamples    = 2560                // 160ms kept on each side of a cut (matches audio.TrimSilence)
	streamMinTailFrames = 4                   // >= 80ms voiced audio required to upload tail
)

// SilenceChunker splits a growing 16kHz mono PCM slice into silence-aligned
// chunks while the user is still speaking so cloud ASR runs in parallel with speech.
type SilenceChunker struct {
	committed int
	minChunk  int
	maxChunk  int
}

// NewSilenceChunker returns a chunker with defaults tuned for 12–25s cloud ASR chunks.
func NewSilenceChunker() *SilenceChunker {
	return &SilenceChunker{
		minChunk: streamMinChunk,
		maxChunk: streamMaxChunk,
	}
}

// Committed returns the number of samples already emitted as chunks.
func (c *SilenceChunker) Committed() int {
	return c.committed
}

// NextChunk inspects samples starting at c.Committed() and returns the next chunk
// if a clean silence boundary (or max chunk cap) has been reached.
func (c *SilenceChunker) NextChunk(pending []float32) ([]float32, bool) {
	if len(pending) < c.minChunk {
		return nil, false
	}

	// Scan from minChunk onward for a >=240ms quiet pause so we never cut mid-word.
	quietRun := 0
	for off := c.minChunk; off+streamFrameSamples <= len(pending); off += streamFrameSamples {
		if frameRMS(pending[off:off+streamFrameSamples]) < streamQuietRMS {
			quietRun++
			if quietRun >= streamPauseFrames {
				cut := off + streamFrameSamples - streamPadSamples
				if cut <= 0 || cut > len(pending) {
					cut = off + streamFrameSamples
				}
				chunk := make([]float32, cut)
				copy(chunk, pending[:cut])
				c.committed += cut
				return chunk, true
			}
		} else {
			quietRun = 0
		}
	}

	// Hard cap: if the speaker never paused by 25s, cut at the quietest 20ms frame in the trailing 3s.
	if len(pending) >= c.maxChunk {
		searchStart := c.maxChunk - streamSampleRate*3
		if searchStart < c.minChunk {
			searchStart = c.minChunk
		}
		bestCut := c.maxChunk
		bestEnergy := math.MaxFloat64
		for off := searchStart; off+streamFrameSamples <= c.maxChunk; off += streamFrameSamples {
			var sum float64
			for _, s := range pending[off : off+streamFrameSamples] {
				v := float64(s)
				sum += v * v
			}
			if sum < bestEnergy {
				bestEnergy = sum
				bestCut = off + streamFrameSamples/2
			}
		}
		chunk := make([]float32, bestCut)
		copy(chunk, pending[:bestCut])
		c.committed += bestCut
		return chunk, true
	}

	return nil, false
}

func frameRMS(frame []float32) float64 {
	if len(frame) == 0 {
		return 0
	}
	var sum float64
	for _, s := range frame {
		v := float64(s)
		sum += v * v
	}
	return math.Sqrt(sum / float64(len(frame)))
}

func hasVoicedTail(pcm []float32) bool {
	if len(pcm) < streamFrameSamples*streamMinTailFrames {
		return false
	}
	voiced := 0
	for off := 0; off+streamFrameSamples <= len(pcm); off += streamFrameSamples {
		if frameRMS(pcm[off:off+streamFrameSamples]) >= streamQuietRMS {
			voiced++
			if voiced >= streamMinTailFrames {
				return true
			}
		}
	}
	return false
}

type streamChunkJob struct {
	pcm  []float32
	tail bool
}

// StreamSession dispatches silence-bounded ASR-only chunks while the user speaks,
// keeping at most one request in flight to avoid rate limits. When the user stops,
// only the short final tail plus one /v1/format pass remains.
type StreamSession struct {
	ctx       context.Context
	cancel    context.CancelFunc
	rawASR    Transcriber
	formatter TextFormatter
	baseReq   TranscribeRequest
	chunker   *SilenceChunker

	mu         sync.Mutex
	dispatched int
	closed     bool
	jobs       chan streamChunkJob
	done       chan struct{}
	parts      []string
	chunkErr   error
}

// NewStreamSession starts a background chunked-ASR session bound to parent.
func NewStreamSession(parent context.Context, rawASR Transcriber, formatter TextFormatter, req TranscribeRequest) *StreamSession {
	ctx, cancel := context.WithCancel(parent)
	s := &StreamSession{
		ctx:       ctx,
		cancel:    cancel,
		rawASR:    rawASR,
		formatter: formatter,
		baseReq:   req,
		chunker:   NewSilenceChunker(),
		jobs:      make(chan streamChunkJob, 32),
		done:      make(chan struct{}),
	}
	go s.runWorker()
	return s
}

func (s *StreamSession) runWorker() {
	defer close(s.done)
	for job := range s.jobs {
		if s.ctx.Err() != nil {
			continue
		}
		req := s.baseReq
		req.PCM16k = job.pcm
		var res TranscribeResult
		var err error
		for attempt := 0; attempt < 2; attempt++ {
			res, err = s.rawASR.Transcribe(s.ctx, req)
			if err == nil {
				break
			}
			if s.ctx.Err() != nil {
				break
			}
		}
		s.mu.Lock()
		if err != nil {
			if s.chunkErr == nil {
				s.chunkErr = err
			}
		} else if t := strings.TrimSpace(res.Text); t != "" {
			s.parts = append(s.parts, t)
		}
		s.mu.Unlock()
	}
}

// Poll checks whether new samples since the last committed cut form a ready chunk
// and dispatches it asynchronously without blocking the UI ticker.
func (s *StreamSession) Poll(sliceFrom func(offset int) []float32) {
	if s == nil || sliceFrom == nil || s.ctx.Err() != nil {
		return
	}
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return
	}
	committed := s.chunker.Committed()
	s.mu.Unlock()

	pending := sliceFrom(committed)
	for {
		chunk, ok := s.chunker.NextChunk(pending)
		if !ok {
			break
		}
		s.mu.Lock()
		if s.closed {
			s.mu.Unlock()
			return
		}
		s.dispatched++
		s.mu.Unlock()
		select {
		case s.jobs <- streamChunkJob{pcm: chunk}:
		default:
			s.mu.Lock()
			if s.chunkErr == nil {
				s.chunkErr = context.DeadlineExceeded
			}
			s.mu.Unlock()
			return
		}
		if len(chunk) >= len(pending) {
			break
		}
		pending = pending[len(chunk):]
	}
}

// HasChunks reports whether at least one mid-speech chunk was dispatched.
func (s *StreamSession) HasChunks() bool {
	if s == nil {
		return false
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.dispatched > 0
}

// Cancel stops dispatching and cancels any in-flight chunk request.
func (s *StreamSession) Cancel() {
	if s == nil {
		return
	}
	s.cancel()
	s.mu.Lock()
	if !s.closed {
		s.closed = true
		close(s.jobs)
	}
	s.mu.Unlock()
}

// Finish uploads any remaining voiced tail, joins all chunk transcripts, and runs
// one /v1/format pass. If no mid-speech chunks were sent, returns used=false so the
// caller takes the single-shot Transcribe path with zero extra round-trip.
func (s *StreamSession) Finish(ctx context.Context, fullPCM []float32, req TranscribeRequest) (TranscribeResult, bool, error) {
	if s == nil {
		return TranscribeResult{}, false, nil
	}
	started := time.Now()
	s.mu.Lock()
	if s.dispatched == 0 {
		if !s.closed {
			s.closed = true
			close(s.jobs)
		}
		s.mu.Unlock()
		s.cancel()
		return TranscribeResult{}, false, nil
	}
	committed := s.chunker.Committed()
	if !s.closed {
		s.closed = true
		if committed < len(fullPCM) && hasVoicedTail(fullPCM[committed:]) {
			tail := make([]float32, len(fullPCM)-committed)
			copy(tail, fullPCM[committed:])
			s.dispatched++
			s.jobs <- streamChunkJob{pcm: tail, tail: true}
		}
		close(s.jobs)
	}
	s.mu.Unlock()

	select {
	case <-s.done:
	case <-ctx.Done():
		s.cancel()
		return TranscribeResult{}, true, ctx.Err()
	}

	s.mu.Lock()
	err := s.chunkErr
	raw := strings.TrimSpace(strings.Join(s.parts, " "))
	chunks := s.dispatched
	s.mu.Unlock()
	s.cancel()

	if err != nil {
		return TranscribeResult{}, true, err
	}
	text := raw
	meta := fmt.Sprintf("mode=stream chunks=%d", chunks)
	if text != "" && s.formatter != nil {
		fmtStarted := time.Now()
		formatted, ferr := s.formatter.FormatText(ctx, raw, req.Language, req.SceneHint, req.Hotwords)
		fmtMs := time.Since(fmtStarted).Milliseconds()
		if ferr != nil {
			meta += fmt.Sprintf(" format_err=%q format_ms=%d", ferr.Error(), fmtMs)
		} else if formatted == "" {
			meta += fmt.Sprintf(" format_empty=true format_ms=%d", fmtMs)
		} else {
			text = formatted
			meta += fmt.Sprintf(" format_ok=true format_ms=%d", fmtMs)
		}
	}
	return TranscribeResult{
		Text:     text,
		Language: req.Language,
		AudioMs:  int64(len(fullPCM)) * 1000 / streamSampleRate,
		InferMs:  time.Since(started).Milliseconds(),
		Meta:     meta,
	}, true, nil
}
