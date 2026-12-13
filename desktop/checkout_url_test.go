package main

import "testing"

func TestCheckoutLaunchURL(t *testing.T) {
	got := checkoutLaunchURL("https://sayease.pages.dev/checkout?_ptxn=txn_123")
	want := "https://sayease.pages.dev/checkout?_ptxn=txn_123&source=desktop"
	if got != want {
		t.Fatalf("got %s, want %s", got, want)
	}
}
