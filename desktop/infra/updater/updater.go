// Package updater checks a release manifest, downloads the newer installer in
// the background and verifies it before the app offers a restart.
package updater

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

const maxInstallerBytes = 200 << 20

// Manifest is the JSON published next to the installer (downloads/latest.json).
type Manifest struct {
	Version string `json:"version"`
	URL     string `json:"url"`
	SHA256  string `json:"sha256"`
	Size    int64  `json:"size"`
	Notes   string `json:"notes,omitempty"`
}

type Updater struct {
	ManifestURL    string
	CurrentVersion string
	Dir            string
	Client         *http.Client
}

func (u *Updater) client() *http.Client {
	if u.Client != nil {
		return u.Client
	}
	return &http.Client{Timeout: 10 * time.Minute}
}

// Check returns the manifest when it describes a version newer than CurrentVersion.
func (u *Updater) Check(ctx context.Context) (*Manifest, bool, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.ManifestURL, nil)
	if err != nil {
		return nil, false, err
	}
	req.Header.Set("Cache-Control", "no-cache")
	resp, err := u.client().Do(req)
	if err != nil {
		return nil, false, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, false, fmt.Errorf("manifest: HTTP %d", resp.StatusCode)
	}
	var m Manifest
	if err := json.NewDecoder(io.LimitReader(resp.Body, 64<<10)).Decode(&m); err != nil {
		return nil, false, fmt.Errorf("manifest: %w", err)
	}
	if err := u.normalize(&m); err != nil {
		return nil, false, err
	}
	return &m, Newer(m.Version, u.CurrentVersion), nil
}

func (u *Updater) normalize(m *Manifest) error {
	if _, ok := parseVersion(m.Version); !ok {
		return fmt.Errorf("manifest: invalid version %q", m.Version)
	}
	m.SHA256 = strings.ToLower(strings.TrimSpace(m.SHA256))
	if b, err := hex.DecodeString(m.SHA256); err != nil || len(b) != sha256.Size {
		return errors.New("manifest: invalid sha256")
	}
	base, err := url.Parse(u.ManifestURL)
	if err != nil {
		return err
	}
	ref, err := url.Parse(m.URL)
	if err != nil || m.URL == "" {
		return errors.New("manifest: invalid url")
	}
	abs := base.ResolveReference(ref)
	if abs.Scheme != "https" && !(abs.Scheme == base.Scheme && abs.Host == base.Host) {
		return errors.New("manifest: installer url must be https")
	}
	m.URL = abs.String()
	return nil
}

// Download fetches the installer into Dir and verifies its SHA-256. A previously
// downloaded file with a matching hash is reused.
func (u *Updater) Download(ctx context.Context, m *Manifest) (string, error) {
	if err := os.MkdirAll(u.Dir, 0o755); err != nil {
		return "", err
	}
	dest := filepath.Join(u.Dir, "SayEase-Setup-"+m.Version+".exe")
	if sum, err := fileSHA256(dest); err == nil && sum == m.SHA256 {
		return dest, nil
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, m.URL, nil)
	if err != nil {
		return "", err
	}
	resp, err := u.client().Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("download: HTTP %d", resp.StatusCode)
	}
	tmp, err := os.CreateTemp(u.Dir, "download-*.part")
	if err != nil {
		return "", err
	}
	defer os.Remove(tmp.Name())
	h := sha256.New()
	n, err := io.Copy(io.MultiWriter(tmp, h), io.LimitReader(resp.Body, maxInstallerBytes+1))
	if cerr := tmp.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		return "", fmt.Errorf("download: %w", err)
	}
	if n > maxInstallerBytes {
		return "", errors.New("download: installer too large")
	}
	if m.Size > 0 && n != m.Size {
		return "", fmt.Errorf("download: size %d, want %d", n, m.Size)
	}
	if sum := hex.EncodeToString(h.Sum(nil)); sum != m.SHA256 {
		return "", errors.New("download: sha256 mismatch")
	}
	_ = os.Remove(dest)
	if err := os.Rename(tmp.Name(), dest); err != nil {
		return "", err
	}
	u.cleanup(dest)
	return dest, nil
}

// cleanup removes installers and partial downloads other than keep.
func (u *Updater) cleanup(keep string) {
	entries, err := os.ReadDir(u.Dir)
	if err != nil {
		return
	}
	for _, e := range entries {
		p := filepath.Join(u.Dir, e.Name())
		if e.IsDir() || strings.EqualFold(p, keep) {
			continue
		}
		if strings.HasSuffix(e.Name(), ".exe") || strings.HasSuffix(e.Name(), ".part") {
			_ = os.Remove(p)
		}
	}
}

// Cleanup removes every cached installer, e.g. once the app runs the version it downloaded.
func (u *Updater) Cleanup() { u.cleanup("") }

func fileSHA256(path string) (string, error) {
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		return "", err
	}
	return hex.EncodeToString(h.Sum(nil)), nil
}

// Newer reports whether version a is strictly greater than b (dotted numeric,
// optional leading "v"; a pre-release suffix sorts before its release).
func Newer(a, b string) bool {
	va, ok := parseVersion(a)
	if !ok {
		return false
	}
	vb, ok := parseVersion(b)
	if !ok {
		return false
	}
	for i := 0; i < 3; i++ {
		if va.nums[i] != vb.nums[i] {
			return va.nums[i] > vb.nums[i]
		}
	}
	if va.pre == vb.pre {
		return false
	}
	if va.pre == "" || vb.pre == "" {
		return va.pre == ""
	}
	return va.pre > vb.pre
}

type version struct {
	nums [3]int
	pre  string
}

func parseVersion(s string) (version, bool) {
	var v version
	s = strings.TrimPrefix(strings.TrimSpace(s), "v")
	if i := strings.IndexByte(s, '+'); i >= 0 {
		s = s[:i]
	}
	if i := strings.IndexByte(s, '-'); i >= 0 {
		v.pre = s[i+1:]
		s = s[:i]
	}
	parts := strings.Split(s, ".")
	if len(parts) == 0 || len(parts) > 3 {
		return v, false
	}
	for i, p := range parts {
		n, err := strconv.Atoi(p)
		if err != nil || n < 0 {
			return v, false
		}
		v.nums[i] = n
	}
	return v, true
}
