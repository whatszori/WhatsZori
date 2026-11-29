package notify

import "github.com/whatszori/WhatsZori/internal/locale"

// the expected texts are the English ones, whatever language the machine running tests has
func init() { locale.Use(func() string { return "en" }) }
