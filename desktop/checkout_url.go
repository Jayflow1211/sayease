package main

import (
	"net/url"
	"strings"
)

// checkoutLaunchURL opens our checkout page for the Paddle transaction so
// payment success can hand the browser back to sayease://.
func checkoutLaunchURL(apiBase, paddleURL string) string {
	parsed, err := url.Parse(paddleURL)
	if err != nil {
		return paddleURL
	}
	ptxn := parsed.Query().Get("_ptxn")
	if ptxn == "" {
		return paddleURL
	}
	return strings.TrimRight(apiBase, "/") + "/checkout?_ptxn=" + url.QueryEscape(ptxn)
}
