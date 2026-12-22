package auth

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// Email signs in with a one-time code sent to the user's email address.
type Email struct {
	APIBase   string
	InstallID string
	HTTP      *http.Client
}

func (e *Email) client() *http.Client {
	if e.HTTP != nil {
		return e.HTTP
	}
	return &http.Client{Timeout: 15 * time.Second}
}

func (e *Email) Start(ctx context.Context, email string) error {
	return e.post(ctx, "/v1/auth/email/start", map[string]string{
		"email":      strings.TrimSpace(strings.ToLower(email)),
		"install_id": e.InstallID,
	}, nil)
}

func (e *Email) Verify(ctx context.Context, email, code string) (Identity, error) {
	var profile struct {
		Email string `json:"email"`
		Name  string `json:"name"`
		Sub   string `json:"sub"`
		Token string `json:"token"`
	}
	if err := e.post(ctx, "/v1/auth/email/verify", map[string]string{
		"email":      strings.TrimSpace(strings.ToLower(email)),
		"code":       strings.TrimSpace(code),
		"install_id": e.InstallID,
	}, &profile); err != nil {
		return Identity{}, err
	}
	if profile.Email == "" || profile.Token == "" {
		return Identity{}, fmt.Errorf("email sign-in did not return a session")
	}
	return Identity{
		Provider: "email",
		Email:    strings.TrimSpace(strings.ToLower(profile.Email)),
		Name:     strings.TrimSpace(profile.Name),
		Subject:  profile.Sub,
		Token:    strings.TrimSpace(profile.Token),
	}, nil
}

func (e *Email) post(ctx context.Context, path string, payload map[string]string, out any) error {
	if strings.TrimSpace(e.APIBase) == "" {
		return fmt.Errorf("API base is not configured")
	}
	raw, _ := json.Marshal(payload)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(e.APIBase, "/")+path, bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	resp, err := e.client().Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		var body struct {
			Error string `json:"error"`
		}
		_ = json.NewDecoder(resp.Body).Decode(&body)
		if body.Error != "" {
			return fmt.Errorf("%s", emailErrorText(body.Error))
		}
		return fmt.Errorf("email sign-in failed: %s", resp.Status)
	}
	if out == nil {
		return nil
	}
	return json.NewDecoder(resp.Body).Decode(out)
}

func emailErrorText(code string) string {
	switch code {
	case "bad_email":
		return "Enter a valid email address."
	case "email_code_wait":
		return "Wait a minute before requesting another code."
	case "email_code_invalid":
		return "That code is not correct."
	case "email_code_expired":
		return "That code has expired. Resend a new code."
	case "email_code_locked":
		return "Too many attempts. Request a new code."
	case "email_send_failed":
		return "Could not send the sign-in email. Try again."
	case "email_auth_unconfigured":
		return "Email sign-in is not available yet."
	case "server_error":
		return "Email sign-in is temporarily unavailable. Try again."
	default:
		return "Email sign-in failed. Try again."
	}
}
