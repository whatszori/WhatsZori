package themes

import (
	"strings"
	"testing"
)

func TestThemeFiles(t *testing.T) {
	dir := t.TempDir()
	for _, bad := range []string{"../x.css", "a/b.css", ".hidden.css", "x.js", "", "a..b.css", strings.Repeat("a", 90) + ".css"} {
		if _, err := Write(dir, bad, "x"); err == nil {
			t.Errorf("%q was accepted", bad)
		}
	}
	css := "/*\n * @name Night sea\n * @mode dark\n */\n:root { --wz-accent: #123456; }\n"
	info, err := Write(dir, "night-sea.css", css)
	if err != nil || info.Name != "Night sea" || info.Mode != "dark" || info.ID != "night-sea" {
		t.Fatalf("%+v %v", info, err)
	}
	got, err := Read(dir, "night-sea.css")
	if err != nil || got != css {
		t.Fatalf("read back %q %v", got, err)
	}
	if list, _ := List(dir); len(list) != 1 || list[0].Mode != "dark" {
		t.Errorf("list: %+v", list)
	}
	if err := Delete(dir, "night-sea.css"); err != nil {
		t.Fatal(err)
	}
	if list, _ := List(dir); len(list) != 0 {
		t.Error("still listed after delete")
	}
	if _, err := Write(dir, "big.css", strings.Repeat("a", MaxFile+1)); err == nil {
		t.Error("an oversized theme was written")
	}
}
