package core

import (
	"archive/tar"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
)

func TestSaveAndLoadUserConfig(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.json")
	want := UserConfig{
		ActiveModel: "moonshine-base-int8",
		Language:    "es",
		UILocale:    "en",
		Microphone:  "USB Mic",
		VADEnabled:  true,
		Vocabulary:  []string{" SayEase ", "sayease", "Linear", ""},
	}
	if err := SaveUserConfig(path, want); err != nil {
		t.Fatal(err)
	}
	got, err := LoadUserConfig(path)
	if err != nil {
		t.Fatal(err)
	}
	if got.ActiveModel != want.ActiveModel || got.Language != "es" || got.Microphone != "USB Mic" {
		t.Fatalf("got %+v", got)
	}
	if len(got.Vocabulary) != 2 || got.Vocabulary[0] != "SayEase" || got.Vocabulary[1] != "Linear" {
		t.Fatalf("unexpected vocabulary %v", got.Vocabulary)
	}
}

func TestModelManagerInstallStatusAndDelete(t *testing.T) {
	archive := buildTarGz(t, map[string]string{
		"bundle/encoder.onnx": "encoder-data",
		"bundle/tokens.txt":   "tokens-data",
	})
	sum := sha256.Sum256(archive)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write(archive)
	}))
	defer server.Close()

	spec := ModelSpec{
		ID:      "test-model",
		Engine:  "sherpa-onnx",
		SHA256:  hex.EncodeToString(sum[:]),
		Mirrors: []string{server.URL},
		Files: map[string]string{
			"encoder": "encoder.onnx",
			"tokens":  "tokens.txt",
		},
	}

	mgr := NewModelManager(filepath.Join(t.TempDir(), "models"), "")
	mgr.Client = server.Client()
	if mgr.Status(spec).Installed {
		t.Fatal("expected model to start uninstalled")
	}
	dir, err := mgr.Install(context.Background(), spec, nil)
	if err != nil {
		t.Fatal(err)
	}
	status := mgr.Status(spec)
	if !status.Installed || status.Dir != dir || status.SizeBytes == 0 {
		t.Fatalf("unexpected installed status: %+v", status)
	}
	if err := mgr.Delete(spec); err != nil {
		t.Fatal(err)
	}
	if mgr.Status(spec).Installed {
		t.Fatal("expected model to be removed after Delete")
	}
}

func buildTarGz(t *testing.T, files map[string]string) []byte {
	t.Helper()
	var buf bytes.Buffer
	gz := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gz)
	for name, body := range files {
		hdr := &tar.Header{Name: name, Mode: 0o644, Size: int64(len(body))}
		if err := tw.WriteHeader(hdr); err != nil {
			t.Fatal(err)
		}
		if _, err := tw.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gz.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}
