package configs

import _ "embed"

//go:embed models.json
var ModelsJSON []byte

//go:embed languages.json
var LanguagesJSON []byte

//go:embed profiles.json
var ProfilesJSON []byte

//go:embed locales/en.json
var EnLocaleJSON []byte
