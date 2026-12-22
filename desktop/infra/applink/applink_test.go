package applink

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestIsOnboarding(t *testing.T) {
	if !IsOnboarding("sayease://onboarding") || !IsOnboarding(" SAYEASE://onboarding/ ") {
		t.Fatal("expected onboarding urls")
	}
	if IsOnboarding("sayease://other") || IsOnboarding("https://sayease.pages.dev") {
		t.Fatal("unexpected match")
	}
	if !WantsAccountSwitch("sayease://onboarding?switch_account=1") {
		t.Fatal("expected account switch url")
	}
	if Arg([]string{"SayEase.exe", "sayease://onboarding"}) != "sayease://onboarding" {
		t.Fatal("arg not found")
	}
}

func TestForwardReachesTheRunningInstance(t *testing.T) {
	dir := t.TempDir()
	got := make(chan string, 1)
	stop, err := Serve(dir, func(raw string) { got <- raw })
	if err != nil {
		t.Fatal(err)
	}
	defer stop()
	if !Forward(dir, OnboardingURL) {
		t.Fatal("forward failed")
	}
	select {
	case raw := <-got:
		if raw != OnboardingURL {
			t.Fatalf("got %q", raw)
		}
	case <-time.After(time.Second):
		t.Fatal("timed out")
	}
	if Forward(filepath.Join(dir, "missing"), OnboardingURL) {
		t.Fatal("forward should fail without a listener")
	}
	if _, err := os.Stat(filepath.Join(dir, "instance.port")); err != nil {
		t.Fatal(err)
	}
}
