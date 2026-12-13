package main

import "testing"

func TestCheckoutLaunchURL(t *testing.T) {
	got := checkoutLaunchURL("https://sayease-api.example/", "https://checkout.paddle.com/pay?_ptxn=txn_123")
	want := "https://sayease-api.example/checkout?_ptxn=txn_123"
	if got != want {
		t.Fatalf("got %s", got)
	}
	if checkoutLaunchURL("https://api.example", "https://checkout.paddle.com/pay") != "https://checkout.paddle.com/pay" {
		t.Fatal("missing transaction id should keep the original url")
	}
}
