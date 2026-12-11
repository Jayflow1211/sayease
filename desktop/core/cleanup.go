package core

import (
	"strings"
	"unicode"
)

func CleanTranscript(text string, fillers []string, vocabulary []string) string {
	words := strings.Fields(text)
	if len(words) == 0 {
		return ""
	}
	skip := map[string]struct{}{}
	for _, filler := range fillers {
		skip[strings.ToLower(filler)] = struct{}{}
	}
	kept := make([]string, 0, len(words))
	for _, word := range words {
		bare := strings.Trim(word, ".,!?;:")
		if _, drop := skip[strings.ToLower(bare)]; drop && bare == word {
			continue
		}
		kept = append(kept, applyVocabulary(word, vocabulary))
	}
	cleaned := strings.Join(kept, " ")
	cleaned = strings.TrimSpace(cleaned)
	if cleaned == "" {
		return ""
	}
	runes := []rune(cleaned)
	runes[0] = unicode.ToUpper(runes[0])
	if !strings.HasSuffix(cleaned, ".") && !strings.HasSuffix(cleaned, "!") && !strings.HasSuffix(cleaned, "?") {
		return string(runes) + "."
	}
	return string(runes)
}

func applyVocabulary(word string, vocabulary []string) string {
	trimmed := strings.Trim(word, "\"'`.,!?;:()[]{}<>")
	if trimmed == "" {
		return word
	}
	for _, term := range vocabulary {
		if strings.EqualFold(trimmed, term) {
			return strings.Replace(word, trimmed, term, 1)
		}
	}
	return word
}

// ApplyVocabulary enforces exact Personal Dictionary spelling & casing across
// both single-line and multi-line transcripts while preserving line breaks.
func ApplyVocabulary(text string, vocabulary []string) string {
	if text == "" || len(vocabulary) == 0 {
		return text
	}
	lines := strings.Split(text, "\n")
	for li, line := range lines {
		if strings.TrimSpace(line) == "" {
			continue
		}
		words := strings.Split(line, " ")
		for wi, word := range words {
			words[wi] = applyVocabulary(word, vocabulary)
		}
		lines[li] = strings.Join(words, " ")
	}
	return strings.Join(lines, "\n")
}
