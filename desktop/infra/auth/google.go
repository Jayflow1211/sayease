package auth

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"html"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"
)

const (
	googleAuthURL     = "https://accounts.google.com/o/oauth2/v2/auth"
	googleTokenURL    = "https://oauth2.googleapis.com/token"
	googleUserInfoURL = "https://openidconnect.googleapis.com/v1/userinfo"
)

// Google implements RFC 8252 Desktop OAuth 2.0 + PKCE with a loopback callback.
type Google struct {
	ClientID         string
	ClientSecret     string
	ExchangeEndpoint string // Preferred: SayEase Worker endpoint that holds client_secret safely
	InstallID        string
	OpenBrowser      func(rawURL string) error
	HTTP             *http.Client
	AfterAuth        func(Identity) error
}

func (g *Google) ID() string { return "google" }

func (g *Google) SignIn(ctx context.Context) (Identity, error) {
	if strings.TrimSpace(g.ClientID) == "" {
		return Identity{}, fmt.Errorf("Google OAuth Client ID is not configured yet (set SAYEASE_GOOGLE_CLIENT_ID)")
	}
	if g.OpenBrowser == nil {
		return Identity{}, fmt.Errorf("browser opener is not configured")
	}

	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return Identity{}, fmt.Errorf("loopback listener: %w", err)
	}
	defer ln.Close()

	redirectURI := fmt.Sprintf("http://%s/auth/google/callback", ln.Addr().String())
	state := randomBase64URL(24)
	verifier := randomBase64URL(48)
	challenge := pkceChallenge(verifier)

	type callbackResult struct {
		code string
		err  error
		page chan resultPage
	}
	done := make(chan callbackResult, 1)

	mux := http.NewServeMux()
	mux.HandleFunc("/auth/google/callback", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if errMsg := q.Get("error"); errMsg != "" {
			writeResultPage(w, resultPage{ok: false, message: "Sign-in was cancelled."})
			select {
			case done <- callbackResult{err: fmt.Errorf("google oauth: %s", errMsg)}:
			default:
			}
			return
		}
		if q.Get("state") != state {
			writeResultPage(w, resultPage{ok: false, message: "Invalid sign-in state. Please try again."})
			select {
			case done <- callbackResult{err: fmt.Errorf("oauth state mismatch")}:
			default:
			}
			return
		}
		code := q.Get("code")
		if code == "" {
			writeResultPage(w, resultPage{ok: false, message: "Missing authorization code."})
			select {
			case done <- callbackResult{err: fmt.Errorf("missing authorization code")}:
			default:
			}
			return
		}
		page := make(chan resultPage, 1)
		select {
		case done <- callbackResult{code: code, page: page}:
		default:
			writeResultPage(w, resultPage{ok: false, message: "Sign-in is already finishing. Return to SayEase."})
			return
		}
		select {
		case result := <-page:
			writeResultPage(w, result)
		case <-r.Context().Done():
			writeResultPage(w, resultPage{ok: false, message: "Sign-in timed out. Return to SayEase and try again."})
		}
	})

	srv := &http.Server{Handler: mux}
	go func() { _ = srv.Serve(ln) }()
	defer func() {
		shutCtx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		defer cancel()
		_ = srv.Shutdown(shutCtx)
	}()

	authURL := g.buildAuthURL(redirectURI, state, challenge)
	if err := g.OpenBrowser(authURL); err != nil {
		return Identity{}, fmt.Errorf("open browser: %w", err)
	}

	select {
	case <-ctx.Done():
		return Identity{}, ctx.Err()
	case res := <-done:
		if res.err != nil {
			return Identity{}, res.err
		}
		identity, err := g.exchangeAndFetch(ctx, res.code, redirectURI, verifier)
		if err != nil {
			if res.page != nil {
				res.page <- resultPage{ok: false, message: "Sign-in could not be finished. Return to SayEase and try again."}
			}
			return Identity{}, err
		}
		if g.AfterAuth != nil {
			if err := g.AfterAuth(identity); err != nil {
				if res.page != nil {
					res.page <- resultPage{ok: false, message: "Sign-in could not be saved. Return to SayEase and try again."}
				}
				return Identity{}, err
			}
		}
		if res.page != nil {
			res.page <- resultPage{ok: true, email: identity.Email, message: "Signed in as " + identity.Email}
		}
		return identity, nil
	}
}

func (g *Google) buildAuthURL(redirectURI, state, challenge string) string {
	params := url.Values{
		"client_id":             {g.ClientID},
		"redirect_uri":          {redirectURI},
		"response_type":         {"code"},
		"scope":                 {"openid email profile"},
		"state":                 {state},
		"code_challenge":        {challenge},
		"code_challenge_method": {"S256"},
		"prompt":                {"select_account"},
	}
	return googleAuthURL + "?" + params.Encode()
}

