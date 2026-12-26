package injector

import (
	"path/filepath"
	"strings"
)

// ClassifyAppScene maps a foreground process name and window title strictly on-device
// into a privacy-safe coarse scene label ("email" | "chat" | "code" | "default").
// Raw window titles and filenames are NEVER transmitted over the network.
func ClassifyAppScene(processPath, windowTitle string) string {
	exe := strings.ToLower(filepath.Base(strings.TrimSpace(processPath)))
	title := strings.ToLower(strings.TrimSpace(windowTitle))

	switch exe {
	case "outlook.exe", "olk.exe", "thunderbird.exe", "foxmail.exe", "hxmail.exe", "mailspring.exe":
		return "email"
	case "slack.exe", "teams.exe", "ms-teams.exe", "wechat.exe", "weixin.exe", "discord.exe", "telegram.exe", "feishu.exe", "lark.exe", "dingtalk.exe", "whatsapp.exe":
		return "chat"
	case "code.exe", "cursor.exe", "windsurf.exe":
		if containsAny(title, ".md", ".markdown", ".txt", ".rst") {
			return "default"
		}
		return "code"
	case "windowsterminal.exe", "powershell.exe", "pwsh.exe", "cmd.exe",
		"idea64.exe", "goland64.exe", "webstorm64.exe", "pycharm64.exe", "devenv.exe", "wt.exe":
		return "code"
	}

	// For browsers (Chrome/Edge/Firefox/Brave/Arc), inspect only well-known web app keywords locally.
	if isBrowserExe(exe) {
		switch {
		case containsAny(title, "gmail", "outlook", "proton mail", "yahoo mail", "qq邮箱", "网易邮箱", "收件箱", "inbox - "):
			return "email"
		case containsAny(title, "slack", "discord", "whatsapp", "telegram", "messenger", "teams", "飞书", "微信"):
			return "chat"
		case containsAny(title, "github", "gitlab", "codespaces", "stack overflow"):
			return "code"
		}
	}

	return "default"
}

func isBrowserExe(exe string) bool {
	switch exe {
	case "chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "arc.exe", "opera.exe", "vivaldi.exe":
		return true
	default:
		return false
	}
}

func containsAny(s string, subs ...string) bool {
	for _, sub := range subs {
		if strings.Contains(s, sub) {
			return true
		}
	}
	return false
}
