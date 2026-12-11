package core

import "sync"

type Phase string

const (
	PhaseIdle          Phase = "idle"
	PhaseListening     Phase = "listening"
	PhaseTranscribing  Phase = "transcribing"
	PhaseCommitting    Phase = "committing"
)

type Session struct {
	mu         sync.Mutex
	generation uint64
	phase      Phase
	language   string
}

func NewSession() *Session {
	return &Session{phase: PhaseIdle, language: "en"}
}

func (s *Session) Start(language string) uint64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.generation++
	s.phase = PhaseListening
	if language == "" {
		language = "en"
	}
	s.language = language
	return s.generation
}

func (s *Session) Advance(generation uint64, next Phase) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	if generation != s.generation || s.phase == PhaseIdle {
		return false
	}
	s.phase = next
	return true
}

func (s *Session) Cancel() uint64 {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.generation++
	s.phase = PhaseIdle
	return s.generation
}

func (s *Session) Snapshot() (uint64, Phase, string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.generation, s.phase, s.language
}
