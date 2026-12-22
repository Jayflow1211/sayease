package auth

import (
	"net/http/httptest"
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

func TestGoogleSuccessPageOpensTheDesktopApp(t *testing.T) {
	rec := httptest.NewRecorder()
	writeResultPage(rec, resultPage{ok: true, email: "user@gmail.com", message: "Signed in as user@gmail.com"})
	body := rec.Body.String()
	for _, want := range []string{
		"Signed in as user@gmail.com",
		"Open SayEase",
		"sayease://onboarding",
		"Use another account",
		"window.location.href",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("success page missing %q\n%s", want, body)
		}
	}
	if strings.Contains(body, "account_token") || strings.Contains(body, "Bearer ") {
		t.Fatal("success page must not include a session token")
	}
}
