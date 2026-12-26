package remote

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/sayease/desktop/core"
)

// Client calls SayEase's cloud /v1/transcribe and /v1/format endpoints.
type Client struct {
	BaseURL       string
	InstallID     string
	AccountToken  string
	RemoteProfile string // Optional dev/eval profile override when EvalAPIKey is set
	EvalAPIKey    string
	HTTP          *http.Client

	warmMu   sync.Mutex
	lastUsed time.Time
}

func New(baseURL, installID string) *Client {
	transport := &http.Transport{
		Proxy: http.ProxyFromEnvironment,
		DialContext: (&net.Dialer{
			Timeout:   8 * time.Second,
			KeepAlive: 30 * time.Second,
		}).DialContext,
		ForceAttemptHTTP2:     true,
		MaxIdleConns:          8,
		MaxIdleConnsPerHost:   4,
		IdleConnTimeout:       120 * time.Second,
		TLSHandshakeTimeout:   8 * time.Second,
		ExpectContinueTimeout: 1 * time.Second,
	}
	return &Client{
		BaseURL:   strings.TrimRight(baseURL, "/"),
		InstallID: installID,
		HTTP: &http.Client{
			Timeout:   25 * time.Second,
			Transport: transport,
		},
	}
}

func (c *Client) Name() string { return "remote" }

// Warmup establishes the TCP+TLS/HTTP2 connection in the background while the
// user is speaking so the subsequent POST /v1/transcribe pays 0ms handshake cost.
func (c *Client) Warmup() {
	if c == nil || c.BaseURL == "" {
		return
	}
	c.warmMu.Lock()
	if time.Since(c.lastUsed) < 25*time.Second {
		c.warmMu.Unlock()
		return
	}
	c.lastUsed = time.Now()
	c.warmMu.Unlock()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.BaseURL+"/v1/status", nil)
	if err != nil {
		return
	}
	c.attachCommonHeaders(req.Header, "")
	resp, err := c.HTTP.Do(req)
	if err != nil {
		return
	}
	_, _ = io.Copy(io.Discard, resp.Body)
	resp.Body.Close()
}

func (c *Client) markUsed() {
	c.warmMu.Lock()
	c.lastUsed = time.Now()
	c.warmMu.Unlock()
}

func (c *Client) SetAccountToken(token string) {
	if c == nil {
		return
	}
	c.AccountToken = strings.TrimSpace(token)
}

func (c *Client) attachCommonHeaders(h http.Header, sceneHint string) {
	h.Set("X-Install-Id", c.InstallID)
	h.Set("X-SayEase-Platform", "windows")
	if c.AccountToken != "" {
		h.Set("Authorization", "Bearer "+c.AccountToken)
	}
	if sceneHint != "" && sceneHint != "default" {
		h.Set("X-SayEase-Scene", sceneHint)
	}
	if c.RemoteProfile != "" && c.EvalAPIKey != "" {
		h.Set("X-SayEase-Profile", c.RemoteProfile)
		h.Set("X-SayEase-Eval-Key", c.EvalAPIKey)
	}
}

func (c *Client) Transcribe(ctx context.Context, req core.TranscribeRequest) (core.TranscribeResult, error) {
	if len(req.PCM16k) == 0 {
		return core.TranscribeResult{}, fmt.Errorf("no audio captured")
	}
	started := time.Now()
	payloadBytes, contentType := encodeUploadAudio(req.PCM16k)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+"/v1/transcribe", bytes.NewReader(payloadBytes))
	if err != nil {
		return core.TranscribeResult{}, err
	}
	httpReq.Header.Set("Content-Type", contentType)
	c.attachCommonHeaders(httpReq.Header, req.SceneHint)
	if req.Language != "" && req.Language != "auto" {
		httpReq.Header.Set("X-SayEase-Language", req.Language)
	}
	if len(req.Hotwords) > 0 {
		httpReq.Header.Set("X-SayEase-Vocab", url.QueryEscape(strings.Join(req.Hotwords, ", ")))
	}
	resp, err := c.HTTP.Do(httpReq)
	c.markUsed()
	if err != nil {
		return core.TranscribeResult{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return core.TranscribeResult{}, fmt.Errorf("remote transcribe status %d", resp.StatusCode)
	}
	var payload struct {
		Text string `json:"text"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return core.TranscribeResult{}, err
	}
	return core.TranscribeResult{
		Text:     strings.TrimSpace(payload.Text),
		Language: req.Language,
		AudioMs:  int64(len(req.PCM16k)) * 1000 / 16000,
		InferMs:  time.Since(started).Milliseconds(),
	}, nil
}

// FormatText calls POST /v1/format for hybrid_fast (local ASR + cloud LLM scene formatting).
func (c *Client) FormatText(ctx context.Context, text, language, sceneHint string, hotwords []string) (string, error) {
	body, err := json.Marshal(map[string]any{
		"text":       text,
		"scene":      sceneHint,
		"vocabulary": hotwords,
		"language":   language,
	})
	if err != nil {
		return "", err
	}
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+"/v1/format", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	c.attachCommonHeaders(httpReq.Header, sceneHint)
	if language != "" && language != "auto" {
		httpReq.Header.Set("X-SayEase-Language", language)
	}
	resp, err := c.HTTP.Do(httpReq)
	c.markUsed()
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("remote format status %d", resp.StatusCode)
	}
	var payload struct {
		Text string `json:"text"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return "", err
	}
	return strings.TrimSpace(payload.Text), nil
}

