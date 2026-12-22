package core_test

import (
	"context"
	"errors"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/sayease/desktop/configs"
	"github.com/sayease/desktop/core"
)

type stubEngine struct {
	name string
	text string
	err  error
}

func (s stubEngine) Name() string { return s.name }
func (s stubEngine) Transcribe(_ context.Context, _ core.TranscribeRequest) (core.TranscribeResult, error) {
	if s.err != nil {
		return core.TranscribeResult{}, s.err
	}
	return core.TranscribeResult{Text: s.text, InferMs: 120}, nil
}

func TestSmokeDictationPipelineCloudLocalAndFallback(t *testing.T) {
	vocab := []string{"SayEase", "Linear", "Figma", "Anthropic"}
	fillers := []string{"um", "uh"}

	// 1. cloud_first succeeds + ApplyVocabulary enforces exact casing across punctuation & newlines
	cloud := stubEngine{name: "cloud", text: "Hi team,\n\nLet's test SAYEase with figma and anthropic!"}
	local := stubEngine{name: "local", text: "um let us test sayease and linear"}
	r := core.HybridRouter{Policy: core.RouteCloudFirst, Remote: cloud, Local: local}

	res, err := r.Transcribe(context.Background(), core.TranscribeRequest{PCM16k: make([]float32, 1600), Language: "en", Hotwords: vocab})
	if err != nil {
		t.Fatalf("cloud_first transcribe error: %v", err)
	}
	final := core.ApplyVocabulary(res.Text, vocab)
	if !strings.Contains(final, "SayEase") || !strings.Contains(final, "Figma") || !strings.Contains(final, "Anthropic") || !strings.Contains(final, "\n\n") {
		t.Fatalf("ApplyVocabulary broke casing or newlines: %q", final)
	}

	// 2. cloud_first automatic local fallback when cloud fails
	rFallback := core.HybridRouter{Policy: core.RouteCloudFirst, Remote: stubEngine{name: "cloud", err: errors.New("network timeout")}, Local: local}
	resFB, err := rFallback.Transcribe(context.Background(), core.TranscribeRequest{PCM16k: make([]float32, 1600), Language: "en", Hotwords: vocab})
	if err != nil {
		t.Fatalf("expected cloud->local fallback to succeed, got %v", err)
	}
	cleanedFB := core.CleanTranscript(resFB.Text, fillers, vocab)
	if !strings.Contains(cleanedFB, "SayEase") || !strings.Contains(cleanedFB, "Linear") {
		t.Fatalf("fallback transcript cleanup failed: %q", cleanedFB)
	}

	// 3. local_only never calls cloud
	rLocal := core.HybridRouter{Policy: core.RouteLocalOnly, Remote: stubEngine{name: "cloud", err: errors.New("should not call")}, Local: local}
	resLocal, err := rLocal.Transcribe(context.Background(), core.TranscribeRequest{PCM16k: make([]float32, 1600), Language: "en", Hotwords: vocab})
	if err != nil || resLocal.Text == "" {
		t.Fatalf("local_only failed: res=%+v err=%v", resLocal, err)
	}

	// 4. hybrid_fast (local_asr_remote_llm): local ASR + remote /v1/format scene formatter
	rHybrid := core.HybridRouter{
		Policy:    core.RouteLocalASRRemoteLLM,
		Local:     local,
		Formatter: stubFormatter{out: "- [ ] Test SayEase\n- [ ] Check Linear"},
	}
	resHybrid, err := rHybrid.Transcribe(context.Background(), core.TranscribeRequest{
		PCM16k:    make([]float32, 1600),
		Language:  "en",
		Hotwords:  vocab,
		SceneHint: "todolist",
	})
	if err != nil || !strings.Contains(resHybrid.Text, "- [ ] Test SayEase") {
		t.Fatalf("hybrid_fast failed: res=%+v err=%v", resHybrid, err)
	}

	// 5. Embedded desktop profiles.json parses cleanly and resolves cloud_full / hybrid_fast / local_only
	profCat, err := core.ParseProfiles(configs.ProfilesJSON)
	if err != nil {
		t.Fatalf("ParseProfiles: %v", err)
	}
	if profCat.DefaultProfile != "cloud_full" || profCat.Resolve("hybrid_fast").RoutingPolicy != core.RouteLocalASRRemoteLLM {
		t.Fatalf("unexpected desktop profiles catalog: %+v", profCat)
	}
}

type stubFormatter struct{ out string }

func (f stubFormatter) FormatText(_ context.Context, _, _, _ string, _ []string) (string, error) {
	return f.out, nil
}

