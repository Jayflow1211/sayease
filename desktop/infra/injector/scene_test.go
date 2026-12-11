package injector

import "testing"

func TestClassifyAppScene(t *testing.T) {
	cases := []struct {
		proc  string
		title string
		want  string
	}{
		{`C:\Program Files\Microsoft Office\OUTLOOK.EXE`, "Inbox - user@company.com", "email"},
		{`C:\Users\me\AppData\Local\slack\slack.exe`, "Slack | #general", "chat"},
		{`C:\Program Files\Tencent\WeChat\WeChat.exe`, "WeChat", "chat"},
		{`C:\Users\me\AppData\Local\Programs\cursor\Cursor.exe`, "pipeline.go - sayease", "code"},
		{`C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`, "Windows PowerShell", "code"},
		{`C:\Program Files\Google\Chrome\Application\chrome.exe`, "Inbox (3) - user@gmail.com - Gmail - Google Chrome", "email"},
		{`C:\Program Files\Google\Chrome\Application\chrome.exe`, "Pull Requests · sayease - GitHub - Google Chrome", "code"},
		{`C:\Program Files\Google\Chrome\Application\chrome.exe`, "Slack | engineering - Google Chrome", "chat"},
		{`C:\Windows\System32\notepad.exe`, "notes.txt - Notepad", "default"},
	}
	for _, tc := range cases {
		if got := ClassifyAppScene(tc.proc, tc.title); got != tc.want {
			t.Errorf("ClassifyAppScene(%q, %q) = %q, want %q", tc.proc, tc.title, got, tc.want)
		}
	}
}
