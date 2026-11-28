// Package news reads the WhatsZori contact's messages (changelogs, security notices and the
// like) from the project's website, a plain JSON file edited by hand. Anything that goes wrong
// (offline, an error page, not JSON) means no messages.
package news

import (
	"context"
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
	Items []item `json:"items"`
}

type Client struct {
	Current string
	URL     string
	HTTP    *http.Client
	GOOS    string
}

// Fetch returns the items for this version and platform, oldest first.
func (c *Client) Fetch(ctx context.Context) ([]domain.NewsItem, error) {
	url := c.URL
	if url == "" {
		url = FeedURL
	}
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
		return nil, fmt.Errorf("couldn't get the news: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("the news answered %s", res.Status)
	}
	raw, err := io.ReadAll(io.LimitReader(res.Body, maxFeed+1))
	if err != nil {
		return nil, err
	}
	if len(raw) > maxFeed {
		return nil, errors.New("the news file is too big")
	}
	var f feed
	if err := json.Unmarshal(raw, &f); err != nil {
		return nil, fmt.Errorf("the news file isn't JSON: %w", err)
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
