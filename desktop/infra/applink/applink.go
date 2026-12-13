// Package applink lets a second SayEase process hand a sayease:// URL to the one already running.
package applink

import (
	"bufio"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

const OnboardingURL = "sayease://onboarding"

func IsOnboarding(raw string) bool {
	u := strings.ToLower(strings.TrimSpace(raw))
	return u == OnboardingURL || strings.HasPrefix(u, OnboardingURL+"?") || strings.HasPrefix(u, OnboardingURL+"/")
}

func Arg(args []string) string {
	for _, arg := range args {
		if IsOnboarding(arg) {
			return arg
		}
	}
	return ""
}

// Serve listens on 127.0.0.1 and writes the port next to the app config.
// The returned function closes the listener.
func Serve(dir string, onURL func(string)) (func(), error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	tcp, ok := ln.Addr().(*net.TCPAddr)
	if !ok {
		_ = ln.Close()
		return nil, fmt.Errorf("applink: unexpected address %v", ln.Addr())
	}
	portFile := filepath.Join(dir, "instance.port")
	if err := os.WriteFile(portFile, []byte(strconv.Itoa(tcp.Port)), 0o600); err != nil {
		_ = ln.Close()
		return nil, err
	}
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go readURL(conn, onURL)
		}
	}()
	return func() {
		_ = ln.Close()
		_ = os.Remove(portFile)
	}, nil
}

// Forward sends raw to the running instance. It reports false when no instance is listening.
func Forward(dir, raw string) bool {
	if !IsOnboarding(raw) {
		return false
	}
	portRaw, err := os.ReadFile(filepath.Join(dir, "instance.port"))
	if err != nil {
		return false
	}
	port := strings.TrimSpace(string(portRaw))
	if port == "" {
		return false
	}
	conn, err := net.DialTimeout("tcp", "127.0.0.1:"+port, 300*time.Millisecond)
	if err != nil {
		return false
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(time.Second))
	if _, err := fmt.Fprintf(conn, "%s\n", raw); err != nil {
		return false
	}
	reply, err := bufio.NewReader(conn).ReadString('\n')
	return err == nil && strings.TrimSpace(reply) == "ok"
}

func readURL(conn net.Conn, onURL func(string)) {
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(time.Second))
	line, err := bufio.NewReader(conn).ReadString('\n')
	if err != nil || !IsOnboarding(line) {
		return
	}
	if _, err := fmt.Fprint(conn, "ok\n"); err != nil {
		return
	}
	if onURL != nil {
		onURL(strings.TrimSpace(line))
	}
}
