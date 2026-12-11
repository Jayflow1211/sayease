package core

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"time"
)

type DownloadProgress struct {
	Bytes int64
	Total int64
}

func DownloadFile(ctx context.Context, client *http.Client, mirrors []string, dest string, wantSHA string, onProgress func(DownloadProgress)) error {
	if client == nil {
		client = &http.Client{
			Transport: &http.Transport{
				DialContext:           (&net.Dialer{Timeout: 15 * time.Second, KeepAlive: 30 * time.Second}).DialContext,
				TLSHandshakeTimeout:   15 * time.Second,
				ResponseHeaderTimeout: 25 * time.Second,
			},
		}
	}
	if err := os.MkdirAll(filepath.Dir(dest), 0o755); err != nil {
		return err
	}
	part := dest + ".part"
	var last error
	for _, mirror := range mirrors {
		err := downloadOne(ctx, client, mirror, part, onProgress)
		if err != nil {
			last = err
			continue
		}
		if wantSHA != "" {
			sum, err := fileSHA256(part)
			if err != nil {
				return err
			}
			if !equalHex(sum, wantSHA) {
				_ = os.Remove(part)
				return fmt.Errorf("checksum mismatch for %s", mirror)
			}
		}
		return os.Rename(part, dest)
	}
	if last == nil {
		return fmt.Errorf("no mirrors configured")
	}
	return last
}

func downloadOne(ctx context.Context, client *http.Client, url string, part string, onProgress func(DownloadProgress)) error {
	var offset int64
	if info, err := os.Stat(part); err == nil {
		offset = info.Size()
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return err
	}
	if offset > 0 {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", offset))
	}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK && resp.StatusCode != http.StatusPartialContent {
		return fmt.Errorf("download %s: %s", url, resp.Status)
	}
	flags := os.O_CREATE | os.O_WRONLY
	if resp.StatusCode == http.StatusPartialContent {
		flags |= os.O_APPEND
	} else {
		flags |= os.O_TRUNC
		offset = 0
	}
	file, err := os.OpenFile(part, flags, 0o644)
	if err != nil {
		return err
	}
	defer file.Close()
	buf := make([]byte, 32*1024)
	written := offset
	total := resp.ContentLength
	if total > 0 {
		total += offset
	}
	for {
		n, readErr := resp.Body.Read(buf)
		if n > 0 {
			if _, err := file.Write(buf[:n]); err != nil {
				return err
			}
			written += int64(n)
			if onProgress != nil {
				onProgress(DownloadProgress{Bytes: written, Total: total})
			}
		}
		if readErr == io.EOF {
			return nil
		}
		if readErr != nil {
			return readErr
		}
	}
}

func fileSHA256(path string) (string, error) {
	file, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer file.Close()
	hash := sha256.New()
	if _, err := io.Copy(hash, file); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

func equalHex(left, right string) bool {
	return stringsEqualFold(left, right)
}

func stringsEqualFold(left, right string) bool {
	if len(left) != len(right) {
		return false
	}
	for i := 0; i < len(left); i++ {
		a, b := left[i], right[i]
		if a >= 'A' && a <= 'Z' {
			a += 'a' - 'A'
		}
		if b >= 'A' && b <= 'Z' {
			b += 'a' - 'A'
		}
		if a != b {
			return false
		}
	}
	return true
}
