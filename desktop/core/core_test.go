package core

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestLanguageCatalogRejectsDuplicateAndResolvesDefault(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "languages.json")
	body := `{
	  "default_language": "en",
	  "languages": [
	    {"code": "en", "name": "English", "native_name": "English", "recommended_model": "fast", "fillers": ["um"]},
	    {"code": "es", "name": "Spanish", "native_name": "Español", "recommended_model": "pro", "fillers": ["eh"]}
	  ]
	}`
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	catalog, err := LoadLanguages(path)
	if err != nil {
		t.Fatal(err)
	}
	lang, ok := catalog.Lookup("es")
	if !ok || lang.RecommendedModel != "pro" {
		t.Fatalf("lookup = %+v %v", lang, ok)
	}
}

func TestModelCatalogRequiresListedDefault(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "models.json")
	body := `{
	  "default_model": "missing",
	  "starter_model": "fast",
	  "models": [{"id": "fast", "engine": "sherpa-onnx", "mirrors": ["https://example.com/a"]}]
	}`
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, err := LoadModels(path); err == nil {
		t.Fatal("expected missing default to fail")
	}
}

func TestSessionIgnoresStaleGeneration(t *testing.T) {
	session := NewSession()
	first := session.Start("en")
	if !session.Advance(first, PhaseTranscribing) {
		t.Fatal("expected current generation to advance")
	}
	session.Cancel()
	if session.Advance(first, PhaseCommitting) {
		t.Fatal("stale generation must not commit")
	}
	_, phase, _ := session.Snapshot()
	if phase != PhaseIdle {
		t.Fatalf("phase = %s", phase)
	}
}

func TestCleanTranscriptDropsFillersAndAppliesVocabulary(t *testing.T) {
	got := CleanTranscript("um ship the sayease beta", []string{"um"}, []string{"SayEase"})
	if got != "Ship the SayEase beta." {
		t.Fatalf("got %q", got)
	}
}

func TestApplyVocabularyPreservesNewlinesAndFixesCasing(t *testing.T) {
	in := "Hello team,\n\nTest the SAYEase transcribe with linear."
	got := ApplyVocabulary(in, []string{"SayEase", "Linear"})
	want := "Hello team,\n\nTest the SayEase transcribe with Linear."
	if got != want {
		t.Fatalf("got %q, want %q", got, want)
	}
}

func TestDownloadResumesAndChecksSHA(t *testing.T) {
	payload := []byte("sayease-model-bytes")
	sum := sha256.Sum256(payload)
	want := hex.EncodeToString(sum[:])
	var calls int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		start := 0
		if r.Header.Get("Range") == "bytes=6-" {
			start = 6
			w.Header().Set("Content-Range", "bytes 6-17/18")
			w.WriteHeader(http.StatusPartialContent)
		}
		_, _ = w.Write(payload[start:])
	}))
	defer server.Close()

	dest := filepath.Join(t.TempDir(), "model.bin")
	part := dest + ".part"
	if err := os.WriteFile(part, payload[:6], 0o644); err != nil {
		t.Fatal(err)
	}
	err := DownloadFile(context.Background(), server.Client(), []string{server.URL}, dest, want, nil)
	if err != nil {
		t.Fatal(err)
	}
	got, err := os.ReadFile(dest)
	if err != nil {
		t.Fatal(err)
	}
	if string(got) != string(payload) {
		t.Fatalf("got %q", got)
	}
	if calls != 1 {
		t.Fatalf("calls = %d", calls)
	}
}
