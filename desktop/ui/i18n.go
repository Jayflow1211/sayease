package ui

import (
	"sync"

	"github.com/sayease/desktop/core"
)

type SelectOption struct {
	Value string
	Label string
}

// InterfaceLocaleOptions is the Settings language list. English mode uses an
// English label so the default UI stays in English. The Chinese endonym appears
// only after the user switches the interface to Simplified Chinese.
func InterfaceLocaleOptions() []SelectOption {
	label := "Chinese (Simplified)"
	if Locale() == "zh-CN" {
		label = "简体中文（中国大陆）"
	}
	return []SelectOption{
		{Value: "en", Label: "English"},
		{Value: "zh-CN", Label: label},
	}
}

var (
	localeMu   sync.RWMutex
	localeCode = "en"
)

func SetLocale(code string) {
	localeMu.Lock()
	if code == "zh-CN" || code == "zh" {
		localeCode = "zh-CN"
	} else {
		localeCode = "en"
	}
	localeMu.Unlock()
}

func Locale() string {
	localeMu.RLock()
	defer localeMu.RUnlock()
	return localeCode
}

// T returns the localized string for the active UI locale.
func T(en, zh string) string {
	if Locale() == "zh-CN" {
		return zh
	}
	return en
}

// DictationLangLabel returns a clean localized display label for a dictation language.
func DictationLangLabel(lang core.Language) string {
	if Locale() == "zh-CN" {
		switch lang.Code {
		case "auto":
			return "自动检测"
		case "en":
			return "英语（English）"
		case "zh":
			return "简体中文"
		case "ja":
			return "日语（日本語）"
		case "ko":
			return "韩语（한국어）"
		case "es":
			return "西班牙语（Español）"
		case "fr":
			return "法语（Français）"
		case "de":
			return "德语（Deutsch）"
		}
	}
	switch lang.Code {
	case "auto":
		return "Auto-Detect"
	case "en":
		return "English"
	default:
		if lang.NativeName != "" && lang.NativeName != lang.Name {
			return lang.Name + " (" + lang.NativeName + ")"
		}
		return lang.Name
	}
}
