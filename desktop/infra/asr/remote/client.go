package remote

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/sayease/desktop/core"
)

// Client calls SayEase's cloud /v1/transcribe endpoint (Groq Whisper + LLM smart formatting).
type Client struct {
	BaseURL   string
	InstallID string
	HTTP      *http.Client
}

func New(baseURL, installID string) *Client {
	return &Client{
		BaseURL:   strings.TrimRight(baseURL, "/"),
		InstallID: installID,
		HTTP:      &http.Client{Timeout: 25 * time.Second},
	}
}

func (c *Client) Name() string { return "remote" }

func (c *Client) Transcribe(ctx context.Context, req core.TranscribeRequest) (core.TranscribeResult, error) {
	if len(req.PCM16k) == 0 {
		return core.TranscribeResult{}, fmt.Errorf("no audio captured")
	}
	started := time.Now()
	wavBytes := encodeWAV16k(req.PCM16k)
	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, c.BaseURL+"/v1/transcribe", bytes.NewReader(wavBytes))
	if err != nil {
		return core.TranscribeResult{}, err
	}
	httpReq.Header.Set("Content-Type", "audio/wav")
	httpReq.Header.Set("X-Install-Id", c.InstallID)
	if req.Language != "" && req.Language != "auto" {
		httpReq.Header.Set("X-SayEase-Language", req.Language)
	}
	if len(req.Hotwords) > 0 {
		httpReq.Header.Set("X-SayEase-Vocab", url.QueryEscape(strings.Join(req.Hotwords, ", ")))
	}
	resp, err := c.HTTP.Do(httpReq)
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
