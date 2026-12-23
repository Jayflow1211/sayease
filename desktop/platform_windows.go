//go:build windows

package main

import "os/exec"

const (
	appPlatformName          = "windows"
	defaultUpdateManifestURL = "https://sayease.work/downloads/latest.json"
)

func openBrowserURL(rawURL string) error {
	return exec.Command("rundll32", "url.dll,FileProtocolHandler", rawURL).Start()
}

func launchUpdateInstaller(path string) error {
	return exec.Command(path, "/S", "/relaunch").Start()
}
