package remote

import (
	"strings"
	"testing"
)

func TestFormatAPIMetaAndErrorSnippet(t *testing.T) {
	got := formatAPIMeta(&apiMeta{
		Profile:  "groq_whisper_v3",
		Scene:    "default",
		ASRModel: "whisper-large-v3",
		LLMModel: "qwen/qwen3.8-27b",
		ASRMs:     637,
		LLMMs:     374,
		FastPath:  false,
		LLMStatus: "error",
		LLMError:  "LLM 429",
	})
	want := `profile=groq_whisper_v3 scene=default asr=whisper-large-v3 llm=qwen/qwen3.8-27b asr_ms=637 llm_ms=374 fast=false llm_status=error llm_err="LLM 429"`
	if got != want {
		t.Fatalf("formatAPIMeta = %q, want %q", got, want)
	}
	if formatAPIMeta(nil) != "" {
		t.Fatal("expected empty string for nil meta")
	}
	snip := readErrorSnippet(strings.NewReader("  {\n \"error\": \"rate_limit\" \n} "))
	if snip != `{ "error": "rate_limit" }` {
		t.Fatalf("unexpected snippet %q", snip)
	}
	enc := encodeHeaderValue("C++ and Product Hunt")
	if enc != "C%2B%2B%20and%20Product%20Hunt" {
		t.Fatalf("unexpected encoded header %q", enc)
	}
}
