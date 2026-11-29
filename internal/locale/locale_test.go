package locale

import "testing"

func TestT(t *testing.T) {
	code := "ru"
	Use(func() string { return code })
	if T("Reply") != "Ответить" {
		t.Fatal(T("Reply"))
	}
	code = "pt-BR"
	if T("Reply") != "Reply" {
		t.Fatal("an unknown language didn't fall back to English")
	}
	code = "de-DE"
	if T("Quit WhatsZori") != "WhatsZori beenden" {
		t.Fatal("region suffix not dropped")
	}
	for l, d := range dicts {
		if len(d) != len(dicts["ru"]) {
			t.Fatalf("%s has %d strings, ru %d", l, len(d), len(dicts["ru"]))
		}
	}
}
