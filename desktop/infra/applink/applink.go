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

func WantsAccountSwitch(raw string) bool {
	u := strings.ToLower(strings.TrimSpace(raw))
	return strings.Contains(u, "switch_account=1")
}

func Arg(args []string) string {
	for _, arg := range args {
		if IsOnboarding(arg) {
			return arg
		}
	}
	return ""
}

// Serve listens on 127.0.0.1 and writes "<port> <pid>" next to the app config.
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
	content := fmt.Sprintf("%d %d", tcp.Port, os.Getpid())
	if err := os.WriteFile(portFile, []byte(content), 0o600); err != nil {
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

// Forward grants foreground activation to the running instance, sends raw,
// and waits until the running instance handles it so Windows lets it come to the front.
func Forward(dir, raw string) bool {
	if !IsOnboarding(raw) {
		return false
	}
	portRaw, err := os.ReadFile(filepath.Join(dir, "instance.port"))
	if err != nil {
		return false
	}
	fields := strings.Fields(string(portRaw))
	if len(fields) == 0 {
		return false
	}
	port := fields[0]
	var pid int
	if len(fields) >= 2 {
		pid, _ = strconv.Atoi(fields[1])
	}
	allowForeground(pid)

	conn, err := net.DialTimeout("tcp", "127.0.0.1:"+port, 300*time.Millisecond)
	if err != nil {
		return false
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(2 * time.Second))
	if _, err := fmt.Fprintf(conn, "%s\n", raw); err != nil {
		return false
	}
	reply, err := bufio.NewReader(conn).ReadString('\n')
	return err == nil && strings.TrimSpace(reply) == "ok"
}

func readURL(conn net.Conn, onURL func(string)) {
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(2 * time.Second))
	line, err := bufio.NewReader(conn).ReadString('\n')
	if err != nil || !IsOnboarding(line) {
		return
	}
	if onURL != nil {
		onURL(strings.TrimSpace(line))
	}
	_, _ = fmt.Fprint(conn, "ok\n")
}