func (g *Google) exchangeAndFetch(ctx context.Context, code, redirectURI, verifier string) (Identity, error) {
	client := g.HTTP
	if client == nil {
		client = &http.Client{Timeout: 15 * time.Second}
	}
	if strings.TrimSpace(g.ExchangeEndpoint) != "" {
		payload, _ := json.Marshal(map[string]string{
			"code":          code,
			"code_verifier": verifier,
			"redirect_uri":  redirectURI,
			"install_id":    g.InstallID,
		})
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.ExchangeEndpoint, bytes.NewReader(payload))
		if err != nil {
			return Identity{}, err
		}
		req.Header.Set("Content-Type", "application/json")
		resp, err := client.Do(req)
		if err != nil {
			return Identity{}, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != http.StatusOK {
			return Identity{}, fmt.Errorf("sign-in exchange failed: %s", resp.Status)
		}
		var profile struct {
			Email string `json:"email"`
			Name  string `json:"name"`
			Sub   string `json:"sub"`
			Token string `json:"token"`
		}
		if err := json.NewDecoder(resp.Body).Decode(&profile); err != nil {
			return Identity{}, err
		}
		if profile.Email == "" {
			return Identity{}, fmt.Errorf("empty email returned from sign-in")
		}
		if strings.TrimSpace(g.InstallID) != "" && strings.TrimSpace(profile.Token) == "" {
			return Identity{}, fmt.Errorf("sign-in did not return a session")
		}
		return Identity{
			Provider: "google",
			Email:    strings.TrimSpace(strings.ToLower(profile.Email)),
			Name:     strings.TrimSpace(profile.Name),
			Subject:  profile.Sub,
			Token:    strings.TrimSpace(profile.Token),
		}, nil
	}
	form := url.Values{
		"client_id":     {g.ClientID},
		"code":          {code},
		"code_verifier": {verifier},
		"grant_type":    {"authorization_code"},
		"redirect_uri":  {redirectURI},
	}
	if g.ClientSecret != "" {
		form.Set("client_secret", g.ClientSecret)
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, googleTokenURL, strings.NewReader(form.Encode()))
	if err != nil {
		return Identity{}, err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := client.Do(req)
	if err != nil {
		return Identity{}, err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return Identity{}, fmt.Errorf("token exchange failed: %s", resp.Status)
	}
	var tokenResp struct {
		AccessToken string `json:"access_token"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&tokenResp); err != nil {
		return Identity{}, err
	}
	if tokenResp.AccessToken == "" {
		return Identity{}, fmt.Errorf("empty access_token from Google")
	}

	userReq, err := http.NewRequestWithContext(ctx, http.MethodGet, googleUserInfoURL, nil)
	if err != nil {
		return Identity{}, err
	}
	userReq.Header.Set("Authorization", "Bearer "+tokenResp.AccessToken)
	userResp, err := client.Do(userReq)
	if err != nil {
		return Identity{}, err
	}
	defer userResp.Body.Close()
	if userResp.StatusCode != http.StatusOK {
		return Identity{}, fmt.Errorf("userinfo failed: %s", userResp.Status)
	}
	var profile struct {
		Sub   string `json:"sub"`
		Email string `json:"email"`
		Name  string `json:"name"`
	}
	if err := json.NewDecoder(userResp.Body).Decode(&profile); err != nil {
		return Identity{}, err
	}
	return Identity{
		Provider: "google",
		Email:    strings.TrimSpace(strings.ToLower(profile.Email)),
		Name:     strings.TrimSpace(profile.Name),
		Subject:  profile.Sub,
	}, nil
}

func pkceChallenge(verifier string) string {
	sum := sha256.Sum256([]byte(verifier))
	return base64.RawURLEncoding.EncodeToString(sum[:])
}

func randomBase64URL(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

type resultPage struct {
	ok      bool
	email   string
	message string
}

func writeResultPage(w http.ResponseWriter, page resultPage) {
	title := "Signed in to SayEase"
	heading := "Signed in to SayEase"
	detail := page.message
	if page.ok && page.email != "" {
		heading = "Signed in as " + page.email
		detail = "Opening SayEase…"
	}
	if !page.ok {
		title = "Sign-in incomplete"
		heading = "Sign-in incomplete"
		if detail == "" {
			detail = "Return to SayEase and try again."
		}
	}
	openURL := "sayease://onboarding"
	switchURL := "sayease://onboarding?switch_account=1"
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	fmt.Fprintf(w, `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>%s</title>
<style>
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#2b2b2b;color:#f5f5f5;font-family:-apple-system,Segoe UI,sans-serif}
.card{width:min(420px,calc(100vw - 48px));text-align:center}
.logo{width:42px;height:42px;margin:0 auto 22px;border-radius:12px;background:#16343a;display:grid;place-items:center}
h1{font-size:28px;line-height:1.3;margin:0 0 22px;font-weight:650}
.open{display:inline-flex;align-items:center;gap:8px;background:#1f1f1f;color:#fff;text-decoration:none;border-radius:999px;padding:12px 22px;font-size:15px}
.switch{margin-top:22px;color:#a3a3a3;font-size:14px}
.switch a{color:#d4d4d4}
</style>
</head>
<body>
<div class="card">
<div class="logo" aria-hidden="true"><svg width="22" height="16" viewBox="0 0 22 16" fill="none"><rect x="0" y="5" width="3" height="6" rx="1.5" fill="#3ee0d0"/><rect x="5" y="2" width="3" height="12" rx="1.5" fill="#3ee0d0"/><rect x="10" y="0" width="3" height="16" rx="1.5" fill="#3ee0d0"/><rect x="15" y="3" width="3" height="10" rx="1.5" fill="#3ee0d0"/></svg></div>
<h1>%s</h1>
<a class="open" href="%s">Open SayEase</a>
<p class="switch">%s</p>
</div>
<script>
  const openApp = %q;
  window.location.href = openApp;
</script>
</body>
</html>`,
		html.EscapeString(title),
		html.EscapeString(heading),
		html.EscapeString(openURL),
		switchAccountHTML(page, detail, switchURL),
		openURL,
	)
}

func switchAccountHTML(page resultPage, detail, switchURL string) string {
	if page.ok && page.email != "" {
		return "Not " + html.EscapeString(page.email) + "? <a href=\"" + html.EscapeString(switchURL) + "\">Use another account</a>"
	}
	return html.EscapeString(detail) + ` <a href="` + html.EscapeString(switchURL) + `">Open SayEase</a>`
}
