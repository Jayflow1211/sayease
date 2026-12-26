package core

import (
	"crypto/rand"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

type RoutingPolicy string

const (
	RouteCloudFirst        RoutingPolicy = "cloud_first"
	RouteLocalOnly         RoutingPolicy = "local_only"
	RouteCloudOnly         RoutingPolicy = "cloud_only"
	RouteLocalASRRemoteLLM RoutingPolicy = "local_asr_remote_llm"
)

type UserConfig struct {
	InstallID      string        `json:"install_id,omitempty"`
	AccountEmail   string        `json:"account_email,omitempty"`
	AccountSubject string        `json:"account_subject,omitempty"`
	AccountToken   string        `json:"account_token,omitempty"`
	AuthProvider   string        `json:"auth_provider,omitempty"`
	Theme          string        `json:"theme,omitempty"`          // "light" | "dark"
	ActiveProfile  string        `json:"active_profile,omitempty"` // hidden from consumer UI: "cloud_full" | "hybrid_fast" | "local_only"
	RemoteProfile  string        `json:"remote_profile,omitempty"` // optional server profile override when EvalAPIKey is set
	EvalAPIKey     string        `json:"eval_api_key,omitempty"`   // optional dev/eval key for remote profile switching
	RoutingPolicy  RoutingPolicy `json:"routing_policy,omitempty"` // hidden from consumer UI
	APIBase        string        `json:"api_base,omitempty"`
	ActiveModel    string        `json:"active_model"`
	Language       string        `json:"language"`
	UILocale       string        `json:"ui_locale"`
	Microphone     string        `json:"microphone,omitempty"`
	VADEnabled     bool          `json:"vad_enabled"`
	EnableChunkASR bool          `json:"enable_chunk_asr,omitempty"`
	SoundMuted     bool          `json:"sound_muted,omitempty"`
	OnboardingDone bool          `json:"onboarding_done,omitempty"`
	LastNudgeAM    string        `json:"last_nudge_am,omitempty"`
	LastNudgePM    string        `json:"last_nudge_pm,omitempty"`
	Vocabulary     []string      `json:"vocabulary"`
}

func DefaultUserConfig() UserConfig {
	return UserConfig{
		InstallID:     newUUID(),
		Theme:         "dark",
		RoutingPolicy: RouteCloudFirst,
		APIBase:       "https://sayease-api.sayease-jxs.workers.dev",
		ActiveModel:   "parakeet-tdt-0.6b-v3-int8",
		Language:      "auto",
		UILocale:      "en",
		VADEnabled:    true,
		Vocabulary:    []string{"SayEase", "Linear", "Figma"},
	}
}

func AppDataDir() (string, error) {
	base, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(base, "SayEase"), nil
}

func LoadUserConfig(path string) (UserConfig, error) {
	cfg := DefaultUserConfig()
	raw, err := os.ReadFile(path)
	if err != nil {
		if os.IsNotExist(err) {
			return cfg, nil
		}
		return cfg, err
	}
	if err := json.Unmarshal(raw, &cfg); err != nil {
		return UserConfig{}, err
	}
	if cfg.InstallID == "" {
		cfg.InstallID = newUUID()
	}
	if cfg.Theme != "light" {
		cfg.Theme = "dark"
	}
	if cfg.RoutingPolicy == "" {
		cfg.RoutingPolicy = RouteCloudFirst
	}
	if cfg.APIBase == "" {
		cfg.APIBase = "https://sayease-api.sayease-jxs.workers.dev"
	}
	if cfg.ActiveModel == "" {
		cfg.ActiveModel = DefaultUserConfig().ActiveModel
	}
	if cfg.Language == "" {
		cfg.Language = "auto"
	}
	if cfg.UILocale == "" {
		cfg.UILocale = "en"
	}
	cfg.Vocabulary = normalizeVocabulary(cfg.Vocabulary)
	return cfg, nil
}

func SaveUserConfig(path string, cfg UserConfig) error {
	cfg.Vocabulary = normalizeVocabulary(cfg.Vocabulary)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	raw, err := json.MarshalIndent(cfg, "", "  ")
	if err != nil {
		return err
	}
	raw = append(raw, '\n')
	tmp := path + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, path)
}

func normalizeVocabulary(items []string) []string {
	seen := map[string]struct{}{}
	out := make([]string, 0, len(items))
	for _, item := range items {
		trimmed := strings.TrimSpace(item)
		if trimmed == "" {
			continue
		}
		key := strings.ToLower(trimmed)
		if _, dup := seen[key]; dup {
			continue
		}
		seen[key] = struct{}{}
		out = append(out, trimmed)
	}
	return out
}

func newUUID() string {
	var b [16]byte
	_, _ = rand.Read(b[:])
	b[6] = (b[6] & 0x0f) | 0x40
	b[8] = (b[8] & 0x3f) | 0x80
	return fmt.Sprintf("%08x-%04x-%04x-%04x-%012x", b[0:4], b[4:6], b[6:8], b[8:10], b[10:16])
}
