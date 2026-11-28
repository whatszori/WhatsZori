package services

import (
	"context"
	"time"

	"github.com/whatszori/WhatsZori/internal/domain"
	"github.com/whatszori/WhatsZori/internal/news"
)

// News is the WhatsZori contact: messages from the project, read from its signed feed. Fetched
// only when the frontend asks (the contact can be hidden, which stops that).
type News struct{ c *news.Client }

func NewNews(current string) *News { return &News{c: &news.Client{Current: current}} }

func (s *News) Fetch() ([]domain.NewsItem, error) {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	return s.c.Fetch(ctx)
}
