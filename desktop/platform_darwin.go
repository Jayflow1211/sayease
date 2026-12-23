//go:build darwin

package main

import "os/exec"

const (
	appPlatformName          = "macos"
	defaultUpdateManifestURL = "" // Set to https://sayease.work/downloads/latest-macos.json once hosted
)

func openBrowserURL(rawURL string) error {
	return exec.Command("open", rawURL).Start()
}

func launchUpdateInstaller(path string) error {
	return exec.Command("open", path).Start()
}
