// Package news reads the WhatsZori contact's messages: changelogs, security notices and the like,
// from the project's website. The feed has to be signed with the news key (its public half is
// below); an unsigned or tampered feed is ignored, so a broken-into website can't message users.
package news

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"runtime"
	"sort"
	"strings"
	"time"

	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/update"
)

const FeedURL = "https://whatszori.obzori.dev/news.json"

// Key checks the feed's signature; the private half signs it (website: scripts/sign-news.mjs).
var Key = mustKey("OljCnUBtVL/sa12pLhNz2NR24d7kx479gtacurSnu1U=")

const maxFeed = 1 << 20

// Kinds a user can turn off.
var Kinds = []string{"changelog", "security", "tips"}

type item struct {
	ID    string `json:"id"`
	At    string `json:"at"` // RFC 3339
	Kind  string `json:"kind"`
	Title string `json:"title"`
	Text  string `json:"text"`
	Link  string `json:"link"`
	// only for these app versions (inclusive, either may be empty) and platforms
	MinVersion string   `json:"minVersion"`
	MaxVersion string   `json:"maxVersion"`
	Platforms  []string `json:"platforms"`
}

type feed struct {
	Version int    `json:"version"`
	Items   []item `json:"items"`
}

type Client struct {
	Current string
	URL     string
	Key     ed25519.PublicKey
	HTTP    *http.Client
	GOOS    string
}

func (c *Client) get(ctx context.Context, url string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "WhatsZori/"+c.Current)
	h := c.HTTP
	if h == nil {
		h = &http.Client{Timeout: 20 * time.Second}
	}
	res, err := h.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s answered %s", req.URL.Host, res.Status)
	}
	b, err := io.ReadAll(io.LimitReader(res.Body, maxFeed+1))
	if len(b) > maxFeed {
		return nil, errors.New("the news feed is too big")
	}
	return b, err
}

// Fetch returns the items for this version and platform, newest last.
func (c *Client) Fetch(ctx context.Context) ([]domain.NewsItem, error) {
	url := c.URL
	if url == "" {
		url = FeedURL
	}
	key := c.Key
	if key == nil {
		key = Key
	}
	raw, err := c.get(ctx, url)
	if err != nil {
		return nil, fmt.Errorf("couldn't get the news: %w", err)
	}
	sigText, err := c.get(ctx, url+".sig")
	if err != nil {
		return nil, fmt.Errorf("couldn't get the news' signature: %w", err)
	}
	sig, err := base64.StdEncoding.DecodeString(strings.TrimSpace(string(sigText)))
	if err != nil || !ed25519.Verify(key, raw, sig) {
		return nil, errors.New("the news feed isn't signed by WhatsZori; not showing it")
	}
	var f feed
	if err := json.Unmarshal(raw, &f); err != nil {
		return nil, fmt.Errorf("the news feed is broken: %w", err)
	}
	if f.Version != 1 {
		return nil, errors.New("this news feed needs a newer WhatsZori")
	}
	goos := c.GOOS
	if goos == "" {
		goos = runtime.GOOS
	}
	out := []domain.NewsItem{}
	for _, it := range f.Items {
		at, err := time.Parse(time.RFC3339, it.At)
		if err != nil || it.ID == "" || (it.Text == "" && it.Title == "") {
			continue
		}
		if it.MinVersion != "" && update.Compare(c.Current, it.MinVersion) < 0 {
			continue
		}
		if it.MaxVersion != "" && update.Compare(c.Current, it.MaxVersion) > 0 {
			continue
		}
		if len(it.Platforms) > 0 && !contains(it.Platforms, goos) {
			continue
		}
		kind := it.Kind
		if !contains(Kinds, kind) {
			kind = "tips"
		}
		link := ""
		if strings.HasPrefix(it.Link, "https://") {
			link = it.Link
		}
		out = append(out, domain.NewsItem{ID: it.ID, At: at.UnixMilli(), Kind: kind, Title: it.Title, Text: it.Text, Link: link})
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].At < out[j].At })
	return out, nil
}

func contains(list []string, s string) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

func mustKey(b64 string) ed25519.PublicKey {
	k, err := base64.StdEncoding.DecodeString(b64)
	if err != nil || len(k) != ed25519.PublicKeySize {
		panic("news: bad key")
	}
	return ed25519.PublicKey(bytes.Clone(k))
}
