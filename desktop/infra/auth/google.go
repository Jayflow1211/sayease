package auth

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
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
	OpenBrowser      func(rawURL string) error
	HTTP             *http.Client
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
	}
	done := make(chan callbackResult, 1)

	mux := http.NewServeMux()
	mux.HandleFunc("/auth/google/callback", func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if errMsg := q.Get("error"); errMsg != "" {
			writeResultPage(w, false, "Sign-in was cancelled.")
			select {
			case done <- callbackResult{err: fmt.Errorf("google oauth: %s", errMsg)}:
			default:
			}
			return
		}
		if q.Get("state") != state {
			writeResultPage(w, false, "Invalid sign-in state. Please try again.")
			select {
			case done <- callbackResult{err: fmt.Errorf("oauth state mismatch")}:
			default:
			}
			return
		}
		code := q.Get("code")
		if code == "" {
			writeResultPage(w, false, "Missing authorization code.")
			select {
			case done <- callbackResult{err: fmt.Errorf("missing authorization code")}:
			default:
			}
			return
		}
		writeResultPage(w, true, "You're signed in to SayEase. You can close this tab and return to the app.")
		select {
		case done <- callbackResult{code: code}:
		default:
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
		return g.exchangeAndFetch(ctx, res.code, redirectURI, verifier)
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
		}
		if err := json.NewDecoder(resp.Body).Decode(&profile); err != nil {
			return Identity{}, err
		}
		if profile.Email == "" {
			return Identity{}, fmt.Errorf("empty email returned from sign-in")
		}
		return Identity{
			Provider: "google",
			Email:    strings.TrimSpace(strings.ToLower(profile.Email)),
			Name:     strings.TrimSpace(profile.Name),
			Subject:  profile.Sub,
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

func writeResultPage(w http.ResponseWriter, ok bool, message string) {
	color := "#149c9a"
	title := "Signed in to SayEase"
	if !ok {
		color = "#b91c1c"
		title = "Sign-in incomplete"
	}
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	fmt.Fprintf(w, `<!doctype html><html><head><meta charset="utf-8"><title>%s</title>
<style>body{font-family:-apple-system,Segoe UI,sans-serif;background:#f8fafc;color:#0f172a;display:grid;place-items:center;height:100vh;margin:0}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:32px;max-width:420px;text-align:center}
h1{font-size:20px;color:%s;margin:0 0 10px}p{font-size:14px;color:#475569;margin:0}</style></head>
<body><div class="card"><h1>%s</h1><p>%s</p></div></body></html>`, title, color, title, message)
}
