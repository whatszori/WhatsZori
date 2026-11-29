package locale

import "golang.org/x/sys/windows"

// osLanguage is Windows' display language, like "ru-RU".
func osLanguage() string {
	langs, err := windows.GetUserPreferredUILanguages(windows.MUI_LANGUAGE_NAME)
	if err != nil || len(langs) == 0 {
		return ""
	}
	return langs[0]
}