func TestSmokeConfigRoundTripAndEmbeddedCatalogs(t *testing.T) {
	dir := t.TempDir()
	cfgPath := filepath.Join(dir, "config.json")

	want := core.DefaultUserConfig()
	want.AccountEmail = "smoke@gmail.com"
	want.Theme = "dark"
	want.UILocale = "zh-CN"
	want.Language = "ja"
	want.OnboardingDone = true
	want.Vocabulary = []string{"SayEase", "Groq"}
	want.LastNudgeAM = "2026-12-11"
	want.LastNudgePM = "2026-12-11"

	if err := core.SaveUserConfig(cfgPath, want); err != nil {
		t.Fatalf("SaveUserConfig: %v", err)
	}
	got, err := core.LoadUserConfig(cfgPath)
	if err != nil {
		t.Fatalf("LoadUserConfig: %v", err)
	}
	if got.AccountEmail != want.AccountEmail || got.Theme != want.Theme || got.UILocale != want.UILocale ||
		got.Language != want.Language || !got.OnboardingDone || got.LastNudgeAM != want.LastNudgeAM || got.LastNudgePM != want.LastNudgePM {
		t.Fatalf("config roundtrip mismatch:\n got=%+v\nwant=%+v", got, want)
	}
	fresh, err := core.LoadUserConfig(filepath.Join(dir, "missing.json"))
	if err != nil {
		t.Fatalf("LoadUserConfig missing file: %v", err)
	}
	if fresh.Theme != "dark" {
		t.Fatalf("default theme = %q, want dark", fresh.Theme)
	}

	langs, err := core.ParseLanguages(configs.LanguagesJSON)
	if err != nil {
		t.Fatalf("ParseLanguages: %v", err)
	}
	required := map[string]bool{"auto": false, "en": false, "zh": false, "ja": false, "ko": false, "es": false, "fr": false, "de": false}
	for _, l := range langs.Languages {
		if _, ok := required[l.Code]; ok {
			required[l.Code] = true
		}
	}
	for code, seen := range required {
		if !seen {
			t.Fatalf("missing required dictation language %q in languages.json", code)
		}
	}

	models, err := core.ParseModels(configs.ModelsJSON)
	if err != nil || len(models.Models) == 0 {
		t.Fatalf("ParseModels failed: models=%d err=%v", len(models.Models), err)
	}
}

func TestSmokeTypingNudgeFullDayLifecycle(t *testing.T) {
	nudge := core.NewTypingNudge("", "")
	am := time.Date(2026, 12, 11, 9, 30, 0, 0, time.Local)

	// 18 typing keys with word break triggers AM nudge
	var act core.NudgeAction
	for i := 0; i < 18; i++ {
		act = nudge.OnTypingKey(am.Add(time.Duration(i)*120*time.Millisecond), i == 5)
	}
	if act != core.NudgeShow {
		t.Fatalf("expected AM NudgeShow after 18 keys, got %v", act)
	}

	// Continuous typing for 5s dismisses nudge
	base := am.Add(3 * time.Second)
	if nudge.OnTypingKey(base, false) != core.NudgeNone {
		t.Fatalf("should not dismiss on first key after show")
	}
	if nudge.OnTypingKey(base.Add(2*time.Second), false) != core.NudgeNone {
		t.Fatalf("should not dismiss at 2s")
	}
	if nudge.OnTypingKey(base.Add(4*time.Second), false) != core.NudgeNone {
		t.Fatalf("should not dismiss at 4s")
	}
	if nudge.OnTypingKey(base.Add(5200*time.Millisecond), false) != core.NudgeDismiss {
		t.Fatalf("expected NudgeDismiss after 5s continuous typing")
	}

	// Second AM burst must NOT re-trigger
	am2 := am.Add(15 * time.Minute)
	for i := 0; i < 30; i++ {
		if nudge.OnTypingKey(am2.Add(time.Duration(i)*100*time.Millisecond), i == 5) == core.NudgeShow {
			t.Fatalf("AM nudge must not show twice in same morning")
		}
	}

	// PM burst triggers once, auto-hides after 10s idle
	pm := time.Date(2026, 12, 11, 14, 0, 0, 0, time.Local)
	act = core.NudgeNone
	var shownAt time.Time
	for i := 0; i < 18; i++ {
		ts := pm.Add(time.Duration(i) * 120 * time.Millisecond)
		act = nudge.OnTypingKey(ts, i == 6)
		if act == core.NudgeShow {
			shownAt = ts
		}
	}
	if act != core.NudgeShow {
		t.Fatalf("expected PM NudgeShow, got %v", act)
	}
	if nudge.OnTick(shownAt.Add(9*time.Second)) != core.NudgeNone {
		t.Fatalf("should not auto-dismiss before 10s idle")
	}
	if nudge.OnTick(shownAt.Add(10*time.Second)) != core.NudgeDismiss {
		t.Fatalf("expected auto-dismiss after 10s idle")
	}

	// Next day AM resets quota
	nextAM := time.Date(2026, 12, 12, 8, 45, 0, 0, time.Local)
	act = core.NudgeNone
	for i := 0; i < 18; i++ {
		act = nudge.OnTypingKey(nextAM.Add(time.Duration(i)*120*time.Millisecond), i == 4)
	}
	if act != core.NudgeShow {
		t.Fatalf("expected next day AM NudgeShow, got %v", act)
	}
}
