package main

import "net/url"

// checkoutLaunchURL keeps Paddle's approved checkout URL intact and marks it
// as coming from the desktop app so the checkout page can trigger sayease://
// after payment completes.
func checkoutLaunchURL(paddleURL string) string {
	parsed, err := url.Parse(paddleURL)
	if err != nil {
		return paddleURL
	}
	q := parsed.Query()
	q.Set("source", "desktop")
	parsed.RawQuery = q.Encode()
	return parsed.String()
}
