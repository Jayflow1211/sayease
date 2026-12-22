package ui

import "sync"

var (
	appVersionMu sync.RWMutex
	appVersion   = "dev"
)

// SetAppVersion records the build version shown on the About page.
func SetAppVersion(version string) {
	if version == "" {
		version = "dev"
	}
	appVersionMu.Lock()
	appVersion = version
	appVersionMu.Unlock()
}

// AppVersion is the build version stamped into the binary.
func AppVersion() string {
	appVersionMu.RLock()
	defer appVersionMu.RUnlock()
	return appVersion
}

func versionLabel() string {
	v := AppVersion()
	if v == "dev" {
		return T("Version dev (Beta)", "版本 dev (Beta)")
	}
	return T("Version v"+v+" (Beta)", "版本 v"+v+" (Beta)")
}
