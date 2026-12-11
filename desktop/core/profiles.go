package core

import (
	"encoding/json"
	"fmt"
)

type DesktopProfile struct {
	Description   string        `json:"description"`
	RoutingPolicy RoutingPolicy `json:"routing_policy"`
	RemoteProfile string        `json:"remote_profile"`
	LocalASRModel string        `json:"local_asr_model"`
}

type ProfileCatalog struct {
	SchemaVersion  int                       `json:"schema_version"`
	DefaultProfile string                    `json:"default_profile"`
	Profiles       map[string]DesktopProfile `json:"profiles"`
}

func ParseProfiles(data []byte) (ProfileCatalog, error) {
	var cat ProfileCatalog
	if err := json.Unmarshal(data, &cat); err != nil {
		return ProfileCatalog{}, err
	}
	if len(cat.Profiles) == 0 {
		return ProfileCatalog{}, fmt.Errorf("profiles catalog is empty")
	}
	if _, ok := cat.Profiles[cat.DefaultProfile]; !ok {
		return ProfileCatalog{}, fmt.Errorf("default_profile %q missing from catalog", cat.DefaultProfile)
	}
	return cat, nil
}

func (c ProfileCatalog) Resolve(id string) DesktopProfile {
	if p, ok := c.Profiles[id]; ok {
		return p
	}
	return c.Profiles[c.DefaultProfile]
}
