package auth

import (
	"net/url"
	"strings"
	"testing"
)

func TestGoogleBuildAuthURLUsesOfficialEndpointAndPKCE(t *testing.T) {
	g := &Google{ClientID: "test-client-id.apps.googleusercontent.com"}
	raw := g.buildAuthURL("http://127.0.0.1:43210/auth/google/callback", "state123", pkceChallenge("verifier123"))
	if !strings.HasPrefix(raw, "https://accounts.google.com/o/oauth2/v2/auth?") {
		t.Fatalf("unexpected auth URL: %s", raw)
	}
	u, err := url.Parse(raw)
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	if q.Get("client_id") != "test-client-id.apps.googleusercontent.com" {
		t.Fatalf("client_id = %q", q.Get("client_id"))
	}
	if q.Get("code_challenge_method") != "S256" || q.Get("code_challenge") == "" {
		t.Fatalf("missing PKCE parameters")
	}
	if q.Get("scope") != "openid email profile" {
		t.Fatalf("scope = %q", q.Get("scope"))
	}
}
