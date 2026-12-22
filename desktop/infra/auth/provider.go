package auth

import "context"

// Identity represents a verified signed-in user returned by any AuthProvider.
type Identity struct {
	Provider string
	Email    string
	Name     string
	Subject  string
	Token    string
}

// Provider is the extensible contract for sign-in methods (Google, Email, Apple, SSO).
type Provider interface {
	ID() string
	SignIn(ctx context.Context) (Identity, error)
}
