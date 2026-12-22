package updater

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func TestNewer(t *testing.T) {
	cases := []struct {
		a, b string
		want bool
	}{
		{"0.1.1", "0.1.0", true},
		{"0.2.0", "0.10.0", false},
		{"0.10.0", "0.9.9", true},
		{"1.0", "0.9.9", true},
		{"v1.0.0", "1.0.0", false},
		{"1.0.0", "1.0.0-beta", true},
		{"1.0.0-beta", "1.0.0", false},
		{"1.0.0", "dev", false},
		{"garbage", "0.1.0", false},
	}
	for _, c := range cases {
		if got := Newer(c.a, c.b); got != c.want {
			t.Errorf("Newer(%q, %q) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
}

func serve(t *testing.T, payload []byte, sum string) *httptest.Server {
	t.Helper()
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/downloads/latest.json":
			fmt.Fprintf(w, `{"version":"0.2.0","url":"SayEase-Setup-0.2.0.exe","sha256":%q,"size":%d}`, sum, len(payload))
		case "/downloads/SayEase-Setup-0.2.0.exe":
			_, _ = w.Write(payload)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func TestCheckAndDownload(t *testing.T) {
	payload := []byte("installer bytes")
	h := sha256.Sum256(payload)
	srv := serve(t, payload, hex.EncodeToString(h[:]))
	dir := t.TempDir()
	stale := filepath.Join(dir, "SayEase-Setup-0.1.5.exe")
	_ = os.WriteFile(stale, []byte("old"), 0o644)

	u := &Updater{ManifestURL: srv.URL + "/downloads/latest.json", CurrentVersion: "0.1.0", Dir: dir}
	m, newer, err := u.Check(context.Background())
	if err != nil || !newer {
		t.Fatalf("Check = %v, %v", newer, err)
	}
	if m.URL != srv.URL+"/downloads/SayEase-Setup-0.2.0.exe" {
		t.Fatalf("resolved url = %q", m.URL)
	}
	path, err := u.Download(context.Background(), m)
	if err != nil {
		t.Fatal(err)
	}
	got, _ := os.ReadFile(path)
	if string(got) != string(payload) {
		t.Fatalf("payload = %q", got)
	}
	if _, err := os.Stat(stale); !os.IsNotExist(err) {
		t.Fatal("stale installer not cleaned up")
	}

	u.CurrentVersion = "0.2.0"
	if _, newer, _ := u.Check(context.Background()); newer {
		t.Fatal("same version reported as newer")
	}
}

func TestDownloadRejectsHashMismatch(t *testing.T) {
	srv := serve(t, []byte("tampered"), hex.EncodeToString(make([]byte, 32)))
	dir := t.TempDir()
	u := &Updater{ManifestURL: srv.URL + "/downloads/latest.json", CurrentVersion: "0.1.0", Dir: dir}
	m, _, err := u.Check(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if _, err := u.Download(context.Background(), m); err == nil {
		t.Fatal("expected sha256 mismatch")
	}
	entries, _ := os.ReadDir(dir)
	if len(entries) != 0 {
		t.Fatalf("left files behind: %v", entries)
	}
}

func TestCheckRejectsInsecureForeignURL(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprintf(w, `{"version":"0.2.0","url":"http://evil.example/x.exe","sha256":%q}`, hex.EncodeToString(make([]byte, 32)))
	}))
	defer srv.Close()
	u := &Updater{ManifestURL: srv.URL + "/latest.json", CurrentVersion: "0.1.0", Dir: t.TempDir()}
	if _, _, err := u.Check(context.Background()); err == nil {
		t.Fatal("expected insecure url rejection")
	}
}