const maxPCMWAVBytes = 4_300_000 // stay safely under server MAX_AUDIO_BYTES (4.5 MB)

// encodeUploadAudio sends lossless 16-bit 16kHz mono PCM WAV for normal dictation
// (preserving consonants, sibilants, and numbers without telephony companding loss).
// Only clips longer than ~134s fall back to 8-bit ITU-T G.711 u-law WAV so uploads
// remain under the server payload cap.
func encodeUploadAudio(pcm []float32) ([]byte, string) {
	if 44+len(pcm)*2 <= maxPCMWAVBytes {
		return encodeWAV16k(pcm), "audio/wav"
	}
	return encodeMuLawWAV16k(pcm), "audio/wav"
}

func linearToMuLaw(sample int16) byte {
	const (
		bias = 0x84
		clip = 32635
	)
	sign := byte(0)
	s := int(sample)
	if s < 0 {
		sign = 0x80
		s = -s
	}
	if s > clip {
		s = clip
	}
	s += bias
	exp := byte(7)
	for mask := 0x4000; exp > 0 && (s&mask) == 0; exp-- {
		mask >>= 1
	}
	mant := byte((s >> (exp + 3)) & 0x0F)
	return ^(sign | (exp << 4) | mant)
}

func encodeMuLawWAV16k(pcm []float32) []byte {
	dataSize := uint32(len(pcm))
	buf := bytes.NewBuffer(make([]byte, 0, 58+int(dataSize)))
	buf.WriteString("RIFF")
	_ = binary.Write(buf, binary.LittleEndian, uint32(50+dataSize))
	buf.WriteString("WAVE")
	buf.WriteString("fmt ")
	_ = binary.Write(buf, binary.LittleEndian, uint32(18))    // fmt chunk size for non-PCM
	_ = binary.Write(buf, binary.LittleEndian, uint16(7))     // WAVE_FORMAT_MULAW
	_ = binary.Write(buf, binary.LittleEndian, uint16(1))     // Mono
	_ = binary.Write(buf, binary.LittleEndian, uint32(16000)) // SampleRate
	_ = binary.Write(buf, binary.LittleEndian, uint32(16000)) // ByteRate
	_ = binary.Write(buf, binary.LittleEndian, uint16(1))     // BlockAlign
	_ = binary.Write(buf, binary.LittleEndian, uint16(8))     // BitsPerSample
	_ = binary.Write(buf, binary.LittleEndian, uint16(0))     // cbSize
	buf.WriteString("fact")
	_ = binary.Write(buf, binary.LittleEndian, uint32(4))
	_ = binary.Write(buf, binary.LittleEndian, dataSize)
	buf.WriteString("data")
	_ = binary.Write(buf, binary.LittleEndian, dataSize)
	for _, s := range pcm {
		if s > 1 {
			s = 1
		} else if s < -1 {
			s = -1
		}
		buf.WriteByte(linearToMuLaw(int16(s * 32767)))
	}
	return buf.Bytes()
}

func encodeWAV16k(pcm []float32) []byte {
	dataSize := uint32(len(pcm) * 2)
	buf := bytes.NewBuffer(make([]byte, 0, 44+int(dataSize)))
	buf.WriteString("RIFF")
	_ = binary.Write(buf, binary.LittleEndian, uint32(36+dataSize))
	buf.WriteString("WAVE")
	buf.WriteString("fmt ")
	_ = binary.Write(buf, binary.LittleEndian, uint32(16))
	_ = binary.Write(buf, binary.LittleEndian, uint16(1))     // PCM
	_ = binary.Write(buf, binary.LittleEndian, uint16(1))     // Mono
	_ = binary.Write(buf, binary.LittleEndian, uint32(16000)) // SampleRate
	_ = binary.Write(buf, binary.LittleEndian, uint32(32000)) // ByteRate
	_ = binary.Write(buf, binary.LittleEndian, uint16(2))     // BlockAlign
	_ = binary.Write(buf, binary.LittleEndian, uint16(16))    // BitsPerSample
	buf.WriteString("data")
	_ = binary.Write(buf, binary.LittleEndian, dataSize)
	for _, s := range pcm {
		if s > 1 {
			s = 1
		} else if s < -1 {
			s = -1
		}
		_ = binary.Write(buf, binary.LittleEndian, int16(s*32767))
	}
	return buf.Bytes()
}
